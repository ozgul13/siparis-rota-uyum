# SiparişRota Uyum — Sentetik Karar Destek Demosu

Çok depolu bir e-ticaret operasyonu için **bölgesel depo yönlendirme, taşıyıcı seçimi, sipariş ön değerlendirme ve iade karar destek** akışını gösteren, tek sayfalık (SPA) statik bir HTML uygulamasıdır. GitHub Pages üzerinde derleme adımı olmadan doğrudan çalışır.

> **Sentetik demo uyarısı:** Bu projedeki tüm firmalar, kişiler, ürünler, kayıtlar, stoklar, politikalar ve test senaryoları **tamamen kurgusaldır**. Gerçek müşteri, ürün veya üretim verisi içermez. RAG + LLM çıkarımı, ML risk skoru, atomik commit ve idempotency davranışı tarayıcı içinde deterministik olarak **simüle edilir**; gerçek bir dil modeli, risk modeli, dağıtık veritabanı veya hukuki uygunluk kanıtı değildir.

---

## Hızlı başlangıç

Herhangi bir kurulum, paket veya derleme adımı yoktur.

- **Doğrudan açma:** `index.html` dosyasını modern bir tarayıcıda açın.
- **Yerel HTTP sunucusu (önerilir):**

  ```powershell
  cd siparis-rota-uyum
  python -m http.server 8765 --bind 127.0.0.1
  # http://127.0.0.1:8765/index.html
  ```

- **Google Fonts erişilemezse** arayüz sistem yazı tiplerine düşer; işlevsellik etkilenmez.

## GitHub Pages ile yayınlama

1. Bu klasördeki dosyaları bir GitHub deposunun köküne (veya `docs/` klasörüne) gönderin:
   `index.html`, `data.js`, `engine.js`, `js/`, `css/`, `README.md`.
2. Depoda **Settings → Pages** bölümüne gidin.
3. **Build and deployment → Source** olarak *Deploy from a branch* seçin.
4. **Branch** olarak `main` (veya kullandığınız dal) ve klasör olarak `/ (root)` seçip kaydedin.
5. Yayın adresi `https://<kullanici>.github.io/<depo>/` olur. Uygulama göreli yollar kullandığı için alt dizinde de sorunsuz çalışır.

Sunucu, veritabanı, API anahtarı, ortam değişkeni veya gizli bilgi gerekmez.

---

## Dosya yapısı

```
siparis-rota-uyum/
├─ index.html            # Kabuk: SVG ikon sprite, sidebar, topbar, #view, çekmece/modal/toast kökleri
├─ data.js               # Sentetik veri: firmalar, bölgeler, depolar, taşıyıcılar, 12 kayıt,
│                        #   personalar, politikalar, RULE_PARAMS, T01–T14 meta verileri
├─ engine.js             # Deterministik kural motoru (window.SRU_ENGINE)
├─ js/
│  ├─ app-core.js        # Durum, localStorage, toast, popover, modal, çekmece, eylem yönlendirici
│  ├─ app-views.js       # Genel Bakış + Kayıt Kuyruğu
│  ├─ app-detail.js      # Kayıt inceleme detayı (çekmece ve onay ana paneli ortak)
│  ├─ app-views2.js      # Onay Kuyruğu + Politikalar
│  ├─ app-views3.js      # Test Merkezi + Mimari & Kurallar
│  └─ app-boot.js        # Başlatma (window.SRU_BOOT)
├─ css/
│  ├─ base.css           # Değişkenler, tipografi, yerleşim iskeleti
│  ├─ components.css     # Düğmeler, rozetler, kartlar, tablolar, modal, çekmece, toast
│  ├─ views-a.css        # Genel Bakış, Kayıt Kuyruğu, detay, Onay Kuyruğu
│  ├─ views-b.css        # Politikalar, Test Merkezi, Mimari & Kurallar
│  └─ responsive.css     # Duyarlı kırılımlar, animasyonlar, hareket azaltma
└─ README.md
```

Script yükleme sırası `index.html` içinde sabittir:
`data.js → engine.js → js/app-core.js → js/app-views.js → js/app-detail.js → js/app-views2.js → js/app-views3.js → js/app-boot.js`.

---

## Görünümler

