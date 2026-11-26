# /espada: kayıt paneli

**Amaç:** Odaya kim, hangi IP ve cihazdan girdi; admin paneline kim girmeye çalıştı ve ne yaptı; hangi istekler engellendi. Bunları tek panelde görmek ve gerekirse bir IP'yi engellemek.

## Kaydedilenler
Her kayıtta zaman, IP, user-agent ve varsa oda bulunur.

| kind | ne zaman | detail |
|---|---|---|
| `join_new` | yeni token verildi | — |
| `join_back` | geçerli token'la yeniden katılım | — |
| `join_full` | "Oda dolu" (409) | — |
| `join_bad_code` | oda kodu bulunamadı (404) | `{code}` |
| `admin_login_ok` / `admin_login_fail` | admin girişi | — |
| `admin_logout` | admin çıkışı | — |
| `admin_action` | `/api/admin/*` altında GET dışı her istek + CSV indirme | `{method, path, status}` |
| `rate_limited` | hız sınırı (429) | `{limit: '<ad>'}` |
| `banned` | engelli IP'den istek (403) | `{method, path}` |
| `espada_login_ok` / `espada_login_fail` | panel girişi | — |
| `espada_action` | engelleme, engel kaldırma, kayıt silme | `{action, ip?, deleted?}` |

## Kaydedilmeyenler (gizli oy için, kesin kural)
- `POST /api/polls/:id/vote` hiçbir koşulda (başarılı, 409, 429 dahil) kaydedilmez. Bu uçta `limit` 429 döndürse bile `rate_limited` yazılmaz.
- Seçmen tarafında `join` dışındaki istekler: `/api/rooms/:code/state`, `/api/rooms/:code/events`.
- Hiçbir kayıtta oy içeriği, token, token hash'i ya da soru id'si bulunmaz.

