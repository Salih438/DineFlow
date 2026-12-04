# Restoran QR Menü ve Masa Sipariş Sistemi — Kapsamlı Teknik Denetim Raporu

---

## 1. Yönetici Özeti

- **Genel Durum:** Proje; Next.js 15 (App Router), React 19, TypeScript ve Prisma/PostgreSQL (Supabase üzerinde) kullanılarak geliştirilmiş bir QR menü ve masa sipariş sistemidir. Veritabanı veri modeli (`Zone`, `Table`, `TableSession`, `Check`, `Order`, `OrderItem`, `Payment`, `PaymentAllocation`, `StaffUser`, `Shift`, `AuditLog`) ve temel sunucu taraflı fiyat/opsiyon doğrulaması güçlü bir iskelet sunmaktadır. Ancak güvenlik (masa oturumu doğrulaması olmadan statik QR token ile her zaman sipariş verilebilmesi, 4 haneli PIN + atlatılabilir IP rate limit, rota içi savunma derinliği ve oturum iptali eksikliği), eksik kritik iş akışları (vardiya açma/kapama API'sinin olmaması, müşteri sipariş takibi olmaması, personel/kullanıcı yönetimi olmaması, iptal/iade/indirim akışlarının olmaması) ve operasyonel hazırlık eksikleri (migration geçmişi olmaması, test/lint ve güvenlik başlıklarının yokluğu) nedeniyle **üretim ortamına hazır değildir**.
- **Tahmini Tamamlanma Oranı:** **~%58**
  - *Gerekçe:*
    - **Tamamlanan/çalışan çekirdek (%58):** Şema tasarımı, PIN hash'leme ve cookie oturumu, QR ile menü görüntüleme, opsiyonlu sepet/sipariş oluşturma, stok düşümü, personel ekranında kalem durumu ilerletme (`QUEUED→PREPARING→READY→SERVED`), tam/ürün bazlı tahsilatla masa kapama, temel kategori/ürün/masa/QR admin ekranları ve 4–5 saniyelik polling canlı yenileme.
    - **Eksik veya yarım kalan (%42):** Müşteri sipariş durumu takibi (0%), vardiya yönetimi API/UI (0% — seed olmadan kasa kilitleniyor), personel/kullanıcı/PIN yönetimi (0%), masa oturumu bazlı QR güvenliği (0%), iptal/void/ikram/indirim/hesap bölme/masa taşıma akışları (0%), rol bazlı mutfak/garson yetki ayrımı, `prisma/migrations/` geçmişi, otomatik testler, lint, `README.md` ve canlı hata/güvenlik sertleştirmesi.
- **En Kritik 5 Sorun:**
  1. **Statik QR Token ile Kapanmış Masaya veya Başka Müşterinin Adisyonuna Uzaktan Sahte Sipariş (`Kritik`):** `Table.qrToken` sabit olduğu ve masa oturumu bazlı doğrulama bulunmadığı için eski bir QR bağlantısına sahip herkes restoran dışından boş masayı açtırıp mutfağa sahte sipariş gönderebilir veya o masadaki yeni müşterinin açık adisyonuna ürün ekleyebilir (`BLG-01`).
  2. **Vardiya (Shift) Yönetimi Eksikliği Nedeniyle Kasa Tahsilatının Kilitlenmesi (`Kritik`):** `POST /api/cashier/pay` açık `Shift` kaydı şart koşar; ancak uygulamada vardiya açan/kapatan hiçbir API veya UI yoktur (`prisma/seed.ts` dışında). Seed'siz canlı veritabanında veya vardiya kapandığında hiçbir ödeme alınamaz (`BLG-02`).
  3. **Müşteri Sipariş Takibi Akışının Tamamen Eksik Olması (`Yüksek`):** Müşteri sipariş verdikten sonra yalnızca 3.8 saniyelik bir bildirim görür; kendi siparişlerinin mutfak/servis durumunu (`Sırada / Hazırlanıyor / Hazır / Servis Edildi`) veya mevcut masa adisyonunu izleyebileceği ne bir API ne de bir arayüz vardır (`BLG-05`).
  4. **Sipariş İdempotency Eksikliği ve Kasa Ödeme/İptal Kapanış Riskleri (`Yüksek`):** `POST /api/orders` idempotency anahtarı almadığı için ağ tekrarlarında veya çift gönderimde çift sipariş/çift stok düşümü oluşur (`BLG-03`); `POST /api/cashier/pay` ise `VOID`/`CANCELLED` kalemleri filtrelemez, ödeme anında yeni sipariş gelirse beklenen tutarı doğrulamaz ve erken ödemede mutfaktaki siparişleri `COMPLETED` yaparak personel ekranından gizler (`BLG-04`).
  5. **Oturum İptalinin Olmaması, Rota İçi Yetki Eksikliği ve Zayıf PIN Kimlik Doğrulaması (`Yüksek`):** `POST /api/cashier/pay` dışındaki hiçbir korumalı uç nokta veritabanından `StaffUser.isActive` veya güncel `role` bilgisini doğrulamaz, 9 korumalı rota dosyası yalnızca `middleware.ts`'ye dayanır (`BLG-06`); ayrıca 4 haneli PIN + spoofing'e açık `x-forwarded-for` rate limit uygulanmaktadır ve sipariş/talep API'lerinde hiç rate limit yoktur (`BLG-07`).

---

## 2. Envanter

### 2.1 Teknolojiler ve Sürümleri ([package.json](file:///c:/Users/Salih/restoran_projesi/package.json))
- **Çerçeve & Arayüz:** `next` `^15.5.9` (yüklü: `15.5.29`), `react` `^19.1.1`, `react-dom` `^19.1.1`, `lucide-react` `^1.82.0`, `qrcode.react` `^4.2.0`
- **Veritabanı & ORM:** PostgreSQL (Supabase üzerinde), `@prisma/client` `^6.19.3`, `prisma` `^6.19.3`
- **Kullanılmayan Bağımlılıklar:** `@supabase/ssr` `^0.12.7`, `@supabase/supabase-js` `^2.119.2` (`src/` ve `prisma/` içinde referans yok)
- **Dil & Geliştirme:** `typescript` `^5.9.3`, `tsx` `^4.23.15`, `dotenv` `^18.0.10`, `@types/node` `^22.20.7`, `@types/react` `^19.2.7`, `@types/react-dom` `^19.2.3`
- **NPM Script'leri (`package.json:24-28`):** `dev`, `build`, `start` (`lint` ve `test` script'leri yok)