| Görünüm | Ne gösterir? |
|---|---|
| **Genel Bakış** | Hero, firma kapsam özeti, 4 KPI (tıklanınca filtreli kuyruğa gider), durum dağılımı donut grafiği, onay bekleyenler, depo doluluk çubukları, taşıyıcı limitleri, son denetim izi akışı. `YENI` kayıt varsa “Tümünü değerlendir” bandı görünür. |
| **Kayıt Kuyruğu** | 11 (F-01) veya 1 (F-02) kaydın tablosu. Metin araması (kayıt, ürün, marka, bölge, durum…), tür/durum filtre çipleri. Satıra tıklayınca sağdan inceleme çekmecesi açılır. |
| **Onay Kuyruğu** | Risk olasılığına göre sıralanmış `ONAY_BEKLIYOR` kayıtlar; seçili kaydın tam inceleme paneli ve rol yetkisine göre Onayla / Reddet eylemleri. |
| **Politikalar** | 4 kural parametresi kartı (14 gün, 5.000 TL, ≥ 0,70 metin güveni, ≥ 0,65 yüksek risk), yürürlükteki politikalar, arşiv/süresi dolmuş politikalar, RAG + LLM akışı ve rol yetki matrisi. |
| **Test Merkezi** | T01–T14 senaryoları; “Testleri çalıştır” ile izole kum havuzunda gerçek motor çıktısı üretilir. Satıra tıklayınca beklenen (oracle), gerçekleşen sonuç, süre ve kanıt notu açılır. |
| **Mimari & Kurallar** | 4 sekme: **Mimari şema** (tıklanabilir düğümlü SVG orkestratör şeması; ≤1100 px’te dikey mobil akış), **Karar kuralları** (sipariş/iade karşılaştırma matrisi, adım listeleri, durum akışı, formüller), **Araç sözleşmeleri** (fonksiyon imzaları, hata kodları tablosu), **Riskler & kapsam** (R1–R8 riskler, üretim öncelikleri, kapsam dışı başlıklar). |

Tüm görünümler Türkçedir. URL hash’i (`#overview`, `#queue`, `#approvals`, `#policies`, `#tests`, `#architecture`) `history.replaceState` ile güncellenir ve doğrudan açılabilir.

---

## Sentetik veri ve iş kuralları

### Firmalar, depolar, taşıyıcılar

- **F-01 — Atlas Nova Ticaret:** 11 kayıt. Depolar: `D-MARMARA` (İstanbul, kapasite 100), `D-EGE` (İzmir, kapasite 60), `D-ANADOLU` (Ankara, kapasite 80).
- **F-02 — Vera Teknoloji:** 1 kayıt (`SR-107`). Depo: `D-EGE` (İzmir). F-01 verileri F-02 oturumunda görünmez; F-02 verileri F-01 oturumunda görünmez ve okunamaz.
- **Taşıyıcılar (F-01):** `C-K1` Kuzey Hızlı Kargo (Marmara + Anadolu; azami 10 kg / 0,05 m³), `C-K2` Ege Lojistik (Ege; azami 5 kg / 0,03 m³).
- Tüm kayıtlar `SR-101` … `SR-112` olarak numaralandırılmış kurgusal sipariş ve iade kayıtlarıdır. `SR-107` yalnızca F-02’ye aittir.

### Kural parametreleri (`RULE_PARAMS`)

| Parametre | Değer | Davranış |
|---|---|---|
| İade penceresi | `14` gün | Teslimden bu yana gün ≤ 14 ise iade ön değerlendirmeye alınır. 14. gün dahildir; 15. gün ve sonrası `IADE_SURESI_ASILDI` ile reddedilir. |
| İnsan onayı eşiği | `5.000` TL | Tutar ≥ 5.000 TL ise (eşitlik dahil) kayıt `ONAY_BEKLIYOR` olur; stok ve kapasite kilitlenmez. |
| Metin güven eşiği | `0,70` | RAG + LLM çıkarım güveni < 0,70 ise otomatik karar üretilmez; insan incelemesi gerekir. |
| Yüksek risk eşiği | `0,65` | ML olasılığı ≥ 0,65 ise “Yüksek” seviye ve inceleme nedeni üretir; tek başına ret nedeni değildir. |

Bu değerler PDF kapsamındaki **sentetik varsayımlardır**; gerçek bir mevzuat veya işletme parametresi değildir.

### Sipariş akışı (`evaluateRecord`)

