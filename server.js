// U1 scaffold: stdlib http static + health (ponytail: D4 no framework)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Innertube, Platform } from 'youtubei.js';
import { createReadStream } from 'node:fs';
import { existsSync, mkdirSync, statSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { createRequire } from 'node:module';

// opencc-js: 簡→繁（台灣用語），歌詞一律轉繁體
const _require = createRequire(import.meta.url);
const OpenCC = _require('opencc-js');
const s2t = OpenCC.Converter({ from: 'cn', to: 'twp' });

// v18.3.0 ships a throwing stub for eval; official fix per ytjs.dev docs (ADR-002)
Platform.shim.eval = async (data) => new Function(data.output)();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8777);
const HOST = '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const json = (res, code, obj) => {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
};

// --- audio engine (U3 v2: yt-dlp disk cache; 2026-12-24 googlevideo now 403s
// mid-file/open-ended Range + >1MB chunks on innertube URLs (SABR/PO-token gating),
// so proxying by Range is dead — download once to disk, then serve file ranges) ---
const CACHE_DIR = path.join(__dirname, 'cache');
mkdirSync(CACHE_DIR, { recursive: true });
const YTDLP = 'C:\\Users\\jerry\\AppData\\Local\\Python\\pythoncore-3.14-64\\Scripts\\yt-dlp.exe';
const dlInflight = new Map();
const sizeCache = new Map(); // videoId -> exact filesize (innertube metadata, set as soon as known)

// progressive download via innertube: one extraction, sequential <=1MB bounded chunks
// (googlevideo only serves bounded ranges; chunk-by-chunk is both allowed and fast)
async function downloadViaInnertube(videoId, file) {
  if (!yt) throw new Error('innertube not ready');
  const info = await yt.music.getInfo(videoId);
  let fmt;
  try { fmt = info.chooseFormat({ quality: 'best', type: 'audio', format: 'mp4' }); }
  catch { fmt = info.chooseFormat({ quality: 'best', type: 'audio', format: 'webm' }); }
  const url = await fmt.decipher(yt.session.player);
  const total = fmt.filesize ?? fmt.contentLength;
  if (total) sizeCache.set(videoId, total); // available long before download finishes → stream starts early
  const CHUNK = 1024 * 1024; // 1MB — larger chunks get 403'd by googlevideo
  const ws = createWriteStream(file);
  try {
    for (let pos = 0; pos < total; pos += CHUNK) {
      const end = Math.min(pos + CHUNK - 1, total - 1);
      const r = await fetch(url, { headers: { Range: `bytes=${pos}-${end}` } });
      if (!r.ok) throw new Error(`chunk ${pos}: upstream ${r.status}`);
      await new Promise((ok, bad) => {
        r.body.on('error', bad);
        r.body.pipe(ws, { end: false });
        r.body.on('end', ok);
      });
    }
  } catch (e) {
    try { ws.end(); } catch {}
    throw e;
  }
  await new Promise(ok => ws.end(ok));
  return file;
}

async function ytdlpMeta(videoId) {
  return new Promise((ok, bad) => {
    execFile(YTDLP, ['-j', '--no-playlist', '--no-update', `https://www.youtube.com/watch?v=${videoId}`],
      { windowsHide: true, timeout: 30000, maxBuffer: 16 * 1024 * 1024 }, (err, so) => {
        if (err) return bad(err);
        try { ok(JSON.parse(so)); } catch (e) { bad(e); }
      });
  });
}

