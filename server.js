const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static(path.join(__dirname, 'public')));
app.get('/r/:code', (req, res) => res.sendFile(path.join(__dirname, 'public', 'room.html')));

const rooms = new Map();
const clean = (s, n) => String(s || '').trim().slice(0, n);
const makeCode = () => {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s;
  do { s = Array.from({ length: 6 }, () => c[(Math.random() * c.length) | 0]).join(''); } while (rooms.has(s));
  return s;
};
const now = r => (r.st.playing ? r.st.time + (Date.now() - r.st.at) / 1000 : r.st.time);
const pub = r => ({ url: r.st.url, playing: r.st.playing, time: now(r) });
const info = r => ({ code: r.code, name: r.name, max: r.max });
const names = r => [...r.users.values()];

io.on('connection', sock => {
  let room = null, name = '';

  const enter = (r, n) => {
    room = r; name = n;
    r.users.set(sock.id, n);
    sock.join(r.code);
    io.to(r.code).emit('users', names(r));
  };

  sock.on('create', (d, cb) => {
    const r = {
      code: makeCode(),
      name: clean(d.roomName, 30) || 'غرفتنا',
      max: Math.min(50, Math.max(2, parseInt(d.max) || 5)),
      users: new Map(),
      st: { url: '', playing: false, time: 0, at: Date.now() }
    };
    rooms.set(r.code, r);
    cb({ ok: true, code: r.code });
    // الغرفة بتفضل مفتوحة 10 دقايق لحد ما صاحبها يدخلها
    setTimeout(() => { if (rooms.get(r.code) && !r.users.size) rooms.delete(r.code); }, 10 * 60 * 1000);
  });

  sock.on('join', (d, cb) => {
    const r = rooms.get(String(d.code || '').toUpperCase());
    if (!r) return cb({ ok: false, error: 'الغرفة دي مش موجودة. اتأكد من الكود.' });
    if (r.users.size >= r.max) return cb({ ok: false, error: 'الغرفة مليانة (' + r.max + ' أشخاص).' });
    enter(r, clean(d.name, 20) || 'ضيف');
    cb({ ok: true, room: info(r), state: pub(r), users: names(r) });
  });

  const control = (type, fn) => sock.on(type, v => {
    if (!room) return;
    fn(room, v);
    room.st.at = Date.now();
    io.to(room.code).emit('state', pub(room));
  });
  control('load', (r, url) => { r.st = { url: clean(url, 1000), playing: false, time: 0, at: Date.now() }; });
  control('play', (r, t) => { r.st.playing = true; r.st.time = +t || 0; });
  control('pause', (r, t) => { r.st.playing = false; r.st.time = +t || 0; });
  control('seek', (r, t) => { r.st.time = +t || 0; });

  sock.on('chat', text => {
    if (!room) return;
    text = clean(text, 300);
    if (text) io.to(room.code).emit('chat', { name, text });
  });

  sock.on('disconnect', () => {
    if (!room) return;
    room.users.delete(sock.id);
    io.to(room.code).emit('users', names(room));
    if (!room.users.size) {
      const r = room;
      setTimeout(() => { if (!r.users.size) rooms.delete(r.code); }, 10 * 60 * 1000);
    }
  });
});

// تصحيح الانحراف بين الأجهزة كل 5 ثواني
setInterval(() => {
  for (const r of rooms.values()) if (r.st.playing) io.to(r.code).emit('tick', pub(r));
}, 5000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('شغال على http://localhost:' + PORT));
