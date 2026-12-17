// Tıktık – tarayıcı tarafı
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io();

  const HINT_AFTER_MS = 15000; // tercih "Herkes" değilse bu kadar bekleyince öneri çıkar
  let items = [];
  const prefs = { me: 'kadin', want: 'herkes', name: 'Şifonyer' };
  let timerInt = null, endsAt = 0, totalSecs = 300, hintTimer = null;
  let liked = false, forever = false, ended = false, lastTyping = 0, typingHide = null, partner = '';

  // Tarayıcı tercihleri hatırlasın
  try {
    const saved = JSON.parse(localStorage.getItem('tiktik') || '{}');
    if (saved.me) prefs.me = saved.me;
    if (saved.want) prefs.want = saved.want;
    if (saved.adult) $('adult').checked = true;
  } catch (e) {}
  const save = () => { try { localStorage.setItem('tiktik', JSON.stringify({ me: prefs.me, want: prefs.want, adult: $('adult').checked })); } catch (e) {} };

  function show(id) {
    for (const s of ['home', 'search', 'chat']) $(s).hidden = s !== id;
  }
  function toast(text, ms = 2200) {
    const t = $('toast');
    t.textContent = text; t.hidden = false;
    clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, ms);
  }
  function setName(name) {
    prefs.name = name;
    $('myName').textContent = name;
    $('myInitial').textContent = name.charAt(0);
    document.querySelectorAll('.nameSlot').forEach((el) => { el.textContent = name; });
  }
  function syncSeg() {
    document.querySelectorAll('.seg').forEach((seg) => {
      const field = seg.dataset.field;
      seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === prefs[field])));
    });
  }

  // ---- Giriş ekranı
  document.querySelectorAll('.seg').forEach((seg) => {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      prefs[seg.dataset.field] = b.dataset.v; syncSeg(); save();
    });
  });
  $('reroll').addEventListener('click', () => {
    if (!items.length) return;
    const rest = items.filter((n) => n !== prefs.name);
    setName(rest[Math.floor(Math.random() * rest.length)]);
  });
  $('adult').addEventListener('change', save);
  $('knock').addEventListener('click', () => {
    if (!$('adult').checked) { toast('Devam etmek için 18 yaş onayını işaretle.'); $('adult').focus(); return; }
    startSearching();
    socket.emit('join', { me: prefs.me, want: prefs.want, name: prefs.name, adult: true });
  });

  // ---- Arama
  function startSearching() {
    show('search');
    $('hint').hidden = true;
    clearTimeout(hintTimer);
    if (prefs.want !== 'herkes') hintTimer = setTimeout(() => { $('hint').hidden = false; }, HINT_AFTER_MS);
  }
  $('cancel').addEventListener('click', () => { socket.emit('cancel'); clearTimeout(hintTimer); show('home'); });
  $('switchAll').addEventListener('click', () => {
    prefs.want = 'herkes'; syncSeg(); save();
    $('hint').hidden = true;
    socket.emit('switchAll');
  });

  // ---- Sohbet
  function addMsg(kind, text) {
    const div = document.createElement('div');
    div.className = 'm ' + kind;
    div.textContent = text; // textContent: HTML enjeksiyonuna kapalı
    const box = $('msgs');
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    box.appendChild(div);
    if (atBottom || kind === 'me') box.scrollTop = box.scrollHeight;
  }
  function setStatus() {
    $('status').textContent = forever ? 'Arkadaşsınız' : ended ? 'süre doldu' : 'çevrimiçi · sen ' + prefs.name;
  }
  function renderTimer() {
    if (forever) { $('timer').textContent = '∞'; $('bar').style.width = '100%'; return; }
    const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
    $('timer').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    $('bar').style.width = (left / totalSecs * 100) + '%';
  }
  function setLike() {
    $('like').classList.toggle('on', liked || forever);
    $('likeLabel').textContent = forever ? 'Arkadaşsınız' : liked ? 'Kalp attın' : 'Kalp at';
    $('like').disabled = forever || ended;
  }
  function setComposer(on) {
    $('text').disabled = !on;
    $('text').placeholder = on ? 'Bir şey yaz…' : 'Sohbet bitti · Sonraki’ye bas';
  }

  $('composer').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = $('text').value.trim();
    if (!t) return;
    socket.emit('msg', t);
    $('text').value = '';
  });
  $('text').addEventListener('input', () => {
    if (Date.now() - lastTyping > 1500) { lastTyping = Date.now(); socket.emit('typing'); }
  });
  $('like').addEventListener('click', () => { if (liked) return; liked = true; setLike(); socket.emit('like'); });
  $('next').addEventListener('click', () => { stopChat(); startSearching(); socket.emit('next'); });
  $('report').addEventListener('click', () => {
    if (!confirm(partner + ' adlı kişiyi bildirmek istiyor musun? Sohbet kapanacak.')) return;
    stopChat(); startSearching(); socket.emit('report');
  });

  function stopChat() { clearInterval(timerInt); timerInt = null; }

  // ---- Sunucudan gelenler
  socket.on('hello', (d) => { items = d.items; setName(d.name); $('onlineCount').textContent = d.online; syncSeg(); });
  socket.on('online', (d) => { $('onlineCount').textContent = d.online; });
  socket.on('renamed', (d) => setName(d.name));
  socket.on('searching', () => { if ($('search').hidden) startSearching(); });
  socket.on('matched', (d) => {
    clearTimeout(hintTimer);
    partner = d.partner; liked = false; forever = false; ended = false;
    totalSecs = d.seconds; endsAt = Date.now() + d.seconds * 1000;
    $('partnerName').textContent = d.partner;
    $('partnerInitial').textContent = d.partner.charAt(0);
    $('question').textContent = d.question;
    $('msgs').innerHTML = '';
    addMsg('sys', d.me + ' ile ' + d.partner + ' eşleşti!');
    setStatus(); setLike(); setComposer(true); renderTimer();
    stopChat(); timerInt = setInterval(renderTimer, 1000);
    show('chat');
    $('text').focus();
  });
  socket.on('msg', (d) => {
    if (d.from === 'them') { clearTimeout(typingHide); setStatus(); }
    addMsg(d.from === 'me' ? 'me' : 'them', d.text);
  });
  socket.on('typing', () => {
    $('status').textContent = 'yazıyor…';
    clearTimeout(typingHide); typingHide = setTimeout(setStatus, 2500);
  });
  socket.on('partnerLiked', () => { if (!liked) addMsg('sys', partner + ' sana kalp attı. Sen de atarsan süre kalkar!'); });
  socket.on('forever', () => { forever = true; stopChat(); renderTimer(); setLike(); setStatus(); addMsg('sys', 'Karşılıklı kalp! Artık süre yok.'); });
  socket.on('timeUp', () => { ended = true; stopChat(); renderTimer(); setLike(); setStatus(); setComposer(false); addMsg('sys', 'Süre doldu. Yeni birini bulmak için Sonraki.'); });
  socket.on('partnerLeft', (d) => {
    if ($('chat').hidden) return;
    ended = true; stopChat(); setLike(); setComposer(false);
    $('status').textContent = 'ayrıldı';
    addMsg('sys', partner + (d.reason === 'left' ? ' sohbetten çıktı.' : ' bir sonrakine geçti.') + ' Sonraki’ye bas.');
  });
  socket.on('reported', () => toast('Bildirildi, teşekkürler. Seni yeni biriyle eşleştiriyoruz.'));
  socket.on('banned', (d) => { stopChat(); show('home'); toast('Hakkında birden çok bildirim geldi. ' + d.minutes + ' dakika sonra tekrar deneyebilirsin.', 6000); });
  socket.on('errorMsg', (d) => toast(d.text));
  let wasDown = false;
  socket.on('disconnect', () => { wasDown = true; toast('Bağlantı koptu, yeniden bağlanılıyor…', 3000); });
  socket.on('connect', () => { if (wasDown) { wasDown = false; stopChat(); show('home'); toast('Yeniden bağlandın. Kapıyı tekrar çalabilirsin.'); } });

  syncSeg();
})();
