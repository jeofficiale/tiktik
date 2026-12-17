// Tıktık – anlık eşleşme ve sohbet sunucusu
// Çalıştırma: npm install && npm start  →  http://localhost:3000

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const CHAT_SECONDS = Number(process.env.CHAT_SECONDS || 300); // 5 dakika
const REPORTS_TO_BAN = 3;              // 1 saat içinde bu kadar bildirim → geçici engel
const BAN_MINUTES = 30;
const MAX_MSG_LEN = 500;

const ITEMS = [
  'Şifonyer', 'Çorap', 'Terlik', 'Çaydanlık', 'Kevgir', 'Abajur', 'Kumanda', 'Paspas',
  'Tencere Kapağı', 'Mandal', 'Yastık', 'Saksı', 'Oklava', 'Perde', 'Termos', 'Cezve',
  'Kalorifer', 'Halı', 'Süzgeç', 'Bulaşık Süngeri', 'Kül Tablası', 'Puf', 'Askılık', 'Tava',
  'Ütü', 'Battaniye', 'Kepçe', 'Vazo', 'Elek', 'Sehpa'
];
const QUESTIONS = [
  'Kimsenin bilmediği küçük bir yeteneğin ne?',
  'Son zamanlarda seni en çok güldüren şey neydi?',
  'Bir gün başka bir şehirde uyansan, hangisi olsun?',
  'Çocukken ne olmak istiyordun?',
  'Tekrar tekrar dinlediğin bir şarkı var mı?',
  'Bir süper gücün olsa ama çok işe yaramaz olsa, ne olurdu?',
  'En son ne zaman bir şeye gerçekten şaşırdın?',
  'Hayatında hiç yapmadığın ama hep merak ettiğin şey ne?'
];
// Basit kelime filtresi: kendi listenle genişlet.
const BAD_WORDS = ['amk', 'aq', 'orospu', 'piç', 'siktir', 'sikerim', 'yarrak', 'göt', 'pezevenk', 'kahpe'];
const GENDERS = ['kadin', 'erkek', 'gizli'];
const WANTS = ['herkes', 'kadin', 'erkek'];

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.send('ok'));

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 4e3 });

const users = new Map();   // socket.id → kullanıcı
const rooms = new Map();   // oda id → oda
let waiting = [];          // sırada bekleyen socket id'leri
const reports = new Map(); // ip → [zaman damgaları]
const bans = new Map();    // ip → engel bitiş zamanı

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const now = () => Date.now();

function clientIp(socket) {
  const fwd = socket.handshake.headers['x-forwarded-for'];
  return (fwd ? String(fwd).split(',')[0] : socket.handshake.address || '').trim();
}

function isBanned(ip) {
  const until = bans.get(ip);
  if (!until) return false;
  if (until < now()) { bans.delete(ip); return false; }
  return true;
}

// İki kişi birbirinin tercihine uyuyor mu?
function compatible(a, b) {
  const aOk = a.want === 'herkes' || a.want === b.me;
  const bOk = b.want === 'herkes' || b.want === a.me;
  return aOk && bOk;
}

function cleanText(text) {
  let t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_MSG_LEN);
  // Linkleri kapat (dolandırıcılık ve spam için en büyük kapı)
  t = t.replace(/(https?:\/\/|www\.)\S+/gi, '[link kaldırıldı]');
  t = t.replace(/\b[\w-]+\.(com|net|org|xyz|io|me|tr|ru|ly|gg)(\/\S*)?\b/gi, '[link kaldırıldı]');
  for (const w of BAD_WORDS) {
    const re = new RegExp(`(^|[^a-zçğıöşü])(${w})(?=$|[^a-zçğıöşü])`, 'gi');
    t = t.replace(re, (_m, pre, word) => pre + '*'.repeat(word.length));
  }
  return t;
}

function partnerOf(user) {
  if (!user || !user.room) return null;
  const room = rooms.get(user.room);
  if (!room) return null;
  const otherId = room.a === user.id ? room.b : room.a;
  return users.get(otherId) || null;
}

function removeFromQueue(id) {
  waiting = waiting.filter((w) => w !== id);
}

function endRoom(roomId, reasonForOther, leaverId) {
  const room = rooms.get(roomId);
  if (!room) return;
  clearTimeout(room.timer);
  rooms.delete(roomId);
  for (const id of [room.a, room.b]) {
    const u = users.get(id);
    if (!u) continue;
    u.room = null;
    if (id !== leaverId && reasonForOther) io.to(id).emit('partnerLeft', { reason: reasonForOther });
  }
}

