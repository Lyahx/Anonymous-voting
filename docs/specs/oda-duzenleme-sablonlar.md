# Oda düzenleme + şablonlar

**Amaç:** Odalar sonradan düzenlenebilsin. Odanın kurulumu şablon olarak saklanabilsin, şablon düzenlenip yeni odalar ondan açılabilsin. Bir oda yanlışlıkla silinirse kurulumu kaybolmasın.

## Nasıl çalışır
1. **Oda düzenleme** (admin oda sayfası):
   - Başlık her zaman düzenlenebilir.
   - Hiç oy almamış bir soru veya takımın metni, seçenekleri ve `max_n` değeri düzenlenebilir.
   - Hackathon kriterleri yalnızca odada hiç puan yokken düzenlenebilir.
   - Oyu olan soruda düzenle butonu görünmez. Sunucu da isteği reddeder.
2. **"Şablon olarak kaydet"** (oda sayfasında buton): odanın kurulumu şablonlara kopyalanır. Kurulum = başlık, tip, kriterler, max katılımcı, sorular/takımlar ve seçenekleri. Oylar kopyalanmaz.
3. **Oda silinince:** kurulum otomatik olarak "<oda adı> (silindi)" adıyla şablonlara düşer, sonra oda ve oyları silinir. Onay metni: "Oylar silinecek, kurulum şablonlara kaydedilecek."
4. **Şablonlar** (Odalar sayfasında "Şablonlar" bölümü):
   - Liste: ad, tip, soru/takım sayısı. Her satırda "Düzenle" ve "Sil" (onaylı, kalıcı).
   - Düzenleme sayfası `/admin/templates/:id`: başlık, tip, kriterler, max katılımcı, soru/takım listesi. Soru/takım eklenir, silinir, düzenlenir, **Kaydet** ile saklanır. Bu şablondan önceden açılmış odalar değişmez.
5. **Şablondan oda açma:** oluşturma formunda "Şablon" seçimi (varsayılan "Boş"). Seçilince başlık, tip, kriterler ve max şablondan forma dolar ve değiştirilebilir. Oda yeni kodla açılır, sorular taslak olarak kopyalanır. Şablon yerinde kalır.

