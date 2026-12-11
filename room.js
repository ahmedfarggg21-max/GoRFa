const $ = s => document.querySelector(s);
const code = location.pathname.split('/').pop().toUpperCase();
const sock = io();
const stage = $('#stage'), vid = $('#vid');
let kind = '', loaded = '', yt = null, ytReady = false, hls = null, state = { url: '', playing: false, time: 0 };

$('#gcode').textContent = code;
$('#gname').value = sessionStorage.getItem('name') || '';

/* ---------- الدخول ---------- */
$('#gf').onsubmit = e => {
  e.preventDefault();
  const name = $('#gname').value.trim();
  sessionStorage.setItem('name', name);
  sock.emit('join', { code, name }, r => {
    if (!r.ok) return $('#gerr').textContent = r.error;
    $('#gate').remove();
    $('#rname').textContent = r.room.name;
    $('#code').textContent = r.room.code;
    count(r.users.length, r.room.max); room = r.room;
    if (r.state.url) apply(r.state);
  });
};
let room = null;
const count = (n, max) => $('#cnt').textContent = n + ' / ' + (max || room.max) + ' في الغرفة';
sock.on('users', u => room && count(u.length));
$('#copy').onclick = () => { navigator.clipboard.writeText(location.href); $('#copy').firstChild.textContent = 'تم النسخ ✓ '; setTimeout(() => $('#copy').firstChild.textContent = 'الكود: ', 1500); };

/* ---------- مشغّل موحّد (يوتيوب + فيديو مباشر) ---------- */
const ytId = u => (u.match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{11})/) || [])[1];
const getTime = () => kind === 'yt' ? (yt && yt.getCurrentTime ? yt.getCurrentTime() : 0) : vid.currentTime;
const getDur = () => kind === 'yt' ? (yt && yt.getDuration ? yt.getDuration() : 0) : (vid.duration || 0);
const playL = () => kind === 'yt' ? yt.playVideo() : vid.play().catch(() => {});
const pauseL = () => kind === 'yt' ? yt.pauseVideo() : vid.pause();
const seekL = t => kind === 'yt' ? yt.seekTo(t, true) : vid.currentTime = t;

function load(url) {
  if (url === loaded) return;
  loaded = url;
  $('#empty').style.display = 'none';
  const id = ytId(url);
  if (hls) { hls.destroy(); hls = null; }
  if (id) {
    kind = 'yt'; vid.pause(); vid.removeAttribute('src'); vid.style.display = 'none'; $('#ytw').style.display = 'block';
    if (yt && ytReady) yt.loadVideoById(id);
    else initYT(id);
  } else {
    if (yt && ytReady) yt.pauseVideo();
    kind = 'v'; $('#ytw').style.display = 'none'; vid.style.display = 'block';
    if (/\.m3u8/i.test(url) && window.Hls && Hls.isSupported()) {
      hls = new Hls(); hls.loadSource(url); hls.attachMedia(vid);
      hls.on(Hls.Events.MANIFEST_PARSED, fillQ);
    } else vid.src = url;
    fillQ();
  }
}
function initYT(id) {
  const make = () => yt = new YT.Player('yt', {
    videoId: id,
    playerVars: { controls: 0, disablekb: 1, rel: 0, modestbranding: 1, playsinline: 1 },
    events: {
      onReady: () => { ytReady = true; yt.setVolume($('#vol').value * 100); apply(state); },
      onStateChange: e => { if (e.data === 1) fillQ(); }
    }
  });
  if (window.YT && YT.Player) return make();
  window.onYouTubeIframeAPIReady = make;
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
}

