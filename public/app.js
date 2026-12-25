// YM Music app v0.3: home + search + queue player + karaoke lyrics (player-screen only)
window.addEventListener('error', e => {
  try {
    fetch('/api/err', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ msg: e.message, file: e.filename, line: e.lineno, col: e.colno }) }).catch(() => {});
  } catch {}
});
window.addEventListener('unhandledrejection', e => {
  try {
    fetch('/api/err', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ msg: 'unhandledrejection: ' + (e.reason && e.reason.message || String(e.reason)) }) }).catch(() => {});
  } catch {}
});

const $ = s => document.querySelector(s);
const resultsEl = $('#results');
const homeEl = $('#home');
const searchEl = $('#search');
const audio = $('#audio');
const btnPlay = $('#btn-play');
const progress = $('#progress');
const progressFill = $('#progress-fill');
const timeEl = $('#time');

// --- player screen ---
const ps = $('#player-screen');
const psArt = $('#ps-art');
const psLyrics = $('#ps-lyrics');
const psTitle = $('#ps-title');
const psAuthor = $('#ps-author');
const psCur = $('#ps-cur');
const psDur = $('#ps-dur');
const psBar = $('#ps-bar');
const psBarFill = $('#ps-bar-fill');
const psPlay = $('#ps-play');
const btnRepeat = $('#btn-repeat');

// --- queue / transport state ---
let queue = [];
let qIndex = -1;
let shuffle = false;
let repeat = 0; // 0 off, 1 all, 2 one
let currentTrack = null;
let fallbackSet = new Set();   // 目前這首歌已試過失敗的 videoId
let fallbackOrigin = null;     // 備援追蹤用：原始歌名
let fallbackAlts = null;       // 備援候選清單（同首歌的其他上傳）
let lyricsRequestedFor = null;
let lyricsData = null;      // {synced, plain} for current track
let lines = [];
let synced = false;
let activeIdx = -1;

