# 🎯 The Needle — Wavelength Tarzı Sosyal Parti Oyunu

0–100'lük bir kadran, iki zıt kavram, tek ipucu — ve grubun içinde gizli bir **ajan**.
Monorepo: paylaşılan tipler + Socket.IO sunucusu + web misafir uygulaması + React Native host uygulaması.

## Yapı

```
/fable_project
  /apps
    /mobile-host   <- React Native CLI host uygulaması (oda kuran kişi)
    /web-guest     <- React (Vite) web misafir uygulaması (kurulum gerektirmez)
    /server        <- Node.js + TypeScript + Socket.IO backend (in-memory state)
  /packages
    /shared-types  <- Ortak tipler, event sözleşmesi, puanlama sabitleri, konsept kartları
```

## Hızlı Başlangıç (yerel geliştirme)

```bash
npm install               # kök dizinde (workspaces: shared + server + web)

npm run dev:server        # Socket.IO sunucusu -> http://localhost:3001
npm run dev:web           # Web misafir uygulaması -> http://localhost:5173
```

Aynı Wi-Fi'daki telefonlar `http://<makine-IP>:5173` üzerinden katılabilir
(`vite --host` zaten LAN'a açıyor; web istemcisi sunucuyu otomatik olarak
`http://<aynı-host>:3001` adresinde arar, istersen `VITE_SERVER_URL` ile değiştir).

> Web uygulamasındaki **"Oda Kur"** sekmesi geliştirme kolaylığıdır — üründe oda
> kurma rolü mobil host uygulamasınındır (Jackbox modeli, spec §3.1).

## Testler

```bash
npm run test:flow    # sunucuyu ayağa kaldırır, 4 istemciyle tam bir oyun oynar:
                     # oda kurma/katılma, lobi ayar düzenleme, tur akışı, puanlama,
                     # ajan ataması, tur atlama / ipucu zaman aşımı,
                     # ve §6 güvenlik denetimi (hiddenTarget/agentPlayerId sızıntısı yok)
npm run typecheck    # server + web tip kontrolü
```

Elle test için: `apps/server/test/bots.ts` iki otomatik misafir bot bağlar —
`cd apps/server && npx tsx test/bots.ts <ODAKODU>`.

## Mobil Host Uygulaması (React Native CLI)

`apps/mobile-host` tüm uygulama kaynak kodunu içerir (native `android/`–`ios/`
klasörleri repoya dahil değildir). Native projeyi bir kez üretmek için:

```bash
# 1) Geçici bir dizinde RN CLI şablonu oluştur (isim aynı olmalı: NeedleHost)
npx @react-native-community/cli@latest init NeedleHost --version 0.74.5

# 2) Oluşan projeden SADECE android/ ve ios/ klasörlerini apps/mobile-host/ altına kopyala

# 3) Bağımlılıkları kur ve çalıştır
cd apps/mobile-host
npm install
npm run android        # veya: npm run ios (macOS)
```

- Android emülatöründe sunucuya `10.0.2.2:3001` üzerinden bağlanır (hazır ayarlı).
- Gerçek cihazda `src/config.ts` içindeki `SERVER_URL`'i makinenin LAN IP'siyle değiştir.

## Dağıtım (Railway — canlı)

Oyun tek servis olarak Railway'de yayında: **https://needle-game-production.up.railway.app**

- Express sunucusu hem Socket.IO'yu hem de derlenmiş web misafir uygulamasını
  aynı origin'den servis eder (kök [Dockerfile](Dockerfile)); misafirler doğrudan
  bu adresi tarayıcıda açar.
- Yeniden deploy: `railway up --service needle-game --detach` (repo kökünden).
- Mobil uygulama `apps/mobile-host/src/config.ts` içindeki `PRODUCTION_SERVER_URL`
  üzerinden prod sunucuya bağlanır; `null` yapılırsa yerel geliştirme adreslerine döner.
