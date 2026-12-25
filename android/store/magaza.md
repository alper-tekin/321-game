# Play Store metinleri (taslak)

**Uygulama adı (en çok 30):** 3-2-1 Futbol

**Kısa açıklama (en çok 80):** Arkadaşına ya da bilgisayara karşı dokuz futbol bilgi oyunu.

**Tam açıklama:**

3-2-1 Futbol, iki kişilik futbol bilgi yarışmasıdır. Oda kur, dört haneli kodu ya da davet linkini arkadaşına gönder, maç başlasın. Yanında kimse yoksa bilgisayara karşı üç zorluk seviyesinde oyna. Hesap açmak gerekmez.

Dokuz oyun:
• Klasik: İki takım seçilir, ikisinde de oynamış futbolcuyu ilk yazan kazanır.
• Ülke: Bir takım ve bir ülke; ikisine de uyan futbolcuyu bul.
• XOX: Satıra ve sütuna uyan futbolcularla üçle.
• Kariyer: Kulüpler teker teker açılır, futbolcuyu ilk sen tanı.
• Zincir: Öncekiyle aynı takımda oynamış birini söyle, zinciri koparma.
• Ortak takım: İki futbolcunun buluştuğu takımı bul.
• Takım bilmecesi ve Futbolcu bilmecesi: Gizli adı altı denemede çöz.
• İlk 11: Gerçek bir maçın kadrosunu soyadı soyadı tamamla.

1.600’den fazla kulüp ve 120.000’den fazla futbolcu. Küçük yazım hataları kabul edilir.

Reklam yok. Oynamak için internet gerekir.

Bu uygulama hiçbir kulüp, lig ya da federasyonla bağlantılı değildir.

---

**Kategori:** Oyun, Bilgi yarışması (Trivia) · **Dil:** Türkçe · **Ücretsiz, reklamsız**

**Gizlilik politikası adresi (yayından sonra açılır):** https://three21-futbol-j61h.onrender.com/gizlilik.html

**Görseller:** `ikon-512.png`, `tanitim-1024x500.png`, `ekran-*.png` (öne çıkan görsel ve telefon ekranları)

## Veri güvenliği formu için (koda göre, 25 Aralık 2026)

- Hesaplar canlıda kapalıyken: hesap bilgisi toplanmaz. Oyuncunun yazdığı ad ve oyun içi cevaplar sunucuda işlenir.
- Hesaplar açılınca: kullanıcı kimliği (kullanıcı adı) ve uygulama etkinliği (maç geçmişi, puan) toplanır. Hesap uygulama içinden silinir; Play ayrıca hesap silme isteği için bir web adresi ister.
- Aktarım şifreli. Reklam ya da ölçüm kütüphanesi yok. İzinler: internet ve titreşim.

## Senin yapacakların

1. İkonu ve paket adını onayla. Paket adı `com.alpertekin.ucikibir` ilk yüklemeden sonra değişmez.
2. Yükleme anahtarını oluştur, `android/keystore.properties` dosyasını yaz, `gradlew bundleRelease` ile imzalı paketi al.
3. Play Console'da uygulamayı oluştur, bu metinleri ve görselleri gir, paketi kapalı teste yükle. Yeni kişisel hesaplarda en az 12 testçi 14 gün kesintisiz katılmalı.
4. Play Console'daki imza parmak iziyle `/.well-known/assetlinks.json` eklenince davet linkleri uygulamada açılır.