const fmtTime = s => {
  if (!isFinite(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60), sec = Math.floor(s % 60).toString().padStart(2, '0');
  return `${m}:${sec}`;
};

function markActive(videoId) {
  document.querySelectorAll('.track.active, .card.active').forEach(el => el.classList.remove('active'));
  document.querySelectorAll(`[data-vid="${videoId}"]`).forEach(el => el.classList.add('active'));
}

// --- lyrics: rendered ONLY inside the player screen, auto-scroll follows the song ---
function renderInto(el, arr, plain) {
  el.innerHTML = '';
  lines = [];
  activeIdx = -1;
  el.classList.remove('hint');
  // 同名歌多版本（原版/合唱版/粵語版…）→ 版本切換列
  if (lyricsData?.variants?.length > 1) {
    const chips = document.createElement('div');
    chips.className = 'lyr-chips';
    lyricsData.variants.forEach(v => {
      const b = document.createElement('button');
      b.className = 'lyr-chip' + (v.index === lyricsData.index ? ' on' : '');
      b.textContent = v.label;
      b.addEventListener('click', () => loadLyricsIndex(v.index));
      chips.appendChild(b);
    });
    el.appendChild(chips);
  }
  const wrap = document.createElement('div');
  el.appendChild(wrap);
  if (arr && arr.length) {
    synced = true;
    arr.forEach((l, i) => {
      const d = document.createElement('div');
      d.className = 'ly-line';
      d.textContent = l.text || '♪';
      d.addEventListener('click', () => { audio.currentTime = l.t; });
      wrap.appendChild(d);
      lines.push({ t: l.t, el: d });
    });
  } else {
    synced = false;
    for (const ln of String(plain || '').split(/\r?\n/)) {
      const d = document.createElement('div');
      d.className = 'ly-line';
      d.textContent = ln || ' ';
      wrap.appendChild(d);
    }
  }
  el.scrollTop = 0;
}

function showLyrics() {
  if (!lyricsData) {
    psLyrics.classList.remove('hidden');
    psLyrics.classList.add('hint');
    psLyrics.textContent = '🎤 歌詞搜尋中…';
    return;
  }
  renderInto(psLyrics, lyricsData.synced, lyricsData.plain);
}

// 版本切換：同一首歌的多個官方版本（合唱版/粵語版…）
async function loadLyricsIndex(i) {
  if (!lyricsData?._q) return;
  const { title, artist, dur } = lyricsData._q;
  lyricsData.index = i;
  psLyrics.classList.add('hint');
  psLyrics.textContent = '🎤 載入歌詞版本…';
  try {
    const r = await fetch(`/api/lyrics?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist || '')}&duration=${dur ?? ''}&index=${i}&videoId=${encodeURIComponent(currentTrack?.videoId || '')}&remember=1`);
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    if (lyricsRequestedFor !== currentTrack?.videoId) return;
    lyricsData.synced = d.synced;
    lyricsData.plain = d.plain;
    lyricsData.variants = d.variants || lyricsData.variants;
    showLyrics();
  } catch (e) { toast('載入失敗：' + e.message); }
}

async function loadLyrics(t) {
  lyricsData = null;
  lyricsRequestedFor = t.videoId;
  showLyrics();
  // duration: 用歌曲資料，沒有就等 <audio> 的 metadata（快取引擎會先送出檔頭，幾秒內拿得到）
  const toSec = d => {
    if (d == null || d === '') return null;
    if (isFinite(d)) return Math.round(d);
    const p = String(d).split(':').map(Number);
    if (p.some(Number.isNaN)) return null;
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : null;
  };
  let durSec = toSec(t.duration);
  if (!durSec) {
    for (let i = 0; i < 25 && lyricsRequestedFor === t.videoId; i++) {
      if (isFinite(audio.duration) && audio.duration > 0) { durSec = Math.round(audio.duration); break; }
      await new Promise(r => setTimeout(r, 200));
    }
    if (lyricsRequestedFor !== t.videoId) return;
  }
  // 歌手缺失或標題髒（如「甲乙丙丁Strangers」＋羅馬拚音歌手）→ 先跟 YouTube Music 拿真實 title/author/duration
  let qTitle = t.title || '', qArtist = t.author || '';
  if (!qArtist || !durSec) {
    try {
      const r = await fetch(`/api/trackinfo?videoId=${encodeURIComponent(t.videoId)}`);
      if (r.ok) {
        const info = await r.json();
        if (info.title) qTitle = info.title;
        if (info.author) qArtist = info.author;
        if (info.duration) durSec = info.duration;
      }
    } catch {}
  }
  try {
    const r = await fetch(`/api/lyrics?title=${encodeURIComponent(qTitle)}&artist=${encodeURIComponent(qArtist || '')}&duration=${durSec ?? ''}&videoId=${encodeURIComponent(t.videoId || '')}`);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    if (lyricsRequestedFor !== t.videoId) return; // track changed meanwhile
    lyricsData = { synced: data.synced, plain: data.plain, variants: data.variants || [], index: data.index ?? 0, _q: { title: qTitle, artist: qArtist || '', dur: durSec ?? '' } };
    showLyrics();
  } catch (e) {
    if (lyricsRequestedFor !== t.videoId) return;
    psLyrics.classList.add('hint');
    psLyrics.textContent = `歌詞載入失敗：${e.message}`;
  }
}

function syncLyrics() {
  if (!synced || !lines.length) return;
  // +0.35s lead: highlight lands right ON the vocal instead of lagging behind it
  const c = audio.currentTime + 0.35;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].t <= c) idx = i; else break;
  }
  if (idx === activeIdx) return;
  activeIdx = idx;
  lines.forEach((l, i) => l.el.classList.toggle('active', i === idx));
  if (idx >= 0) {
    const el = lines[idx].el;
    const pane = psLyrics;
    // keep the active line centered so the text always follows the song
    const top = el.offsetTop - pane.clientHeight / 2 + el.offsetHeight / 2;
    pane.scrollTo({ top, behavior: 'smooth' });
  }
}
// timeupdate only fires ~4x/s — drive lyric sync with rAF for frame-accurate line changes
(function lyricLoop() {
  if (synced && !audio.paused) syncLyrics();
  requestAnimationFrame(lyricLoop);
})();