- Sunucu `PORT` env değişkenini okur; ayrı web hostu kullanılacaksa izinli
  origin'ler `CORS_ORIGIN` (virgülle ayrık) ile daraltılabilir.
- **`AUTH_SECRET`** (üretimde mutlaka ayarla): hesap token'larını imzalayan gizli
  anahtar. Ayarlanmazsa geliştirme varsayılanı kullanılır (token'lar tahmin
  edilebilir olur) — Railway variables'a rastgele uzun bir değer ekle.
- Oda/tur durumu in-memory'dir (`Map<roomCode, RoomState>`); deploy/yeniden
  başlatma aktif odaları sıfırlar. **Hesaplar ve maç geçmişi ise SQLite'ta
  kalıcıdır** (soru havuzuyla aynı `DB_PATH` veritabanı, Railway kalıcı volume).

## Hesaplar (opsiyonel giriş)

Oyun hesapsız da oynanır — misafirler yine oda koduyla bir isim/avatar seçip
katılır. İsteyen **kayıt olup giriş** yaparak kalıcı profil + istatistik kazanır.

- **Kayıt/giriş:** landing ekranındaki "🔑 Hesabınla gir" paneli. Kullanıcı adı
  (3–16 karakter, harf/rakam/`_`) + şifre (en az 6). Şifreler `node:crypto`
  **scrypt** ile tuz+hash olarak saklanır, asla düz metin.
- **Token:** HMAC ile imzalı, durumsuz (stateless) bir token istemcide saklanır
  (`localStorage`), socket handshake'inde ve `Authorization: Bearer` başlığında
  gider; 30 gün geçerli.
- **REST API:** `POST /api/auth/register`, `POST /api/auth/login`,
  `GET /api/auth/me` (profil + son maçlar). Girişli bir kullanıcı oyuna hep
  hesap adı/avatarıyla oturur; oyun bitince (galibiyet/puan/maç geçmişi)
  `users` + `match_history` tablolarına işlenir.
- **Profil:** landing'de "📊 Profil" — oynanan oyun, galibiyet, kazanma oranı,
  toplam puan ve son maçlar.
- **✓ rozeti:** kayıtlı oyuncular lobide ve skor tablolarında isimlerinin
  yanında yeşil bir ✓ taşır (web + mobil).

## Sesler

Web istemcisinde WebAudio ile sentezlenen küçük efektler vardır (ses dosyası
yok): joker çarkı tıkırtısı + ding, ibre kilidi, tur sonucu (halkaya göre) ve
oyun sonu fanfarı. Sağ üstteki 🔊/🔇 butonu sesi kapatır; tercih
`localStorage`'da saklanır. Mobil host uygulamasında ses yoktur (ek native
bağımlılık gerektirir).

## Soru Havuzu ve Yönetimi

Kavram kartları artık SQLite'ta yaşar (Node'un yerleşik `node:sqlite` modülü,
ek bağımlılık yok). Her açılışta paketle gelen destede olup veritabanında
bulunmayan kartlar eklenir (etikete göre eşleşir) — koda yeni kart eklemek
mevcut veritabanlarına da ulaşır. Her oda/deste karışında **aktif** sorular
veritabanından taze okunur — sunucu yeniden başlatılmadan soru ekleyip
çıkarabilirsin.

- **Yönetim sayfası:** `https://<sunucu>/admin` — yönetici anahtarıyla girilir;
  soru ekleme, düzenleme, açma/kapatma, silme ve **kategori (paket)** atama
  buradan yapılır. Üstteki açılır menüden pakete göre filtrelenir.
- **REST API:** `GET/POST /api/concepts`, `PUT/DELETE /api/concepts/:id`,
  `GET /api/categories` — tüm istekler `x-admin-key` başlığı ister (`ADMIN_KEY`
  env değişkeni; yerelde varsayılan `dev-admin-key`).