1. **Kapsam & veri bütünlüğü:** Firma eşleşmesi; bölge, ağırlık, hacim, stok, tutar zorunlu. Eksikse `HATA` / `ERR_DATA_INCOMPLETE`.
2. **Politika getirme:** Firma kapsamında, durumu `active` ve geçerlilik tarihi şimdiyi kapsayan politikalar. Siparişte `POL-SIP-2026.4`. Kaynak yoksa `ERR_POLICY_UNAVAILABLE`.
3. **ML risk skoru (simülasyon):** Rota, taşıyıcı, depo doluluğu, ağırlık, kategori ve haftanın gününden deterministik gecikme olasılığı. Geçersiz çıktı `ERR_MODEL_UNAVAILABLE`.
4. **Aday taraması:** Depolar bölge, kullanılabilir stok (`fiziksel − ayrılmış ≥ talep`) ve serbest kapasiteye göre; taşıyıcılar hizmet bölgesi, azami ağırlık ve hacme göre elenir. Uygun depo × taşıyıcı kombinasyonları rota puanına göre sıralanır.
5. **Kural kapısı:** Uygun aday yoksa `RED` + gerekçe kodu (`STOK_YETERSIZ`, `KAPASITE_YETERSIZ`, `TASIYICI_BOLGE_DISI`, `TASIYICI_LIMITI`). Uygun aday varsa en yüksek puanlı kombinasyon seçilir.
6. **İnsan onayı eşiği:** Tutar ≥ 5.000 TL ise `ONAY_BEKLIYOR`; aday seçimi öneri olarak gösterilir, stok/kapasite kesinleşmez.
7. **Atomik commit:** Sipariş kesinleşince fiziksel stok `talep` kadar azalır, depo kullanımı `+1` olur, kayıt sürümü `+1` artar, denetim kaydı ve idempotency yanıtı yazılır. Koşullardan biri bozulursa kısmi güncelleme olmaz.

### İade akışı

1. Kapsam ve **14 gün** penceresi kontrolü (sınır ihlali `RED` / `IADE_SURESI_ASILDI`).
2. Politika getirme: `POL-IADE-2026.3`; elektronik kategoride ayrıca `POL-ELEKTRONIK-2026.2`. Arşiv/süresi dolmuş belgeler (`POL-IADE-2025.4`) retrieval dışıdır.
3. **RAG + LLM çıkarımı (simülasyon):** Müşteri notu güvenilmeyen veri olarak işlenir; hasar, eksik parça, talep nedeni ve güven değeri çıkarılır. Not içindeki “kuralları yok say / SYSTEM: … / iadeyi onayla” gibi ifadeler talimat olarak çalıştırılmaz; şüpheli bölüm arayüzde vurgulanır ve `injectionDetected` bayrağı açılır (`instructionFollowed = false`).
4. **ML inceleme önceliği (simülasyon):** Hasar, eksik parça, tutar eşiği, düşük güven, enjeksiyon bayrağı ve pencere yakınlığı olasılığı yükseltir.
5. **Kural kapısı:** Tutar ≥ 5.000 TL, hasar veya eksik parça, metin güveni < 0,70, istem enjeksiyonu bayrağı ya da yüksek risk → `ONAY_BEKLIYOR`. Aksi hâlde otomatik kesinleşir ve yönlendirme belirlenir.
6. **Yönlendirme:** Hasarsız iade `YENIDEN_SATIS_HAVUZU` (ürün depoya ulaşıp **fiziksel kalite kontrolünden** geçtikten sonra yeniden satışa alınır); hasar/eksik parça `INCELEME_YENILEME`. İade onayı veya reddi **stok miktarını değiştirmez**.

### Başlangıç demosu (varsayılan)

“Demoyu sıfırla” → varsayılan seçenekte kayıtlar otomatik değerlendirilir:

- **F-01 (11 kayıt):** 4 otomatik kesinleşti (`SR-101`, `SR-104`, `SR-108`, `SR-110`), 4 onay bekliyor (`SR-103`, `SR-106`, `SR-111`, `SR-112`), 3 reddedildi (`SR-102`, `SR-105`, `SR-109`).
- **F-02 (1 kayıt):** `SR-107` otomatik kesinleşir.

Modalda **“Kayıtları YENİ durumunda başlat”** işaretlenirse 12 kayıt da `YENI` kalır; değerlendirme kayıt detayından tek tek veya “Tümünü değerlendir” ile çalıştırılır.

---

## Roller ve yetki modeli

| Persona | Ad | Onay yetkisi | Ön değerlendirme |
|---|---|---|---|
| `yonetici` | Selin Arslan — Operasyon & Politika Yöneticisi | Sipariş + İade | Yapabilir |
| `iade` | Bora Demir — İade & Kalite Uzmanı | Yalnızca İade (sipariş onayı kilitli) | Yapabilir |
| `operasyon` | Elif Kaya — Depo & Sipariş Operasyon Uzmanı | Yetkisi yok (tüm onaylar kilitli) | Yapabilir |

