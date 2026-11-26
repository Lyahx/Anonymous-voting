# Hackathon odası

**Amaç:** Hackathonda takımlar sırayla sunum yapar, katılımcılar her takımı birkaç kriterde anonim puanlar. Moderatör aktif takımı admin panelinden yönetir. Sıralamayı sadece admin görür.

## Nasıl çalışır
1. Admin oda oluştururken tip seçer: **Klasik** (bugünkü) ya da **Hackathon**. İki tipte de isteğe bağlı **max katılımcı** alanı var.
2. Hackathon odasında admin kriterleri girer: ad, min, max, adım (ör. Teknik 1–10 adım 1, Sunum 0–5 adım 0.5).
3. Hackathon odasında soru ekleme yerine takım ekleme (sadece takım adı). Her takımda **Oylamayı aç / Kapat**, üstte **Sonraki takım** (sıradaki hiç açılmamış takımı açar, açık olanı kapatır).
4. Seçmen aktif takımın adını ve kriterleri görür, her kritere değer seçip gönderir. Tüm kriterler zorunlu, gönderilen puan değiştirilemez. Takım kapanınca "Sıradaki takımı bekle" ekranı.
5. Admin her takım için kriter ortalamalarını, oy sayısını ve toplam puanı canlı görür. Toplam: her kriterin ortalaması 0–100'e çevrilir `(ort - min) / (max - min) * 100`, bunların ortalaması alınır. Takımlar bu puana göre sıralı. CSV aynı verileri içerir.
6. Projeksiyon: QR, oda kodu, aktif takım adı, "X / Y katılımcı puan verdi". Puan yok.

## Edge case'ler
- Oda dolu: yeni token alacak kişi `409 Oda dolu.` alır; geçerli token'ı olan yeniden girebilir. Max boşsa sınır yok.
- Kriterler oda oluşturulduktan sonra değişmez.
- Oy almamış takım sıralamada "oy yok", en altta.
- Adım dışı değer (adım 0.5 iken 3.3) sunucuda reddedilir.

## Kapsam dışı
Kriter ağırlığı, kendi takımına oy engeli, puan değiştirme, sonuçları seçmene/projeksiyona göstermek, hackathon odasında klasik soru.

## Varsayımlar
- Kriterin değer sayısı ≤ 11 ise butonlar (mevcut `.scale` gibi), fazlaysa slider.
- Max katılımcı admin oda sayfasından sonradan değiştirilebilir.
- Takım sırası eklenme sırası (`position`).
- Hackathon odasına klasik soru, klasik odaya takım eklenemez.

## Teknik notlar (sözleşme)
- `rooms` yeni kolonlar: `kind TEXT NOT NULL DEFAULT 'classic'` (`classic|hackathon`), `criteria TEXT NOT NULL DEFAULT '[]'` (JSON `[{name,min,max,step}]`), `max_voters INTEGER` (NULL = sınırsız). Mevcut `data.db` için `PRAGMA table_info(rooms)` ile eksik kolonları `ALTER TABLE ADD COLUMN` eden, tekrar çalıştırılabilir migration.
- Takım = `polls` satırı, `type = 'team'`, `question` = takım adı, `options = '[]'`. Kriterler odadan gelir; `validate(poll, p)` ve `tally(poll, payloads)` imzaları korunur, takım poll nesnesine `criteria` eklenir (ör. `pollsOf`/`toPoll` odanın kriterlerini ekler).
- Takım payload'ı: kriter sayısı uzunluğunda sayı dizisi; her değer `min..max` arasında ve `(v - min) / step` tam sayı (kayan nokta toleransıyla).
- Kriter doğrulama: 1–10 kriter, ad 1–50 karakter, sonlu sayılar, `min < max`, `step > 0`, `(max - min) / step` tam sayı ve ≤ 100.
- `max_voters`: boş/null ya da 1–10000 tam sayı.
- `team` için `revealed` durumu yok.
- API: `POST /api/admin/rooms` `{title, kind, criteria, max_voters}`; `PATCH /api/admin/rooms/:id` `{max_voters}`; `POST /api/admin/rooms/:id/polls` hackathon odasında `{question}` → takım; `POST /api/admin/rooms/:id/next` (açılacak takım yoksa 409).

## Feat'ler (her biri ayrı commit)
1. **Max katılımcı**: kolon + migration, join'de sınır, oluşturma formunda alan, admin oda sayfasında düzenleme. Klasik ve hackathon.
2. **Hackathon sunucu**: `kind`/`criteria`, `team` tipi validate/tally + testler, oda oluşturma doğrulaması, takım ekleme, `next`, CSV.
3. **Hackathon admin arayüzü**: oluşturma formunda tip + kriter editörü, oda sayfasında takım listesi, Sonraki takım, sıralama.
4. **Hackathon seçmen + projeksiyon**: takım puanlama pusulası, bekleme ekranı, projeksiyonda aktif takım.

## Bitti sayılması için
- [x] Admin, 3 kriterli (farklı aralıklı) hackathon odası oluşturabiliyor.
- [ ] Max 2 kişilik odaya 3. tarayıcı "Oda dolu" görüyor; ilk ikisi yenileyince giriyor.
- [ ] "Sonraki takım" sırayla açıyor, öncekini kapatıyor; kapatılan takım tekrar açılabiliyor.
- [x] Seçmen tüm kriterleri doldurmadan gönderemiyor; aynı takıma ikinci kez puan veremiyor.
- [x] Admin panelinde takımlar 0–100 puana göre sıralı, kriter ortalamaları görünüyor; CSV'de aynısı.
- [x] Projeksiyon ve seçmen ekranında puan görünmüyor.
- [ ] Klasik odalar ve mevcut `data.db` bozulmadan çalışıyor, `npm test` geçiyor.