function getAudioPath(videoId) {
  const file = path.join(CACHE_DIR, `${videoId}.m4a`);
  if (existsSync(file) && statSync(file).size > 0) return Promise.resolve(file);
  if (dlInflight.has(videoId)) return dlInflight.get(videoId);
  const onceYtdlp = () => new Promise((ok, bad) => {
    execFile(YTDLP, [
      '-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '--no-update', '--no-part', '--quiet',
      '--retries', '5', '--no-cache-dir',
      '-o', file, `https://www.youtube.com/watch?v=${videoId}`,
    ], { windowsHide: true, timeout: 120000 }, (err, _so, se) => {
      if (err) {
        try { if (existsSync(file)) rmSync(file); } catch {} // never keep a dead partial
        bad(new Error(`yt-dlp: ${String(se || err.message).slice(-200)}`));
      }
      else if (existsSync(file) && statSync(file).size > 0) ok(file);
      else bad(new Error('yt-dlp produced no file'));
    });
  });
  // fast path: innertube chunk download (single extraction, bytes flow in ~1s)
  // fallback: yt-dlp (intermittent 403/416 → retry twice)
  const p = (async () => {
    try { return await downloadViaInnertube(videoId, file); }
    catch (e) { console.error('[dl-innertube]', videoId, e.message); }
    for (let i = 0; i < 3; i++) {
      try { return await onceYtdlp(); } catch (e) { if (i === 2) throw e; await new Promise(r => setTimeout(r, 800)); }
    }
  })().finally(() => dlInflight.delete(videoId));
  dlInflight.set(videoId, p);
  return p;
}

// --- lyrics (U2.5: LRCLIB, synced LRC + plain) ---
const lyricsCache = new Map(); // key artist|title -> {synced, plain}
const LYRICS_TTL = 24 * 60 * 60 * 1000;

function parseLrc(lrc) {
  const out = [];
  for (const line of String(lrc).split(/\r?\n/)) {
    const times = [...line.matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g)];
    if (!times.length) continue;
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of times) {
      const t = Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(`0.${m[3]}`) : 0);
      out.push({ t, text });
    }
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