## Panel (`/espada`)
- **Giriş:** `ESPADA_PASSWORD` ortam değişkeniyle, admin'den ayrı bir imzalı cookie (`espada`). Değişken tanımlı değilse tüm `/api/espada/*` uçları 404 döner ve panel "kapalı" der.
- **Özet kartları** (o anki filtreye göre):
  - toplam olay ve tekil IP sayısı
  - başarısız admin girişleri
  - en çok `join_new` yapan ilk 10 IP (çoklu hesap şüphesi)
  - cihaz dağılımı (mobil/masaüstü, tarayıcı; user-agent'tan basit regex)
- **Kayıt tablosu:** en yeni kayıt üstte, sayfa başına 200, "Daha fazla" ile devam. Filtreler: olay türü, oda, IP (içinde geçen), tarih aralığı. IP'ye tıklayınca o IP'ye göre filtrelenir.
- **Engelleme:** satırdan veya elle IP girerek "Engelle" (isteğe bağlı not). Engelli IP listesinde "Kaldır" düğmesi olur.
- **Silme:** "Filtredekileri sil" ve "Tümünü sil", ikisi de onaylı. 30 günden eski kayıtlar açılışta ve saatte bir otomatik silinir.
- Panelin üstünde not: proxy arkasında gerçek IP için `TRUST_PROXY=1`.

## Edge case'ler
- Engelli IP `/api/espada/*` dışındaki tüm `/api` uçlarına 403 "Erişim engellendi." alır. `/espada` engelden muaf olduğu için kendi IP'ni engellersen geri açabilirsin.
- User-agent 300 karaktere kısaltılır.

## Kapsam dışı
IP'den konum bulma, statik sayfa ziyaretleri, oy kayıtları.

## Teknik notlar (sözleşme)
- **DB:**
  - `logs(id INTEGER PRIMARY KEY, at INTEGER NOT NULL /* ms */, kind TEXT NOT NULL, ip TEXT, ua TEXT, room_id INTEGER /* FK yok: oda silinse de kayıt kalsın */, room_code TEXT, detail TEXT /* JSON */)`, index `(at)`.
  - `bans(ip TEXT PRIMARY KEY, at INTEGER NOT NULL, note TEXT)`.
- **API** (`/api/espada`, login/logout/status dışında hepsi espada cookie'si ister):
  - `GET /status` → `{enabled, authed}`
  - `POST /login {password}` (hız sınırlı) → 204 / 401
  - `POST /logout` → 204
  - `GET /logs?kind=&room=&ip=&from=&to=&before=<id>` → `{logs: [{id, at, kind, ip, ua, room_id, room_code, detail}], next: <id|null>}`. `room` = oda kodu; `from`/`to` = ms.
  - `GET /summary?<aynı filtreler>` → `{total, ips, adminFails, topJoiners: [{ip, n}], devices: [{label, n}]}`
  - `DELETE /logs?<filtreler>` → `{deleted}`. Filtre yoksa hepsi silinir; UI "Tümünü sil"i ayrıca onaylatır.
  - `GET /bans` → `[{ip, at, note}]`
  - `POST /bans {ip, note?}` → 204
  - `DELETE /bans/:ip` → 204
- `kinds` listesi UI'da sabit; etiketler Türkçe.

## Fazlar
1. **Sunucu:** tablolar, kayıt alma, engelleme ara katmanı, uçlar, temizlik, `.env.example`. Testler.
2. **Panel arayüzü:** `web/src/espada/Espada.jsx` + route.

## Bitti sayılması için
- [ ] Odaya katılınca panelde IP, cihaz ve oda bilgisiyle "katıldı" kaydı çıkıyor. Aynı token'la tekrar girince "geri döndü" yazıyor.
- [ ] Yanlış admin şifresi "başarısız giriş" olarak, oda silme "admin işlemi" olarak görünüyor.
- [ ] Oy verildiğinde hiçbir kayıt oluşmuyor.
- [ ] Filtreler ve IP'ye tıklayarak filtreleme çalışıyor, özet kartları doğru sayıyor.
- [ ] Engellenen IP odaya giremiyor (403), engel kaldırılınca giriyor. `/espada` engelden muaf.
- [ ] "Filtredekileri sil" ve "Tümünü sil" çalışıyor. 30 günden eski kayıt otomatik siliniyor.
- [ ] `ESPADA_PASSWORD` yokken `/espada` kapalı, `npm test` geçiyor.

---

# Ek: IP kartları + oy katılım özeti (onaylandı)

## Nasıl çalışır
1. `join_new` / `join_back` anında token ile IP eşleşmesi `voter_ips(room_id, token_hash, ip, at)` tablosuna yazılır (PK: room_id, token_hash, ip; oda silinince CASCADE). Oy anında hiçbir şey yazılmaz. Katılım `receipts`'ten okunur (saatsiz).
2. Panelde tablo yerine IP kartları (son görülen üstte, sayfa başına 100, "Daha fazla"):
   - IP, "Engelli" etiketi, Engelle/Kaldır
   - cihaz etiketleri ("Mobil · Safari"), ilk/son görülme, olay sayısı
   - Odalar: oda kodu + adı; o IP'den gelen her token #1, #2… olarak: "Puan verdi: A, B · Vermedi: C". "Vermedi" = odanın hiç açılmış (draft olmayan) sorularından oy verilmeyenler. Listeler soru sırasına (position) göre; token sırası rastgele değil, ilk görülme sırası.
   - "Olayları göster": o IP'nin log satırları, yeniden eskiye.
3. Filtreler ve özet kartları kalır, kartları da filtreler.

## Gizli oy
- Kartta oyun zamanı, içeriği, token ya da hash yok. Puan verenlerin sırası gösterilmez.
- Oy isteği hâlâ hiçbir log satırı üretmez (mevcut test korunur).

## Silme
- `voter_ips` 30 günden eski satırlar otomatik silinir.
- "Tümünü sil" `voter_ips`'i de boşaltır; "Filtredekileri sil" yalnız `logs`.

## API
- `GET /api/espada/people?<log filtreleri>&before=<ms>` → `{people: [{ip, first, last, events, devices: [label], banned, rooms: [{code, title, tokens: [{n, voted: [question], missed: [question]}]}]}], next: <ms|null>}`. Kişi listesi filtreye uyan log satırlarından IP bazında gruplanır, `last` azalan; `before` = önceki sayfanın son `last` değeri.

## Varsayımlar
- Bu değişiklikten önce katılanların IP eşleşmesi olmadığı için katılımları boş görünür.

## Bitti sayılması için
- [ ] Puan verince o IP'nin kartında "Puan verdi: <takım>" görünüyor; saat ya da puan yok.
- [ ] Aynı IP'den iki tarayıcı #1 ve #2 olarak ayrı.
- [ ] "Olayları göster" o IP'nin kayıtlarını açıyor.
- [ ] Oy verme log satırı üretmiyor (test).
- [ ] "Tümünü sil" eşleşmeleri de siliyor.
