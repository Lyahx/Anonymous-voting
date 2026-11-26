# Railway'e kurulum

Bu rehber, uygulamayı GitHub'daki `Lyahx/Anonymous-voting` reposundan Railway'e kurmayı adım adım anlatır. Sonunda şunlar çalışır durumda olur:
- herkese açık bir `https://...up.railway.app` adresi
- yeniden deploy'da silinmeyen bir veritabanı
- admin paneli ve `/espada`

Toplam süre 10–15 dakika.

---

## 0. Başlamadan önce bilmen gerekenler

- **Tek sunucu, tek parça.** Railway'de tek bir servis çalışır. O servis hem API'yi hem de derlenmiş arayüzü (`web/dist`) sunar. Ayrı bir frontend servisi kurma.
- **Veritabanı bir dosya (SQLite).** Railway her deploy'da konteyneri sıfırdan kurar. Bu yüzden veritabanı dosyasını bir **Volume**'a (kalıcı disk) koymak şart. Volume olmazsa her deploy'da tüm odalar, oylar, şablonlar ve kayıtlar silinir.
- **Replika sayısı 1 kalmalı.** Canlı bağlantılar, bağlı katılımcı sayısı ve hız sınırı sunucunun belleğinde tutuluyor. İki kopya çalışırsa sayılar ikiye bölünür ve SQLite dosyası paylaşılamaz.
- **Node 22.13 veya üstü gerekir.** Uygulama Node'un yerleşik `node:sqlite` modülünü kullanıyor. `package.json`'daki `engines` alanı bunu Railway'e söylüyor.

---

## 1. Projeyi oluştur

1. https://railway.com adresine GitHub hesabınla gir.
2. **New Project** → **Deploy from GitHub repo**.
3. İlk seferde Railway GitHub'a erişim izni ister. **Configure GitHub App** deyip `Anonymous-voting` reposuna izin ver.
4. Listeden `Lyahx/Anonymous-voting` reposunu seç.
5. Railway hemen ilk deploy'u başlatır. **Bu ilk deploy büyük ihtimalle hata verir**, çünkü henüz şifreler tanımlı değil. Bu normal, 3. adımda düzelecek.

---

## 2. Build ve start komutlarını kontrol et

Servise tıkla → **Settings** sekmesi → **Build** ve **Deploy** bölümleri.

Railway `package.json`'a bakıp komutları genelde kendisi bulur. Emin olmak için şu değerleri elle yaz:

| Alan | Değer |
|---|---|
| **Build Command** | `npm run build` |
| **Start Command** | `npm start` |
| **Root Directory** | boş bırak (repo kökü) |

- `npm run build` arayüzü `web/dist` klasörüne derler.
- `npm start` sunucuyu `NODE_ENV=production` ile açar. Sunucu `web/dist` varsa arayüzü de kendisi sunar.

**Replicas** ayarı (Settings → Deploy) **1** kalsın.

---

## 3. Ortam değişkenlerini (Variables) gir

Servise tıkla → **Variables** sekmesi → **New Variable** (ya da **Raw Editor** ile hepsini tek seferde yapıştır).

| Değişken | Değer | Açıklama |
|---|---|---|
| `ADMIN_PASSWORD` | güçlü bir şifre | **Zorunlu.** Yoksa sunucu açılmaz. `dev` gibi bir şey kullanma. |
| `ESPADA_PASSWORD` | admin'den farklı güçlü bir şifre | `/espada` kayıt paneli. Boş bırakırsan panel kapalı olur. |
| `SESSION_SECRET` | uzun rastgele bir metin | Boş kalırsa her deploy'da ve yeniden başlamada admin ve espada oturumları düşer. |
| `TRUST_PROXY` | `1` | **Railway'de şart.** Yoksa tüm ziyaretçiler Railway'in proxy IP'siyle görünür. O zaman hız sınırı herkesi tek kişi sayar, `/espada`'da IP'ler anlamsız olur ve bir IP'yi engellemek herkesi engeller. |
| `DB_FILE` | `/data/data.db` | Veritabanı Volume'da dursun (4. adım). |
| `PUBLIC_URL` | `https://<senin-adresin>.up.railway.app` | 5. adımda adresi aldıktan sonra doldur. |

**`PORT`'u girme.** Railway kendisi verir, sunucu da onu kullanır.

Rastgele bir `SESSION_SECRET` üretmek için kendi bilgisayarında terminale şunu yaz ve çıkan metni yapıştır:

```
openssl rand -hex 32
```

Raw Editor'e yapıştırmak için örnek (değerleri kendininkilerle değiştir):

```
ADMIN_PASSWORD=buraya-guclu-sifre
ESPADA_PASSWORD=buraya-baska-guclu-sifre
SESSION_SECRET=openssl-ciktisi-buraya
TRUST_PROXY=1
DB_FILE=/data/data.db
```

Değişkenleri kaydedince Railway **Deploy** düğmesiyle değişiklikleri uygulamanı ister. Volume'u da ekledikten sonra tek seferde deploy etmek daha temiz olur.

---

## 4. Volume (kalıcı disk) ekle

1. Proje ekranında (servis kutusunun durduğu alan) servise sağ tıkla → **Attach Volume**. Ya da **+ New** / `Cmd+K` → **Volume**, ardından bu servisi seç.
2. **Mount Path**: `/data`
3. Kaydet.

`DB_FILE=/data/data.db` ile birlikte veritabanı, onun `-wal`/`-shm` yan dosyaları dahil, bu diske yazılır ve deploy'lar arasında korunur.

