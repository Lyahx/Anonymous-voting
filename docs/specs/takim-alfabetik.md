## Hackathon takımları alfabetik sıralı

**Amaç:** Hackathon takımları her zaman A-Z sıralı dursun; "Sonraki takım" da bu sırayla açsın.

**Nasıl çalışır:**
1. Oda sayfası: takım eklenince/adı değişince sunucu odadaki takımların `position`'ını alfabetik yeniden numaralar.
2. Şablondan oda açma ve şablon kaydı: `validSetup` hackathon takımlarını sıralar.
3. Şablon sayfası: ekleme/düzenlemede ve sayfa açılışında liste alfabetik.

**Edge case'ler:** Açılmış/bitmiş takımlar da yeniden numaralanır ("Sonraki takım" ilk draft'ı seçtiği için sorun yok). Klasik odalar etkilenmez.

**Kapsam dışı:** Elle sıralama, "A-Z" butonu, klasik oda sıralaması.

**Varsayımlar:** Türkçe harf sırası (`localeCompare('tr', {sensitivity: 'base'})`). Mevcut odalar ilk ekleme/isim değişikliğinde sıralanır.

**Bitti sayılması için:**
- [x] Zeta, Alfa, Çınar, Cem eklenince liste Alfa, Cem, Çınar, Zeta
- [x] "Sonraki takım" bu sırayla açıyor
- [x] İsim değişince yeri de değişiyor
- [x] Şablon sayfası ve şablondan açılan oda sıralı
- [x] Klasik odada sıra değişmiyor