### 2.2 Klasör Yapısı
- `prisma/`: `schema.prisma`, `seed.ts` (`migrations/` dizini bulunmuyor)
- `src/middleware.ts`: Rota ve API ön erişim kontrolü
- `src/lib/`: `audit.ts`, `auth.ts`, `money.ts`, `notification-tone.ts`, `prisma.ts`, `request-session.ts`, `staff-pin.ts`
- `src/components/`: `AppShell.tsx`, `EmptyState.tsx`, `LoadingSkeleton.tsx`, `LogoutButton.tsx`
- `src/app/`: Sayfalar, `globals.css`, `layout.tsx` ve `api/` altında 18 route dosyası (24 HTTP işleyici)
- `temp-app/`: Kök dizin içinde ayrı, kullanılmayan bir `create-next-app` şablonu (`tsconfig.json:22`'de `exclude` edilmiş; `next@16.4.6`, `tailwindcss@4.3.3`)

### 2.3 Tüm Sayfalar / Route'lar
- `/` — [src/app/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/page.tsx): Rol bazlı modül kontrol paneli
- `/login` — [src/app/login/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/login/page.tsx): 4 haneli PIN giriş ekranı
- `/menu` — [src/app/menu/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/menu/page.tsx): Müşteri QR menü, opsiyon seçimi, sepet, sipariş ve garson/hesap çağrısı
- `/staff` — [src/app/staff/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/staff/page.tsx): Mutfak & garson canlı sipariş akışı ve masa çağrıları
- `/cashier` — [src/app/cashier/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/cashier/page.tsx): Kasa açık adisyonları, tam/ürün bazlı tahsilat ve hesap çağrıları
- `/admin/menu` — [src/app/admin/menu/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/admin/menu/page.tsx): Günlük ciro özeti, kategori ekleme, ürün ekleme/fiyat/stok durumu/silme
- `/admin/tables` — [src/app/admin/tables/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/admin/tables/page.tsx): Masa ekleme, arşivleme/silme ve yeniden etkinleştirme
- `/admin/qr` — [src/app/admin/qr/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/admin/qr/page.tsx): Masa QR kodlarını görüntüleme ve yazdırma

### 2.4 API Uç Noktaları
- Auth: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- Müşteri / Genel: `GET /api/tables` *(kullanılmıyor)*, `GET /api/menu`, `POST /api/orders`, `POST /api/service-requests`
- Personel: `GET /api/orders`, `PATCH /api/orders/[id]/status`, `GET /api/service-requests`, `PATCH /api/service-requests/[id]`
- Kasa: `GET /api/cashier`, `POST /api/cashier/pay`
- Yönetici: `GET /api/admin/zones`, `POST /api/admin/categories`, `GET /api/admin/menu`, `POST /api/admin/menu`, `PATCH /api/admin/menu/[id]`, `DELETE /api/admin/menu/[id]`, `GET /api/admin/stats`, `GET /api/admin/tables`, `POST /api/admin/tables`, `PATCH /api/admin/tables/[id]`, `DELETE /api/admin/tables/[id]`

### 2.5 Veritabanı Modelleri ([prisma/schema.prisma](file:///c:/Users/Salih/restoran_projesi/prisma/schema.prisma))
21 model ([prisma/schema.prisma:83-402](file:///c:/Users/Salih/restoran_projesi/prisma/schema.prisma#L83-L402)): `Zone`, `Table`, `TableSession`, `Check`, `KitchenStation`, `Category`, `MenuItem`, `ModifierGroup`, `ModifierOption`, `MenuItemModifierGroup`, `Order`, `OrderItem`, `OrderItemModifier`, `StaffUser`, `Shift`, `Payment`, `PaymentAllocation`, `CheckAdjustment`, `AuditLog`, `ServiceRequest`, `LoginAttempt`.
11 enum: `TableStatus`, `TableSessionStatus`, `CheckStatus`, `OrderStatus`, `OrderItemStatus`, `StaffRole`, `ShiftStatus`, `PaymentMethod`, `CheckAdjustmentType`, `ServiceRequestType`, `ServiceRequestStatus`.

### 2.6 Ortam Değişkenleri (`.env` — sadece isimler)
- `DATABASE_URL` (`prisma/schema.prisma:7`) — Supabase PostgreSQL bağlantısı
- `DIRECT_URL` (`prisma/schema.prisma:8`)
- `STAFF_PIN` (kod tabanında kullanılmıyor)
- `ADMIN_PIN` (kod tabanında kullanılmıyor)
- `AUTH_SECRET` (`src/lib/auth.ts:34`, `src/lib/staff-pin.ts:14`)

> **Git Kontrolü:** `.env` dosyası `.gitignore:6` (`.env*`) ile hariç tutulmuştur; `git ls-files .env` ve `git log --all --full-history --stat -- .env` kayıtlarında takip veya commit geçmişi bulunmamıştır. Ancak derleme önbelleği `tsconfig.tsbuildinfo` git tarafından takip edilmektedir.

---

## 3. Mimari, Canlı Güncelleme, Arayüz ve Kalite Değerlendirmesi

### 3.1 Mimari ve Kod Yapısı (Başlık B)
- **Katman Ayrımı:** İş mantığı ve Prisma sorguları doğrudan Next.js API Route Handler'larının içinde yazılmıştır (`orders/route.ts` 352 satır, `cashier/pay/route.ts` 333 satır); ayrı bir domain/servis veya repository katmanı yoktur. Benzer şekilde frontend sayfaları da hem veri çekme, polling, hata yönetimi hem de tüm form/modal arayüzünü tek büyük Client Component dosyasında tutmaktadır (`menu/page.tsx` 672 satır, `cashier/page.tsx` 423 satır, `admin/menu/page.tsx` 402 satır, `staff/page.tsx` 341 satır).
- **Tekrar Eden Kod:**
  - `isRecord(value)` yardımcısı `orders/route.ts`, `cashier/pay/route.ts`, `admin/categories/route.ts`, `admin/menu/route.ts`, `admin/menu/[id]/route.ts`, `admin/tables/route.ts` içinde 6 kez kopyalanmıştır.
  - Polling + `setTimeout` + `active` temizleme döngüsü 6 sayfanın hepsinde (`menu`, `staff`, `cashier`, `admin/menu`, `admin/tables`, `admin/qr`) tekrar edilmiştir.
  - `AppShell.tsx:34` ve `src/app/page.tsx:80` ikisi de ayrı ayrı `/api/auth/me` isteği atar.
- **Kullanılmayan Kod / Dosyalar:** `src/app/api/tables/route.ts` hiçbir yerde çağrılmıyor; `temp-app/` atıl şablon klasörü; `@supabase/ssr` ve `@supabase/supabase-js` kullanılmıyor; `.env`'deki `STAFF_PIN` ve `ADMIN_PIN` kullanılmıyor; `prisma/schema.prisma`'daki `CheckAdjustment`, `Shift` (seed dışında) ve `OrderStatus.CANCELLED` / `OrderItemStatus.VOID` yazma akışları hiç kullanılmıyor.
- **Büyümeye Uygunluk:** Mevcut `TableSession → Check → Order → PaymentAllocation` veri modeli büyümeye elverişlidir; ancak route handler içi servis ayrımı yapılmadığı ve tüm UI tek parça sayfa dosyalarında tutulduğu için yeni özellik (ör. adisyon bölme, indirim, istasyon ekranları) eklemek karmaşıklığı hızla artıracaktır.

### 3.2 Canlı Güncelleme (Başlık I)
- **Yöntem:** WebSocket veya SSE yoktur; tüm ekranlar özyinelemeli `setTimeout` ile **HTTP Short-Polling** kullanır:
  - Müşteri (`/menu`): 5000 ms ([menu/page.tsx:134](file:///c:/Users/Salih/restoran_projesi/src/app/menu/page.tsx#L134))
  - Personel (`/staff`), Kasa (`/cashier`), Admin (`/admin/menu`, `/admin/tables`, `/admin/qr`): 4000 ms
- **Bağlantı Kopması:**
  - `/staff`, `/cashier`, `/admin/*` hata durumunda `syncError` / `connected=false` gösterip 4 saniyede bir yeniden dener; oturum `401`/`403` ile düştüğünde `/login`'e yönlendirmek yerine sürekli `401` polling yapmaya devam eder.
  - **Hata (`menu/page.tsx:128`):** `syncMenu` `useEffect(..., [])` içinde `loading` değişkenini ilk kapanımdan (`true`) okuduğu için ilk yüklemeden sonra oluşan ağ kesintilerinde `menuSyncError` yerine ana `error` state'ini değiştirir.
- **Yetkisiz Dinleme Riski:** Ayrı bir socket kanalı olmadığı için ek socket açığı yoktur; ancak `/api/menu` yalnızca statik `qrToken` istediğinden masa durumu dışarıdan sürekli dinlenebilir.

### 3.3 Arayüz ve Erişilebilirlik (Başlık J)
- **Mobil Uyumluluk:** [globals.css](file:///c:/Users/Salih/restoran_projesi/src/app/globals.css) içinde `700px`, `900px`, `620px`, `380px`, `360px` medya sorguları, dokunma hedefleri için `min-width: 44px; min-height: 44px` (`globals.css:26, 811-826`) ve `@media print` kuralları (`globals.css:936-938`) uygulanmıştır.
- **Yükleniyor / Hata / Boş Durumları:** Tüm sayfalarda `LoadingSkeleton`, `EmptyState`, `role="alert"` / `role="status"` mevcuttur.
- **Form Doğrulama & Erişilebilirlik Eksikleri:**
  - `menu/page.tsx` modalları (`configuringItem`, `drawerOpen`) `Escape` tuşuyla kapanmaz ve focus-trap içermez.
  - `menu/page.tsx`'te aynı üründen `dailyStock` üzerinde sepete ekleme sınırı UI'da kontrol edilmez (`POST /api/orders` 409 dönene kadar sepete eklenebilir); sepet sayfa yenilenmesinde kaybolur.
  - `menu/page.tsx:438` `<img src={menuItem.imageUrl} alt="" />` görsel hata fallback'i (`onError`) içermez; `POST /api/admin/menu` ise `imageUrl` şemasını kontrol etmez.
  - `staff/page.tsx:269` istasyon filtresi sabit kodludur (`["Tümü", "Sıcak Mutfak", "Soğuk Mutfak", "Bar"]`), veritabanındaki `KitchenStation` kayıtlarından dinamik yüklenmez.
  - `admin/qr/page.tsx:76` arşivlenmiş (`isActive: false`) masaların da QR kodunu render edip yazdırır.
- **Roller Arası Ekran Ayrımı:** `AppShell.tsx:51-60` menü linklerini role göre gizler; ancak `WAITER` ve `KITCHEN` aynı `/staff` sayfasını kullanır (`Servis Et` ve `Hazırlamaya Al` ikisine de açıktır). Ayrıca `menu/page.tsx:336` marka logosu müşteri ekranından `/` kontrol paneline link verir.

### 3.4 Kalite ve Yayın Hazırlığı (Başlık K)
- **Tip Güvenliği:** `tsconfig.json` `strict: true` ayarlıdır ve `npx tsc --noEmit` 0 hatayla tamamlanmıştır.
- **Derleme (`npm run build`):** Sandbox ortamında `.next/types/app/api...` klasör oluşturma adımında Windows `EPERM: operation not permitted, mkdir` hatası verdiği için (`2` denemede de) **DOĞRULANAMADI**.
- **Bağımlılık Güvenliği (`npm audit --json`):** Toplam **6 zafiyet** (5 high, 1 moderate, 0 critical): `prisma` / `@prisma/config` (`deepmerge-ts <8.0.0`, `effect <=3.22.0` — 5 high) ve `next` / `postcss` (`<=8.5.22` — XSS ve `.map` path traversal; `next` moderate, `postcss` high).
- **Test, Lint, Loglama, README, Yayın:**
  - Otomatik test (birim/entegrasyon/e2e) ve ESLint yapılandırması/script'i kök projede **hiç yoktur** (`temp-app/` içinde kalmıştır).
  - Kök dizinde `README.md` ve `next.config.*` yoktur (güvenlik başlıkları CSP / `X-Frame-Options` / `X-Content-Type-Options` tanımlı değildir).
  - Yapılandırılmış loglama (requestId, JSON log) yoktur; yalnızca `console.error` kullanılır.

---

## 4. Özellik Durum Tablosu

| Rol | Özellik | Durum | Kanıt / Açıklama |
|---|---|---|---|
| **Müşteri** | QR okutma ve masa tanıma | **KISMİ** | `GET /api/menu?token=...` masayı tanır; ancak QR statik olduğu için oturum/fiziksel masa doğrulaması yok (`BLG-01`) |
| **Müşteri** | Menüyü ve seçenekleri görme | **TAMAM** | `GET /api/menu`, `menu/page.tsx:398-599`; kategori, stok, opsiyon grupları (`min/max/required`) çalışıyor |
| **Müşteri** | Sepet ve sipariş verme | **KISMİ** | Sunucu fiyat/stok hesaplıyor; ancak idempotency yok (`BLG-03`), pasif kategori engeli yok (`BLG-11`), yenilemede sepet kaybolur |
| **Müşteri** | Sipariş durumunu izleme | **EKSİK** | Ne müşteri sipariş takibi API'si ne de `menu/page.tsx`'de sipariş geçmişi/durum ekranı var (`BLG-05`) |
| **Müşteri** | Garson / hesap çağırma | **KISMİ** | `POST /api/service-requests` çalışıyor; ancak `CALL_WAITER` `BILL_REQUESTED` durumunu `OCCUPIED`'a eziyor (`BLG-09`) |
| **Personel** | Giriş / oturum | **KISMİ** | `/login` + `scrypt` çalışıyor; 4 haneli PIN, spoof edilebilir IP rate limit ve oturum iptali yok (`BLG-06`, `BLG-07`) |
| **Personel** | Canlı siparişleri görme | **KISMİ** | `staff/page.tsx` polling ile çalışır; ancak istasyonlar hardcoded (`satır 269`) ve "Tamamlandı" sayacı daima `0` (`BLG-12`) |
| **Personel** | Sipariş durumunu güncelleme | **KISMİ** | `QUEUED→PREPARING→READY→SERVED` iyimser kilitle çalışıyor; ancak `WAITER` vs `KITCHEN` yetki ayrımı yok (`BLG-12`) |
| **Personel** | Sipariş / kalem iptali | **EKSİK** | Şemada `CANCELLED`/`VOID` var ama hiçbir API ve UI yok (`BLG-04`, `BLG-12`) |
| **Personel** | Masa çağrılarını çözme | **KISMİ** | `PATCH /api/service-requests/[id]` çalışıyor; `REQUEST_BILL` çözümünde masa durumunu kontrolsüz `OCCUPIED` yapıyor (`BLG-09`) |
| **Kasa** | Açık adisyonları görme | **TAMAM** | `GET /api/cashier` + `cashier/page.tsx` aktif masaları ve kalan adetleri gösterir |
| **Kasa** | Ödeme alma ve masayı kapatma | **BOZUK / KISMİ** | Açık `Shift` yoksa tamamen kilitlenir (`BLG-02`); `VOID`/`CANCELLED` kapanışı bozar, erken ödeme mutfağı gizler, beklenen tutar kontrolü yok (`BLG-04`) |
| **Kasa** | Vardiya açma / kapama (Z raporu) | **EKSİK** | Şemada `Shift` var, API ve UI yok (`BLG-02`) |
| **Kasa** | Kısmi ödeme (ürün bazlı) | **TAMAM** | `POST /api/cashier/pay` (`mode: "PARTIAL"`) `PaymentAllocation` ve `paidQuantity` ile çalışıyor |
| **Kasa** | İndirim, ikram, tutar bölme, masa taşıma | **EKSİK** | Şemada `CheckAdjustment` var, API ve UI yok |
| **Yönetici** | Ürün ve kategori yönetimi | **KISMİ** | Ekleme, fiyat/stok toggle, silme/arşivleme var; açıklama/görsel/kategori/günlük stok/opsiyon grubu düzenleme yok (`BLG-11`) |
| **Yönetici** | Masa yönetimi | **KISMİ** | Ekleme, arşivleme/silme, yeniden aktifleştirme var; kapasite/bölge düzenleme ve bölge CRUD yok |
| **Yönetici** | QR kodu görüntüleme ve yazdırma | **KISMİ** | `/admin/qr` yazdırılabilir QR üretiyor; ancak arşivlenmiş masaları da basıyor (`BLG-15`) ve oturum bazlı koruma yok (`BLG-01`) |
| **Yönetici** | Kullanıcı / Personel / PIN yönetimi | **EKSİK** | Şemada `StaffUser` var, CRUD API ve UI hiç yok |
| **Yönetici** | Günlük ciro / satış raporu | **KISMİ** | `GET /api/admin/stats` sadece bugünü döner; `completedOrders` aslında `Check` sayar, `topProducts` iptal filtresiz (`BLG-14`) |

---

## 5. Uçtan Uca Akış Analizi

Zincir: **QR okutma → masa tanıma → menü → sepet → sipariş → veritabanı → personel ekranı → durum güncelleme → müşteriye yansıma → kasa → ödeme → masanın kapanması**

1. **QR okutma → Masa tanıma (`admin/qr/page.tsx:77` → `menu/page.tsx:98-114` → `GET /api/menu`):**
   - Müşteri `/menu?token=<qrToken>` URL'sini açar. `GET /api/menu` `Table.qrToken` ve `isActive: true` ile masayı tanır, `{ categories, table: { number, status } }` döner.
   - *Kırılma:* `qrToken` statiktir; masaya oturma/oturum başlatma doğrulaması olmadığı için restoran dışından da geçerlidir (`BLG-01`).
2. **Menü → Sepet (`menu/page.tsx:171-267`):**
   - Müşteri opsiyonları (`minSelect`, `maxSelect`, `isRequired`) seçip yerel React `cart` state'ine ekler.
   - *Kırılma:* Sayfa yenilenirse sepet silinir; günlük stok üst sınırı UI'da engellenmez; pasif kategori ürünleri sunucuda sipariş edilebilir (`BLG-11`).
3. **Sepet → Sipariş → Veritabanı (`menu/page.tsx:269-292` → `POST /api/orders`):**
   - İstemci `token`, `items[]` ve `expectedUnitPrice` gönderir. Sunucu fiyatları, opsiyon aidiyetini ve `dailyStock`'u atomik kontrol eder; `table.update` (`orders/route.ts:247`) ile satır kilidi aldıktan sonra açık `TableSession` / `Check` bulur veya açar, `Order` + `OrderItem` + `OrderItemModifier` oluşturur ve `Check.subtotal`/`totalAmount` günceller.
   - *Kırılma:* API'de `idempotencyKey` yoktur (`BLG-03`); `table.update` kilit sonrası `isActive: true` kontrolü yapmaz.
4. **Personel ekranı → Durum güncelleme (`staff/page.tsx:68-143` → `GET /api/orders`, `PATCH /api/orders/[id]/status`):**
   - `/staff` 4 saniyede bir `/api/orders` ve `/api/service-requests` çeker. Her kalem `QUEUED → PREPARING → READY → SERVED` ilerletilir. `READY` kalemler `SERVED` olana kadar `/staff` ekranında kalır (`staff/page.tsx:177`); tüm kalemler `SERVED` veya `VOID` olduğunda `Order.status` `COMPLETED` olur (`orders/[id]/status/route.ts:77-85`).
   - *Kırılma:* `WAITER` ve `KITCHEN` rolleri ayrılmamıştır; `"Tamamlandı"` sayacı `0` kalır (`BLG-12`); erken ödemede `COMPLETED` yapılan siparişler mutfak ekranından kaybolur (`BLG-04`).
5. **Müşteriye yansıma:**
   - **TAM KOPUKLUK (`BLG-05`):** Sipariş verildikten sonra müşteri tarafında siparişin `PENDING / IN_PROGRESS / COMPLETED` veya kalem bazlı `QUEUED / PREPARING / READY / SERVED` durumunu sunucudan çeken hiçbir mekanizma yoktur. `/menu` yalnızca 5 sn'de bir menü ve `table.status` (`AVAILABLE | OCCUPIED | BILL_REQUESTED`) çeker.
6. **Kasa → Ödeme → Masanın kapanması (`cashier/page.tsx:199-248` → `GET /api/cashier`, `POST /api/cashier/pay`):**
   - Kasiyer 4 sn polling ile açık adisyonları görür. `FULL` veya `PARTIAL` tahsilat yapar. Tüm kalemler ödendiyse ve `paidAmount >= check.totalAmount` ise `Check` `PAID`, `TableSession` `CLOSED`, `Table` `AVAILABLE` olur ve açık `ServiceRequest`'ler `RESOLVED` edilir.
   - *Kırılma:* Açık `Shift` yoksa ödeme kilitlenir (`BLG-02`); `VOID`/`CANCELLED` kalemler kapanışı engeller, `FULL` ödemede beklenen bakiye doğrulanmaz (`BLG-04`); kapanış sonrası eski `qrToken` ile uzaktan yeniden sipariş verilebilir (`BLG-01`).

---

## 6. Uç Nokta Yetki ve Güvenlik Tablosu

| Yol | Metot | Kimler Erişmeli | Şu An Kimler Erişebiliyor | Sunucu İçi Rol / Aktiflik Kontrolü | Girdi Doğrulama | Transaction |
|---|---|---|---|---|---|---|
| `/api/auth/login` | `POST` | Herkes | Herkes (DB IP rate limit) | DB `isActive` kontrolü var (`login/route.ts:96`) | JSON + `^\d{4}$` | Hayır |
| `/api/auth/logout` | `POST` | Herkes | Herkes | Yok | Yok | Hayır |
| `/api/auth/me` | `GET` | Herkes | Herkes | Yalnızca cookie HMAC (DB yok) | Yok | Hayır |
| `/api/tables` | `GET` | Kaldırılmalı (atıl) | Herkes | Yok | Yok | Hayır |
| `/api/menu` | `GET` | Masadaki müşteri | Geçerli `qrToken` bilen herkes | `Table.isActive` + `qrToken` | `token` varlığı | Hayır |
| `/api/orders` | `GET` | `WAITER`, `KITCHEN`, `ADMIN` | `WAITER`, `KITCHEN`, `ADMIN` (middleware) | **Handler içi yok** (DB `isActive` yok) | Sayfalama yok | Hayır |
| `/api/orders` | `POST` | Masadaki aktif müşteri | Geçerli `qrToken` bilen **herkes** (uzaktan dahil) | `qrToken` + `Table.isActive` (rate limit yok) | Detaylı (`1-30` kalem, `1-50` adet, opsiyon min/max) | Evet (`$transaction`) |
| `/api/orders/[id]/status` | `PATCH` | Mutfak (`PREPARING/READY`), Garson (`SERVED`), Admin | `WAITER`, `KITCHEN`, `ADMIN` (middleware) | Sadece `getRequestSession` 401 (rol/DB `isActive` yok) | JSON + `itemId` + enum | Evet (`$transaction`) |
| `/api/service-requests` | `GET` | `WAITER`, `KITCHEN`, `CASHIER` (`REQUEST_BILL`), `ADMIN` | `WAITER`, `KITCHEN`, `CASHIER` (filtreli), `ADMIN` | `getRequestSession` + rol filtresi (DB `isActive` yok) | Yok | Hayır |
| `/api/service-requests` | `POST` | Masadaki aktif müşteri | Geçerli `qrToken` bilen **herkes** | `qrToken` + `Table.isActive` (rate limit yok) | `token.length>=32` + enum | Evet (`$transaction`) |
| `/api/service-requests/[id]` | `PATCH` | Türüne göre Garson/Mutfak/Kasa/Admin | Türüne göre `WAITER`/`KITCHEN`/`CASHIER`/`ADMIN` | Handler içi rol matrisi var (DB `isActive` yok) | `ACKNOWLEDGED \| RESOLVED` | Evet (`$transaction`) |
| `/api/cashier` | `GET` | `CASHIER`, `ADMIN` | `CASHIER`, `ADMIN` (middleware) | **Handler içi yok** (DB `isActive` yok) | Sayfalama yok | Hayır |
| `/api/cashier/pay` | `POST` | `CASHIER`, `ADMIN` | Aktif `CASHIER` veya `ADMIN` | **Tam:** `getRequestSession` + DB `isActive` & `role` | Detaylı (`FULL`/`PARTIAL`) | Evet (`$transaction`) |
| `/api/admin/*` (7 dosya, 11 handler) | `GET/POST/PATCH/DELETE` | `ADMIN` | `ADMIN` (middleware) | **Hiçbirinde handler içi kontrol yok** (DB `isActive` yok) | Kısmi (`imageUrl`, `P2002`/`P2003` eksikleri var) | Kısmi (`stats` ve `tables/[id]`) |

---

## 7. Bulgular

### [BLG-01] Kritik — Statik QR Token Nedeniyle Kapanmış Masaya veya Aktif Müşterinin Adisyonuna Uzaktan Sahte Sipariş
- **Önem:** Kritik
- **Konum:** [prisma/schema.prisma](file:///c:/Users/Salih/restoran_projesi/prisma/schema.prisma#L92-L107), [src/app/api/orders/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/orders/route.ts#L150-L272), [src/app/api/service-requests/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/service-requests/route.ts#L60-L117), [src/app/api/cashier/pay/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/cashier/pay/route.ts#L259-L279), [src/app/admin/qr/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/admin/qr/page.tsx#L77-L85)
- **Sorun:** `Table.qrToken` masaya basılı statik bir değerdir ve `POST /api/orders` / `POST /api/service-requests` yalnızca `qrToken` + `Table.isActive` doğrulaması yapar; masada aktif bir `TableSession` olup olmadığına veya müşterinin o oturuma ait geçerli bir oturum belirteci taşıyıp taşımadığına bakılmaz.
- **Etkisi:** Daha önce o masada oturmuş veya QR URL'sini kaydetmiş bir kişi restoran dışından boş (`AVAILABLE`) masayı otomatik `OCCUPIED` yapıp mutfağa sahte sipariş gönderebilir, günlük stoku tüketebilir veya o masada oturan yeni müşterinin açık adisyonuna ürün ekleyebilir.
- **Nasıl Tetiklenir:** Önceden bilinen `?token=...` değeriyle `POST /api/orders` veya `POST /api/service-requests` isteği göndermek.
- **Çözüm Önerisi:** Basılı QR etiketlerini geçersiz kılacak sık token rotasyonu yerine **masa oturumu bazlı koruma** uygulayın: (1) Yeni müşteri oturduğunda garson/kasa tarafından açılan veya masada üretilen kısa ömürlü oturum PIN/kodu ya da masa bazlı tek kullanımlık oturum girişiyle istemciye `TableSession.id` bağlı imzalı `HttpOnly` müşteri oturum çerezi verin; (2) `POST /api/orders` ve `POST /api/service-requests` yalnızca aktif `OPEN` `TableSession` ve eşleşen müşteri oturum çereziyle işlem yapsın (masa kapanınca eski müşteri oturumu otomatik geçersiz kalır, basılı QR ise değişmeden çalışır).
- **Tahmini Efor:** Orta–Yüksek (1–2 gün)

### [BLG-02] Kritik — Vardiya Açma/Kapama Uç Noktası Eksikliği Nedeniyle Kasa Tahsilatının Kilitlenmesi
- **Önem:** Kritik
- **Konum:** [src/app/api/cashier/pay/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/cashier/pay/route.ts#L103-L131), [prisma/seed.ts](file:///c:/Users/Salih/restoran_projesi/prisma/seed.ts#L314-L325)
- **Sorun:** `POST /api/cashier/pay` açık (`status: "OPEN"`) bir `Shift` kaydı şart koşar; ancak uygulamada vardiya açan/kapatan hiçbir API veya UI yoktur (`seed.ts` yalnızca örnek bir açık vardiya bırakır).
- **Etkisi:** Seed çalıştırılmamış canlı ortamda veya açık vardiya kapandığında tüm kasa ödemeleri `409 Tahsilat için açık vardiya bulunmuyor` hatasıyla durur.
- **Nasıl Tetiklenir:** Açık `Shift` kaydı yokken `POST /api/cashier/pay` çağırmak.
- **Çözüm Önerisi:** Kasa/Yönetici için vardiya açma, nakit sayımıyla kapatma ve gün sonu Z raporu API + arayüzü ekleyin.
- **Tahmini Efor:** Orta (1 gün)

### [BLG-03] Yüksek — `POST /api/orders` İdempotency Eksikliği ve Kilit Sıralama/Tekillik Boşlukları
- **Önem:** Yüksek
- **Konum:** [src/app/api/orders/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/orders/route.ts#L220-L300), [prisma/schema.prisma](file:///c:/Users/Salih/restoran_projesi/prisma/schema.prisma#L109-L142, #L232)
- **Sorun:** `orders/route.ts:247-250` içindeki `transaction.table.update` çağrısı `tableSession.findFirst` (`satır 251`), `check.findFirst` (`satır 261`) ve `order.count` (`satır 274`) işlemlerinden **önce** çalıştığı için PostgreSQL `READ COMMITTED` altında aynı masa için eşzamanlı oturum/adisyon/`orderNumber` (`Check` bazında `@@unique([checkId, orderNumber])`, `schema.prisma:232`) yarışını satır kilidiyle serileştirmektedir. **Ancak** şu boşluklar mevcuttur:
  1. API'de `idempotencyKey` yoktur; ağ zaman aşımı/yeniden deneme veya paralel olmayan hızlı çift API çağrılarında aynı sepet ikinci kez sipariş edilir ve `dailyStock` iki kez düşer (`menu/page.tsx:270` yalnızca tek sekmedeki React `submitting` state'ini korur).
  2. `table.update` (`satır 247-250`) kilit aldıktan sonra `isActive: true` şartını yeniden kontrol etmez (yönetici eşzamanlı arşivlediyse pasif masaya oturum açılabilir).
  3. Veritabanı düzeyinde masa başına tek `OPEN` `TableSession` zorlayan kısmi benzersiz indeks (`CREATE UNIQUE INDEX ... ON "TableSession"("tableId") WHERE status = 'OPEN'`) tanımlı değildir.
- **Etkisi:** Çift isteklerde mükerrer sipariş ve fazla stok düşümü; gelecekte `table.update` önceliğini atlayan bir kodda çift açık oturum riski.
- **Nasıl Tetiklenir:** Aynı sepetle art arda veya ağ yeniden denemesiyle iki `POST /api/orders` isteği göndermek.
- **Çözüm Önerisi:** `Order` modeline opsiyonel benzersiz `idempotencyKey` ekleyip istemciden UUID gönderin, `table.update` içine `isActive: true` şartı koyun (`updateMany` + `count === 1`) ve `TableSession` / `Check` açık kayıtları için PostgreSQL kısmi benzersiz indeks ekleyin.
- **Tahmini Efor:** Orta (4–6 saat)

### [BLG-04] Yüksek — Kasa Ödemesinde `VOID`/`CANCELLED` Kapanış Kilidi, İptalde `Check` Toplamları, `paidAt` Tutarsızlığı ve Erken Ödeme Çakışması
- **Önem:** Yüksek
- **Konum:** [src/app/api/cashier/pay/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/cashier/pay/route.ts#L134-L193, #L233-L251), [src/app/api/orders/[id]/status/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/orders/%5Bid%5D/status/route.ts#L78), [src/app/cashier/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/cashier/page.tsx#L199-L248)
- **Sorun:**
  1. Tüm kod tabanında şu an `VOID` veya `CANCELLED` oluşturan herhangi bir API uç noktası yoktur (`Select-String` ile doğrulandı). Ancak şema ve `cashier/route.ts:27` / `cashier/pay/route.ts:112` / `orders/[id]/status/route.ts:78` bu durumları öngörmektedir. `cashier/pay/route.ts:134` (`openItems`) ve `satır 233-236` (`refreshedItems`) `OrderItem.status = "VOID"` ve `Order.status = "CANCELLED"` kalemlerini hariç tutmaz; bu nedenle iptal/void eklendiğinde `paidQuantity < quantity` kalacağı için adisyon asla kapanmaz. Ayrıca bir kalem veya sipariş iptal edildiğinde `Check.subtotal` ve `Check.totalAmount` değerlerinin sunucuda yeniden hesaplanıp düşülmesi gerekir; aksi halde bakiye (`balanceDue`) iptal edilen tutar kadar fazla kalır.
  2. `satır 248-251` adisyon kapandığında yalnızca `status: { in: ["PENDING", "IN_PROGRESS"] }` olan siparişleri günceller: (a) mutfakta zaten `COMPLETED` olmuş siparişlerin `Order.paidAt` alanı `null` kalır, (b) mutfak/servis henüz bitmeden erken ödeme alınırsa `PENDING`/`IN_PROGRESS` siparişler `COMPLETED` işaretlenerek `GET /api/orders` (`orders/route.ts:61`) ve `/staff` ekranından gizlenir (`OrderItem` kalemleri `SERVED` olmadığı halde).
  3. `FULL` ödeme isteğinde kasa ekranının gördüğü beklenen tutar (`expectedAmountDue`) sunucuya gönderilmez; kasiyer tam ödeye bastığı anda müşteri yeni sipariş göndermişse kasiyerin görmediği yüksek tutar tahsil edilir.
- **Etkisi:** İptal akışı eklendiğinde adisyon kilitlenir veya tutar tutarsızlaşır; erken ödemede mutfaktaki sipariş kaybolur; ödeme anında gelen sipariş kasiyere sorulmadan tahsil edilir.
- **Nasıl Tetiklenir:** Kasa ekranı açıkken müşterinin yeni sipariş verip hemen ardından kasiyerin "Tüm adisyonu tahsil et" butonuna basması.
- **Çözüm Önerisi:** `openItems` ve `refreshedItems` sorgularından `VOID` kalemleri ve `CANCELLED` siparişleri çıkarın; iptal/void işleminde `Check` toplamlarını atomik yeniden hesaplayın; ödeme kapanışında `Order.paidAt`'ı tüm siparişlere yazın ancak `Order.status`'u mutfak servis durumundan ayırın (`Check.status = PAID` yeterlidir); `POST /api/cashier/pay` isteğinde `expectedBalance` kontrolü ekleyin.
- **Tahmini Efor:** Orta (4–6 saat)

### [BLG-05] Yüksek — Müşteri Sipariş Durumu Takibi Akışının Tamamen Eksik Olması
- **Önem:** Yüksek
- **Konum:** [src/app/menu/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/menu/page.tsx#L269-L292), [src/middleware.ts](file:///c:/Users/Salih/restoran_projesi/src/middleware.ts#L12-L19, #L71-L78), [src/app/api/orders/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/orders/route.ts#L57-L113)
- **Sorun:** Müşteri `POST /api/orders` ile sipariş verdikten sonra `menu/page.tsx:290-292` sepeti temizleyip geçici bir toast gösterir. Müşterinin aktif oturumundaki siparişleri, hazırlık/servis durumlarını (`Sırada / Hazırlanıyor / Hazır / Servis Edildi`) ve adisyon toplamını görebileceği hiçbir müşteri API uç noktası veya arayüz bölümü yoktur (`GET /api/orders` middleware ile yalnızca personel rolüne açıktır).
- **Etkisi:** Projenin temel hedeflerinden biri olan *"Müşteri sipariş durumunu izler"* gereksinimi tamamen eksiktir; müşteri sayfasını yenilediğinde siparişinin iletilip iletilmediğini veya durumunu göremez.
- **Nasıl Tetiklenir:** `/menu?token=...` üzerinden sipariş verip sayfayı yenilemek veya personel ekranından siparişi `PREPARING`/`READY` durumuna almak.
- **Çözüm Önerisi:** Masa oturumuna bağlı (BLG-01'deki müşteri oturumuyla yetkilendirilmiş) `GET /api/customer/orders` uç noktası ekleyip `/menu` içinde "Siparişlerim / Hesap Özeti" sekmesi veya alt çekmecesi ile 4–5 sn polling (veya SSE) üzerinden canlı durum gösterin.
- **Tahmini Efor:** Orta (1 gün)

### [BLG-06] Yüksek — Oturum İptalinin Olmaması ve Rota İçi Savunma Derinliği Eksikliği
- **Önem:** Yüksek
- **Konum:** [src/lib/auth.ts](file:///c:/Users/Salih/restoran_projesi/src/lib/auth.ts#L66-L114), [src/middleware.ts](file:///c:/Users/Salih/restoran_projesi/src/middleware.ts#L35-L136), `src/app/api/admin/*`, [src/app/api/cashier/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/cashier/route.ts), [src/app/api/orders/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/orders/route.ts#L57)
- **Sorun:** `verifySessionToken` yalnızca stateless HMAC imzası ve `expiresAt` (8 saat) kontrolü yapar; `POST /api/cashier/pay` dışındaki hiçbir API uç noktası DB'den `StaffUser.isActive` ve güncel `role` değerini kontrol etmez. Ayrıca 9 korumalı rota dosyası (`admin/*`, `cashier GET`, `orders GET`) handler içinde hiçbir oturum kontrolü yapmadan sadece `middleware.ts`'ye güvenir.
- **Etkisi:** Pasife alınan veya rolü değiştirilen personel 8 saat boyunca tüm API'leri kullanmaya devam eder; middleware kapsamı dışında kalan bir çağrı yolunda tüm admin/kasa verileri açığa çıkar.
- **Nasıl Tetiklenir:** DB'de `StaffUser.isActive = false` yapıldıktan sonra mevcut `restaurant_session` çereziyle `GET /api/admin/stats` veya `GET /api/orders` çağırmak.
- **Çözüm Önerisi:** Her korumalı API handler başında çağrılacak ve `StaffUser.isActive` + `role` kontrolü yapan ortak `requireStaffSession(request, allowedRoles)` yardımcısı ekleyin.
- **Tahmini Efor:** Küçük–Orta (3–4 saat)

### [BLG-07] Yüksek — Zayıf PIN Kimlik Doğrulama, Atlatılabilir Login Rate Limit ve Sipariş/Talep API'lerinde Rate Limit Yokluğu
- **Önem:** Yüksek
- **Konum:** [src/app/api/auth/login/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/auth/login/route.ts#L16-L96), [src/lib/staff-pin.ts](file:///c:/Users/Salih/restoran_projesi/src/lib/staff-pin.ts#L21-L23), [prisma/seed.ts](file:///c:/Users/Salih/restoran_projesi/prisma/seed.ts#L111-L116, #L336), [src/app/api/orders/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/orders/route.ts#L115), [src/app/api/service-requests/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/service-requests/route.ts#L39)
- **Sorun:**
  1. Giriş kullanıcı adı olmadan sadece 4 haneli PIN (`^\d{4}$`, 10.000 olasılık) ile yapılır; `pinLookupHash` unique olduğu için iki personel aynı PIN'i alamaz ve `seed.ts` tahmin edilebilir `1111/2222/3333/9999` PIN'lerini loglar.
  2. `login/route.ts:16-23` `x-forwarded-for` / `x-real-ip` başlıklarına güvenir; proxy bu başlıkları zorunlu ezmiyorsa her istekte sahte IP gönderilerek `LoginAttempt` limiti atlatılabilir. `isRateLimited` / `recordFailedAttempt` atomik transaction içinde değildir.
  3. `POST /api/orders` ve `POST /api/service-requests` (ayrıca `GET /api/menu`) için **hiçbir rate limit yoktur**.
- **Etkisi:** PIN kaba kuvvet saldırısıyla kırılabilir; `POST /api/orders` spam'i ile mutfak/veritabanı boğulabilir ve stoklar saniyeler içinde sıfırlanabilir.
- **Nasıl Tetiklenir:** Sahte `X-Forwarded-For` ile `/api/auth/login` denemeleri yapmak veya tek bir masa QR'ıyla dakikada yüzlerce `POST /api/orders` isteği göndermek.
- **Çözüm Önerisi:** Kullanıcı adı + en az 6 haneli PIN/parola modeline geçin, güvenilir proxy IP yapılandırması + atomik rate limit kullanın ve `POST /api/orders` ile `POST /api/service-requests` için masa/IP bazlı rate limit ekleyin.
- **Tahmini Efor:** Orta (4–6 saat)

### [BLG-08] Orta — Supabase Veritabanında RLS / Data API Durumunun Doğrulanamaması ve Atıl Supabase Bağımlılıkları
- **Önem:** Orta
- **Konum:** `.env` (`DATABASE_URL` Supabase üzerinde), [prisma/schema.prisma](file:///c:/Users/Salih/restoran_projesi/prisma/schema.prisma), [package.json](file:///c:/Users/Salih/restoran_projesi/package.json#L4-L5)
- **Sorun:** Veritabanı Supabase PostgreSQL üzerinde barındırılmaktadır; ancak repoda RLS (Row Level Security) politikası tanımlayan hiçbir SQL/migration dosyası yoktur ve `package.json`'da `@supabase/ssr` + `@supabase/supabase-js` ekli olduğu halde kodda hiç kullanılmamaktadır. Canlı Supabase projesinde PostgREST Data API'nin kapalı olup olmadığı veya `public` şemasındaki tablolarda RLS'in etkin olup olmadığı repodan **DOĞRULANAMADI**.
- **Etkisi:** Supabase projesi üzerinde Data API (PostgREST) açık ve `public` şema tablolarında RLS kapalı ise `anon` anahtarıyla tüm restoran verilerine (`StaffUser`, `Payment`, `Table.qrToken` dahil) doğrudan erişim riski doğar.
- **Nasıl Tetiklenir:** Supabase Data API'nin aktif olduğu ve RLS'in devre dışı kaldığı bir kurulumda Supabase REST uç noktasına sorgu atılması.
- **Çözüm Önerisi:** Supabase Dashboard'da Data API'nin kullanılmıyorsa devre dışı bırakıldığını veya tüm `public` tablolarında RLS'in aktif olup `anon`/`authenticated` rollerinin kapatıldığını doğrulayın; kullanılmayan `@supabase/*` paketlerini temizleyin.
- **Tahmini Efor:** Küçük (1 saat)

### [BLG-09] Orta — Müşteri Hizmet Talebi ve Masa Durumu Ezme Hataları
- **Önem:** Orta
- **Konum:** [src/app/api/service-requests/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/service-requests/route.ts#L67-L70), [src/app/api/service-requests/[id]/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/service-requests/%5Bid%5D/route.ts#L52-L69), [src/app/api/cashier/pay/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/cashier/pay/route.ts#L97-L100)
- **Sorun:** `POST /api/service-requests` (`CALL_WAITER`) ve `POST /api/cashier/pay` (kısmi ödeme) masa durumunu koşulsuz `OCCUPIED` yapar; hesap isteyen (`BILL_REQUESTED`) masada garson çağrılınca hesap durumu ezilir. `PATCH /api/service-requests/[id]` ise `REQUEST_BILL` kapatılırken oturumun hâlâ `OPEN` olduğunu kontrol etmeden masayı `OCCUPIED` yapar ve `ACKNOWLEDGED → ACKNOWLEDGED` tekrarına izin verir.
- **Etkisi:** Kasa ve masa yönetim ekranında hesap bekleyen masalar yanlış durum gösterir.
- **Nasıl Tetiklenir:** `REQUEST_BILL` sonrası `CALL_WAITER` göndermek.
- **Çözüm Önerisi:** `CALL_WAITER` yalnızca masa `AVAILABLE` iken `OCCUPIED` yapmalı; `PATCH` içinde oturum durumu kontrol edilmeli ve geçerli durum geçiş tablosu uygulanmalıdır.
- **Tahmini Efor:** Küçük (1–2 saat)

### [BLG-10] Orta — Kasiyerin `/admin/*` Erişiminde Çift Yönlendirme Hatası
- **Önem:** Orta
- **Konum:** [src/middleware.ts](file:///c:/Users/Salih/restoran_projesi/src/middleware.ts#L87-L122)
- **Sorun:** `CASHIER` rolü `/admin/*` yoluna girerse `satır 94` tarafından `/staff?forbidden=1` adresine yönlendirilir; ancak `satır 110-122` `CASHIER`'ı `/staff`'tan da reddettiği için kullanıcı `/login`'e atılır.
- **Etkisi:** Kasiyer yanlış linke tıkladığında kendi çalışma alanı (`/cashier`) yerine giriş ekranına düşer.
- **Nasıl Tetiklenir:** `CASHIER` rolüyle `/admin/menu` adresine gitmek.
- **Çözüm Önerisi:** Yetkisiz sayfa yönlendirmesini rolün kendi ana sayfasına (`/cashier`, `/staff`) yapın.
- **Tahmini Efor:** Küçük (30 dk)

### [BLG-11] Orta — Pasif Kategorideki Ürünlerin Sipariş Edilebilmesi ve Yönetim API Doğrulama Eksikleri
- **Önem:** Orta
- **Konum:** [src/app/api/orders/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/orders/route.ts#L158-L169), [src/app/api/admin/menu/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/admin/menu/route.ts#L53-L55), [src/app/api/admin/menu/[id]/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/admin/menu/%5Bid%5D/route.ts#L38-L91), [src/app/api/admin/tables/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/admin/tables/route.ts#L65-L75)
- **Sorun:** `POST /api/orders` `category: { isActive: true }` kontrolü yapmaz. `PATCH /api/admin/menu/[id]` `description`, `imageUrl`, `categoryId`, `dailyStock` alanlarını güncelleyemez ve `P2002` hatasını `500` olarak döner. `POST /api/admin/menu` `imageUrl` için URL şeması (`https://` / güvenli göreli yol) kontrolü yapmaz. `POST /api/admin/tables` geçersiz `zoneId` için `P2003` hatasını `500` olarak döner.
- **Etkisi:** Pasif kategorideki ürün ID'siyle sipariş verilebilir; yönetici ürün detay/stok düzenleyemez; hatalı girişlerde sunucu `500` üretir.
- **Nasıl Tetiklenir:** Pasif kategorideki ürünün ID'siyle `POST /api/orders` göndermek veya mevcut bir ürün adını kullanmak.
- **Çözüm Önerisi:** Sipariş sorgusuna `category: { isActive: true }` ekleyin; `PATCH` alanlarını tamamlayıp `P2002`/`P2003` hatalarını 409/400'e eşleyin; `imageUrl` şema doğrulaması ekleyin.
- **Tahmini Efor:** Küçük–Orta (2–3 saat)

### [BLG-12] Orta — Mutfak/Garson Rol Ayrımının Olmaması, Personel Ekranı Sayaç Hatası ve İstasyon Sabitleri
- **Önem:** Orta
- **Konum:** [src/middleware.ts](file:///c:/Users/Salih/restoran_projesi/src/middleware.ts#L110-L122), [src/app/api/orders/[id]/status/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/orders/%5Bid%5D/status/route.ts#L12-L90), [src/app/staff/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/staff/page.tsx#L231, #L268-L280)
- **Sorun:**
  1. `WAITER` ve `KITCHEN` rolleri hem `/staff` arayüzünde hem `PATCH /api/orders/[id]/status` API'sinde birebir aynı yetkilere sahiptir (mutfak `SERVED` yapabilir, garson `PREPARING` yapabilir).
  2. `staff/page.tsx:231` `"Tamamlandı"` sayacı `orders.filter((o) => o.status === "COMPLETED").length` hesaplar; ancak `GET /api/orders` (`orders/route.ts:61`) `COMPLETED` siparişleri döndürmediği için sayaç daima `0` görünür (yalnızca yerel `PATCH` sonrası bir sonraki 4 sn poll'a kadar anlık artar).
  3. `staff/page.tsx:269` istasyon filtreleri sabit dizidir (`["Tümü", "Sıcak Mutfak", "Soğuk Mutfak", "Bar"]`), `KitchenStation` tablosundan okunmaz.
  4. *(Doğrulama notu: `READY` olup henüz `SERVED` olmamış kalemler `staff/page.tsx:177` ve `orders/route.ts:61` sayesinde personel ekranında kalmaya devam eder, kaybolmaz.)*
- **Etkisi:** Mutfak ve servis sorumlulukları ayrılmaz; personel yanlış tamamlanan sayısı görür; yeni istasyon eklenirse görünmez.
- **Nasıl Tetiklenir:** `/staff` sayfasını açıp siparişleri tamamlamak veya `KITCHEN` kullanıcısıyla `SERVED` isteği atmak.
- **Çözüm Önerisi:** Durum geçişlerini role göre kısıtlayın (`KITCHEN`: `PREPARING/READY`, `WAITER`: `SERVED`), tamamlanan bugünkü sayacı API'den alın ve istasyon listesini DB'den besleyin.
- **Tahmini Efor:** Orta (4–5 saat)

### [BLG-13] Orta — Prisma Migration Geçmişinin Olmaması
- **Önem:** Orta
- **Konum:** `prisma/` ([prisma/schema.prisma](file:///c:/Users/Salih/restoran_projesi/prisma/schema.prisma))
- **Sorun:** `prisma/migrations/` klasörü yoktur; şema değişiklikleri sürüm kontrollü migration dosyaları olmadan yönetilmektedir.
- **Etkisi:** Ortamlar arası (`dev → staging → prod`) güvenli `prisma migrate deploy` çalıştırılamaz; şema değişikliği ve geri alma izlenemez.
- **Nasıl Tetiklenir:** Yeni bir ortamda `prisma migrate deploy` çalıştırılmak istendiğinde.
- **Çözüm Önerisi:** Mevcut veritabanıyla uyumlu başlangıç baseline migration'ı oluşturup repoya ekleyin.
- **Tahmini Efor:** Küçük (1–2 saat)

### [BLG-14] Orta — Yönetim ve Giriş İşlemlerinde `AuditLog` Eksikliği ve `stats` Rapor Tutarsızlığı
- **Önem:** Orta
- **Konum:** [src/app/api/admin/stats/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/admin/stats/route.ts#L51-L89), `src/app/api/admin/*`, [src/app/api/auth/login/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/auth/login/route.ts)
- **Sorun:** `writeAuditLog` ([src/lib/audit.ts](file:///c:/Users/Salih/restoran_projesi/src/lib/audit.ts)) hiçbir `/api/admin/*` mutasyonunda ve auth giriş/çıkış olaylarında çağrılmaz. `GET /api/admin/stats` ise `completedOrders` alanında `Check` sayısını döner ve `topProducts` sorgusunda `VOID`/`CANCELLED` kalemlerini hariç tutmaz.
- **Etkisi:** Fiyat/ürün/masa değişiklikleri ve başarısız/başarılı girişler denetlenemez.
- **Nasıl Tetiklenir:** Yönetici panelinden fiyat değiştirmek veya başarısız PIN denemesi yapmak.
- **Çözüm Önerisi:** Tüm admin mutasyonlarına ve auth olaylarına `writeAuditLog` ekleyin; `stats` filtresini güncelleyin.
- **Tahmini Efor:** Küçük–Orta (2–3 saat)

### [BLG-15] Orta — Arayüz ve Canlı Güncelleme Hataları
- **Önem:** Orta
- **Konum:** [src/app/menu/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/menu/page.tsx#L128, #L336, #L498-L669), [src/app/admin/qr/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/admin/qr/page.tsx#L76-L84), [src/app/staff/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/staff/page.tsx#L95-L96), [src/app/cashier/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/cashier/page.tsx#L154-L158)
- **Sorun:**
  1. `menu/page.tsx:128` `syncMenu` stale-closure nedeniyle ilk yüklemeden sonra oluşan ağ hatalarını `menuSyncError` yerine ana `error` durumuna yazar (`loading` kapanımda hep `true` kalır).
  2. `/staff`, `/cashier`, `/admin/*` sayfaları polling `401`/`403` aldığında oturumu `/login`'e yönlendirmez.
  3. `admin/qr/page.tsx:76` arşivlenmiş (`isActive: false`) masaların QR kartlarını da basar ve `satır 84`'te tam token URL'sini metin olarak gösterir.
  4. `menu/page.tsx` dialoglarında `Escape` kapatması ve odak tuzağı yoktur; `menu/page.tsx:336` müşteri başlığından `/` personel kontrol paneline link verir; sepet `dailyStock` üst sınırını UI'da kontrol etmez.
- **Etkisi:** Arka plan ağ kesintisinde müşteri tüm menü ekranını hata ekranıyla kaybedebilir; arşivli masalara QR basılabilir; klavye erişilebilirliği zayıflar.
- **Nasıl Tetiklenir:** `/menu` açıkken ağ bağlantısını geçici kesmek veya bir masayı arşivleyip `/admin/qr` sayfasını açmak.
- **Çözüm Önerisi:** `menu/page.tsx`'te `loading` için ref kullanın; polling'de `401` yakalayınca `/login`'e yönlendirin; `/admin/qr`'da `isActive` filtresi uygulayın; modallara `Escape`/focus-trap ve sepete stok kontrolü ekleyin.
- **Tahmini Efor:** Orta (3–4 saat)

### [BLG-16] Düşük — Zafiyetli Bağımlılıklar, Atıl Dosyalar, Sayfalama ve Yayın Hazırlığı Eksikleri
- **Önem:** Düşük
- **Konum:** [package.json](file:///c:/Users/Salih/restoran_projesi/package.json), `temp-app/`, [src/app/api/tables/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/tables/route.ts), `.env`, `tsconfig.tsbuildinfo`, `src/app/api/*`
- **Sorun:** `npm audit` 6 zafiyet (5 high, 1 moderate: `prisma`/`@prisma/config`/`deepmerge-ts`/`effect`, `next`/`postcss`) bildirir; `temp-app/`, `GET /api/tables`, `.env`'deki `STAFF_PIN`/`ADMIN_PIN`, `@supabase/*` paketleri atıldır; `README.md`, `next.config.*` (güvenlik başlıkları), test/lint script'i ve liste uç noktalarında sayfalama yoktur; `tsconfig.tsbuildinfo` git'te takip edilmektedir.
- **Etkisi:** Bakım yükü, güvenlik başlığı eksikliği ve büyük veri setlerinde performans düşüşü.
- **Nasıl Tetiklenir:** `npm audit` çalıştırmak veya yüksek hacimli sipariş listesi çekmek.
- **Çözüm Önerisi:** Atıl kod/bağımlılıkları silin, `next.config.ts` güvenlik başlıkları ve `README.md` ekleyin, liste API'lerine sayfalama ekleyin, `tsconfig.tsbuildinfo`'yu git takibinden çıkarın, bağımlılıkları planlı major yükseltmeyle güncelleyin.
- **Tahmini Efor:** Küçük–Orta (3–5 saat)

---

## 8. İyi Yapılmış Kısımlar

1. **Parasal Hesaplama Doğruluğu:** Tüm veritabanı para alanları `Decimal @db.Decimal(10, 2)` ([schema.prisma](file:///c:/Users/Salih/restoran_projesi/prisma/schema.prisma)); `POST /api/orders` ve `POST /api/cashier/pay` tutarları sunucuda `Prisma.Decimal` ile hesaplar; istemci fiyatını dikkate almaz (yalnızca opsiyonel fiyat değişim uyarısı için `expectedUnitPrice` karşılaştırır).
2. **Opsiyon Aidiyeti ve Sınır Doğrulaması:** `orders/route.ts:184-203` seçilen tüm `modifierOptionId` değerlerinin gerçekten o ürüne bağlı aktif seçenekler olduğunu, ayrıca `minSelect`, `maxSelect`, `isRequired` kurallarını, kalem sayısını (`1-30`) ve kalem adetini (`1-50`) sunucuda sıkı biçimde doğrular.
3. **Kriptografik PIN Hash'leme ve Çerez Güvenliği:** `scrypt` (`N=16384`) + `timingSafeEqual` ([staff-pin.ts](file:///c:/Users/Salih/restoran_projesi/src/lib/staff-pin.ts#L25-L67)), `HttpOnly` + `SameSite=Lax` + production `secure` çerez, `/login` açık yönlendirme (open redirect) koruması ([login/page.tsx](file:///c:/Users/Salih/restoran_projesi/src/app/login/page.tsx#L25-L40)).
4. **Atomik Stok Düşümü, Masa Satır Kilidi ve İyimser Kalem Kilidi:** `dailyStock: { gte: quantity }` şartlı `updateMany` ([orders/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/orders/route.ts#L230-L240)), transaction içinde `table.update` ile aynı masada eşzamanlı oturum/adisyon kilidi (`orders/route.ts:247`, `cashier/pay/route.ts:97`), kalem ilerletmede önceki durum şartlı `updateMany` ([orders/[id]/status/route.ts](file:///c:/Users/Salih/restoran_projesi/src/app/api/orders/%5Bid%5D/status/route.ts#L67-L71)).
5. **Geçmiş Sipariş Verisini Koruma (Arşivleme):** Geçmiş siparişi olan ürün ve masalar fiziksel silinmek yerine `isAvailable: false` / `isActive: false` ile arşivlenir; `OrderItem.unitPrice` ve `OrderItemModifier.priceDelta` sipariş anındaki fiyatı saklar.
6. **Mobil Tasarım Temeli:** `globals.css`'de 44px minimum dokunma hedefleri, responsive breakpoint'ler, QR yazıcı CSS'i (`@media print`), `EmptyState` ve `LoadingSkeleton` bileşenleri tutarlı kullanılmıştır.

---

## 9. Öncelikli Yol Haritası

Her görev bağımsız olarak uygulanıp test edilebilecek şekilde sıralanmıştır:

1. **[P0] Prisma Migration Baseline Oluşturma (`BLG-13`):** Mevcut veritabanıyla eşleşen başlangıç `prisma/migrations/` baseline'ını oluşturup sürüm kontrolüne almak (veri kaybı olmadan `migrate status` doğrulaması).
2. **[P0] Vardiya (Shift) Açma/Kapama API ve Kasa Arayüzü (`BLG-02`):** `GET/POST /api/cashier/shifts` (açılış/kapanış nakit mutabakatı) ve `/cashier` ekranında vardiya kontrol paneli.
3. **[P0] Masa Oturumu Bazlı QR Sipariş Koruması (`BLG-01`):** Basılı QR'ı bozmadan masa oturumu açılış doğrulaması (ör. masa oturumu PIN'i veya personel masa açılışı + `TableSession.id` bağlı imzalı müşteri oturum çerezi) ile kapanan/başka masaya uzaktan siparişi engellemek.
4. **[P1] Müşteri Canlı Sipariş Takibi ve Hesap Özeti (`BLG-05`):** Müşteri oturumuna bağlı `GET /api/customer/orders` uç noktası ve `/menu` içinde sipariş durumu + adisyon özeti görünümü.
5. **[P1] Sipariş İdempotency, Kilit ve Rate Limit Sertleştirmesi (`BLG-03`, `BLG-07`):** `Order.idempotencyKey`, `table.update` `isActive: true` şartı, açık `TableSession` kısmi benzersiz indeksi ve `POST /api/orders` + `POST /api/service-requests` için rate limit.
6. **[P1] Kasa Kapanış, Beklenen Bakiye ve İptal/Void Mantığı (`BLG-04`):** `VOID`/`CANCELLED` filtreleme, iptal uç noktası ve `Check` toplamlarının yeniden hesabı, `expectedBalance` kontrolü, `Order.paidAt` / mutfak görünürlüğü ayrımı.
7. **[P1] Sunucu İçi Yetki + DB Aktiflik Kontrolü ve Yönlendirme Düzeltmesi (`BLG-06`, `BLG-10`):** Ortak `requireStaffSession` yardımcısını tüm korumalı route'lara eklemek, `middleware.ts`'deki kasiyer yönlendirme hatasını düzeltmek.
8. **[P1] Kimlik Doğrulama Güçlendirme ve Personel Yönetim Modülü (`BLG-07`):** Kullanıcı adı + en az 6 haneli PIN/parola, güvenli proxy IP rate limit ve yönetici için `/admin/users` CRUD ekranı.
9. **[P2] İş Kuralları, Supabase Kontrolü ve Admin İyileştirmeleri (`BLG-08`, `BLG-09`, `BLG-11`, `BLG-12`, `BLG-14`):** Supabase RLS/Data API doğrulaması, `CALL_WAITER`/`REQUEST_BILL` durum koruması, pasif kategori engeli, ürün düzenleme alanları (`description`, `imageUrl`, `dailyStock`), garson/mutfak ayrımı, `/staff` sayaç ve dinamik istasyon düzeltmesi, `AuditLog` kapsamının genişletilmesi.
10. **[P3] Arayüz Hataları, Temizlik ve Kalite Altyapısı (`BLG-15`, `BLG-16`):** `menu/page.tsx:128` stale-closure düzeltmesi, polling `401` yönlendirmesi, `/admin/qr` arşiv filtresi, `temp-app/` ve atıl `GET /api/tables` + `@supabase/*` temizliği, `next.config.ts` güvenlik başlıkları, `README.md`, ESLint + otomatik test kurulumu ve bağımlılık güncellemeleri.

---

## 10. İncelenemeyen veya Doğrulanamayan Noktalar

1. **Supabase RLS ve Data API Durumu (`DOĞRULANAMADI`):** Veritabanının Supabase üzerinde barındırıldığı `.env` (`DATABASE_URL`) üzerinden doğrulanmış, ancak canlı Supabase projesinde PostgREST Data API'nin kapalı olup olmadığı ve tablolar üzerinde Row Level Security (RLS) bulunup bulunmadığı repoda SQL/migration olmadığı ve veritabanına yönetim sorgusu atılmadığı için doğrulanamamıştır.
2. **Üretim Derlemesi (`npm run build` — `DOĞRULANAMADI`):** Windows sandbox ortamında `next build` `.next/types/app/api...` dizini oluştururken iki denemede de `EPERM: operation not permitted, mkdir` hatası verdiği için tam derleme çıktısı doğrulanamamıştır (`npx tsc --noEmit` ise 0 hatayla geçmiştir).
3. **Çalışma Zamanı ve Entegrasyon Testleri (`DOĞRULANAMADI`):** Projede herhangi bir test dosyası, `test` script'i veya `lint` script'i bulunmamaktadır; API ve UI akışları statik kod incelemesiyle denetlenmiştir.