> Volume bağlı bir serviste her deploy'da birkaç saniyelik kesinti olur. Railway eski konteyneri kapatmadan yenisini diske bağlayamaz. **Canlı oylama sırasında deploy etme.**

---

## 5. Herkese açık adres al

1. Servis → **Settings** → **Networking** → **Generate Domain**.
2. Railway `xxxx.up.railway.app` gibi bir adres verir.
3. Bu adresi `https://` ile birlikte `PUBLIC_URL` değişkenine yaz, örneğin `https://anonim-oylama-production.up.railway.app`. Sonda `/` olmasın.

`PUBLIC_URL` iki şeyi belirler:
- **QR kodu:** projeksiyondaki QR bu adresi gösterir. Boş kalırsa projeksiyonu açtığın tarayıcının adresini kullanır. O da genelde doğru adres olur, ama boş bırakmamak daha güvenli.
- **Güvenli cookie:** adres `https` ile başlıyorsa admin ve espada cookie'leri `Secure` işaretlenir, yani yalnızca HTTPS üzerinden gönderilir.

Kendi alan adını kullanmak istersen aynı yerde **Custom Domain** ile ekle ve `PUBLIC_URL`'i o adresle güncelle.

---

## 6. Deploy et ve kontrol et

1. Değişiklikleri uygula (**Deploy**). Ya da **Deployments** sekmesinden son deploy'u **Redeploy** et.
2. **Deployments** → son deploy → **View Logs**. Başarılı açılışta şu satırı görmelisin:
   ```
   Anonim oylama: http://localhost:<port>
   ```
   Burada `localhost` yazması normal. Bu, konteynerin içindeki adres.
3. Tarayıcıda kontrol et:
   - `https://<adres>/` → ana sayfa açılıyor.
   - `https://<adres>/admin` → `ADMIN_PASSWORD` ile giriş yapılabiliyor.
   - Bir oda oluştur, telefondan QR'ı okut ve odaya gir.
   - `https://<adres>/espada` → `ESPADA_PASSWORD` ile giriş yap. Telefonun katılımı **gerçek IP'siyle** görünüyor olmalı. Hep aynı ve tuhaf bir IP görüyorsan `TRUST_PROXY=1`'i kontrol et.
4. **Kalıcılık testi:** bir oda oluştur, sonra **Redeploy** et. Oda hâlâ duruyorsa Volume doğru bağlanmış demektir.

---

## 7. Sonraki güncellemeler

GitHub'da `main`'e push ettiğin her commit Railway'de otomatik deploy olur. Volume sayesinde veriler korunur.

Otomatik deploy'u kapatmak ya da başka bir dalı izletmek için: Settings → **Source** bölümü.

**Etkinlik günü önerisi:** oylamadan önce son sürümü push et ve çalıştığını kontrol et. Oylama sırasında push etme, çünkü deploy birkaç saniyelik kesinti yaratır (bkz. 4. adım).

---

## 8. Sorun giderme

| Belirti | Sebep / çözüm |
|---|---|
| Logda `ADMIN_PASSWORD ayarlı değil.` | Variables'ta `ADMIN_PASSWORD` yok ya da boş. Ekle ve tekrar deploy et. |
| Logda `node:sqlite` bulunamadı, `No such built-in module` ya da `DatabaseSync` hatası | Node sürümü eski. Variables'a `RAILPACK_NODE_VERSION=22` ekle. Eski build sistemini (Nixpacks) kullanan projelerde bunun yerine `NIXPACKS_NODE_VERSION=22`. Sonra tekrar deploy et. |
| Build'de `vite: not found` | Dev bağımlılıkları kurulmamış. Variables'ta `NODE_ENV=production` tanımladıysan sil. `npm start` bunu zaten kendisi ayarlıyor. |
| Site açılıyor ama `/admin` ya da `/r/KOD` sayfası boş veya 404 | Build Command çalışmamış, `web/dist` oluşmamış. Build Command'ın `npm run build` olduğunu kontrol et. |
| Her deploy'dan sonra odalar kayboluyor | Volume yok, ya da `DB_FILE` Volume'un yolunu göstermiyor. Mount Path `/data`, `DB_FILE` `/data/data.db` olmalı. |
| Her deploy'dan sonra admin oturumu düşüyor | `SESSION_SECRET` boş. Bir değer ver. |
| `/espada`'da herkes aynı IP | `TRUST_PROXY=1` eksik. |
| Katılımcılar "Çok fazla istek" alıyor | Yine `TRUST_PROXY=1` eksik. Herkes tek IP sayıldığı için hız sınırı hepsine birden uygulanıyor. |
| `/espada` "Panel kapalı" diyor | `ESPADA_PASSWORD` tanımlı değil. |
| Bağlı katılımcı sayısı iki katı ya da tutarsız | Replicas 1'den fazla. 1'e indir. |

---

## 9. Yedek ve gizlilik

- **Yedek:** Volume'un ayarlarında **Backups** bölümü varsa otomatik yedeği aç. Önemli bir etkinlikten sonra admin panelinden her odanın **CSV**'sini indirmek de basit bir yedek olur.
- **Kişisel veri:** `/espada` katılımcıların IP adreslerini ve cihaz bilgilerini 30 gün saklar (oyları değil). Etkinlikte katılımcılara bunu söylemen KVKK açısından iyi olur. İşin bitince `/espada`'dan **Tümünü sil** ile kayıtları temizleyebilirsin.
- **Yerel veriler:** bilgisayarındaki `data.db` Railway'e gitmez. Orada sıfır bir veritabanıyla başlarsın. Şablonlarını Railway'deki admin panelinden yeniden oluşturman gerekir.