/* ---------- المزامنة ---------- */
function apply(s) {
  state = s;
  if (!s.url) return;
  if (s.url !== loaded) load(s.url);
  if (kind === 'yt' && !ytReady) return;
  if (Math.abs(getTime() - s.time) > 1.2) seekL(s.time);
  s.playing ? playL() : pauseL();
  $('#pp').textContent = s.playing ? '⏸' : '▶';
}
sock.on('state', apply);
sock.on('tick', s => {
  state = s;
  if (kind === 'yt' && !ytReady) return;
  if (s.playing && Math.abs(getTime() - s.time) > 2) seekL(s.time);
});

/* ---------- أزرار التحكم (بتتبعت للكل) ---------- */
const send = (type, v) => sock.emit(type, v);
const go = v => { v = v.trim(); if (v) send('load', v); };
$('#go').onclick = () => go($('#url').value);
$('#go2').onclick = () => go($('#url2').value);
$('#pp').onclick = () => send(state.playing ? 'pause' : 'play', getTime());
$('#b10').onclick = () => send('seek', Math.max(0, getTime() - 10));
$('#f10').onclick = () => send('seek', getTime() + 10);
$('#seek').onchange = e => send('seek', (e.target.value / 1000) * getDur());
$('#vol').oninput = e => { vid.volume = +e.target.value; if (yt && ytReady) yt.setVolume(e.target.value * 100); };
$('#fit').onclick = () => stage.classList.toggle('cover');
$('#fs').onclick = () => document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen();
$('#cb').onclick = () => $('#chat').classList.toggle('hidden');
$('#q').onchange = e => {
  const v = e.target.value;
  if (kind === 'yt' && yt) yt.setPlaybackQuality(v);
  else if (hls) hls.currentLevel = v === '' ? -1 : +v;
};
function fillQ() {
  const q = $('#q'); q.innerHTML = '<option value="">الجودة (تلقائي)</option>';
  let list = [];
  if (kind === 'yt' && yt && yt.getAvailableQualityLevels) list = yt.getAvailableQualityLevels().filter(x => x !== 'auto').map(x => [x, x]);
  else if (hls) list = hls.levels.map((l, i) => [i, (l.height || '?') + 'p']);
  list.forEach(([v, t]) => q.insertAdjacentHTML('beforeend', `<option value="${v}">${t}</option>`));
}

/* شريط التقدم والوقت */
const fmt = t => { t = Math.max(0, t | 0); const h = (t / 3600) | 0, m = ((t % 3600) / 60) | 0, s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
setInterval(() => {
  if (!loaded || (kind === 'yt' && !ytReady)) return;
  const t = getTime(), d = getDur();
  $('#tm').textContent = fmt(t) + ' / ' + fmt(d);
  if (d && document.activeElement !== $('#seek')) $('#seek').value = (t / d) * 1000;
}, 500);

/* ---------- الشات ---------- */
sock.on('chat', ({ name, text }) => {
  const m = document.createElement('div'); m.className = 'm';
  const b = document.createElement('b'); b.textContent = name;
  m.append(b, document.createTextNode(text));
  const box = $('#msgs'); box.appendChild(m); box.scrollTop = box.scrollHeight;
  while (box.children.length > 30) box.firstChild.remove();
  setTimeout(() => m.classList.add('old'), 9000);
});
$('#cf').onsubmit = e => { e.preventDefault(); const v = $('#ci').value.trim(); if (v) send('chat', v); $('#ci').value = ''; };
const chat = $('#chat');
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && document.activeElement.tagName !== 'INPUT') { chat.classList.remove('hidden'); chat.classList.add('open'); $('#ci').focus(); }
  if (e.key === 'Escape') { chat.classList.remove('open'); $('#ci').blur(); }
});
$('#ci').onblur = () => chat.classList.remove('open');
$('#ci').onfocus = () => chat.classList.add('open');

/* إخفاء الأزرار تلقائيًا لما الماوس يسكت */
let idle;
const wake = () => { stage.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => { if (!document.activeElement.matches('input')) stage.classList.add('idle'); }, 3000); };
['mousemove', 'touchstart', 'keydown'].forEach(ev => document.addEventListener(ev, wake)); wake();