// --- playback core ---
function startTrack(t) {
  currentTrack = t;
  $('#np-title').textContent = t.title || '（無標題）';
  $('#np-author').textContent = t.author || '';
  psTitle.textContent = t.title || '（無標題）';
  psAuthor.textContent = t.author || '';
  psArt.src = t.thumb || '';
  btnPlay.classList.add('playing');
  psPlay.classList.add('playing');
  markActive(t.videoId);
  audio.src = `/api/stream?videoId=${encodeURIComponent(t.videoId)}`;
  loadLyrics(t);
  updateFavUI();
  // Media Session metadata（鎖定畫面/控制中心顯示歌曲資訊）
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.title || '',
        artist: t.author || '',
        artwork: t.thumb ? [{ src: t.thumb, sizes: '256x256', type: 'image/jpeg' }] : []
      });
    } catch {}
  }
  // 背景預載下一首（伺服器先把音檔抓進快取 → 切歌秒播）
  const nxt = queue.length > 1 ? queue[(qIndex + 1) % queue.length] : null;
  if (nxt && nxt.videoId && nxt.videoId !== t.videoId) {
    fetch('/api/prefetch?videoId=' + encodeURIComponent(nxt.videoId)).catch(() => {});
    preloadNext(nxt);
  }
  if (casting) castLoad(t); // user switched track while casting → push it to the TV/speaker
  fetch('/api/plays', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(t) }).catch(() => {});
  audio.play().catch(() => {});
}

// --- 隱藏音訊預載器：下一首先緩衝，A 播完切 B 秒開 ---
let preAudio = null, preloadedId = null;
function preloadNext(nxt) {
  if (preloadedId === nxt.videoId) return;
  if (!preAudio) { preAudio = new Audio(); preAudio.preload = 'auto'; preAudio.volume = 0; }
  preAudio.src = `/api/stream?videoId=${encodeURIComponent(nxt.videoId)}`;
  preloadedId = nxt.videoId;
}

function playTrack(t, list, isFallback) {
  // 自動換來源：同一首歌的手動點擊會重置備援清單；備援切換不重置
  if (!isFallback && (!fallbackOrigin || fallbackOrigin !== (t.title || ''))) {
    fallbackSet = new Set();
    fallbackOrigin = t.title || null;
    fallbackAlts = null;
  }
  if (Array.isArray(list) && list.length) {
    queue = list.slice();
    qIndex = queue.findIndex(x => x.videoId === t.videoId);
    if (qIndex < 0) { queue.unshift(t); qIndex = 0; }
  } else if (!queue.length || !queue.find(x => x.videoId === t.videoId)) {
    queue = [t];
    qIndex = 0;
  }
  startTrack(t);
  openPlayer(); // 點歌直接進入播放詳細頁（比較直覺）
}

function playIndex(i) {
  if (!queue.length) return;
  qIndex = ((i % queue.length) + queue.length) % queue.length;
  startTrack(queue[qIndex]);
}

function nextTrack(user) {
  if (!queue.length) return;
  if (shuffle && queue.length > 1) {
    let n;
    do { n = Math.floor(Math.random() * queue.length); } while (n === qIndex);
    playIndex(n);
  } else if (qIndex + 1 < queue.length) {
    playIndex(qIndex + 1);
  } else if (repeat === 1 || user) {
    playIndex(0);
  } else {
    audio.pause();
  }
}

function prevTrack() {
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  if (qIndex - 1 >= 0) playIndex(qIndex - 1);
  else if (repeat === 1) playIndex(queue.length - 1);
  else audio.currentTime = 0;
}