## Edge case'ler
- Şablon odayla aynı doğrulamadan geçer (kriter kuralları, soru tipine göre seçenek kuralları). Hackathon şablonunda yalnız takım, klasikte yalnız soru.
- Tipe uymayan sorular içeren şablon kaydedilemez (400, hata mesajı).
- Düzenlenen soru tam o sırada oy alırsa sunucu 409 "Bu soru oy aldı, düzenlenemez." döner (kontrol ve güncelleme aynı transaction'da).

## Kapsam dışı
Silinen odanın oylarını geri getirmek (çöp kutusu), hazır örnek şablonlar, şablonu odaya geri yükleyip listeden kaldırmak, oda–şablon senkronu, soru tipini düzenlemek.

## Varsayımlar
- Şablon adı tekil değil, 1–120 karakter.
- Şablondan açılan odada max katılımcı şablondan gelir, formdan değiştirilebilir.
- Soru tipi düzenlemede değişmez; tipi değiştirmek için silip yeniden eklenir.

## Teknik notlar (sözleşme)
- **DB** (`server/db.js`): `CREATE TABLE IF NOT EXISTS templates(id INTEGER PRIMARY KEY, title TEXT NOT NULL, setup TEXT NOT NULL)`. `setup` JSON: `{kind, criteria, max_voters, polls: [{type, question, options, max_n}]}`. Mevcut `data.db` bozulmaz (yalnız yeni tablo).
- **Saf doğrulama** (`server/results.js`, testli):
  - `validPoll(kind, criteria?, body)` → `{type, question, options, max_n}` ya da `{error: '<Türkçe mesaj>'}`. Bugünkü `POST /api/admin/rooms/:id/polls` içindeki kurallar buraya taşınır ve o uç bunu kullanır (davranış aynı kalır).
  - `validSetup(body)` → `{title, kind, criteria, max_voters, polls}` ya da `{error}`. Başlık 1–120, tip, kriterler (`validCriteria`), max (bugünkü `maxVoters` kuralı), her soru `validPoll` ile. 0 soru serbest, en fazla 100 soru.
- **API** (hepsi admin cookie'si ister):
  - `GET /api/admin/templates` → `[{id, title, kind, polls: <sayı>}]`, en yeni önce.
  - `GET /api/admin/templates/:id` → `{id, title, kind, criteria, max_voters, polls: [...]}`; yoksa 404.
  - `PUT /api/admin/templates/:id` body = setup + title → 204; geçersiz 400 `{error}`; yoksa 404.
  - `DELETE /api/admin/templates/:id` → 204.
  - `POST /api/admin/rooms/:id/template` → 201 `{id}`. Odanın kurulumundan şablon (ad = oda adı).
  - `DELETE /api/admin/rooms/:id` → tek transaction'da "<ad> (silindi)" şablonu oluşturur, sonra odayı siler. Oda yoksa 204 (bugünkü gibi).
  - `POST /api/admin/rooms` → isteğe bağlı `template_id`. Verilirse şablonun soruları aynı transaction'da `draft` olarak, sırasıyla kopyalanır; şablon yoksa 404. Başlık/tip/kriterler/max body'den gelir (UI şablondan doldurur); şablon soruları body'deki tiple uyuşmazsa 400.
  - `PATCH /api/admin/rooms/:id` → body'de hangi anahtar varsa o güncellenir: `title`, `max_voters`, `criteria`. `criteria` yalnız hackathon odasında ve odada hiç ballot yokken; aksi 409 "Puan verilmiş odada kriterler değişmez."
  - `PATCH /api/admin/polls/:id` → `{question, options, max_n}`; tip değişmez, `validPoll` ile doğrulanır. Ballot varsa 409 "Bu soru oy aldı, düzenlenemez."
  - Değişikliklerden sonra mevcut `notify(roomId, true)` çağrılır ki seçmen ve admin yenilensin.
- **UI:** `GET /api/admin/rooms/:id` zaten `polls[].result.total` döndürüyor; düzenle butonu `total === 0` iken görünür, kriter düzenleme tüm takımların toplamı 0 iken.

## Fazlar (her biri ayrı commit)
1. **Sunucu:** tablo, `validPoll`/`validSetup` + testler, yukarıdaki uçlar.
2. **Oda sayfası** (`web/src/admin/Room.jsx`): başlık/kriter/soru düzenleme, "Şablon olarak kaydet".
3. **Şablonlar** (`web/src/admin/Rooms.jsx`, yeni `web/src/admin/Template.jsx`, `web/src/main.jsx`): liste, düzenleme sayfası, formda şablon seçimi, yeni silme onayı.

## Bitti sayılması için
- [x] Oyu olmayan sorunun metni ve seçenekleri değiştirilip kaydediliyor, seçmen yeni hâlini görüyor.
- [x] Oyu olan soruda düzenle butonu yok; sunucuya doğrudan istek reddediliyor.
- [x] Oda başlığı her zaman değişiyor; kriterler yalnız puan yokken değişiyor.
- [x] "Şablon olarak kaydet" sonrası şablon listede, aynı sorular/takımlarla.
- [x] Oy almış oda silinince "<ad> (silindi)" şablonu oluşuyor; ondan açılan yeni odada aynı sorular taslak, oy yok.
- [x] Şablon düzenleme sayfasında soru eklenip silinip kaydediliyor; yenileyince duruyor.
- [x] Şablon düzenlenince ondan önceden açılmış oda değişmiyor.
- [x] Mevcut `data.db` bozulmadan açılıyor, `npm test` geçiyor.