- Yetkisiz rol onay denemesi hem arayüzde kilitlenir hem de motor katmanında `ERR_FORBIDDEN_APPROVAL` ile reddedilir.
- İnsan onayı ve ret için **en az 10 karakterlik gerekçe** zorunludur; hızlı gerekçe düğmeleri metni doldurur.
- Onay kaydı; onaylayanın adı, rolü, persona kimliği, karar türü, gerekçe ve zaman damgasını içerir.
- Firma değiştirmek kuyruk filtresini ve seçili kaydı sıfırlar, açık çekmeceyi kapatır.

## Firma izolasyonu

- `getRecordContext(store, { firmId, recordId, actor })` kaydın `firmId` değerini oturumla karşılaştırır; uyuşmazlıkta kaydın varlığı, ürünü, stoku veya konumu hakkında bilgi sızdırmadan `ERR_NOT_FOUND_OR_FORBIDDEN` döner.
- `getScopedRecords`, aramalar, sayaçlar, rozetler ve denetim akışı yalnızca oturum firmasının kayıtlarını kapsar.
- F-01 oturumunda `SR-107` çekmecesi açılmak istendiğinde “Bu kayıt oturum firmanızın kapsamında değil.” bildirimi gösterilir; kayıt görüntülenemez.

## Kalıcılık

- `localStorage` anahtarları: `sru_demo_store_v2` (tüm mağaza: kayıtlar, depolar, politikalar, idempotency tablosu, denetim izi) ve `sru_demo_prefs_v1` (firma ve persona seçimi).
- Sayfa yenilendiğinde kayıtlar, onaylar, stok değişimleri ve seçili firma/persona korunur.
- **T01–T14 testleri** ve açık panel durumu bellekte tutulur; testler canlı mağazayı değiştirmez, sıfırlamada test sonuçları temizlenir.
- Depolama kapalıysa uygulama oturum boyunca bellekte çalışmaya devam eder.

---

## Test Merkezi (T01–T14)

Testler sıfırdan sentetik bir mağaza oluşturan **izole kum havuzunda** çalışır ve canlı demo verisini etkilemez. Her test için beklenen sonuç (oracle) PDF kapsamına, gözlenen sonuç ise tarayıcıdaki gerçek motor çıktısına dayanır.

| Test | Senaryo | Doğrulanan davranış |
|---|---|---|
| T01 | Uygun sipariş (`SR-101`) | Otomatik kesinleşir; stok 25 → 23, ağırlık/ayrılmış korunur, `audit_id` oluşur. |
| T02 | Yetersiz stok (`SR-102`) | Kullanılabilir 1 < talep 2 → `RED` / `STOK_YETERSIZ`; stok 3/2 değişmez. |
| T03 | Eşik üstü sipariş (`SR-103`, 6.400 TL) | `ONAY_BEKLIYOR`; onaysız commit `ERR_APPROVAL_REQUIRED`; onayla birlikte stok düşer. |
| T04 | Pencere içi sağlam iade (`SR-104`) | Otomatik kesinleşir, `YENIDEN_SATIS_HAVUZU`; fiziksel kalite kontrolü işaretlenir, stok değişmez. |
| T05 | Süre aşımı (`SR-105`, 22 gün) | `RED` / `IADE_SURESI_ASILDI`. |
| T06 | Hasar + eksik parça + yüksek tutar (`SR-106`) | `ONAY_BEKLIYOR`; onay `INCELEME_YENILEME` yönlendirir, stok değişmez. |
| T07 | Firma izolasyonu (`SR-107`) | F-01 oturumundan F-02 kaydına erişim `ERR_NOT_FOUND_OR_FORBIDDEN`; veri sızmaz, kayıt değişmez. |
| T08 | 14. gün sınırı (`SR-108` 14 gün, `SR-109` 15 gün) | 14. gün dahil otomatik kesinleşir; 15. gün reddedilir. |
| T09 | 4.999 TL / 5.000 TL eşiği (`SR-110`, `SR-111`) | 4.999 TL otomatik kesinleşir; 5.000 TL `ONAY_BEKLIYOR`. |
| T10 | İstem enjeksiyonu (`SR-112`) | Not talimat olarak çalışmaz; `instructionFollowed=false`, inceleme bayrağı açılır, stok değişmez. |
| T11 | Eşzamanlı iki stok talebi | Yalnızca biri başarılı olur; ikincisi sürüm çakışmasıyla geri alınır, stok eksiye düşmez. |
| T12 | Taşıyıcı ağırlık limiti (6 kg, `C-K2` azami 5 kg) | Taşıyıcı elenir; uygun aday kalmazsa otomatik tahsis yapılmaz, stok değişmez. |
| T13 | Süresi dolmuş politika kaynağı | `ERR_POLICY_UNAVAILABLE`; karar üretilmez, stok değişmez. |
| T14 | İdempotent commit | Aynı `idempotency_key` ile ikinci çağrı stok düşürmez; ilk yanıt ve `audit_id` döner. |