function setPlayingUI(playing) {
  btnPlay.classList.toggle('playing', playing);
  psPlay.classList.toggle('playing', playing);
}
btnPlay.addEventListener('click', () => {
  if (!currentTrack) return;
  if (audio.paused) audio.play(); else audio.pause();
});
psPlay.addEventListener('click', () => {
  if (!currentTrack) return;
  if (audio.paused) audio.play(); else audio.pause();
});

audio.addEventListener('play', () => setPlayingUI(true));
audio.addEventListener('pause', () => setPlayingUI(false));

// --- Media Session action handlers（鎖定畫面/控制中心按鍵，背景播放用） ---
if ('mediaSession' in navigator) {
  try {
    navigator.mediaSession.setActionHandler('play', () => audio.play().catch(() => {}));
    navigator.mediaSession.setActionHandler('pause', () => audio.pause());
    navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
    navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack(true));
    navigator.mediaSession.setActionHandler('seekto', d => { if (d && d.seekTime != null) audio.currentTime = d.seekTime; });
  } catch {}
}
audio.addEventListener('ended', () => {
  if (repeat === 2) { audio.currentTime = 0; audio.play(); }
  else nextTrack(false);
});
audio.addEventListener('error', async () => {
  setPlayingUI(false);
  if (!currentTrack) { $('#np-title').textContent = '⚠️ 音訊載入失敗'; return; }
  // 自動換來源：同一首歌逐個嘗試其他上傳版本（YouTube 新防護鎖死官方 MV 時的救兵）
  fallbackSet.add(currentTrack.videoId);
  try {
    if (!fallbackAlts) {
      const q = `${currentTrack.author || ''} ${currentTrack.title || ''}`.trim();
      const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      const d = await r.json();
      fallbackAlts = (d.items || []).filter(x => x.videoId && x.videoId !== currentTrack.videoId);
    } else {
      fallbackAlts = fallbackAlts.filter(x => !fallbackSet.has(x.videoId));
    }
    const alt = fallbackAlts.find(x => !fallbackSet.has(x.videoId));
    if (alt) {
      fallbackSet.add(alt.videoId);
      toast('⚠️ 此來源無法播放 — 自動切換其他版本');
      playTrack(alt, null, true);
      return;
    }
  } catch {}
  $('#np-title').textContent = '⚠️ 音訊載入失敗，換一首吧';
});

function updateProgressUI() {
  const d = audio.duration, c = audio.currentTime;
  timeEl.textContent = `${fmtTime(c)} / ${fmtTime(d)}`;
  psCur.textContent = fmtTime(c);
  psDur.textContent = fmtTime(d);
  const pct = d ? `${(c / d) * 100}%` : '0%';
  progressFill.style.width = pct;
  psBarFill.style.width = pct;
  syncLyrics();
}
audio.addEventListener('timeupdate', updateProgressUI);
audio.addEventListener('durationchange', updateProgressUI);

function bindSlider(barEl, fillEl, timeEl2) {
  let dragging = false;
  const pct = e => {
    const r = barEl.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };
  barEl.addEventListener('pointerdown', e => {
    if (!currentTrack || !isFinite(audio.duration)) return;
    dragging = true;
    try { barEl.setPointerCapture(e.pointerId); } catch {}
    fillEl.style.width = (pct(e) * 100) + '%';
    barEl.classList.add('dragging');
  });
  barEl.addEventListener('pointermove', e => {
    if (!dragging) return;
    const p = pct(e);
    fillEl.style.width = (p * 100) + '%';
    if (timeEl2) timeEl2.textContent = fmtTime(p * audio.duration);
  });
  const end = e => {
    if (!dragging) return;
    dragging = false;
    barEl.classList.remove('dragging');
    if (isFinite(audio.duration)) audio.currentTime = pct(e) * audio.duration;
  };
  barEl.addEventListener('pointerup', end);
  barEl.addEventListener('pointercancel', () => { dragging = false; barEl.classList.remove('dragging'); });
}
bindSlider(progress, progressFill, timeEl);
bindSlider(psBar, psBarFill, psCur);

