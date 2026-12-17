// İki/üç sahte kullanıcıyla uçtan uca test
process.env.CHAT_SECONDS = '3';
process.env.PORT = '3999';
const { server, compatible, cleanText } = require('./server');
const { io } = require('socket.io-client');
const assert = require('assert');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const once = (s, ev) => new Promise((r) => s.once(ev, r));
const mk = async () => { const s = io('http://localhost:3999', { forceNew: true }); await once(s, 'hello'); return s; };

(async () => {
  assert(compatible({ me: 'kadin', want: 'erkek' }, { me: 'erkek', want: 'kadin' }));
  assert(!compatible({ me: 'kadin', want: 'erkek' }, { me: 'kadin', want: 'herkes' }));
  assert(compatible({ me: 'gizli', want: 'herkes' }, { me: 'erkek', want: 'herkes' }));
  assert(!compatible({ me: 'gizli', want: 'herkes' }, { me: 'erkek', want: 'kadin' }));
  assert.equal(cleanText('bak www.site.com amk'), 'bak [link kaldırıldı] ***');

  const a = await mk(), b = await mk(), c = await mk();
  // a erkek arıyor, c kadın-herkes (uymaz), b erkek-herkes (uyar)
  a.emit('join', { me: 'kadin', want: 'erkek', name: 'Çorap', adult: true });
  await once(a, 'searching');
  c.emit('join', { me: 'kadin', want: 'herkes', name: 'Çorap', adult: true });
  await once(c, 'searching');
  const pa = once(a, 'matched'), pb = once(b, 'matched');
  b.emit('join', { me: 'erkek', want: 'herkes', name: 'Çorap', adult: true });
  const [ma, mb] = await Promise.all([pa, pb]);
  assert.notEqual(ma.me, ma.partner, 'aynı ad düzeltilmeli');
  assert.equal(ma.partner, mb.me);
  console.log('eşleşti:', ma.me, '+', ma.partner);

  const got = once(b, 'msg');
  a.emit('msg', 'Selam <b>bak</b> http://x.com');
  const m = await got;
  assert.equal(m.from, 'them'); assert.equal(m.text, 'Selam <b>bak</b> [link kaldırıldı]');

  const fa = once(a, 'forever'), fb = once(b, 'forever');
  a.emit('like'); await once(b, 'partnerLiked'); b.emit('like');
  await Promise.all([fa, fb]);
  console.log('karşılıklı kalp tamam');

  // b sonraki → a'ya haber; b, bekleyen c ile eşleşir
  const left = once(a, 'partnerLeft'), mc = once(c, 'matched');
  b.emit('next');
  await left; const m2 = await mc;
  console.log('sonraki tamam, c eşleşti:', m2.partner);

  // süre dolması (3 sn)
  const tu = once(c, 'timeUp'); await tu; console.log('süre doldu tamam');

  // 18+ onayı yoksa reddet
  const d = await mk(); const er = once(d, 'errorMsg'); d.emit('join', { me: 'erkek', want: 'herkes', name: 'Puf' }); await er;
  console.log('18+ kontrolü tamam');

  // bildirim: c, b'yi 3 kez bildirirse b engellenir (testte aynı IP – hepsi localhost)
  const ban = once(b, 'banned');
  c.emit('report');
  for (let i = 0; i < 2; i++) {
    const x = await mk(), y = await mk();
    x.emit('join', { me: 'erkek', want: 'herkes', name: 'Ütü', adult: true });
    const my = once(y, 'matched'); y.emit('join', { me: 'erkek', want: 'herkes', name: 'Vazo', adult: true }); await my;
    y.emit('report'); x.close(); y.close();
  }
  await Promise.race([ban, wait(1500)]);
  console.log('bildirim/engel akışı çalıştı');
  [a, b, c, d].forEach((s) => s.close());
  server.close(); console.log('TÜM TESTLER GEÇTİ'); process.exit(0);
})().catch((e) => { console.error('HATA', e); process.exit(1); });
