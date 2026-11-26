# Bağlı katılımcı sayısı + başlamadan önce / bittikten sonra ekranları

**Amaç:** Admin odada şu an kaç seçmen olduğunu görsün. Seçmen oylama başlamadan önce ve bütün sorular bittikten sonra bunu anlatan ayrı bir ekran görsün.

## Nasıl çalışır
1. **Sayı:** Admin oda sayfasındaki "X katılımcı bağlandı" satırı `12 bağlı · 15 katıldı` olur (max varsa `15 / 20 katıldı`).
   - **Bağlı:** seçmen sayfası şu an açık olan kişiler. Aynı token'la açılan iki sekme tek kişi sayılır.
   - **Katıldı:** bugünkü `voters` sayısı.
   - Biri girince ya da çıkınca sayı sayfa yenilenmeden değişir.
2. **Oda evresi:** Seçmen `state` yanıtında `phase` alanı gelir:
   - `waiting`: daha hiç soru veya takım açılmadı (hepsi `draft` ya da hiç soru yok).
   - `ended`: en az bir soru var, açık soru yok ve `draft` soru kalmadı.
   - `running`: geri kalan her durum.
3. **Seçmen ekranları** (açık soru yokken):
   - `waiting`: "Oylama birazdan başlayacak". Radar animasyonu kullanılır.
   - `running`: bugünkü "Sıradaki takım/soru bekleniyor" ekranı.
   - `ended`: "Oylama bitti, teşekkürler". Mühür (Seal) tarzında görünür. Klasik odada açıklanan sonuçlar altında kalır.

## Edge case'ler
- Oylama bittikten sonra yeni soru eklenir ya da kapalı bir soru yeniden açılırsa ekran kendiliğinden `running`'e döner.
- Sekme kapanınca ya da bağlantı koparsa kişi bağlı sayısından düşer, katıldı sayısı değişmez.
- Admin ve projeksiyon bağlantıları (`a:` kanalı) sayılmaz.

## Kapsam dışı
Projeksiyon ve oda listesindeki sayılar, seçmenin sayıyı görmesi, elle "Oylamayı bitir" butonu.

## Varsayımlar
- Token, seçmen SSE URL'inde gider (`/api/rooms/:code/events?t=<token>`). Sunucu yalnız hash'ini bellekte tutar. Geçersiz ya da eksik token'la gelen bağlantı sinyal alır ama sayılmaz.
- Bağlı sayısı bellekte tutulur. Sunucu yeniden başlayınca tarayıcılar yeniden bağlanır (`retry: 3000`) ve sayı düzelir.

## Teknik notlar (sözleşme)
- `server/results.js`: saf `phaseOf(polls)` → `'waiting' | 'running' | 'ended'`. Testi `server/results.test.js` içinde.
- `server/index.js`: `online` = `Map<roomId, Map<tokenHash, bağlantıSayısı>>`. Seçmen SSE'si açılınca/kapanınca güncellenir ve `notify(roomId, false)` çağrılır (admin yenilensin). `onlineCount(roomId)` = iç map'in boyutu.
- `GET /api/admin/rooms/:id` yanıtına `online` (sayı) eklenir. `GET /api/rooms/:code/state` yanıtına `phase` eklenir.
- `web/src/pages/Room.jsx`: `useLive` URL'i token'ı içerir. Token ilk `join`'den sonra belli olduğu için URL token'a bağlıdır.

## Fazlar (her biri ayrı commit)
1. **Sunucu:** `phaseOf` + test, bağlı takibi, `online` ve `phase` alanları.
2. **Admin arayüzü:** `web/src/admin/Room.jsx` sayı satırı.
3. **Seçmen ekranları:** `web/src/pages/Room.jsx` evre ekranları + SSE URL'ine token.

## Bitti sayılması için
- [ ] 2 tarayıcıda seçmen sayfası açıkken admin "2 bağlı · 2 katıldı" görüyor. Biri sekmeyi kapatınca, sayfa yenilenmeden "1 bağlı · 2 katıldı" oluyor.
- [x] Aynı seçmen iki sekme açınca bağlı sayısı 1 artıyor, 2 değil.
- [x] Hiç soru açılmamış odada seçmen "Oylama birazdan başlayacak" görüyor.
- [ ] Sorular arasında bugünkü "sıradaki bekleniyor" ekranı çıkıyor.
- [x] Son soru kapanınca, açılmamış soru da yoksa seçmen "Oylama bitti, teşekkürler" görüyor. Admin yeni soru eklerse bu ekran gidiyor.
- [x] Klasik odada bitiş ekranının altında açıklanan sonuçlar duruyor.
- [x] `npm test` geçiyor.