- **Herkese açık uçlar:** `GET /api/public/categories` — paket adlarını ve aktif
  soru sayılarını döner; `GET /api/public/concepts` — aktif kelime çiftlerini
  (left/right/category) döner, paket picker'ın **önizleme** modu bunu kullanır.
  İkisi de anahtar istemez (CORS açık; soru metni gizli değil, oyunda görünüyor).
- **Kategoriler (paketler):** her sorunun bir `category` alanı vardır (varsayılan
  `Genel`). Tohum kartlar 14 pakete dağılır (Genel, Kişilik, Pop Kültür, Günlük
  Hayat, Tartışmalı, Yeme & İçme, Aşk & İlişkiler, Absürt, Spor, Seyahat, İş &
  Para, Teknoloji, Doğa & Hayvanlar, Nostalji — her biri ~20 kelime çifti,
  toplam ~284). Kategorisiz eski veritabanları açılışta otomatik göç ederek bu
  paketleri geri alır (yalnızca varsayılan kategorideki, paketle eşleşen satırlar
  güncellenir — elle yapılan atamalar korunur). Host lobide **📚 Soru Paketleri**
  modalından paketleri seçer; bir pakete dokununca içindeki kelimeler önizlenir.
  Seçim yapılmazsa **tüm** paketler kullanılır.
- **Kalıcılık:** `DB_PATH` env değişkeni (Railway'de `/data/needle.db`,
  kalıcı volume'da; yerelde `apps/server/data/needle.db`; testlerde `:memory:`).
- Oda/tur durumu bilinçli olarak bellekte kalır — veritabanı yalnızca soru
  havuzunun sahibidir.

## Oyun Kuralları (özet)

- **Oyun Modu** (oda ayarı): **Takımlar** (klasik) veya **Herkes Tek**.
  - **Herkes Tek:** takım yok. Her tur bir oyuncu kelimeyi verir ve gizli hedefi
    kadranda kendisi yerleştirir; diğerleri kadranı görmeden kendi ibrelerini
    kilitler. Herkes hedefe yakınlığına göre halka puanı alır (±2→4, ±6→2, ±12→1);
    hedefe **en yakın** olan puanını **2×** kapar, kelimeyi veren de en iyi
    tahmincinin halka puanı kadar (x) alır. Puanlar kişisel skor tablosunda birikir;
    herkes bir kez kelimeyi verince en yüksek puanlı kazanır. Bu modda ajan ve
    joker devre dışıdır.
- **Akıl Okuyucu** gizli hedefi görür ve tek kelimelik ipucu verir; ipucu gelene
  kadar diğer oyuncular kadranı görmez ("kelime seçiliyor" ekranı). İbreyi yalnızca
  **Akıl Okuyucu'nun takım arkadaşları** sürükleyip kilitler (takımda başka kimse
  yoksa herkes tahmin eder); rakip takım izler ve sol/sağ bonus tahmini yapar.
  Halka puanlaması: ±2 → 4p, ±6 → 2p, ±12 → 1p.
- **Ajan rolü:** Akıl Okuyucu'nun takımında gizli bir **ajan** olur; gizli hedefin
  **tam değerini bilir** ve takımını fark ettirmeden tam isabete çekmeye çalışır.
  Tur skoru gösterildikten sonra **rakip takımdan rastgele bir oyuncuya** ajanı
  oylama hakkı gider; rakip takım aralarında tartışıp bu oyuncu ajanı seçer. Doğru
  bilirlerse rakip takım **+1**, ajanın takımı **−1** alır. Ajan rolü açık bir
  odanın başlaması için **en az 6 oyuncu** gerekir.