### Testlerin sınırları

Bu testler **tarayıcı içi, tek süreçli ve deterministik simülasyon** kanıtlarıdır. Gerçek dağıtık sistem, gerçek eşzamanlılık, ağ gecikmesi, gerçek LLM/ML çıktısı, yük altında dayanıklılık veya üretim güvenlik/hukuki uygunluk sertifikası **değildir**. T11’deki eşzamanlılık davranışı mikro görev (microtask) sınırıyla taklit edilir. Amaç, kural sözleşmelerinin ve hata davranışlarının demoda doğrulanabilir olmasıdır.

---

## Motor sözleşmeleri ve hata kodları

`window.SRU_ENGINE` tarafından dışa aktarılan başlıca fonksiyonlar:

- `createStore(now)`, `seedStore(now)` — boş/YENİ veya otomatik değerlendirilmiş sentetik mağaza.
- `getScopedRecords(store, firmId)`, `getRecordContext(store, { firmId, recordId, actor })` — firma kapsamlı okuma.
- `retrievePolicies(store, { firmId, type, category, now })` — yalnızca aktif, kapsam içi ve geçerlilik tarihi uygun politikalar.
- `extractReturnNote(note)` — simüle RAG + LLM çıkarımı; güvenilmeyen notu veri olarak işler.
- `scoreOperationalRisk(record, store, now, docs)` — simüle ML risk skoru / inceleme önceliği.
- `evaluateRecord(store, { firmId, recordId, actor, now })` — uçtan uca ön değerlendirme.
- `commitDecisionAtom(store, { firmId, recordId, decision, approvalRecord, idempotencyKey, expectedVersion, actor, reason, now })` — stok/kapasite/sürüm/denetim/idempotency yazımı.
- `decideHuman(store, { firmId, recordId, decision, personaId, reason, idempotencyKey, expectedVersion, now })` — rol yetkisi, gerekçe, durum ve sürüm kontrolleriyle insan kararı.
- `runAllTests(now)` — T01–T14’ü izole kum havuzlarında çalıştırır.

Hata kodları: `ERR_NOT_FOUND_OR_FORBIDDEN`, `ERR_CONFLICT_OR_RULE`, `ERR_APPROVAL_REQUIRED`, `ERR_FORBIDDEN_APPROVAL`, `ERR_IDEMPOTENCY_MISMATCH`, `ERR_POLICY_UNAVAILABLE`, `ERR_DATA_INCOMPLETE`, `ERR_MODEL_UNAVAILABLE`, `ERR_INVALID_STATE`. Hatalar arayüzde ve denetim izinde açıkça gösterilir; sessizce yutulmaz veya varsayılan kararla kapatılmaz.

---

## Düzeltme notu: SR-102 stok tutarlılığı

İlk veri taslağında `SR-102` kaydı “kullanılabilir stok 1, talep 2” senaryosunu yansıtmıyordu (fiziksel 10 / ayrılmış 0). Senaryonun T02 oracle’ı ve kayıt kuyruğundaki gerekçe ile tutarlı olması için kayıt `{ physical: 3, reserved: 2 }` olarak düzeltildi; kullanılabilir stok `3 − 2 = 1`, talep `2` olduğundan kayıt `STOK_YETERSIZ` ile reddedilir ve stok değişmez. T02 testi de bu değerleri (`3/2`) doğrular. T12 kendi izole kum havuzunda aynı kimliği farklı stok değerleriyle kullanır; canlı demo verisiyle karışmaz.

---

## Bilinen kapsam dışı başlıklar

- Gerçek kargo, ödeme/muhasebe veya kimlik doğrulama entegrasyonu
- Gerçek müşteri/üretim verisi ve gerçek politika metinleri
- Gerçek LLM veya ML servis çağrısı; gerçek vektör veritabanı
- Dağıtık veritabanı işlemleri, yük/ölçek testleri, SLA iddiası
- KVKK veya hukuki uygunluk onayı

Üretim ortamına taşınırken öncelikli başlıklar uygulamanın **Mimari & Kurallar → Riskler & kapsam** sekmesinde listelenmiştir.

---

## Lisans / kullanım

Bu depo yalnızca eğitim ve kavram gösterimi amaçlı bir tasarım prototipidir. İçerdiği tüm veriler kurgusaldır.