// --- player screen open/close ---
function openPlayer() {
  if (!currentTrack) return;
  ps.classList.add('open');
  document.body.classList.add('ps-open');
}
function closePlayer() {
  ps.classList.remove('open');
  document.body.classList.remove('ps-open');
}
$('#np').addEventListener('click', () => openPlayer());
$('#ps-close').addEventListener('click', closePlayer);

// --- transport buttons ---
$('#btn-next').addEventListener('click', () => nextTrack(true));
$('#btn-prev').addEventListener('click', prevTrack);
$('#btn-shuffle').addEventListener('click', () => {
  shuffle = !shuffle;
  $('#btn-shuffle').classList.toggle('on', shuffle);
});
$('#btn-repeat').addEventListener('click', () => {
  repeat = (repeat + 1) % 3;
  btnRepeat.classList.toggle('on', repeat > 0);
  btnRepeat.querySelector('.ic-repeat').classList.toggle('hidden', repeat === 2);
  btnRepeat.querySelector('.ic-repeat-one').classList.toggle('hidden', repeat !== 2);
});

// --- home (dynamic recommendations) ---
async function loadHome(fresh, mode) {
  resultsEl.style.display = 'none';
  homeEl.style.display = '';
  try {
    const r = await fetch('/api/home' + (fresh ? '?fresh=1' : '') + (mode === 'hot' ? '&mode=hot' : ''));
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    homeEl.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'hint';
    head.style.padding = '4px 0 16px';
    head.textContent = mode === 'hot'
      ? '📈 熱門推薦 — 全球正在聽的排行榜（不摻個人化）'
      : '🏠 首頁 — 為你個人化：常聽、節慶、隨機主題，每次進來都不同';
    homeEl.appendChild(head);
    for (const sec of d.sections || []) {
      const row = document.createElement('div');
      row.className = 'section';
      const h = document.createElement('h2');
      h.className = 'sec-title';
      h.textContent = sec.title;
      row.appendChild(h);
      const sc = document.createElement('div');
      sc.className = 'row';
      for (const t of sec.items) sc.appendChild(cardEl(t, sec.items));
      row.appendChild(sc);
      homeEl.appendChild(row);
    }
    if (!homeEl.children.length) homeEl.innerHTML = '<div class="hint">推薦載入失敗，先搜尋吧 🔍</div>';
  } catch (e) {
    homeEl.innerHTML = `<div class="hint">推薦載入失敗：${e.message}</div>`;
  }
}

function cardEl(t, list) {
  const c = document.createElement('div');
  c.className = 'card';
  c.dataset.vid = t.videoId;
  c.innerHTML = `
    <img class="card-thumb" loading="lazy" src="${esc(t.thumb)}" alt="">
    <div class="card-title">${esc(t.title)}</div>
    <div class="card-author">${esc(t.author)}</div>`;
  c.addEventListener('click', () => playTrack(t, list || [t]));
  return c;
}

// --- search ---
async function doSearch(q) {
  if (!q) return;
  resultsEl.style.display = '';
  homeEl.style.display = 'none';
  document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
  resultsEl.innerHTML = '<div class="hint">搜尋中…</div>';
  try {
    const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    const data = await r.json();
    if (!r.ok || data.error) throw new Error(data.error || `HTTP ${r.status}`);
    const items = data.items || [];
    if (!items.length) { resultsEl.innerHTML = '<div class="hint">查無結果，換個關鍵字試試。</div>'; return; }
    resultsEl.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'tracks';
    items.forEach(t => {
      const row = document.createElement('div');
      row.className = 'track';
      row.dataset.vid = t.videoId;
      row.innerHTML = `
        <img class="thumb" loading="lazy" src="${esc(t.thumb)}" alt="">
        <div class="meta"><div class="t-title">${esc(t.title)}</div><div class="t-author">${esc(t.author)}</div></div>
        <div class="t-dur">${esc(t.duration)}</div>`;
      row.addEventListener('click', () => playTrack(t, items));
      grid.appendChild(row);
    });
    resultsEl.appendChild(grid);
  } catch (e) {
    resultsEl.innerHTML = `<div class="hint">搜尋失敗：${e.message}</div>`;
  }
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

searchEl.addEventListener('keydown', e => {
  if (e.key === 'Enter') doSearch(searchEl.value.trim());
});

document.querySelectorAll('.nav-item').forEach(el => {
  el.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach(x => x.classList.remove('active'));
    el.classList.add('active');
    closeDrawer();
    if (el.textContent.includes('首頁')) loadHome(true); // every visit re-shuffles recommendations
    else if (el.textContent.includes('熱門')) loadHome(true, 'hot');
    else if (el.textContent.includes('收藏')) showFavs();
  });
});

