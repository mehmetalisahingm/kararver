# KararVer V1 yayın hukuk kaydı

8 Aralık 2026 · v0.1 · İnceleme taslağı · İncelenen staging adayı `4b18874611407d2897772eba6cfe32ab5467c28a`

Bu kayıt [#285](https://github.com/mehmetalisahingm/kararver/issues/285) için işletmeci kararlarını, fiili veri akışını ve yayıma hazırlanacak metinleri bir araya getirir. [#284](https://github.com/mehmetalisahingm/kararver/issues/284) ana hukuk kabulünü, [#54](https://github.com/mehmetalisahingm/kararver/issues/54) yayın kararını izler. İşleme şartı önerileri, sağlayıcı belgeleri ve metin taslakları incelemeye tabidir.

## İşletmecinin kayda geçmiş kararları

- KararVer gerçek kişi tarafından kendi adına işletilecek. Kamuya açık destek adresi `karariniverdestek@gmail.com`. İşletmeci kutuya erişebildiğini bildirdi. Posta teslimi ve başvuru yanıtı provası açık. Yayımlanacak tam veri sorumlusu adı ve uygulanacak başvuru yolları metin onayında belirlenir. Özel kimlik ve adres belgeleri işletmecide tutulur. [#285 kararları](https://github.com/mehmetalisahingm/kararver/issues/285)
- V1 ücretsiz ve reklamsız. Ödeme, sipariş, ücretli üyelik, sponsorluk, reklam karşılığı puan ve pazarlama e-postası ürün kapsamı dışında. Uygulama puanı platform içi işlevdir. [V1 kapsam kararı](LEGAL_285_V1_FREE_NO_ADS.md)
- Ziyaretçiler halka açık anketleri ve görünürlüğü izin veren toplu sonuçları okuyabilir. Kayıt ve katılım 18+ ürün politikasına tabidir. Yeni anketlerde açık sonuç varsayılandır ve yazar oy sonrası görünürlüğü seçebilir. Eski anketlerin seçimi korunur. Özel nitelikli kişisel veri açıklamaya yönlendiren anketler V1 kapsamı dışındadır. [İşletmeci kararları](LEGAL_285_OWNER_DECISIONS.md) · [Yaş politikası](LEGAL_289_AGE18_PRODUCT_POLICY.md)
- Hesap silmede içerik ve kimlik bağlantıları ürünün silme politikasına göre ele alınır. Yeniden kimliklendirilemeyen güvenli toplu sonuç korunabilir. Güvenli toplamın doğrulanamadığı anketlerde ilgili istatistikler gizlenir. Silinen ankette üçüncü kişilerin yorumları kamuya kapanır. İlgili kişinin kendi verisine doğrulanmış başvuru yoluyla erişim talebi ayrı işlenir. Operasyonel yedek üst sınırı 30 gün olarak seçildi. [Silme kararı](LEGAL_181_OWNER_ERASURE_POLICY_2026_11_08.md) · [Yedek kararı](LEGAL_311_BACKUP_30D_RESTORE_ERASURE_2026_11_08.md)

## Veri işleme karar matrisi

Aşağıdaki dayanaklar amaç bazında inceleme önerisidir. m.5/2(f) için gereklilik ve hak-menfaat dengesi, m.5/2(ç) için somut yükümlülük yazılı olarak gerekçelendirilir. Her veri satırının alıcısı ve yurt dışı aktarım dayanağı sağlayıcı kaydı ile birlikte onaylanır. Kanuni yükümlülük doğarsa kayıt türü, kapsamı ve saklama süresi ayrıca belirlenir. [6698 sayılı Kanun](https://www.kvkk.gov.tr/Icerik/6649/Personal-Data-Protection-Law)

| Veri ve işlem | Amaç ve değerlendirilecek şart | Staging alıcıları ve görünürlük | Teknik süre, silme veya açık karar |
| --- | --- | --- | --- |
| E-posta, kullanıcı/görünen ad, parola özeti, hesap ve 18+ beyanı | Üyelik, hesabın işletilmesi ve kullanıcıya hizmet. Doğrudan gerekli alanlar için m.5/2(c). Yasal yaş doğrulaması uygulanırsa doğrulama için somut normla m.5/2(ç) ayrı incelenir | Render API ve Neon DB. Vercel /api isteğini iletir. Yalnız ürünün açık profil alanları yayımlanabilir | Hesap kapanışı ve yasal istisna sınırı #181. 18+ beyanı ve ilerideki doğrulama belirteci ayrı veri kalemleri |
| IP, tarayıcı bilgisi, oturum, MFA, hız sınırı ve erişim logları | Hesap güvenliği ve suistimali önleme, m.5/2(f). Uygulanabilir yasal trafik kaydı yükümlülüğü varsa m.5/2(ç) | Vercel, Render ve ilgili DB/veri deposu. Yetkili erişimle sınırlı | `kv_session` varsayılan 30 gün. Oturum verisi, erişim kayıtları ve sağlayıcı logları için ayrı azami süre/erişim onayı |
| Anket, yorum, oy, ilgi, tepkiler, takip ve topluluk | Çekirdek hizmet için gerekli işlemlerde m.5/2(c). Güvenlik, ölçüm ve ikincil kullanım amaçları ayrı incelenir. Özel nitelikli veri riski m.6 kapsamında ayrıca ele alınır | Render, Neon, Vercel. Yayınlanmış anket ve görünürlüğe uygun sonuç ziyaretçiye açık. Oy kimliği ve tekil seçim yayımlanmaz | Hesap/anket silme, oy projeksiyonu ve yeniden kimliklendirme önlemleri #181/#321/#372. İlgi ve yan işlem kapsamı ile saklama süresi onaylanır |
| Yüklenen görseller, karantina ve yayımlanan medya | Yükleme ve gösterim için m.5/2(c), içerik güvenliği için gereklilik testli m.5/2(f). Hassas veri görüldüğünde m.6 incelemesi | Neon Object Storage, Render'da inceleme/model, Vercel proxy'de izinli medya | Özel orijinal, karantina, public kopya ve önbelleğin kaldırılması ayrı doğrulanır. Ret ve itiraz saklaması için azami süre açık |
| Rapor, yaptırım, itiraz, başvuru ve denetim izi | İnceleme, hak tesisi/kullanımı/korunması için m.5/2(e), güvenlik için m.5/2(f), öngörülen yükümlülük için m.5/2(ç) ayrı değerlendirilir | Yetkili iş akışları ile Render ve Neon. İlgili kişiye kendi başvurusunun sonucu | Ürün içi moderasyon itirazı, ret bildiriminin hesabına tesliminden itibaren 30 gün. Denetim, şikâyet, alıkoyma ve başvuru kayıtları için ayrı gerekçe/süre kararı |
| Hesap doğrulama, parola sıfırlama ve veri paketi bağlantıları | Hesap işlevleri için m.5/2(c), hak başvurusu işleme amacıyla m.5/2(ç). Güvenlik ve hak talepleri için yalnız gerekli ileti alanı | Staging Mailpit. Production işlem e-postası sağlayıcısı ve aktarım dayanağı bekliyor | Kodda parola sıfırlama bağlantısı 1 saat, üretilen veri paketi 7 gün. Posta ve sağlayıcı loglarının saklaması ayrı belirlenir |
| Tema, tercih, oturum ve isteğe bağlı kaynak ölçümü | Gereken kayıtlar amaç bazında m.5 şartına göre. İsteğe bağlı kişisel veri işleyen ölçüm için kullanıcının özgür, belirli ve geri alınabilir tercihi | Tarayıcı depolaması ve seçim sonrası birinci taraf ölçümü. Pazarlama/üçüncü taraf analitik V1 kapsamı dışında | Tercih ve paylaşım ilişkilendirmesi en fazla 30 gün. Tema ve bazı tanıtım anahtarlarında kod TTL'i yok. Süreler ve ağ kanıtı ayrıca incelenir |
| Şifreli yedek ve imha kayıtları | Hizmet sürekliliği için m.5/2(f), imha işleminin kayıt yükümlülüğü için m.5/2(ç) | Staging geri yükleme provası ve şifreli yerel arşiv. Production hedefi ve anahtar sorumlusu bekliyor | İşletmeci kararı ile operasyonel yedek üst sınırı 30 gün. Yönetmelik m.7/3 uyarınca imha işlem kayıtları için en az 3 yıl kuralı ayrı uygulanır. Geri yükleme sonrasında önceki silmeler yeniden uygulanır |

Teknik kaynaklar [veri/sağlayıcı envanteri](LEGAL_288_PROVIDER_TRANSFER_INVENTORY.md), [tarayıcı depolama envanteri](LEGAL_287_STORAGE_INVENTORY.md), [itiraz kararı](LEGAL_290_V1_APPEAL_30_DAY_DELIVERY_2026_11_08.md) ve [imha yönetmeliğidir](https://www.kvkk.gov.tr/Icerik/5441/KISISEL-VERILERIN-SILINMESI-YOK-EDILMESI-VEYA-ANONIM-HALE-GETIRILMESI-HAKKINDA-YONETMELIK).

## Uygulanabilirlik ve yayın koşulları

| Konu | Ön değerlendirme ve yapılacak iş |
| --- | --- |
| KVKK aydınlatma ve başvuru | **Uygulanır.** Veri toplama anında veri sorumlusu kimliği, amaç, aktarım, toplama yöntemi ve hukuki sebep, m.11 hakları ve başvuru yolunu göster. Aydınlatma, kullanım koşulları ve gerektiğinde amaca özel açık rıza ayrı sunulur. Kullanıcının sistemde kayıtlı adresiyle e-posta başvurusu Tebliğ m.5 çerçevesinde uygulanabilir. Hesabı veya kayıtlı adresine erişimi olmayan kişiler için Tebliğ'e uygun erişilebilir yöntem ayrıca belirlenip test edilir. Başvuruyu niteliğine göre en kısa sürede ve en geç 30 gün içinde gerekçeli şekilde yanıtla. [Aydınlatma rehberi](https://www.kvkk.gov.tr/Icerik/5395/Aydinlatma-Yukumlulugunun-Yerine-Getirilmesi-Rehberi-Kurum-Internet-Sayfasinda-Yayinlanmistir-) · [Başvuru usulü](https://www.kvkk.gov.tr/Icerik/6938/Kurumumuza-Yapilan-Sikayetlerin-Usul-Sartlarina-Iliskin-Kamuoyu-Duyurusu) · [Başvuru hakkı](https://www.kvkk.gov.tr/Icerik/2062/Basvuru-Hakki) |
| VERBİS | **Koşullu.** Ana faaliyeti özel nitelikli veri işleme olmayan gerçek veya tüzel kişi için çalışan sayısı 50'den az ve yıllık mali bilanço toplamı 100 milyon TL'den az ise ilgili istisna değerlendirilebilir. İşletmecinin faaliyeti, sayım/bilanço ölçütünün kendi durumuna uygulanışı ve belgeleri özel kayıtta doğrulanır. İstisna doğrulanırsa yalnız sicil yükümlülüğüne ilişkin kayda işlenir. [Kurul kararı ve uygulama](https://www.kvkk.gov.tr/Icerik/8577/kisisel-verileri-koruma-kurulunun-04-09-2025-tarihli-ve-2025-1572-sayili-kararinin-uygulama-esaslarina-iliskin-kamuoyu-duyurusu) |
| 5651 ve çocukların korunması | **Yayın açısından kritik kapsam değerlendirmesi.** Kullanıcılar anket, yorum ve görsel üretiyor ve toplulukta sosyal etkileşim kuruyor. Bu özellikler 5651'deki sosyal ağ sağlayıcı tanımıyla örtüşüyor. 10 Ekim 2026 tarihli Yönetmelik Türkiye'den erişilebilen yerli ve yabancı sosyal ağ sağlayıcılarını kapsıyor. 1 Kasım 2026 yürürlük, yeni hesapta yaş doğrulaması ve eski hesaplar için 31 Mart 2027 geçiş tarihi kaynakta yer alıyor. 18+ öz beyanı ürün kuralıdır. KararVer kapsamdaysa yeni hesaplar için yetkili belirteç akışı, eski hesap geçişi, ziyaretçi okuması ve itirazın uygulanışı karara bağlanmalı. 15–17 yaşa özgü ayrıştırılmış hizmet hükümlerinin 18+ ürün kuralıyla ilişkisi de bu kararda açıkça incelenir. İçerik/yer/sosyal ağ statüsü, tanıtıcı bilgiler, olası bildirim, trafik kaydı ve içerik işlemleri ayrı incelenir. [7578 sayılı Kanun m.22](https://www.resmigazete.gov.tr/eskiler/2026/05/20260501-1.htm) · [Yaş doğrulama yönetmeliği](https://www.resmigazete.gov.tr/eskiler/2026/10/20261010-15.pdf) · [Bakanlığın uygulama takvimi](https://aile.gov.tr/media/2aef1ybd/ashb_bu-tc-e_sunum_ki-tabi_20261111_web_1.pdf#page=48) |
| ETBİS ve İYS | **Mevcut V1 için ön değerlendirme.** Ticari satış/sipariş veya aracılık akışı bulunmadığından ETBİS tetikleyicisi tespit edilmedi. Pazarlama/tanıtım iletisi kapsam dışı olduğundan İYS kampanya akışı planlanmıyor. İşlem iletilerinin amaç ve içeriği ayrı doğrulanır. Satış, reklam, sponsorluk, ücretli hizmet, tanıtım e-postası veya gelir modeli değişirse kapsam ve vergi durumu yeniden incelenir. [Ticaret Bakanlığı e-ticaret mevzuatı](https://risk.ticaret.gov.tr/ic-ticaret/elektronik-ticaret/mevzuat) |
| Yurt dışı aktarımı | **Staging mimarisinde mevcut, production onayı açık.** Teknik bölgeye ek olarak sağlayıcı tüzel kişisi, alt işleyen, destek erişimi, işleyen/bağımsız sorumlu rolleri, veri türü ve saklama belgelenir. Her düzenli aktarım için m.9 mekanizması ayrı seçilir. Kurulun standart sözleşmesi yoluna gidilirse uygun tür belirlenir ve imzadan itibaren beş iş günü içinde bildirim süreci işletilir. [KVKK yurt dışı aktarım rehberleri](https://www.kvkk.gov.tr/Icerik/2053/Yurtdisina-Aktarim) · [Standart sözleşme duyurusu](https://www.kvkk.gov.tr/Icerik/8170/Yurt-Disina-Kisisel-Veri-Aktariminda-Kullanilacak-Standart-Sozlesmelerde-Dikkat-Edilmesi-Gereken-Hususlara-Iliskin-Kamuoyu-Duyurusu) |
| Çerezler ve veri ihlali | **Uygulanır.** Gerçek istemci ve sağlayıcı envanterini yaz. İsteğe bağlı ölçüm seçilmeden başlatılmaz ve tercih geri alınabilir. Bir olayda elde edilen veri ve etkilenmiş kişiler değerlendirilir. KVKK m.12/5 kapsamındaki ihlalde öğrenmeden itibaren gecikmeksizin ve en geç 72 saatte Kurula bildirim, belirlenen ilgili kişilere makul en kısa sürede bildirim süreci işletilir. [Çerez rehberi](https://www.kvkk.gov.tr/Icerik/7353/Cerez-Uygulamalari-Hakkinda-Rehber) · [2019/10 sayılı karar](https://www.kvkk.gov.tr/Icerik/5362/Veri-Ihlali-Bildirimi) · [Olay müdahalesi](OPS_INCIDENT_RESPONSE.md) |

### Sağlayıcıların 8 Aralık kontrolü

| Sağlayıcı | Staging kanıtı | Production için gerekli kayıt |
| --- | --- | --- |
| Vercel | Web ve API vekili. Staging deployment metaverisinde `iad1`. Kenar ağı ve destek erişimi farklı yerlerde olabilir | Konfigürasyon, ülke ve alt işleyen envanteri, işleyen şartları, log süresi, m.9 |
| Render | API ve worker Frankfurt yapılandırmasında. Mailpit ayrı staging test kutusu | Hizmet ve bölge, işleyen şartları, log süresi ve erişim, m.9 |
| Neon | Staging PostgreSQL 18 projesi `aws-eu-central-1`. Medya depolaması için `eu-central-1` yapılandırılmış | DB/medya sözleşmesi, destek ve alt işleyenler, yedek ve medya kopya yaşam döngüsü, m.9 |
| Gmail, işlem e-postası ve yedek | Gmail destek adresi işletmeci tarafından seçildi. Gerçek işlem e-postası için aday değerlendirmesi ve şifreli yedek provası var | Gmail başvuru akışının korunması ve operatör erişimi, gerçek SMTP, düzenli yedek ve çevrimdışı anahtar kabulü, fiili alıcı/ülke/süre ve m.9 |

Staging bölgesi doğrulandı diye production aktarım mekanizması seçilmiş sayılmaz. Sağlayıcı değişikliği veya bölge değişiminde bu kayıt güncellenir. [#284 aktarım kabulü](https://github.com/mehmetalisahingm/kararver/issues/284) · [Operasyon planı](KV-49_OPERATIONS.md)

## Yayın metinleri için çalışan taslaklar

Aşağıdaki bölümler editoryal inceleme içindir. Veri sorumlusu adı, nihai başvuru yolları ve onaylı aktarım/işleme bilgileri tamamlandığında [yasal sayfa paketi](LEGAL_286_FRONTEND_HANDOFF.md) bu dört metni sürümlü olarak kullanır.

### KVKK aydınlatma metni

KararVer, ziyaretçilerin halka açık anketleri okuyabildiği ve uygun üyelerin anket, oy, yorum ve topluluk işlevlerini kullanabildiği bir platformdur. Veri sorumlusu, platformu kendi adına işleten ve onaylı metinde tam adı gösterilen gerçek kişidir.

Hesap ve iletişim bilgileri kayıt ve hesap işlemlerinde, kullanıcı tarafından oluşturulan içerik platform işlevlerinde, oturum ve erişim kayıtları güvenlikte, başvuru ve itiraz bilgileri ise ilgili sürecin incelenmesinde kullanılır. Bilgiler kayıt ve kullanım formlarından, gönderilen içeriklerden, oturum ve erişim sırasında oluşan teknik kayıtlardan ve başvuru kanallarından elde edilir. Yayımlanan içerikler ve izin verilen toplu sonuçlar ziyaretçilerce görülebilir. Amaç, hukuki şart, alıcı, aktarım ve saklama ayrıntıları onaylanan matrisle birlikte açıklanır.

KVKK m.11 kapsamındaki bilgi isteme, düzeltme, koşulları oluştuğunda silme, üçüncü kişilere bildirim ve diğer haklar için İletişim ve KVKK Başvurusu sayfasındaki yöntemler kullanılabilir.

### Kullanım koşulları ve topluluk kuralları

KararVer V1 ücretsizdir. Üyelik için platformun 18+ ürün koşulu ve uygulanabilir yaş doğrulaması sağlanır. Yayınlanacak içerik başkalarının kişisel bilgilerini veya haklarını ihlal edemez. Özel nitelikli kişisel bilgi açıklamaya yönlendiren anketler, taciz, tehdit, spam ve izinsiz telifli içerik yasaktır. Görseller ve risk işareti alan içerikler incelemeye alınabilir. Anket yayımlarken sonuç görünürlüğü seçilebilir.

İçerik ve hak ihlali uygulama içinden veya destek kanalından bildirilebilir. Ret kararına ürün içinden, hesabınıza bildirimin tesliminden itibaren 30 gün içinde itiraz edebilirsiniz. KVKK başvuru hakları ayrı süreçte ele alınır.

### Çerez ve depolama bildirimi

Giriş ve hesap güvenliği için oturum çerezi kullanılır. Tema ve devam eden karşılama adımları tarayıcı depolaması kullanabilir. İsteğe bağlı paylaşım kaynak ölçümü için çerez ve depolama tercihleri panelinden karar verilebilir. Bu tercih panelden değiştirilebilir veya geri alınabilir. Depolama adları, süreleri ve amaçları yayın sürümü üzerinde doğrulanmış envanterle yayımlanır.

### İletişim ve KVKK başvurusu

Destek, içerik ve hak ihlali bildirimi için `karariniverdestek@gmail.com` adresi kullanılır. Hesabınıza önceden bildirdiğiniz ve sistemde kayıtlı e-posta adresinden KVKK m.11 kapsamındaki talebinizi iletebilirsiniz. Alternatif başvuru yolu onaylı iletişim metninde gösterilir. Başvurunun teslim tarihi kayda alınır, başvuru ve hesap ilişkisi gerektiğinde güvenli biçimde doğrulanır ve yanıt yasal süre içinde iletilir. Veri paketi, doğrulanmış hesap ve süreli bağlantı üzerinden sunulur.

## İncelemede kapanacak somut maddeler

1. **İşletmeci** yayımlanacak tam adını ve erişilebilir alternatif başvuru yolunu özel kayıtta doğrular. Destek kutusunda teslim ve güvenli yanıt provası yapılır. VERBİS için gerekli faaliyet/ölçüt beyanı özel kayıtta tutulur.
2. **Hukuki inceleme** 5651 ve güncel yaş doğrulama kapsamını, işleme şartlarını, saklama ve başvuru usulünü, production sağlayıcılarının fiili m.9 mekanizmasını ve metinleri karar tarihiyle kayda bağlar.
3. **Uygulama kabulü** onaylı yasal paket ve sürüm kaydını devreye alır. Staging'de `/yasal` 404, `/kayit` ve `/veri-indir` 200 gözlendi. Kayıt sırasında aydınlatma, tercihlerin geri alınması, gerçek başvuru/yanıt, içerik/itiraz ve saklama/geri yükleme işlemleri son adayda doğrulanır. Yayın kararı [#54](https://github.com/mehmetalisahingm/kararver/issues/54) üzerinden verilir.
