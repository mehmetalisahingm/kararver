# KararVer V1 — Hukuki metin paketi taslağı (v0.1, incelemeye hazır)

**Durum: TASLAK. Hukuk onayı yok, yayınlanmaz.** Hazırlayan: Mert (Faruk ile #285 ortak sorumluluk). Tarih: 4 Aralık 2026. Bağlı işler: #285, #286, #287, #288, #289, #290, #291, #181, #54.

Bu klasör, Mehmet'in 4 Aralık isteği üzerine (#285) yasal yüzeylerin (`/yasal`) ihtiyaç duyduğu dört belgenin taslağıdır. Amaç, işletmeci ve hukuk incelemesinin **boş sayfadan değil, kayıtlı kararlardan yazılmış bir metinden** başlamasıdır. Bu metinler hukuki görüş değildir; onaylı aydınlatma, sözleşme veya çerez metni yerine geçmez. `apps/web/src/features/legal/published.ts` içindeki paket **null kalır**; bu taslaklar uygulamaya bağlanmadı.

## Belgeler ve `LegalBundle` eşlemesi

| Belge | `kind` | Önerilen slug (#286) | Taslak sürüm |
| --- | --- | --- | --- |
| [Aydınlatma metni ve gizlilik](aydinlatma-metni.md) | `privacy` | `aydinlatma-metni` | `0.1-taslak` |
| [Kullanım koşulları](kullanim-kosullari.md) | `terms` | `kullanim-kosullari` | `0.1-taslak` |
| [Çerez ve tarayıcı depolama politikası](cerez-politikasi.md) | `cookies` | `cerez-politikasi` | `0.1-taslak` |
| [İletişim ve başvuru](iletisim-ve-basvuru.md) | `contact` | `iletisim` | `0.1-taslak` |

Onaylandığında her belge `LegalRevision` olarak girilir: `version` (ör. `1.0`), `title`, `publishedOn`, `approvedOn` (yayın tarihinden sonra olamaz), `approvalReference` (gerçek onay kaydı; uydurma referans girilmez) ve `sections` (başlık + paragraflar). Taslaktaki `##` başlıklar `sections[].heading`, altındaki paragraflar `paragraphs` olur.

## İşaretler

Metinlerde üç tür boşluk var. Hiçbiri tahminle doldurulmadı.

- **⟦DOLDUR: …⟧** işletmecinin gerçek bilgisi (yalnız Mehmet). Ör. yayımlanacak ad soyad.
- **⟦KARAR: …⟧** verilmemiş karar (işletmeci ve/veya hukuk). Ör. oturum kayıtlarının saklama süresi.
- **⟦DOĞRULA: …⟧** teknik olgu, panelde ya da canlı ortamda teyit gerekir. Ör. veritabanı bölgesi.

Yayından önce metinde tek bir işaret kalmamalı. Hızlı kontrol: `grep -rn "⟦" docs/legal-drafts/`.

## Metne giren kararlar (kaynaklı)

| Konu | Karar | Kaynak |
| --- | --- | --- |
| İşletmeci | Şirket yok; hizmet gerçek kişi tarafından kendi adına sunulur. Unvan/vergi kaydı uydurulmaz. | `LEGAL_285_OWNER_DECISIONS.md` (1 Kasım) |
| Destek ve başvuru adresi | `karariniverdestek@gmail.com` (19 Kasım). Gelen posta teslimi ve takip süreci henüz doğrulanmadı. | `LEGAL_285_OWNER_DECISIONS.md`, #285 4 Aralık |
| Ücret ve reklam | Ücretsiz, reklamsız; abonelik, ödeme, sponsorlu içerik yok. Puanlar para değildir. Pazarlama e-postası yok. | `LEGAL_285_V1_FREE_NO_ADS.md` |
| Yaş | Yeni hesaplar 18+ öz beyanla; doğum tarihi/kimlik toplanmaz; beyan yaş doğrulaması değildir. | `LEGAL_289_AGE18_PRODUCT_POLICY.md` |
| Misafir erişimi | Misafir herkese açık anketleri ve izin verilen sonuçları okuyabilir; oy/yorum/yayın için doğrulanmış hesap gerekir. | `LEGAL_52_GUEST_18_PUBLIC_SEO_POLICY_2026_11_08.md` |
| Sonuç görünürlüğü | Yeni anketlerde varsayılan herkese açık sonuç; sahip "oy verdikten sonra göster"i seçebilir. | `LEGAL_285_OWNER_DECISIONS.md` (8 Kasım) |
| Hassas anket yasağı | Siyasi görüş, din, sağlık vb. özel nitelikli veriyi açıklamaya yönlendiren anket kabul edilmez. | `LEGAL_285_V1_SENSITIVE_SURVEY_POLICY_2026_11_08.md` (#353) |
| Ön inceleme | Yalnız riskli anketler yayından önce insan incelemesine girer. | `LEGAL_327_RISK_BASED_PREMODERATION_2026_11_08.md` (#357) |
| Yayın puanı iadesi | Ön incelemede reddedilen anketin 10 yayın puanı bir kez iade edilir. | `LEGAL_327_REJECTED_REVIEW_POINTS_REFUND_2026_11_08.md` |
| İtiraz | Ret bildiriminin hesaba tesliminden itibaren 30 gün; başvurudan itibaren 14 takvim günü sonuçlandırma hedefi; kabul edilen itirazda anket ücretsiz yeniden yayımlanır. | `LEGAL_290_V1_APPEAL_30_DAY_DELIVERY_2026_11_08.md`, `LEGAL_327_FREE_ACCEPTED_APPEAL_REINSTATEMENT_2026_11_08.md` (#360) |
| Hesap silme | Hesap, yazdığı anketler ve yorumlar silinir; yalnız kişiye bağlanamayan toplu istatistik kalabilir; kanuni kayıt istisnası ayrı. | `LEGAL_181_OWNER_ERASURE_POLICY_2026_11_08.md` |
| Üçüncü kişi yorumları | Silinen ankette başkalarının yorumları herkese kapatılır, sahibine veri hakları yoluyla açık kalır. | `LEGAL_181_THIRD_PARTY_COMMENTS_2026_11_08.md` |
| Yedek | Veritabanı yedekleri en fazla 30 gün; imha işlemi kaydı en az 3 yıl (Yönetmelik m.7/3). | `LEGAL_311_BACKUP_30D_RESTORE_ERASURE_2026_11_08.md` |
| Hata kayıtları | Başarısız bildirim gönderimlerine ait hata kayıtları en fazla 30 gün. | #285, Mehmet 2 Aralık |
| Çerez ve depolama | Envanter ve 30 günlük ölçüm tercihi; varsayılan kapalı kaynak ölçümü. | `LEGAL_287_STORAGE_INVENTORY.md` |
| Sağlayıcılar | Staging: Neon, Render (Frankfurt), Vercel, GitHub. Uygunluğu doğrulanamayan aktarım kapalı kalır (53A). | `LEGAL_288_PROVIDER_TRANSFER_INVENTORY.md` |

**Uyarı:** Ön inceleme, iade ve itiraz akışları (#353, #357, #359, #360) henüz main'de değil. Metin bu kararları anlatıyor; yayından önce kodun aynı sürümde gerçekten böyle davrandığı #53'te doğrulanmalı. Davranış değişirse metin de değişir.

## İşleme matrisi (öneri, hukuk onayı gerekir)

Hukuki sebep sütunu **öneridir**. KVKK m.5/6 şartının her satır için gerçek amaç ve işleyişe göre seçilmesi hukuk incelemesine bağlıdır; hiçbir satıra otomatik açık rıza yazılmadı. Sağlayıcı ve bölge bilgisi #288'dendir; production sağlayıcıları henüz seçilmedi.

| # | Veri | Amaç | Önerilen hukuki sebep (m.5/2) | Alıcı / sağlayıcı (staging) | Saklama |
| --- | --- | --- | --- | --- | --- |
| 1 | Hesap: e-posta, kullanıcı adı, görünen ad, parola özeti, 18+ beyan zamanı | Hesap açma, giriş, hizmet sunumu | (c) sözleşmenin kurulması/ifası | Veritabanı: Neon AWS `eu-central-1` (staging teyitli); API: Render Frankfurt (staging teyitli). ⟦DOĞRULA: production bölgesi⟧ | Hesap silinene kadar; silmede #181 kuralı |
| 2 | Oturum: IP, tarayıcı bilgisi, oturum zamanları; MFA materyali (şifreli/özetli) | Hesap güvenliği, yetkisiz erişimin önlenmesi | (f) meşru menfaat ⟦KARAR: hukuk⟧ | Neon, Render | ⟦KARAR: oturum kayıtlarının süresi⟧; çerez 30 gün |
| 3 | İçerik: anket, seçenek, yorum, oy, tepki, topluluk | Ürünün temel işlevi; sonuçların gösterimi | (c) sözleşmenin ifası | Neon, Render, Vercel | Hesap veya içerik silinene kadar. 6 Aralık V1 hedefi, silinen hesapların oy katkısından yalnız güvenliği doğrulanmış toplamların saklanmasıdır. Uygulama ve anonimlik kabulü #321/#372'de açık. |
| 4 | Görseller ve moderasyon kopyaları | Yükleme, otomatik ve insan moderasyonu, yayın | (c); moderasyon için (f) ⟦KARAR⟧ | Neon Object Storage `eu-central-1` | ⟦KARAR: reddedilen görsel saklama süresi⟧ |
| 5 | Rapor, yaptırım, itiraz, puan defteri | Kötüye kullanımı önleme, kararların ve itirazların izlenmesi | (f) meşru menfaat; itiraz için (c) | Neon, Render | ⟦KARAR: rapor/yaptırım saklama süresi⟧ |
| 6 | Denetim kayıtları (yetkili işlemleri) | Yönetici işlemlerinin hesap verebilirliği | (f) meşru menfaat; imha kaydı için (ç) hukuki yükümlülük | Neon | Imha kaydı en az 3 yıl; diğerleri ⟦KARAR⟧ |
| 7 | İşlemsel e-posta (doğrulama, sıfırlama, güvenlik, veri paketi) | Hesap ve veri hakları işlemleri | (c) | ⟦KARAR: production e-posta sağlayıcısı⟧ | ⟦DOĞRULA: sağlayıcı log süresi⟧ |
| 8 | Şifreli veritabanı yedeği | Afet sonrası kurtarma | (f) meşru menfaat ⟦KARAR⟧ | GitHub private yedek deposu kurulu; gerçek yedekleme kapalı (#311). ⟦KARAR: aktarım şartı ve etkinleştirme⟧ | En fazla 30 gün |
| 9 | Trafik ve sunucu kayıtları (IP, tarayıcı, çerez) | Barındırma, ağ güvenliği, hata teşhisi | (f) meşru menfaat | Vercel staging dağıtım kaydı `iad1` (ABD). Render ve Neon da kullanılıyor. ⟦DOĞRULA: production, log, CDN ve destek erişim bölgeleri⟧ | ⟦DOĞRULA: sağlayıcı log süresi⟧ |
| 10 | Hata kayıtları (başarısız bildirim gönderimleri) | Teknik hata teşhisi | (f) meşru menfaat | Neon | En fazla 30 gün |
| 11 | İsteğe bağlı kaynak ölçümü (paylaşım kimliği) | Paylaşım bağlantısının etkisini ölçme | m.5/1 açık rıza ⟦KARAR: hukuk; tercih paneliyle⟧ | Yalnız kullanıcının tarayıcısı | En fazla 30 gün |
| 12 | Tema, karşılama, form taslağı (tarayıcı) | Kullanıcının istediği arayüz işlevi | Kullanıcı talebi; ⟦KARAR: hukuk sınıflandırması⟧ | Yalnız kullanıcının tarayıcısı | Site verileri temizlenene kadar |

## Kapanmamış kararlar (yayından önce)

| # | Karar | Kimde | Metindeki işaret |
| --- | --- | --- | --- |
| 1 | Yayımlanacak işletmeci adı soyadı ve gerekiyorsa yazışma adresi | Mehmet | aydınlatma §1, iletişim §1 |
| 2 | Destek adresinin gelen posta ve takip süreci doğrulaması | Mehmet | iletişim §2 |
| 3 | Her işleme amacının m.5/6 şartı | Hukuk + Mehmet | aydınlatma §4 |
| 4 | Yurt dışı aktarım (m.9) mekanizması ve sağlayıcı sözleşmeleri | Faruk #288 + hukuk + Mehmet | aydınlatma §5 |
| 5 | Production sağlayıcıları (e-posta, CDN/DNS, yedek) | Faruk #51 + Mehmet | aydınlatma §5, matris 7–9 |
| 6 | Oturum, rapor/yaptırım, denetim, reddedilen görsel saklama süreleri | Mehmet + hukuk (Mert/Faruk envanter) | aydınlatma §6 |
| 7 | VERBİS uygulanabilirliği | Mehmet + hukuk | aydınlatma §1 |
| 8 | 5651 ve sosyal ağ kapsamı, yaş doğrulama yöntemi | Faruk #289 + hukuk | kullanım §3 |
| 9 | Sorumluluk sınırı, uygulanacak hukuk ve uyuşmazlık | Hukuk | kullanım §12–13 |
| 10 | Metin değişikliğinde yeniden bilgilendirme/kabul politikası | Mehmet + Faruk (#286 sözleşmesi) | kullanım §14 |

## İnceleme akışı

1. Mehmet ⟦DOLDUR⟧ alanlarını ve işletmeci kararlarını verir.
2. Hukuk incelemesi ⟦KARAR⟧ alanlarını kapatır, metni düzeltir; onay referansı ve tarihi kayda geçer.
3. Faruk ⟦DOĞRULA⟧ alanlarını panelden teyit eder (#288).
4. Ümit onaylı metni `published.ts` paketine girer (#286); build ve `/yasal` testleri geçer.
5. Mert, aynı sürümde metin ile gerçek davranışı (silme, itiraz, çerez, 18+) #53'te karşılaştırır.

Bu taslak #285, #284 veya #54'ü kapatmaz. **Public NO-GO sürer.**

### 4 Aralık teknik envanter doğrulaması (staging; hukuk onayı değil)
- Neon staging projesi: AWS `aws-eu-central-1`, PostgreSQL 18; Render API: Frankfurt, Free, autoDeploy=no. Bunlar panel API kayıtlarıyla doğrulandı. Üretim veri konumu, alt işleyenler, erişim/log konumları ve aktarım şartları bu bölge bilgisiyle kanıtlanmış olmaz.
- Vercel üzerinde yalnız doğrulanmış `kararver-staging.vercel.app` domaini görüldü; fonksiyon bölgesi, log ve aktarım koşulları açık. Vercel staging projesi production etiketi public V1 onayı değildir.
- Özel GitHub yedek deposu kurulu; telefon PEM kurtarma ve mevcut ücretsiz kota kanıtları #375'te. Gerçek şifreli yedek/restore henüz doğrulanmadı; etkinleştirme ve hukuki aktarım kapıları açık.

### 6 Aralık ek teknik kanıtı

- Vercel staging dağıtım kaydı `8879058446f6` için `READY` ve `regions: ["iad1"]` gösteriyor. `iad1`, Washington, D.C. (ABD) bölgesidir. Yayın ortamı, CDN, log, destek erişimi ve aktarım şartlarının teyidi açık. [Vercel bölgeleri](https://vercel.com/docs/regions)
- `main` CI koşusundaki sentetik PostgreSQL tatbikatı, şifreli dökümü izole kopyaya geri yükleyip silmeyi yeniden uyguladı. Özel depodaki zamanlanmış yedek, gerçek anahtar kurtarma ve güncel staging geri dönüş kabulü #375'te açık. [CI kanıtı](https://github.com/mehmetalisahingm/kararver/actions/runs/47557973725)
