# Yapılacaklar / atlananlar

Hız için ertelenen testler ve bilinen açıklar. Bir madde kapatılınca silinsin.

## Doğrulanmadı (test edilmedi)

### Şablonlar sayfası (`feat: şablonlar sayfası`)
Klasik oda akışı headless Chrome'da denendi ve geçti: silince şablon oluşması, şablonu düzenleyip kaydetme, şablondan oda açma, şablon silme. Test, durdurma isteği gelmeden yarıda kaldı. Eksik kalanlar:
- [ ] Hackathon şablonu: şablon sayfasında kriterlerin yüklenmesi, düzenlenip kaydedilmesi.
- [ ] Hackathon şablonundan oda açma (form kriterlerle doluyor, takımlar taslak).
- [ ] Görünüm: şablon listesi ve düzenleme sayfasının ekran görüntüsüne bakılmadı. `.room-list` CSS seçicisi değişti, oda listesinin eskisi gibi göründüğüne bakılmalı.
- [ ] Şablon sayfasında tip değiştirilince, öbür tipte sorular varsa sayfa önceden uyarmıyor; yalnızca Kaydet'te sunucu hatası çıkıyor.

### Oda düzenleme (`feat: oda düzenleme ve şablon olarak kaydet`)
Headless Chrome'da denendi. Eksik kalanlar:
- [ ] Klasik soru düzenleme formu açıkken görünüm (ekran görüntüsüne bakılmadı).
- [ ] Düzenleme sırasında soruya oy gelirse 409 mesajının arayüzde görünmesi.
- [ ] Seçmenin düzenlenmiş soruyu yeni hâliyle görmesi (sunucu `notify` ediyor, ekranda bakılmadı).

### Bağlı katılımcı + evre ekranları
- [ ] Admin sayfasındaki "X bağlı · Y katıldı" satırı tarayıcıda görülmedi (sayılar API'den doğrulandı).
- [ ] Hackathon odasında bekleme ve bitiş ekranları tarayıcıda görülmedi.
- [ ] Sorular arasındaki "sıradaki bekleniyor" ekranı tarayıcıda görülmedi.

## Bilinen açıklar / riskler
- **Bekleme ekranı:** Klasik odada bir sonuç açıklandıktan sonra sorular arasında bekleme ekranı yerine yalnızca "Sonuçlar" listesi görünüyor (eski `closed.length === 0` kuralı). İstenirse tek satırlık değişiklik.
- **Bağlı sayısı:** Bellekte tutuluyor. Sunucu yeniden başlayınca birkaç saniye eksik görünebilir.
- **Oda id'leri:** Odaların id'leri yeniden kullanılıyor (`AUTOINCREMENT` yok). En yüksek id'li oda silinip yenisi açılırsa, eski odanın admin sekmesi açık kalmışsa yeni odayı gösterir.
- **Silme:** Oylar geri gelmez, yalnızca kurulum şablon olarak kalır. Çöp kutusu kapsam dışı.
- **Eşzamanlılık:** Aynı anda gelen düzenleme ve oy istekleri yalnızca transaction tasarımıyla korunuyor, testi yok.
- **Seçmen sekmesi:** Aynı sekmede sayfa yenilenmeden başka bir oda koduna geçilirse eski token kalıyor (önceden de böyleydi).

## Doğrulanmadı: sonradan eklenenler
- [ ] Pusula sadeleştirme, bilgisayarda yan yana kriterler (en fazla 3) ve QR'lı projeksiyon: yalnızca build alındı. Kaydırıcılı kriterlerin 3 sütunda nasıl durduğuna bakılmadı.
- [ ] Şablon satırındaki "Kullan" butonu: yalnızca build alındı.
- [ ] /espada paneli: sunucu testli ve curl ile denendi. Arayüz yalnızca build edildi; giriş, filtreler, mobil görünüm, engelleme ve silme tarayıcıda denenmedi.
- [ ] /espada: 30 günlük otomatik temizlik ve `TRUST_PROXY` arkasında çalışma denenmedi.
