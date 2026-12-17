# Tıktık – anlık eşleşme ve sohbet

Rastgele iki kişiyi eşleştirip sohbet ettiren küçük bir site. Herkes bir ev eşyası adıyla görünür (Şifonyer, Çorap…).

## Bilgisayarında çalıştırma
1. Node.js 18 veya üstünü kur (nodejs.org).
2. Bu klasörde bir terminal aç:
   ```
   npm install
   npm start
   ```
3. Tarayıcıda http://localhost:3000 adresini aç. Denemek için ikinci bir pencereyi gizli sekmede aç; iki pencere birbiriyle eşleşir.

Testler: `npm test` (sahte kullanıcılarla eşleşme, mesaj, kalp, süre, 18+ kontrolü).

## Nasıl çalışıyor
- `server.js` – eşleştirme ve mesajlaşma (Express + Socket.IO). Veritabanı yok, her şey bellekte.
  - Cinsiyet uyumu: iki tarafın da tercihi karşılanırsa eşleşir. "Söylemem" diyenler yalnızca "Herkes" arayanlarla eşleşir.
  - 5 dakika süre (`CHAT_SECONDS` ile değişir), iki taraf da kalp atarsa süre kalkar.
  - Linkler silinir, küfür listesi yıldızlanır (`BAD_WORDS` listesini genişlet), hız sınırı var.
  - 1 saatte 3 bildirim alan IP 30 dakika engellenir.
- `public/` – sayfa (index.html, style.css, app.js). Mesajlar `textContent` ile yazılır, HTML çalıştırılamaz.

## Yayına alma
Socket.IO sürekli açık bağlantı istediği için Render, Railway, Fly.io gibi Node sunucusu çalıştıran bir servis kullan (Vercel/Netlify'ın sunucusuz fonksiyonları buna uygun değil).
- Render: "New Web Service" → bu klasörü bir GitHub deposuna koyup bağla → Build: `npm install`, Start: `npm start`.

## Yayından önce
- Kullanım koşulları ve gizlilik metni ekle (KVKK: IP adresi kişisel veri sayılır).
- Kalabalıklaşınca: tek sunucu yetmezse Socket.IO Redis adaptörü, bildirimler için kalıcı bir kayıt (ör. Postgres) ve bir yönetim sayfası.