- **Gizli Hedef modu** (oda ayarı): "Rastgele"de hedefi oyun verir, Akıl Okuyucu
  ona uygun kelime bulur; "Akıl Okuyucu Seçer"de ise kelimeyi de hedef konumunu da
  Akıl Okuyucu belirler (örn. "oyuncak araba" deyip ibreyi 40'a yerleştirir).
- Kilitten önce **rakip takım** hedef ibrenin solunda mı sağında mı diye bonus
  tahmin yapar (+1).
- Sürenin %75'i geçince maksimum puan İç Halka değerine düşer (zaman baskısı).
- Akıl Okuyucu'nun takımında gizli bir **Ajan** olabilir (ayarlardan açılıp kapanır).
- Tur başında takımlar **joker çarkından** kart kazanır (ayarlardan açılıp
  kapanır; anlamları lobideki "Jokerler ne işe yarar?" modalında yazar). Çark
  **takım-farkındalıklı**: her takıma yalnızca kullanabileceği kartlar düşer,
  ölü kart gelmez.
  - **Akıl Okuyucu'nun (tahmin eden) takımı:** Çift İpucu (ikinci ipucu kelimesi),
    Ya Hep Ya Hiç (isabet 2×, ıska 0), Geniş Halka (bu tur puanlama halkaları genişler).
  - **Rakip (izleyen) takım:** Dondur (süreden 15 sn çalar), Çifte Bahis (sol/sağ
    bonus +1 yerine +2), Sabotaj (ibre kilitlendikten sonra bile kilitli ibreyi
    seçtiği yöne 10 birim kaydırır).
- Turlar arası **round_intro** ekranında geri sayım gösterilir (kaç saniye sonra
  başlayacağı bellidir).
- **Odadan çıkış:** herkes lobiden/oyun sonundan odadan çıkabilir; **oda sahibi
  çıkarsa oda kapanır** ve diğer oyuncular başlangıç ekranına döner (yeniden oda
  kurabilmek için).
- Ardışık isabetler (Bullseye/İç Halka) seri bonusu üretir; tam ıskalamak seriyi sıfırlar.
- **Tur sayısı** (oda ayarı): varsayılan **Otomatik** — herkes bir kez Akıl
  Okuyucu olur (oyuncu sayısı kadar tur). Host lobiden özel bir tur sayısı
  (1–20) da seçebilir; oyuncu sayısından fazlaysa Akıl Okuyucu sırası baştan
  döner, azsa herkes Akıl Okuyucu olmadan oyun biter.
- Oyuncular katılırken 16 illüstre insan avatarından birini seçer (PNG'ler
  `scripts/generate-avatars.mjs` ile üretilip iki istemciye de gömülüdür; eski
  hesaplardaki emoji avatarlar metin olarak gösterilmeye devam eder). Host
  ayarları lobide de değiştirebilir.
- **Soru paketleri** (oda ayarı): host lobide hangi kategorilerden soru geleceğini
  seçer (Genel, Kişilik, Pop Kültür, Günlük Hayat, Tartışmalı…); seçim yapılmazsa
  tüm paketler kullanılır. Paketler `/admin` üzerinden yönetilir.
- Takım dağılımı host'un seçimine bağlı: **Rastgele** (dengeli otomatik dağıtım) veya
  **Kendimiz Seçeriz** (lobide herkes istediği takıma geçebilir; elle moddan
  rastgeleye dönülürse takımlar yeniden karılır, boş takımla oyun başlamaz).
- Host takılan bir turu atlayabilir ("Turu Atla"); ipucu 90 sn içinde gelmezse tur
  otomatik atlanır — puan verilmez.
- Bağlantı kopması oyuncuyu oyundan atmaz: istemci otomatik olarak koltuğunu geri
  alır (`rejoin_room`), web'de sayfa yenileme bile oturumu korur; lobide düşen
  oyuncunun koltuğu 30 sn boyunca saklanır.

## MVP Kapsamı Dışında (spec gereği)

Sesli sohbet/WebRTC, tahmin-değiştirme takibi (ürün sahibi tarafından açıkça
reddedildi), ödeme/ekonomi sistemleri. (Opsiyonel hesaplar/istatistik artık
eklendi — yukarıdaki "Hesaplar" bölümüne bakın.)
