import { activateLegalBundle, type LegalBundle } from "./model";

// #285: operator-approved V1 public package. Only the operator may change the
// operator name, contact address or approval record; every text change is a new
// revision with its own version and date (old revisions stay reachable).
const OPERATOR_NAME = "Mehmet Ali Şahin";
const CONTACT = "karariniverdestek@gmail.com";
const V1 = { version: "1.0", publishedOn: "2026-12-09", approvedOn: "2026-12-09", approvalReference: "İşletmeci onayı, 9 Aralık 2026 (#285)" } as const;

const approvedBundle: LegalBundle | null = {
  status: "approved",
  operatorName: OPERATOR_NAME,
  contactEmail: CONTACT,
  documents: [
    {
      kind: "privacy",
      slug: "kvkk-aydinlatma-metni",
      currentVersion: "1.0",
      revisions: [{
        ...V1,
        title: "KVKK Aydınlatma Metni",
        sections: [
          { heading: "Veri sorumlusu", paragraphs: [
            `KararVer (karariniver.com.tr), ${OPERATOR_NAME} tarafından gerçek kişi olarak kendi adına işletilir ve 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında veri sorumlusudur. Bize ${CONTACT} adresinden ulaşabilirsin.`,
            "Bu metin, ziyaretçilerin ve üyelerin kişisel verilerinin hangi amaçla, hangi hukuki sebeple, kimlere aktarılarak ve ne kadar süreyle işlendiğini açıklar.",
          ] },
          { heading: "İşlenen veriler ve toplama yöntemi", paragraphs: [
            "Hesap verileri: e-posta adresi, kullanıcı adı, görünen ad, parolanın geri çevrilemez özeti ve 18 yaşından büyük olduğuna dair beyan. Kayıt ve hesap ayarları formlarından alınır.",
            "Güvenlik verileri: IP adresi, tarayıcı ve cihaz bilgisi, oturum kayıtları, iki adımlı doğrulama (MFA) bilgileri ve istek sınırlama kayıtları. Siteyi kullanırken otomatik olarak oluşur.",
            "İçerik ve etkileşim verileri: oluşturduğun anketler, yorumlar, oylar, tepkiler, takipler, ilgi alanların ve uygulama içi puan hareketlerin. Bunları sen oluşturursun.",
            "Görseller: yüklediğin görseller ve otomatik ile insan incelemesi sonucunda oluşan kayıtlar.",
            "Bildirim ve başvuru verileri: içerik şikâyetleri, moderasyon kararları, itirazlar ve bize ilettiğin başvurular.",
          ] },
          { heading: "Amaçlar ve hukuki sebepler", paragraphs: [
            "Üyeliğin kurulması, hesabın işletilmesi, anket, oy, yorum ve topluluk özelliklerinin sunulması ile hesap doğrulama ve parola sıfırlama e-postalarının gönderilmesi: bir sözleşmenin kurulması veya ifasıyla doğrudan ilgili olması (KVKK m.5/2-c).",
            "Hesap güvenliği, kötüye kullanımın, spam'in ve yetkisiz erişimin önlenmesi, içerik moderasyonu ve hata giderme: temel hak ve özgürlüklerine zarar vermemek kaydıyla veri sorumlusunun meşru menfaati (m.5/2-f).",
            "Şikâyet, itiraz ve hukuki taleplerin incelenmesi: bir hakkın tesisi, kullanılması veya korunması (m.5/2-e). Kanunlardan doğan saklama ve bildirim yükümlülükleri: hukuki yükümlülüğün yerine getirilmesi (m.5/2-ç).",
            "İsteğe bağlı paylaşım kaynağı ölçümü yalnızca çerez tercihlerinden izin verirsen çalışır ve istediğin zaman geri alınabilir.",
            "KararVer, siyasi görüş, din, sağlık gibi özel nitelikli kişisel verileri açıklamaya yönlendiren anketlere izin vermez ve bu verileri amaçlı olarak toplamaz.",
          ] },
          { heading: "Kimler görebilir, kimlere aktarılır", paragraphs: [
            "Yayımladığın anketler, yorumlar, kullanıcı adın, görünen adın ve anketin görünürlük ayarının izin verdiği toplu sonuçlar ziyaretçiler tarafından görülebilir. Tekil oyunun kime ait olduğu yayımlanmaz.",
            "Hizmeti sunmak için aşağıdaki altyapı sağlayıcılarıyla çalışırız: Vercel Inc. (web sitesi barındırma ve istek iletimi, ABD merkezli), Render Services, Inc. (uygulama sunucusu, Frankfurt bölgesi, ABD merkezli), Neon, Inc. (veritabanı ve görsel depolama, Frankfurt bölgesi, ABD merkezli), Sendinblue SAS / Brevo (işlem e-postaları, Fransa) ve Google LLC (destek e-posta kutusu, ABD merkezli).",
            "Bu sağlayıcıların bir kısmı Türkiye dışında bulunduğundan verilerin yurt dışına aktarılması söz konusudur. Aktarımlar KVKK m.9'daki usullere uygun şekilde, yalnızca hizmetin sunulması için gerekli olduğu ölçüde yapılır.",
            "Yetkili kamu kurum ve kuruluşlarına yalnızca kanunen zorunlu olduğu hallerde bilgi verilir. Verilerin reklam veya pazarlama amacıyla satılması ya da paylaşılması söz konusu değildir.",
          ] },
          { heading: "Saklama süreleri", paragraphs: [
            "Hesap ve içerik verileri hesabın açık kaldığı sürece saklanır. Hesabını sildiğinde hesabın, anketlerin ve yorumların silinir. Kişiyle ilişkilendirilemeyen toplu istatistikler kalabilir.",
            "Oturum çerezi en fazla 30 gün geçerlidir. Parola sıfırlama bağlantıları 1 saat, veri indirme paketleri 7 gün geçerlidir.",
            "Şifreli yedekler en fazla 30 gün tutulur. Yedekten geri dönüş yapılırsa daha önce silinen veriler yeniden silinir.",
            "Kanunen tutulması gereken kayıtlar (ör. silme ve imha işlemlerinin kaydı) ilgili mevzuattaki süre boyunca ve yalnızca o amaçla saklanır.",
          ] },
          { heading: "Hakların", paragraphs: [
            "KVKK m.11 uyarınca verilerinin işlenip işlenmediğini öğrenme, bilgi talep etme, işleme amacını ve amaca uygun kullanılıp kullanılmadığını öğrenme, aktarıldığı üçüncü kişileri bilme, eksik veya yanlış işlenmişse düzeltilmesini, koşulları varsa silinmesini isteme, bu işlemlerin aktarılan kişilere bildirilmesini isteme, otomatik analiz sonucu aleyhine bir sonuca itiraz etme ve kanuna aykırı işleme nedeniyle zararının giderilmesini talep etme hakların vardır.",
            `Başvurunu, sistemde kayıtlı e-posta adresinden ${CONTACT} adresine gönderebilirsin. Başvurun en geç 30 gün içinde ücretsiz olarak sonuçlandırılır. Verilerinin bir kopyasını veya hesabının silinmesini de bu yolla isteyebilirsin. Veri paketi, hesabına kayıtlı e-posta adresine süreli bir bağlantıyla gönderilir.`,
          ] },
        ],
      }],
    },
    {
      kind: "terms",
      slug: "kullanim-kosullari",
      currentVersion: "1.0",
      revisions: [{
        ...V1,
        title: "Kullanım Koşulları ve Topluluk Kuralları",
        sections: [
          { heading: "Hizmet", paragraphs: [
            `KararVer, ${OPERATOR_NAME} tarafından işletilen ücretsiz ve reklamsız bir anket ve karar platformudur. Ziyaretçiler yayımlanmış anketleri okuyabilir. Anket oluşturmak, oy vermek ve yorum yazmak için üye olmak gerekir.`,
            "Üye olmak için 18 yaşından büyük olmalısın. Kayıt sırasında verdiğin bilgiler doğru olmalı ve hesabının güvenliğinden sen sorumlusun.",
          ] },
          { heading: "Topluluk kuralları", paragraphs: [
            "Başkalarının kişisel bilgilerini paylaşamaz, kişilik veya telif haklarını ihlal edemezsin.",
            "Siyasi görüş, din, sağlık, cinsel yaşam gibi özel nitelikli kişisel bilgileri açıklamaya yönlendiren anketler yayımlanamaz.",
            "Taciz, tehdit, nefret söylemi, şiddete çağrı, spam, yanıltıcı içerik, müstehcenlik ve yasa dışı içerik yasaktır.",
            "Otomatik araçlarla toplu hesap açmak, oy manipülasyonu yapmak veya sistemi kötüye kullanmak yasaktır.",
          ] },
          { heading: "İçerik ve moderasyon", paragraphs: [
            "Paylaştığın içerikten sen sorumlusun ve içeriğin hakları sende kalır. İçeriğini platformda göstermemiz için gerekli, ücretsiz ve münhasır olmayan kullanım iznini bize vermiş olursun.",
            "Görseller ve risk işareti alan içerikler yayından önce incelemeye alınabilir. Kurallara aykırı içerikler kaldırılabilir. Tekrarlanan veya ağır ihlallerde hesap kısıtlanabilir ya da kapatılabilir.",
            "İçeriğin reddedilirse, ret bildiriminin hesabına ulaşmasından itibaren 30 gün içinde uygulama içinden itiraz edebilirsin.",
            `Bir içeriğin kurallara veya haklarına aykırı olduğunu düşünüyorsan uygulama içindeki bildir düğmesini kullanabilir ya da ${CONTACT} adresine yazabilirsin.`,
          ] },
          { heading: "KararVer puanları", paragraphs: [
            "Anket yayımlamak gibi işlemlerde kullanılan KararVer puanları yalnızca platform içinde geçerlidir. Parayla satın alınamaz, nakde çevrilemez, devredilemez. Puan kuralları duyurularak değiştirilebilir.",
          ] },
          { heading: "Sorumluluk ve değişiklikler", paragraphs: [
            "Hizmet olduğu gibi sunulur. Kesintisiz veya hatasız çalışacağı garanti edilmez. Anket sonuçları bilimsel bir araştırma değildir ve karar verirken tek dayanak olarak kullanılmamalıdır.",
            `Hesabının silinmesini istediğin zaman ${CONTACT} adresinden isteyebilirsin. Bu koşullar değişirse yeni sürüm tarihiyle yayımlanır. Önceki sürümler bu sayfadan okunabilir.`,
            "Bu koşullara Türkiye Cumhuriyeti hukuku uygulanır.",
          ] },
        ],
      }],
    },
    {
      kind: "cookies",
      slug: "cerez-politikasi",
      currentVersion: "1.0",
      revisions: [{
        ...V1,
        title: "Çerez ve Depolama Politikası",
        sections: [
          { heading: "Genel", paragraphs: [
            "KararVer reklam veya üçüncü taraf analitik çerezi kullanmaz. Sitenin çalışması için zorunlu çerez ve tarayıcı depolaması ile yalnızca izin verirsen çalışan bir ölçüm kaydı kullanılır.",
          ] },
          { heading: "Zorunlu kayıtlar", paragraphs: [
            "kv_session (çerez): Giriş yaptığında oturumunu tanır. Tarayıcı içindeki kodlar tarafından okunamaz, yalnızca güvenli bağlantı üzerinden gönderilir. En fazla 30 gün geçerlidir ve çıkış yaptığında silinir.",
            "kararver:theme (tarayıcı depolaması): Seçtiğin açık veya koyu görünümü hatırlar.",
            "kv-welcome-v1 ve kv-welcome-draft-v1 (tarayıcı depolaması): Karşılama ekranını gördüğünü ve yarım kalan ilgi alanı seçimini hatırlar.",
            "kv-data-export-token (sekme depolaması): Veri indirme bağlantısını açtığında, giriş yaptıktan sonra indirmeye devam edebilmen için sekme kapanana kadar tutulur.",
            "kv.privacy.preferences (tarayıcı depolaması): Ölçüm tercihini 30 gün boyunca hatırlar.",
          ] },
          { heading: "İsteğe bağlı ölçüm", paragraphs: [
            "kv.share.attribution (tarayıcı depolaması): Siteye bir paylaşım bağlantısıyla geldiysen, hangi paylaşımın işe yaradığını anlamak için paylaşım kimliğini en fazla 30 gün tutar. E-posta, hesap kimliği veya tam adres tutulmaz.",
            "Bu kayıt yalnızca çerez tercihlerinden izin verirsen oluşturulur. İzni istediğin zaman geri alabilirsin. Geri aldığında kayıt silinir.",
          ] },
          { heading: "Tercihlerini yönetme", paragraphs: [
            "Tercihlerini sitedeki çerez ve depolama tercihleri panelinden değiştirebilirsin. Tarayıcı ayarlarından site verilerini silebilirsin. Bu durumda oturumun kapanır ve görünüm tercihlerin sıfırlanır.",
          ] },
        ],
      }],
    },
    {
      kind: "contact",
      slug: "iletisim",
      currentVersion: "1.0",
      revisions: [{
        ...V1,
        title: "İletişim ve KVKK Başvurusu",
        sections: [
          { heading: "İletişim", paragraphs: [
            `KararVer, ${OPERATOR_NAME} tarafından gerçek kişi olarak işletilir. Destek, öneri, içerik ve hak ihlali bildirimleri için ${CONTACT} adresine yazabilirsin.`,
          ] },
          { heading: "KVKK başvurusu", paragraphs: [
            `KVKK m.11 kapsamındaki taleplerini, KararVer hesabında kayıtlı e-posta adresinden ${CONTACT} adresine gönderebilirsin. Başvurunda adını, kullanıcı adını ve talebini açıkça yaz.`,
            "Hesabı olmayan veya kayıtlı e-postasına erişemeyen kişiler de aynı adrese yazabilir. Kimliğinin doğrulanması için ek bilgi istenebilir.",
            "Başvurun kayda alınır ve en geç 30 gün içinde ücretsiz olarak yanıtlanır. Verilerinin bir kopyasını istersen, veri paketi hesabına kayıtlı e-posta adresine süreli bir bağlantıyla gönderilir.",
          ] },
          { heading: "İçerik bildirimi ve itiraz", paragraphs: [
            "Kurallara aykırı içerikleri uygulama içindeki bildir düğmesiyle iletebilirsin. Reddedilen içeriğine, ret bildiriminin hesabına ulaşmasından itibaren 30 gün içinde uygulama içinden itiraz edebilirsin.",
          ] },
        ],
      }],
    },
  ],
};

export function publishedLegalBundle() {
  return activateLegalBundle(approvedBundle);
}
