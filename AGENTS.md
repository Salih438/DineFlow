# Proje Kuralları (AGENTS.md)

Bu dosya, repodaki tüm geliştirmelerde uyulması gereken bağlayıcı kuralları tanımlar.

## Arayüz ve Responsive Tasarım
- **Mobil öncelikli:** `360px` taban alınmalı; `360px`, `390px`, `768px` ve `1280px` genişliklerde sorunsuz çalışmalıdır.
- **Yatay kaydırma yok:** Hiçbir sayfada yatay taşma (`overflow-x`) oluşmamalıdır.
- **Dokunma ve okunabilirlik:** Etkileşimli dokunma hedefleri en az `44px × 44px`, `input` yazı boyutu en az `16px` olmalıdır.
- **Rol ekran öncelikleri:** Müşteri (`/menu`) ve garson/mutfak (`/staff`) ekranları telefon öncelikli; kasa (`/cashier`) ve yönetici (`/admin/*`) ekranları tablet/masaüstünde rahat, telefonda da tam kullanılabilir olmalıdır.
- **Stil sistemi:** Mevcut `src/app/globals.css` düzeni kullanılmalıdır; yeni bir UI kütüphanesi eklenmemelidir.
- **Durum görünümleri:** Her ekranda yükleniyor (`LoadingSkeleton`), hata (`role="alert"`) ve boş (`EmptyState`) durumları bulunmalıdır.

## Güvenlik ve Mimari
- **Sunucu doğrulaması:** Yetki, aktiflik (`isActive`), rol ve fiyat/tutar kontrolleri her zaman sunucu tarafında yapılmalıdır; yalnızca arayüzde buton gizlemek yeterli değildir.
- **Kapsamlı API koruması:** Tüm korumalı API uç noktaları ortak oturum/yetki yardımcısı üzerinden veritabanı destekli doğrulama yapmalıdır.

## Veritabanı ve Git Kuralları
- **Yasaklı komutlar:** `prisma migrate dev`, `prisma migrate reset`, `prisma db push` yasaktır.
- **Veritabanı değişikliği onayı:** Veritabanına yazan veya migration uygulayan herhangi bir komuttan önce kullanıcıdan açık onay alınmalıdır.
- **Commit:** Otomatik `git commit` atılmamalıdır.
