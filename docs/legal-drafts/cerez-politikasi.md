# KararVer Çerez ve Tarayıcı Depolama Politikası

> **TASLAK v0.1 — hukuk onayı yok, yayınlanmaz.** Teknik kaynak: `docs/LEGAL_287_STORAGE_INVENTORY.md`. İşaretler için [README](README.md).

## 1. Özet

KararVer reklam çerezi, takip pikseli veya üçüncü taraf analiz aracı kullanmaz. Tarayıcınızda yalnız aşağıdaki kayıtları tutarız: hizmetin çalışması için gereken bir oturum çerezi, sizin istediğiniz arayüz tercihleri ve **yalnız izin verirseniz** paylaşım kaynağı ölçümü. ⟦DOĞRULA: production barındırma panelinde web analitiği ve hız ölçümü özelliklerinin kapalı olduğu (#287)⟧

## 2. Tarayıcınızda tutulan kayıtlar

| Ad | Tür | Ne işe yarar | Süre |
| --- | --- | --- | --- |
| `kv_session` | Çerez (yalnız sunucu okur) | Giriş yapmış olduğunuzu hatırlar. Tarayıcıdaki kod bu çerezi okuyamaz. | En fazla 30 gün; çıkış yapınca silinir |
| `kararver:theme` | Yerel depolama | Açık/koyu tema seçiminiz | Site verilerini temizleyene kadar |
| `kv-welcome-v1` | Yerel depolama | Karşılama ekranını gördüğünüz | Site verilerini temizleyene kadar |
| `kv-welcome-draft-v1` | Yerel depolama | Karşılamada seçtiğiniz ilgi alanları, akış bitene kadar | Akış tamamlanınca silinir |
| `kv-data-export-token` | Oturum depolama | Kişisel veri paketinizi indirme bağlantısının, giriş yaptıktan sonra devam edebilmesi | Sekme kapanınca silinir |
| `kv.privacy.preferences` | Yerel depolama | Ölçüm tercihinizi (kabul veya ret) hatırlar | 30 gün |
| `kv.share.attribution` | Yerel depolama | **Yalnız izin verirseniz:** sizi getiren paylaşım bağlantısının kimliği ve zamanı | En fazla 30 gün; reddettiğinizde veya izni geri çektiğinizde silinir |

Bu kayıtlar hesabınızla birleştirilmez. Paylaşım kaynağı kaydı bağlantının tamamını, e-posta adresinizi veya hesap kimliğinizi içermez.

## 3. Zorunlu ve isteğe bağlı kayıtlar

**Hizmet için gerekli:** oturum çerezi ve veri paketi bağlantısı. Bunlar olmadan giriş yapamaz veya verilerinizi indiremezsiniz.

**Sizin istediğiniz işlevler:** tema, karşılama ve form taslağı. Bunlar yalnız sizin seçimlerinizi hatırlar. ⟦KARAR: hukuk — bu kayıtların sınıflandırması⟧

**İsteğe bağlı ölçüm:** paylaşım kaynağı ölçümü. Başlangıçta kapalıdır. Siteyi ziyaret etmek, paneli açmak veya bağlantıda bir kaynak etiketi olması izin anlamına gelmez.

## 4. Tercihlerinizi yönetmek

Her sayfanın altındaki **"Çerez ve depolama tercihleri"** düğmesiyle ölçümü kabul edebilir, reddedebilir veya verdiğiniz izni istediğiniz an geri çekebilirsiniz. Reddetmeniz veya geri çekmeniz siteyi kullanmanızı engellemez; ölçüm kaydı tarayıcınızdan silinir. Tercihiniz 30 gün hatırlanır, sonra yeniden sorarız.

Tarayıcınızın ayarlarından site verilerini her zaman temizleyebilirsiniz. Bu durumda oturumunuz kapanır ve tercihleriniz sıfırlanır.

## 5. Sunucu tarafındaki kayıtlar

Siteyi ziyaret ettiğinizde barındırma altyapısı IP adresinizi, tarayıcı bilginizi ve istek kayıtlarını tutar. Bunlar tarayıcı tercihlerinizden bağımsızdır ve [Aydınlatma Metni](aydinlatma-metni.md)'nde açıklanır.

## 6. Dış hizmetler

Görsel yüklediğinizde dosya doğrudan görsel depolama sağlayıcımıza (Neon, AB/Frankfurt) gönderilir; bu istekle oturum çereziniz gönderilmez. Paylaş düğmesiyle WhatsApp veya X'e geçtiğinizde, o hizmetin kendi çerez kuralları geçerlidir. KararVer bu hizmetlere siz tıklamadan istek göndermez.

Sürüm: ⟦DOLDUR: onaylı sürüm⟧ · Yayın tarihi: ⟦DOLDUR⟧ · Onay: ⟦DOLDUR: onay referansı⟧