function tryMatch(id) {
  const user = users.get(id);
  if (!user || user.room) return;
  const idx = waiting.findIndex((otherId) => {
    if (otherId === id) return false;
    const other = users.get(otherId);
    return other && !other.room && compatible(user, other);
  });
  if (idx === -1) {
    if (!waiting.includes(id)) waiting.push(id);
    return;
  }
  const otherId = waiting[idx];
  removeFromQueue(otherId);
  removeFromQueue(id);
  const other = users.get(otherId);

  // Aynı eşya adı denk gelirse yeni gelene başka bir ad ver
  if (other.name === user.name) {
    user.name = pick(ITEMS.filter((n) => n !== other.name));
    io.to(id).emit('renamed', { name: user.name });
  }

  const roomId = `${otherId}:${id}`;
  const room = { id: roomId, a: otherId, b: id, likes: new Set(), forever: false, ended: false, endsAt: now() + CHAT_SECONDS * 1000 };
  room.timer = setTimeout(() => {
    if (room.forever) return;
    room.ended = true;
    io.to(room.a).emit('timeUp');
    io.to(room.b).emit('timeUp');
  }, CHAT_SECONDS * 1000);
  rooms.set(roomId, room);
  user.room = roomId; other.room = roomId;
  user.lastPartner = otherId; other.lastPartner = id;

  const question = pick(QUESTIONS);
  io.to(id).emit('matched', { me: user.name, partner: other.name, question, seconds: CHAT_SECONDS });
  io.to(otherId).emit('matched', { me: other.name, partner: user.name, question, seconds: CHAT_SECONDS });
}

function leaveCurrent(user, reason) {
  removeFromQueue(user.id);
  if (user.room) endRoom(user.room, reason, user.id);
}

io.on('connection', (socket) => {
  const ip = clientIp(socket);
  const user = { id: socket.id, ip, me: 'gizli', want: 'herkes', name: pick(ITEMS), room: null, lastMsgAt: 0, msgTimes: [] };
  users.set(socket.id, user);
  socket.emit('hello', { items: ITEMS, name: user.name, online: users.size });

  socket.on('join', (data = {}) => {
    if (isBanned(ip)) return socket.emit('banned', { minutes: Math.ceil((bans.get(ip) - now()) / 60000) });
    if (data.adult !== true) return socket.emit('errorMsg', { text: '18 yaşından büyük olduğunu onaylaman gerekiyor.' });
    user.me = GENDERS.includes(data.me) ? data.me : 'gizli';
    user.want = WANTS.includes(data.want) ? data.want : 'herkes';
    if (ITEMS.includes(data.name)) user.name = data.name;
    leaveCurrent(user, 'next');
    tryMatch(socket.id);
    if (!user.room) socket.emit('searching');
  });

  socket.on('cancel', () => leaveCurrent(user, 'next'));

  socket.on('switchAll', () => {
    user.want = 'herkes';
    if (!user.room) tryMatch(socket.id);
  });

  socket.on('msg', (raw) => {
    const room = user.room && rooms.get(user.room);
    if (!room || room.ended) return;
    const t = now();
    user.msgTimes = user.msgTimes.filter((x) => t - x < 60000);
    if (t - user.lastMsgAt < 400 || user.msgTimes.length >= 40) return socket.emit('errorMsg', { text: 'Biraz yavaş :)' });
    const text = cleanText(raw);
    if (!text) return;
    user.lastMsgAt = t; user.msgTimes.push(t);
    const partner = partnerOf(user);
    socket.emit('msg', { from: 'me', text });
    if (partner) io.to(partner.id).emit('msg', { from: 'them', text });
  });

  socket.on('typing', () => {
    const partner = partnerOf(user);
    if (partner) io.to(partner.id).emit('typing');
  });

  socket.on('like', () => {
    const room = user.room && rooms.get(user.room);
    if (!room || room.ended || room.forever) return;
    room.likes.add(socket.id);
    const partner = partnerOf(user);
    if (partner) io.to(partner.id).emit('partnerLiked');
    if (room.likes.size === 2) {
      room.forever = true;
      clearTimeout(room.timer);
      io.to(room.a).emit('forever');
      io.to(room.b).emit('forever');
    }
  });

  socket.on('next', () => {
    leaveCurrent(user, 'next');
    tryMatch(socket.id);
    if (!user.room) socket.emit('searching');
  });

  socket.on('report', () => {
    const partner = partnerOf(user);
    if (!partner) return;
    const list = (reports.get(partner.ip) || []).filter((x) => now() - x < 3600000);
    list.push(now());
    reports.set(partner.ip, list);
    console.log(`[bildirim] ${partner.name} (${partner.ip}) – son 1 saatte ${list.length}`);
    leaveCurrent(user, 'next');
    if (list.length >= REPORTS_TO_BAN) {
      bans.set(partner.ip, now() + BAN_MINUTES * 60000);
      io.to(partner.id).emit('banned', { minutes: BAN_MINUTES });
    }
    socket.emit('reported');
    tryMatch(socket.id);
    if (!user.room) socket.emit('searching');
  });

  socket.on('disconnect', () => {
    leaveCurrent(user, 'left');
    users.delete(socket.id);
  });
});

setInterval(() => io.emit('online', { online: users.size }), 5000);

server.listen(PORT, () => console.log(`Tıktık çalışıyor: http://localhost:${PORT}`));
module.exports = { server, compatible, cleanText };