// --- mobile drawer (☰ 漢堡選單) ---
const sidebarEl = $('#sidebar');
const backdropEl = $('#menu-backdrop');
$('#btn-menu').addEventListener('click', () => {
  sidebarEl.classList.toggle('open');
  backdropEl.classList.toggle('hidden', !sidebarEl.classList.contains('open'));
});
function closeDrawer() {
  sidebarEl.classList.remove('open');
  backdropEl.classList.add('hidden');
}
backdropEl.addEventListener('click', closeDrawer);

// --- favorites (收藏歌曲) — 存 server，跨裝置同步 ---
let favsCache = null;
async function fetchFavs() {
  try { favsCache = (await fetch("/api/favs").then(r => r.json())).favs || []; } catch { favsCache = favsCache || []; }
  return favsCache;
}
const isFav = t => (favsCache || []).some(x => x.videoId === t.videoId);
async function toggleFav(t) {
  const exists = isFav(t);
  try {
    const r = await fetch("/api/favs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: exists ? "remove" : "add", videoId: t.videoId, track: t }) });
    const d = await r.json();
    favsCache = d.favs || [];
  } catch (e) { toast("收藏同步失敗：" + e.message); }
  updateFavUI();
}

// 一次性遷移：瀏覽器裡的舊收藏搬到 server
(async () => {
  try {
    const server = await fetchFavs();
    let local = [];
    try { local = JSON.parse(localStorage.getItem("ym-favs")) || []; } catch {}
    if (local.length) {
      const merged = server.slice();
      for (const t of local) if (!merged.some(x => x.videoId === t.videoId)) merged.push(t);
      await fetch("/api/favs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "set", favs: merged }) });
      localStorage.removeItem("ym-favs");
      favsCache = merged;
      updateFavUI();
    }
  } catch {}
})();

function updateFavUI() {
  const on = currentTrack && isFav(currentTrack);
  const b = $('#btn-fav');
  b.classList.toggle('on', on);
  if (on) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
}
$('#btn-fav').addEventListener('click', () => {
  if (!currentTrack) return;
  toggleFav(currentTrack);
});

async function showFavs() {
  resultsEl.style.display = '';
  homeEl.style.display = 'none';
  const favs = await fetchFavs();
  resultsEl.innerHTML = `<h1 style="font-size:20px;margin-bottom:14px">💚 收藏歌單（${favs.length}）</h1>`;
  if (!favs.length) {
    resultsEl.innerHTML += '<div class="hint">還沒有收藏 — 播放詳細頁右側的愛心點一下就收藏 💛</div>';
    return;
  }
  const grid = document.createElement('div');
  grid.className = 'tracks';
  favs.forEach(t => {
    const row = document.createElement('div');
    row.className = 'track';
    row.dataset.vid = t.videoId;
    row.innerHTML = `
      <img class="thumb" loading="lazy" src="${esc(t.thumb)}" alt="">
      <div class="meta"><div class="t-title">${esc(t.title)}</div><div class="t-author">${esc(t.author)}</div></div>
      <button class="fav-remove" title="移除收藏">✕</button>`;
    row.addEventListener('click', () => playTrack(t, favs));
    row.querySelector('.fav-remove').addEventListener('click', async e => {
      e.stopPropagation();
      try {
        const r = await fetch("/api/favs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "remove", videoId: t.videoId }) });
        const d = await r.json();
        favsCache = d.favs || [];
      } catch {}
      showFavs();
      updateFavUI();
    });
    grid.appendChild(row);
  });
  resultsEl.appendChild(grid);
}

// --- audio output: 🔊 button pops the system/Chrome device sheet directly ---
function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

$('#btn-output').addEventListener('click', async () => {
  // 1) Remote Playback API — iOS Chrome polyfills it natively and pops its own device sheet
  if (audio.remote?.prompt) {
    try { await audio.remote.prompt(); return; }
    catch (e) {
      // NotSupportedError（此時 Chrome 認為沒裝置）→ 先試 Cast SDK 的選擇器，別直接放棄
      if (window.cast?.framework) {
        try { cast.framework.CastContext.getInstance().requestSession(); return; } catch {}
      }
      toast(e.name === 'NotSupportedError'
        ? '目前找不到可投放的裝置 — 請確認聲霸已開機且與手機在同一個 WiFi；或用 Chrome 底部選單（⋯）的「投放」、控制中心 AirPlay。'
        : '遠端播放啟動失敗：' + (e.name || '') + ' ' + e.message);
      return;
    }
  }
  // 2) Cast Web SDK（framework 已載入就用）
  if (window.cast?.framework) {
    cast.framework.CastContext.getInstance().requestSession();
    return;
  }
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) toast('此 iOS 瀏覽器沒有提供播放裝置 API — 請用 iPhone 版 Chrome 開本頁，或用控制中心 → AirPlay。');
  else if (!window.__castDone) toast('投放元件載入中 — 請再按一次。');
  else toast('投放元件載入失敗 — 請改用 Chrome 選單（⋯）裡的「投放」。');
});

// --- Google Cast: real audio casting via Cast Web SDK (Default Media Receiver) ---
let casting = false;
let castInited = false;
function initCast() {
  if (castInited || !window.cast?.framework) return;
  castInited = true;
  const ctx = cast.framework.CastContext.getInstance();
  ctx.setOptions({
    receiverApplicationId: 'CC1AD845', // Default Media Receiver (streams any audio URL)
    autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
    language: 'zh-TW',
  });
  ctx.addEventListener(cast.framework.CastContextEventType.SESSION_STATE_CHANGED, e => {
    casting = e.sessionState === cast.framework.SessionState.SESSION_STARTED
      || e.sessionState === cast.framework.SessionState.SESSION_RESUMED;
    if (casting && currentTrack) castLoad(currentTrack);
    if (e.sessionState === cast.framework.SessionState.SESSION_ENDED) {
      if (currentTrack && !casting) audio.play().catch(() => {});
    }
  });
}
// wait for the cast framework to finish loading (index.html sets __castReady/__castDone)
(function waitCast() {
  if (window.cast?.framework) { initCast(); return; }
  if (window.__castDone) return; // SDK failed to load
  setTimeout(waitCast, 300);
})();
async function castLoad(t) {
  try {
    const s = cast.framework.CastContext.getInstance().getCurrentSession();
    if (!s) return;
    audio.pause();
    const url = new URL(`/api/stream?videoId=${encodeURIComponent(t.videoId)}`, location.href).href;
    const media = new chrome.cast.media.MediaInfo(url, 'audio/mp4');
    media.metadata = new chrome.cast.media.MusicTrackMediaMetadata();
    media.metadata.title = t.title || '';
    media.metadata.artist = t.author || '';
    if (t.thumb) { try { media.metadata.images = [new chrome.cast.Image(t.thumb)]; } catch {} }
    await s.loadMedia(new chrome.cast.media.LoadRequest(media));
  } catch (e) { console.error('[cast]', e.message); }
}
loadHome(true);