// clean title noise that breaks lrclib exact-match: (Official Video) / MV / 字幕 / "..."
function cleanTitle(t) {
  return String(t)
    .replace(/[\(\[【].*?[\)\]】]/g, ' ')
    .replace(/(official|mv|music video|lyrics?|歌词|歌詞|字幕|完整版|official visualizer|hd|4k)/gi, ' ')
    .replace(/["'“”‘’]/g, ' ')
    .replace(/[|｜]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const normTxt = s => String(s || '').toLowerCase().replace(/[\s'"“”‘’()（）【】\[\]·・]/g, '');
function artistMatches(cand, artist) {
  if (!artist) return true; // no artist known → can't validate, allow
  if (!cand) return false;
  const a = normTxt(artist), b = normTxt(cand);
  return b.includes(a) || a.includes(b);
}

async function fetchLyrics(title, artist) {
  const key = `${artist}|${title}`;
  const hit = lyricsCache.get(key);
  if (hit && Date.now() - hit.at < LYRICS_TTL) return hit.data;
  const headers = { 'Lrclib-Client': 'yt-music-clone', 'User-Agent': 'yt-music-clone/0.1 (personal)' };
  // split "artist - title" style video titles so we never search the wrong song
  let effTitle = cleanTitle(title), effArtist = cleanTitle(artist);
  const mm = effTitle.match(/^(.+?)\s*[-–—]\s*(.+)$/);
  if (mm) {
    if (!effArtist || !effArtist.replace(/\s/g, '')) { effArtist = cleanTitle(mm[1]); effTitle = cleanTitle(mm[2]); }
    else if (normTxt(mm[1]).includes(normTxt(effArtist))) { effTitle = cleanTitle(mm[2]); }
  }
  // wrong-song lyrics are worse than no lyrics: never use artist-less loose queries
  const attempts = effArtist
    ? [
      { track_name: effTitle, artist_name: effArtist },
      { q: `${effArtist} ${effTitle}`, exact: true },
    ]
    : [
      { track_name: effTitle },
    ];
  let raw = null;
  const ok = r => r && (r.syncedLyrics || r.plainLyrics);
  for (const a of attempts) {
    const loose = a.loose;
    const qs = a.q !== undefined ? { q: a.q } : { track_name: effTitle, artist_name: effArtist };
    try {
      const r = await fetch(`https://lrclib.net/api/get?${new URLSearchParams(qs)}`, { headers, signal: AbortSignal.timeout(8000) });
      if (r.ok) {
        const j = await r.json();
        if (ok(j) && artistMatches(j.artistName, loose ? '' : effArtist)) raw = j;
      }
    } catch {}
    if (ok(raw)) break;
    try {
      const r = await fetch(`https://lrclib.net/api/search?${new URLSearchParams(qs)}`, { headers, signal: AbortSignal.timeout(8000) });
      if (r.ok) {
        const arr = await r.json();
        const cands = (Array.isArray(arr) ? arr : []).filter(x => (x.syncedLyrics || x.plainLyrics) && artistMatches(x.artistName, loose ? '' : effArtist));
        raw = cands.find(x => x.syncedLyrics) || cands[0] || null;
      }
    } catch {}
    if (ok(raw)) break;
  }
  const data = {
    synced: raw?.syncedLyrics ? parseLrc(s2t(raw.syncedLyrics)) : null,
    plain: raw?.plainLyrics ? s2t(raw.plainLyrics) : null,
  };
  lyricsCache.set(key, { at: Date.now(), data });
  return data;
}

// --- InnerTube client (U2) ---
let yt = null;
Innertube.create().then(c => { yt = c; console.log('[yt-music-clone] InnerTube ready'); })
  .catch(e => console.error('[yt-music-clone] InnerTube init failed:', e.message));

function normItem(it) {
  if (!it) return null;
  const type = it.item_type ?? null;
  // v18 MusicResponsiveListItem: id + item_type; yt.search Video: videoId/id
  const id = (typeof it.id === 'string' && it.id) ? it.id : (it.videoId ?? null);
  if (!id) return null;
  if (type && type !== 'song' && type !== 'video') return null; // skip artist/album/playlist shelves
  const title = it.title?.text ?? (typeof it.title === 'string' ? it.title : '');
  if (!title) return null;
  const author = it.artists?.[0]?.name ?? it.author?.name ?? (typeof it.author === 'string' ? it.author : '');
  const duration = it.duration?.text ?? (typeof it.duration === 'string' ? it.duration : '');
  const thumb = it.thumbnail?.contents?.[0]?.url ?? it.thumbnails?.[0]?.url ?? '';
  return { videoId: id, title: String(title), author: String(author), duration: String(duration), thumb };
}

const searchCache = new Map(); // query -> {at, items} — 6h TTL: 減輕 YouTube 負擔，多裝置同時開頁不再重打
const SEARCH_TTL = 6 * 60 * 60 * 1000;

async function searchTracks(q) {
  const hit = searchCache.get(q);
  if (hit && Date.now() - hit.at < SEARCH_TTL) return hit.items;
  const attempt = async () => {
    const out = [];
    const seen = new Set();
    const pushList = list => {
      const arr = Array.isArray(list) ? list : (list?.items ?? list?.contents ?? []);
      for (const it of arr) {
        const t = normItem(it?.item ?? it);
        if (t && !seen.has(t.videoId)) { seen.add(t.videoId); out.push(t); }
      }
    };
    const ms = await yt.music.search(q);
    for (const sec of (ms?.contents ?? [])) pushList(sec?.contents);
    pushList(ms?.top); pushList(ms?.songs); pushList(ms?.videos);
    if (out.length < 5) {
      const vs = await yt.search(q, { type: 'video' });
      pushList(vs?.videos?.contents ?? vs?.videos);
    }
    return out.slice(0, 30);
  };
  // 403 = YouTube 暫時限流：退避重試，失敗時回吐舊快取（寧舊勿空白）
  let items = null;
  for (let i = 0; i < 3; i++) {
    try {
      items = await attempt();
      if (items.length) break;
    } catch (e) { console.error('[search]', q, e.message); }
    await new Promise(r => setTimeout(r, 1200 * (i + 1)));
  }
  if (items && items.length) { searchCache.set(q, { at: Date.now(), items }); return items; }
  if (hit) return hit.items; // stale fallback
  return items || [];
}

// --- home feed + play stats (U4) ---
const PLAYS_FILE = path.join(__dirname, 'data', 'plays.json');
const playsDir = path.dirname(PLAYS_FILE);
mkdirSync(playsDir, { recursive: true });
let playsData = null;
function loadPlays() {
  if (playsData) return playsData;
  try { playsData = JSON.parse(readFileSync(PLAYS_FILE, 'utf8')); } catch { playsData = { tracks: {} }; }
  if (!playsData.tracks) playsData.tracks = {};
  return playsData;
}
function savePlays() {
  try { writeFileSync(PLAYS_FILE, JSON.stringify(playsData)); } catch (e) { console.error('[plays] save failed:', e.message); }
}

function shuffleArr(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// seasonal section by real-world date (Asia/Taipei)
function seasonalPicks() {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  const m = now.getMonth() + 1, d = now.getDate();
  if (m === 12 && d >= 15) return [['🎄 聖誕限定', ['聖誕歌 華語', 'Christmas songs popular', '聖誕節 爵士 BGM']], ['🎊 跨年倒數', ['跨年 派對 舞曲', '新年 快歌曲']]];
  if (m === 1 && d <= 10) return [['🧨 新年快樂', ['新年歌曲 快樂', '賀歲 歌曲組曲']]];
  if (m === 2 && d <= 15) return [['💝 情人節精選', ['情歌 華語 經典', 'love songs ballads']]];
  if (m === 4 && d <= 7) return [['🌸 春祭清單', ['春日 輕快 華語']]];
  if (m === 8) return [['🏖️ 夏日限定', ['夏日 熱門 舞曲', 'summer hits']]];
  return [['🍂 時令精選', ['季節 療癔 歌單']]];
}

// big themed pool → we draw a random subset every build so the home page keeps changing
const THEME_POOL = [
  ['🔥 華語熱門', ['華語 熱門歌曲 2026', '華語暢銷 金曲']],
  ['🌍 西洋精選', ['top hits 2026', 'pop hits playlist']],
  ['🎤 K-POP 熱浪', ['KPOP hits', 'kpop 新歌']],
  ['🇯🇵 日語金曲', ['日本 熱門 曲', 'jpop hits']],
  ['😌 懷舊金曲', ['90 2000 華語經典金曲', '老歌 經典 華語']],
  ['☕ 咖啡時光', ['cafe jazz bossa', 'Lo-fi chill beats']],
  ['🌙 深夜頻道', ['深夜 慢歌 華語', 'late night ballads']],
  ['💪 運動能量', ['workout gym hits', '運動 電子 舞曲']],
  ['🌧️ 下雨天的歌', ['rainy day jazz', '雨天 民謠']]
  , ['🎸 樂團世代', ['樂團 華語 熱門', 'band hits 中文']],
  ['🎹 純音樂', ['piano instrumental relaxing', 'cinematic music']],
  ['👑 經典巨星', ['周杰倫 精選', '張學友 精選']],
  ['🆕 最新發行', ['2026 新歌 華語', 'new music this week']],
];
const HOME_TTL = 30 * 60 * 1000;
let homeCache = { at: 0, data: null };
let hotCache = { at: 0, data: null };

// 熱門推薦（排行榜導向）：固定熱門榜，不摻個人化
const HOT_SECTIONS = [
  ['🔥 華語熱門榜', ['華語 熱門歌曲 2026', '華語暢銷 金曲']],
  ['🌍 西洋熱門榜', ['top hits 2026', 'pop hits playlist']],
  ['🎤 K-POP 榜', ['KPOP hits', 'kpop 新歌']],
  ['🇯🇵 日語熱門', ['日本 熱門 曲', 'jpop hits']],
  ['🆕 最新發行', ['2026 新歌 華語', 'new music this week']],
  ['📈 發燒影片', ['發燒影片 音樂', 'trending music videos']],
];

let homeRebuilding = null; // shared rebuild promise — multiple devices never stampede

async function fetchSection(title, queries, push) {
  try { push(title, await searchTracks(queries[Math.floor(Math.random() * queries.length)])); } catch {}
}

async function doBuildHome(hot) {
  const sections = [];
  const seen = new Set();
  const push = (title, items) => {
    if (sections.length >= 10) return;
    const tracks = (items || []).filter(t => {
      if (!t.videoId || seen.has(t.videoId)) return false;
      seen.add(t.videoId); return true;
    });
    shuffleArr(tracks);
    if (tracks.length) sections.push({ title, items: tracks.slice(0, 20) });
  };
  const jobs = [];
  // 熱門模式：純排行榜，不摻個人化
  if (hot) {
    for (const [title, queries] of HOT_SECTIONS) jobs.push(() => fetchSection(title, queries, push));
  } else {
    // local most-played first (personal “常聽歌曲”)
    const p = loadPlays();
    const top = Object.entries(p.tracks)
      .sort((a, b) => b[1].count - a[1].count).slice(0, 20)
      .map(([, v]) => v);
    if (top.length) push('🕐 常聽的歌曲', top);
    // YT Music home feed guarded with a timeout
    jobs.push(async () => {
      try {
        const hf = await Promise.race([
          yt.music.getHomeFeed(),
          new Promise((_, bad) => setTimeout(() => bad(new Error('feed timeout')), 4000)),
        ]);
        const feedSecs = (hf.sections ?? []).slice();
        shuffleArr(feedSecs);
        for (const sec of feedSecs) {
          const title = sec.title?.text ?? sec.title ?? '推薦';
          push('✨ ' + String(title), (sec.contents ?? []).map(normItem).filter(Boolean));
        }
      } catch (e) { console.error('[home] feed failed:', e.message); }
    });
    // seasonal rows (real date)
    for (const [title, queries] of seasonalPicks()) jobs.push(() => fetchSection(title, queries, push));
    // draw 4–5 random themes from the pool → fresh mix every build
    const pool = THEME_POOL.slice();
    shuffleArr(pool);
    for (const [title, queries] of pool.slice(0, 5)) jobs.push(() => fetchSection(title, queries, push));
  }
  // PARALLEL with low concurrency (YouTube 403-throttles bursts tonight; gentle is faster)
  let idx = 0;
  const WORKERS = 2;
  const worker = async () => {
    while (idx < jobs.length) {
      const j = jobs[idx++];
      await j();
    }
  };
  await Promise.all(Array.from({ length: Math.min(WORKERS, jobs.length) }, worker));
  if (sections.length) {
    if (hot) hotCache = { at: Date.now(), data: sections };
    else homeCache = { at: Date.now(), data: sections };
  }
  return sections;
}

async function buildHome(fresh, mode) {
  const hot = mode === 'hot';
  const valid = (hot ? hotCache : homeCache).data && Date.now() - (hot ? hotCache : homeCache).at < HOME_TTL;
  if (!valid || fresh) {
    // single shared rebuild — concurrent requests (multi-device) reuse it
    if (!homeRebuilding) homeRebuilding = doBuildHome(hot).finally(() => { homeRebuilding = null; });
    if (!valid) await homeRebuilding.catch(() => {});        // no data yet → must wait
    else homeRebuilding.catch(() => {});                     // stale-while-revalidate: answer now, refresh in background
  }
  // NOTE: caches are reassigned inside doBuildHome — read the CURRENT one
  return (hot ? hotCache : homeCache).data;
}

const server = http.createServer(async (req, res) => {
  console.log(`[req] ${new Date().toISOString()} ${req.method} ${req.url} from ${req.socket.remoteAddress}`);
  const u = new URL(req.url, `http://${req.headers.host}`);
  const pathname = decodeURIComponent(u.pathname);

  if (pathname === '/api/home') {
    if (!yt) return json(res, 503, { error: 'innertube initializing, retry in a few seconds' });
    try {
      return json(res, 200, { sections: await buildHome(u.searchParams.get('fresh') === '1', u.searchParams.get('mode') === 'hot' ? 'hot' : 'home') });
    } catch (e) {
      return json(res, 502, { error: `home failed: ${e.message}` });
    }
  }

  if (pathname === '/api/plays' && req.method === 'POST') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      try {
        const t = JSON.parse(body);
        if (!t.videoId) return json(res, 400, { error: 'missing videoId' });
        const p = loadPlays();
        const prev = p.tracks[t.videoId] || { count: 0 };
        p.tracks[t.videoId] = { videoId: t.videoId, title: t.title || prev.title, author: t.author || prev.author, thumb: t.thumb || prev.thumb, count: prev.count + 1, last: Date.now() };
        savePlays();
        return json(res, 200, { ok: true });
      } catch (e) { return json(res, 400, { error: e.message }); }
    });
    return;
  }

  if (pathname === '/api/err' && req.method === 'POST') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e4) req.destroy(); });
    req.on('end', () => { console.error('[client-err]', body); json(res, 200, { ok: true }); });
    return;
  }

  if (pathname === '/api/health') {
    return json(res, 200, { ok: true, name: 'yt-music-clone', version: '0.1.0', innertube: !!yt, uptime: process.uptime() });
  }

  if (pathname === '/api/search') {
    const q = u.searchParams.get('q')?.trim();
    if (!yt) return json(res, 503, { error: 'innertube initializing, retry in a few seconds' });
    if (!q) return json(res, 400, { error: 'missing q' });
    try {
      const items = await searchTracks(q);
      return json(res, 200, { q, count: items.length, items });
    } catch (e) {
      return json(res, 502, { error: `search failed: ${e.message}` });
    }
  }

  if (pathname === '/api/lyrics') {
    const title = u.searchParams.get('title')?.trim();
    const artist = (u.searchParams.get('artist')?.trim() || '').replace(/^undefined$/i, '');
    if (!title) return json(res, 400, { error: 'missing title' });
    try {
      return json(res, 200, await fetchLyrics(title, artist));
    } catch (e) {
      return json(res, 502, { error: `lyrics failed: ${e.message}` });
    }
  }

  if (pathname === '/api/stream') {
    const videoId = u.searchParams.get('videoId');
    if (!videoId || !/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) return json(res, 400, { error: 'bad videoId' });
    try {
      const file = path.join(CACHE_DIR, `${videoId}.m4a`);
      const sizeNow = () => (existsSync(file) ? statSync(file).size : 0);
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const m = req.headers.range ? /^bytes=(\d*)-(\d*)$/.exec(req.headers.range) : null;
      let code = 200, start = 0, end = null; // end=null → whole file
      if (m) {
        code = 206;
        if (m[1] === '' && m[2]) {
          // suffix range needs the total → wait for full download
          const f = await getAudioPath(videoId);
          const size = statSync(f).size;
          start = Math.max(0, size - Number(m[2])); end = size - 1;
        } else {
          start = Number(m[1] || 0);
          if (m[2]) end = Number(m[2]);
        }
      }
      // total filesize: Safari/iOS rejects Content-Range with '*' total ("operation not supported"),
      // so we always answer with the exact size from yt-dlp metadata probe (cached per video)
      const complete = !dlInflight.has(videoId) && sizeNow() > 0;
      if (!complete) {
        getAudioPath(videoId).catch(e => console.error('[dl]', videoId, e.message));
        if (!sizeCache.has(videoId)) {
          try {
            // innertube getInfo is already warm — much faster than a second yt-dlp extraction
            const info = await yt.music.getInfo(videoId);
            let fmt = null;
            try { fmt = info.chooseFormat({ quality: 'best', type: 'audio', format: 'mp4' }); } catch {}
            if (!fmt) { try { fmt = info.chooseFormat({ quality: 'best', type: 'audio', format: 'webm' }); } catch {} }
            const size2 = fmt?.filesize ?? fmt?.filesize_approx;
            if (size2) sizeCache.set(videoId, size2);
          } catch (e) { console.error('[meta]', videoId, e.message); }
        }
      }
      // wait until the requested start offset exists on disk (usually ~1-2s: yt-dlp extraction)
      const t0 = Date.now();
      while (sizeNow() <= start && dlInflight.has(videoId) && Date.now() - t0 < 30000) await sleep(200);
      const size = sizeNow();
      if (size <= start) return json(res, 502, { error: 'download failed or too slow' });
      const pump = async (from, limit) => {
        // stream from the growing cache file; wait for growth when we catch up with the downloader
        let pos = from;
        let aborted = false;
        res.on('close', () => { aborted = true; });
        while (!aborted && pos <= limit) {
          const s = sizeNow();
          const chunkEnd = Math.min(limit, s - 1);
          if (chunkEnd < pos) {
            if (!dlInflight.has(videoId)) break; // download finished; nothing more will grow
            await sleep(200);
            continue;
          }
          await new Promise((ok, bad) => {
            const rs = createReadStream(file, { start: pos, end: chunkEnd });
            rs.on('error', bad);
            rs.on('end', ok);
            rs.pipe(res, { end: false });
          });
          pos = chunkEnd + 1;
        }
        res.end();
      };
      if (code === 200) {
        const tot = complete ? size : (sizeCache.get(videoId) ?? null);
        if (tot == null) {
          // no total known → fall back to full download then serve
          const f = await getAudioPath(videoId);
          const size2 = statSync(f).size;
          res.writeHead(200, { 'content-type': 'audio/mp4', 'content-length': String(size2), 'accept-ranges': 'bytes', 'cache-control': 'no-cache' });
          createReadStream(f).pipe(res);
          return;
        }
        res.writeHead(200, { 'content-type': 'audio/mp4', 'content-length': String(tot), 'accept-ranges': 'bytes', 'cache-control': 'no-cache' });
        await pump(0, tot - 1);
      } else {
        let total = complete ? size : sizeCache.get(videoId);
        if (total == null) {
          // probe failed → wait for the whole file, then serve normally
          const f = await getAudioPath(videoId);
          total = statSync(f).size;
        }
        let realEnd = end === null ? total - 1 : Math.min(end, total - 1);
        realEnd = Math.max(realEnd, start);
        if (start >= total) return json(res, 416, { error: 'range not satisfiable' });
        res.writeHead(206, {
          'content-type': 'audio/mp4',
          'content-length': String(realEnd - start + 1),
          'content-range': `bytes ${start}-${realEnd}/${total}`,
          'accept-ranges': 'bytes',
          'cache-control': 'no-cache',
        });
        if (realEnd < sizeNow()) createReadStream(file, { start, end: realEnd }).pipe(res);
        else await pump(start, realEnd); // wait for the downloader to fill our window
      }
    } catch (e) {
      console.error('[stream]', videoId, e.message);
      if (res.headersSent) { try { res.destroy(); } catch {} }
      else return json(res, 502, { error: `stream failed: ${e.message}` });
    }
    return;
  }

  if (pathname.startsWith('/api/')) {
    return json(res, 404, { error: `unknown api: ${pathname}` });
  }

  // static
  let rel = pathname === '/' ? 'index.html' : pathname.slice(1);
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) return json(res, 403, { error: 'forbidden' });
  try {
    const data = await readFile(file);
    const noCache = /\.(html|js|css)$/.test(file) ? { 'Cache-Control': 'no-cache' } : {};
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', ...noCache });
    res.end(data);
  } catch {
    json(res, 404, { error: 'not found' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[yt-music-clone] listening on http://${HOST}:${PORT}`);
});
