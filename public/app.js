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
  if (arr && arr.length) {
    synced = true;
    arr.forEach((l, i) => {
      const d = document.createElement('div');
      d.className = 'ly-line';
      d.textContent = l.text || '♪';
      d.addEventListener('click', () => { audio.currentTime = l.t; });
      el.appendChild(d);
      lines.push({ t: l.t, el: d });
    });
  } else {
    synced = false;
    for (const ln of String(plain || '').split(/\r?\n/)) {
      const d = document.createElement('div');
      d.className = 'ly-line';
      d.textContent = ln || ' ';
      el.appendChild(d);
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

async function loadLyrics(t) {
  lyricsData = null;
  lyricsRequestedFor = t.videoId;
  showLyrics();
  try {
    const r = await fetch(`/api/lyrics?title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.author)}`);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    if (lyricsRequestedFor !== t.videoId) return; // track changed meanwhile
    lyricsData = { synced: data.synced, plain: data.plain };
    showLyrics();
  } catch (e) {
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
  if (casting) castLoad(t); // user switched track while casting → push it to the TV/speaker
  fetch('/api/plays', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(t) }).catch(() => {});
  audio.play().catch(() => {});
}

function playTrack(t, list) {
  if (Array.isArray(list) && list.length) {
    queue = list.slice();
    qIndex = queue.findIndex(x => x.videoId === t.videoId);
    if (qIndex < 0) { queue.unshift(t); qIndex = 0; }
  } else if (!queue.length || !queue.find(x => x.videoId === t.videoId)) {
    queue = [t];
    qIndex = 0;
  }
  startTrack(t);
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
audio.addEventListener('ended', () => {
  if (repeat === 2) { audio.currentTime = 0; audio.play(); }
  else nextTrack(false);
});
audio.addEventListener('error', () => {
  $('#np-title').textContent = '⚠️ 音訊載入失敗，換一首吧';
  setPlayingUI(false);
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

function seekTo(e, barEl) {
  if (!currentTrack || !isFinite(audio.duration)) return;
  const rect = barEl.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
  audio.currentTime = ratio * audio.duration;
}
progress.addEventListener('click', e => seekTo(e, progress));
psBar.addEventListener('click', e => seekTo(e, psBar));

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

// --- favorites (收藏歌曲) ---
const FAV_KEY = 'ym-favs';
const loadFavs = () => { try { return JSON.parse(localStorage.getItem(FAV_KEY)) || []; } catch { return []; } };
const saveFavs = list => localStorage.setItem(FAV_KEY, JSON.stringify(list));
const isFav = t => loadFavs().some(x => x.videoId === t.videoId);
function toggleFav(t) {
  const list = loadFavs();
  const i = list.findIndex(x => x.videoId === t.videoId);
  if (i >= 0) list.splice(i, 1); else list.unshift({ ...t, favAt: Date.now() });
  saveFavs(list);
  updateFavUI();
  return i < 0;
}
function updateFavUI() {
  const on = currentTrack && isFav(currentTrack);
  const b = $('#btn-fav');
  b.classList.toggle('on', on);
  if (on) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
}
$('#btn-fav').addEventListener('click', () => {
  if (!currentTrack) return;
  const added = toggleFav(currentTrack);
  outNote.textContent = ''; // silence panel note if open
});

function showFavs() {
  resultsEl.style.display = '';
  homeEl.style.display = 'none';
  const favs = loadFavs();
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
    row.querySelector('.fav-remove').addEventListener('click', e => {
      e.stopPropagation();
      saveFavs(loadFavs().filter(x => x.videoId !== t.videoId));
      showFavs();
      updateFavUI();
    });
    grid.appendChild(row);
  });
  resultsEl.appendChild(grid);
}

// --- audio output devices (speaker/BT via setSinkId; Google Cast via Remote Playback) ---
const outPanel = $('#out-panel');
const outList = $('#out-list');
const outNote = $('#out-note');
const btnCast = $('#btn-cast');
let sinkId = localStorage.getItem('ym-sink') || '';

const sinkSupported = typeof audio.setSinkId === 'function';
const castSupported = 'remote' in HTMLMediaElement.prototype;

$('#btn-output').addEventListener('click', e => {
  e.stopPropagation();
  outPanel.classList.toggle('hidden');
  if (!outPanel.classList.contains('hidden')) refreshOutputs();
});
// click anywhere else closes the panel
document.addEventListener('click', e => {
  if (outPanel.classList.contains('hidden')) return;
  if (outPanel.contains(e.target) || e.target.closest('#btn-output')) return;
  outPanel.classList.add('hidden');
});

async function refreshOutputs() {
  outList.innerHTML = '';
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!sinkSupported) {
    outNote.textContent = isIOS
      ? 'iPhone（Safari）不支援網頁內切換/Chromecast — 想投音響/電視請開「控制中心 → AirPlay」，或改用 iPhone 的 Chrome App 開本頁（可真正投放 Chromecast）。'
      : '此瀏覽器不支援網頁切換輸出裝置 — 藍芽/喇叭請用系統的控制中心切換。';
    // relabel the cast row so it doesn't look broken
    btnCast.querySelector('span').textContent = isIOS ? '此裝置不支援 Chromecast' : '投放需使用 Chrome 瀏覽器';
    btnCast.disabled = true;
    btnCast.style.opacity = '.45';
    return;
  }
  outNote.textContent = '';
  btnCast.disabled = false;
  btnCast.style.opacity = '';
  btnCast.querySelector('span').textContent = '投放到 Google Cast 裝置';
  btnCast.style.display = castSupported ? '' : 'none';
  if (!castSupported) outNote.textContent = '此瀏覽器不支援網頁內 Cast — 請用 Chrome 選單（⋯）裡的「投放」投到 Chromecast。';
  // NOTE: do NOT getUserMedia({audio:true}) here — activating the mic flips Android into
  // call-mode routing (earpiece). Plain <audio> stays on the bottom loudspeaker by default.
  const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput');
  // only real, named devices (no blank placeholders; hide duplicates of the default sink)
  const others = devs.filter(d =>
    d.deviceId !== 'default' && d.deviceId !== 'communications' && d.label && d.label.trim() !== '');
  const items = [{ deviceId: '', label: '本機喇叭' },
    ...others.map(d => ({ deviceId: d.deviceId, label: d.label }))];
  for (const d of items) {
    const b = document.createElement('button');
    b.className = 'op-item' + (d.deviceId === sinkId ? ' on' : '');
    b.textContent = d.label || '未知裝置';
    b.addEventListener('click', async () => {
      try {
        await audio.setSinkId(d.deviceId);
        sinkId = d.deviceId;
        localStorage.setItem('ym-sink', sinkId);
        refreshOutputs();
      } catch (e) { outNote.textContent = '切換失敗：' + e.message; }
    });
    outList.appendChild(b);
  }
}
if (navigator.mediaDevices?.addEventListener) {
  navigator.mediaDevices.addEventListener('devicechange', () => {
    if (!outPanel.classList.contains('hidden')) refreshOutputs();
  });
}
btnCast.addEventListener('click', async () => {
  // 1) Remote Playback API — iOS Chrome polyfills this natively and pops its own device sheet
  //    (works with or without a loaded track; do NOT gate on currentTrack)
  if (audio.remote?.prompt) {
    try { await audio.remote.prompt(); outNote.textContent = ''; return; }
    catch (e) { outNote.textContent = '遠端播放啟動失敗：' + (e.name || '') + ' ' + e.message; return; }
  }
  // 2) Cast Web SDK fallback (desktop Chrome)
  if (window.__castReady && window.cast?.framework) {
    cast.framework.CastContext.getInstance().requestSession();
    outNote.textContent = '';
    return;
  }
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) {
    outNote.textContent = '此 iOS 瀏覽器沒有提供播放裝置 API — 請用 iPhone 版 Chrome 開本頁，或用控制中心 → AirPlay。';
  } else if (!window.__castDone) {
    outNote.textContent = '投放元件載入中 — 請再按一次。';
  } else {
    outNote.textContent = '投放元件載入失敗 — 請改用 Chrome 選單（⋯）裡的「投放」。';
  }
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
  if (window.__castReady && window.cast?.framework) { initCast(); return; }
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
if (sinkId && sinkSupported) audio.setSinkId(sinkId).catch(() => {});

loadHome(true);
