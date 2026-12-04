# KV-48 — Yedekleme, restore ve migration geri dönüşü

> Sahip: **Faruk** · Issue: #50 · Araçlar: `packages/db/ops/` (`backup.ts`, `restore.ts`, `verify.ts`, `check-migrations.ts`), `apps/worker/scripts/media-consistency.ts` · Testler: `packages/db/test/ops.test.ts`, `apps/worker/test/media-consistency.test.ts`

## Özet

> **23 Kasım 2026 — geçerli ortam ayrımı:** Aşağıdaki ✅ tatbikat kanıtları **Ekim 2026 Railway** ortamına aittir. Güncel staging altyapısı **Neon PostgreSQL + Render Free API/worker + Vercel web** oldu (#297/#301). Eski 5,2 dk RTO ve eski Railway rollback'i, güncel ortam için yapılmış **gerçek Neon izole restore / Render rollback kabulü değildir**. Güncel şifreli yedek, bağımsız anahtar, aynı SHA ve silme tekrarına ilişkin kabul #375 ve #51'de **P0 açık / yayın NO-GO** olarak kalır; bu tablo geçmiş teknik kanıtın kaydıdır.

| Kabul koşulu (#50) | Durum | Kanıt |
|---|---|---|
| Temiz ortamda gerçek restore ve uygulama smoke testi | ✅ | **Staging (Railway, PG 18.6):** canlı staging DB'sinin yedeği boş bir veritabanına geri yüklendi, birebir doğrulandı; staging API o veritabanına çevrildi ve smoke geçti ([staging tatbikatı](#staging-tatbikatı-2026-10-05)). Yerelde KV-47 profiliyle de: 50 kullanıcı × 60 sn yük, **%0 hata**, doğruluk 9/9 ([tatbikat](#tatbikat-2026-10-02)). |
| DB/medya tutarlılığı, ölçülen veri kaybı ve kurtarma süreleri | ✅ (medya: bulgu var) | DB: manifest ile birebir karşılaştırma ve sayaç tutarlılığı; yedek eşzamanlı yazım altında da tutarlı (test). **Staging RTO 5,2 dk** (yedek → restore → API geçişi → smoke), RPO = yedeğin anı. Medya: staging'de private bucket okundu (0 nesne, 0 kayıt); **public bucket'a API anahtarıyla erişim 403** (aşağıda, ekip işi). |
| Destructive migration ve deploy rollback yöntemi belgeli/denenmiş | ✅ | Uygulamanın bir önceki sürümü yeni şemada yük altında hatasız çalıştı. Deploy öncesi yedeğe dönüş denendi. Yarım kalan migration'ın kurtarılması denendi. Staging'de veritabanı geçişi ve geri dönüşü (DATABASE_URL değişimi + yeniden deploy) gerçekten yapıldı. Yıkıcı migration denetimi (`db:check-migrations`) eklendi. |

**Production'a (#51) devredilenler:** Zamanlanmış yedek işi ve ayrı yedek bucket'ı; sağlayıcının PITR özelliğinin doğrulanması; staging'de bulunan dört sorun ([staging bulguları](#staging-bulguları)).

## Araçlar

```bash
# Yedek: pg_dump (custom format) + manifest (migration'lar, satır sayıları, şema kataloğu, tutarlılık, sha256)
DATABASE_URL=... pnpm --filter @kararver/db db:backup --out ./backups

# Restore: yalnız BOŞ veya olmayan bir veritabanına; ardından manifestle birebir doğrulama
RESTORE_DATABASE_URL=postgresql://.../kararver_restore pnpm --filter @kararver/db db:restore --file ./backups/<yedek>.dump

# Salt-okur sağlık kontrolü (deploy öncesi/sonrası, restore sonrası; --manifest ile yedekle karşılaştırır)
DATABASE_URL=... pnpm --filter @kararver/db db:verify [--manifest <yedek>.dump.manifest.json]

# Yıkıcı migration denetimi (yeni migration'lar)
pnpm --filter @kararver/db db:check-migrations

# DB ↔ bucket tutarlılığı (worker'ın DATABASE_URL ve S3_* değişkenleriyle)
pnpm --filter @kararver/worker media:check
```

- **İstemci araçları:** `pg_dump` sunucu major sürümünden eski olamaz (güncel Neon staging PG 18 için PG 18 istemci; eski yerel 17 için PG 17 yeterli). PATH'te yoksa `PG_BIN=<klasör>`. Parola komut satırına değil `PGPASSWORD` ortam değişkenine yazılır; manifestte ve loglarda parola `***` görünür.
- **Uzak DB yedek/restore TLS kapısı (#375):** `DATABASE_URL` / `RESTORE_DATABASE_URL` içinde `sslmode=require`, `verify-ca` veya `verify-full` açıkça bulunmalı; parametresiz URL ve `disable` / `allow` / `prefer` reddedilir. Sertifika/doğrulama imkânı varsa `verify-full` tercih edilir; `require` tek başına sertifika kimliğini her kurulumda doğrulamaz. Yerel izole `localhost`, `127.0.0.1`, `[::1]` test DB'leri istisna. Bağlantı adresinin sorgu kısmında yalnız `sslmode` desteklenir; hedefi değiştirebilen veya farklı sürücülerde farklı yorumlanan diğer parametreler ağ bağlantısı kurulmadan reddedilir. Sağlayıcının `channel_binding` gibi ek parametreleri gerekiyorsa güvenlik koşulu kaldırılmadan iki sürücü için ayrı destek ve kabul testi gerekir. URL/sır değerlerini issue veya loga koyma. Değişiklik merge edilmeden önce Faruk mevcut altyapı URL biçimini sırları paylaşmadan kontrol etmeli.
- **Tutarlı yedek:** Manifest ile döküm aynı anın görüntüsüdür. REPEATABLE READ transaction'ında `pg_export_snapshot()`, ardından `pg_dump --snapshot`. Sayımlar da aynı transaction'da yapılır. Canlı trafik altında alınan yedekte de manifest dökümle birebir uyuşur. Test bunu yedek sırasında oy yazarak doğrular. `--snapshot` kaldırılınca test düşüyor (mutasyon testi).
- **Restore güvenliği:** Hedef `RESTORE_DATABASE_URL`'dir, `DATABASE_URL` ile aynı veritabanı olamaz. Hedef yoksa oluşturulur. Doluysa (public şemada tek bir nesne bile varsa) reddedilir. Var olanın üstüne yazma (`--clean`) bilerek yok. sha256 manifestle uyuşmayan dosya restore edilmez.
- **Doğrulama neye bakar:** `prisma migrate diff` trigger'ları, CHECK kısıtlarını ve fonksiyonları görmez. Manifest bunların hepsini de karşılaştırır: trigger'lar (etkin/pasif), kısıtlar (NOT VALID dahil), index'ler, fonksiyon gövdesi özeti, eklentiler. Ayrıca şu tutarlılık kontrolleri koşar:

  | Kontrol | Neden |
  |---|---|
  | Yarım kalmış migration yok | Başarısız migration'dan sonra deploy edilmesin |
  | `polls.vote_count` = geçerli oy | Sayaç ile oy tablosu aynı transaction'da yazılır |
  | `poll_options.vote_count` = seçeneğin geçerli oyu | — |
  | Oy, anketin kendi seçeneğinde | — |
  | `like_count`/`dislike_count` = tepkiler | — |
  | Bütün trigger'lar etkin | Append-only (vote_events, audit, revizyonlar) ve anket kilidi trigger'ları restore sırasında kapatılıp unutulmasın |

  Kontroller toplu SQL'dir; KV-47 profilinde ~160 ms. İlk sürüm satır başına alt sorguyla 30 sn sürüyordu.

## Yedekleme politikası (öneri — hosting kararıyla kesinleşir)

| Ne | Nasıl | Sıklık / saklama |
|---|---|---|
| PostgreSQL | Sağlayıcının otomatik yedeği ve PITR'ı (varsa, hosting kararında doğrulanacak) | Sağlayıcıya göre |
| PostgreSQL (bağımsız kopya) | `db:backup` → ayrı bir yedek bucket'ına (farklı erişim anahtarı; uygulamanın anahtarı yedekleri silemez) | Günlük; **30 gün üst sınır (8 Kasım 2026 işletmeci kararı)** — eski katman önerileri artık onaylı değil |
| PostgreSQL (deploy öncesi) | Migration içeren her deploy'dan hemen önce `db:backup` | **En fazla 30 gün**, bu süre içinde en son 5 deploy (hangisi daha erken sınıra ulaşırsa) |
| Private bucket (orijinal + işlenmiş) | DB yedeğinden **sonra** yedek bucket'ına senkron (ör. rclone sync; R2'de nesne sürümleme yok) | Günlük |
| Public bucket | **Yedeklenmez.** İçerik, private bucket'taki işlenmiş kopyanın birebir aynısıdır (worker ve `admin.media.decide` aynı veriyi yazar). APPROVED kayıtlar için `processed_object_key` → `public_object_key` kopyalanarak yeniden üretilir. | — |

- **Sıralama:** Önce DB, sonra bucket. Orijinaller hiç silinmez, işlenmiş kopyalar da silinmez. DB yedeğinin gösterdiği her private nesne bu yüzden sonraki bucket yedeğinde vardır. DB'den sonra eklenen nesneler restore'da yalnız "sahipsiz nesne" bilgisi olarak görünür.
- **Veri kaybı (RPO):** Restore, yedeğin alındığı anın görüntüsüdür. Sonrasındaki yazımlar kaybolur; test bunu ölçer: yedek sürerken yazılan oylar restore'da yoktur, sayaçlar o ana göre tutarlıdır. Bağımsız günlük yedekte RPO ≤ 24 saattir. Sağlayıcı PITR'ı varsa dakikalar mertebesindedir (hosting kararında doğrulanacak).
- **Medya sızıntısı:** `media:check` public bucket'ta hiçbir kaydın göstermediği nesneyi **hata** sayar. Restore sonrası ya da kaldırma yarıda kaldığında reddedilmiş bir görsel hâlâ herkese açık olabilir. Bu nesneler silinir.

### Yedek kaydı ve operasyon paneli (#186)

`db:backup` başarılı her yedeği yedeklenen veritabanındaki `ops_backup_runs` tablosuna yazar: bitiş zamanı, hedef etiketi, boyut, sha256, süre ve sunucu sürümü. Dosya yolu, bucket adresi ve bağlantı bilgisi **tutulmaz**; hedef yalnız bir etikettir (`local`, `r2`…). Bunu hem araç hem DB CHECK'i zorlar.

- **Kullanım:** `pnpm --filter @kararver/db db:backup --out <klasör> [--destination r2] [--no-record]`. Zamanlanmış iş dosyayı yükledikten **sonra** kendi hedefini verir. Kayıt yazılamazsa yedek yine geçerlidir; uyarı verilir.
- **Kayıt dökümün içinde değildir:** Snapshot'tan sonra yazılır. Restore edilen veritabanında o yedeğin kaydı görünmez; manifest doğrulaması etkilenmez.
- **Panel durumu:** `/admin/ops` → `backup.lastBackupAt` en yeni kayıttır. Durum: ≤ 26 saat `ok`, ≤ 72 saat `degraded`, daha eski `down`, hiç kayıt yoksa `unknown`.

### Zamanlanmış yedek: seçenekler (karar: Mehmet, hosting/production kararıyla)

| Seçenek | Nasıl | Artı | Eksi |
|---|---|---|---|
| **A. Mevcut worker / pg-boss** (ücretsiz plan için uygulanan kod yolu) | `BACKUP_ENABLED=true` olduğunda mevcut worker `backup.scheduled` kuyruğunu UTC 00:30 / TSİ 03:30 için kaydeder. Şifreli döküm ve manifest ayrı yedek bucket'ına gider. | Ek Railway servisi ve public DB proxy gerekmez; mevcut API+worker süreci ve iç ağ kullanılır. İş başarısızlığı pg-boss ve ops panelinde görünür. | Mevcut imajda sunucuyla aynı major `pg_dump` gerekir (staging PG 18); mevcut servis kaynaklarını kullanır. Uyuyan servis veya çalışmayan worker zamanında yedek garantisi vermez. |
| B. GitHub Actions gecelik iş | Secret'taki `DATABASE_PUBLIC_URL` ile `db:backup` → bucket. | Kurulumu basit; geçmiş Actions'ta görünür. | DB'nin public proxy'si sürekli açık kalmalı (KV-48'de iş bitince kapatıldı). Kişisel veri GitHub runner'ından geçer (KVKK). Önerilmez. |
| C. Sağlayıcı yedeği / PITR | Railway'in volume yedeği ya da yönetilen PostgreSQL PITR'ı. | Bakım yok; RPO dakikalar. | Plan/sağlayıcıya bağlı; bağımsız kopya değildir (sağlayıcı ya da hesap sorunu yedeği de etkiler). `ops_backup_runs`'a yazmaz, panelde görünmesi için ayrı kontrol gerekir. |

**Kullanıcı kararı:** Ücretsiz planda ayrı Railway servisi açılmaz. A yolu varsayılan **kapalıdır**; aşağıdaki anahtar/bucket ve gerçek restore kabulü tamamlanınca mevcut süreçte etkinleştirilebilir. Sağlayıcı PITR'ı ve ayrı cron servisi ileride plan ve bütçe uygun olduğunda ayrıca değerlendirilir. Bu kod yeni bir ücretli kaynak oluşturmaz; depolamanın/işlem kaynaklarının ücretsizliği sağlayıcı limitleri ayrıca doğrulanmadan iddia edilmez.

A için gerekenler:
1. Yedek bucket'ı ve **yalnız yazma** yetkili anahtar (uygulamanın anahtarı yedekleri silemez).
2. RSA (en az 3072 bit) **açık** anahtarı; özel anahtar sunucu dışında, sorumlusu belirlenmiş güvenli yerde saklanır. Sunucu yapılandırması özel anahtarı reddeder.
3. Saklama kuralı: **operasyonel DB yedeğinde 30 gün üst sınır (8 Kasım 2026 işletmeci kararı)**. Artifact politikası private workflow'da 30 gündür; bucket/provider PITR ve eski snapshot kopyaları otomatik aynı sürede temizlenmiş SAYILMAZ; ayrı yaşam döngüsü, alan/bölge ve gerçek silinme kanıtı gerekir. Daha uzun katmanlar bu kararla onaylanmadı.
4. `staging-monitor` gibi bir izleme: panel `degraded` olunca alarm.

### Zamanlanmış yedek: uygulama (#51)

Kod hazır: `apps/worker/scripts/scheduled-backup.ts` (iş: `apps/worker/src/jobs/backup/`). Tek çalıştırma:
1. `db:backup` (tutarlı snapshot + manifest).
2. Dökümü **zarf şifrelemesiyle** şifreler: yedek başına rastgele AES-256-GCM anahtarı, RSA-OAEP (SHA-256) açık anahtarla sarılır. Sunucu yalnız **açık** anahtarı bilir; ele geçirilen sunucu ya da bucket anahtarı yedeği okuyamaz.
3. `<önek>/YYYY/MM/DD/<ad>.dump.enc` ve `.manifest.json` dosyalarını yedek bucket'ına yükler. Manifest kişisel veri içermez: sayılar, şema kataloğu, sha256.
4. `ops_backup_runs` kaydını yazar; panelde "son yedek" görünür.
5. Yerel dosyaları siler. Şifresiz döküm yalnız şifreleme süresince diskte durur.

Herhangi bir adım başarısızsa kayıt yazılmaz, çıkış kodu 1 olur, panel son yedeği eskimiş gösterir (26 sa sonra `degraded`).

**Kurulum (karar sonrası, bir kez):**
1. **Anahtar çifti** (yedeği çözebilecek iki kişi, ör. Mehmet + Faruk, şifre yöneticisinde/çevrimdışı saklar):
   ```
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 -out kv-backup-private.pem
   openssl pkey -in kv-backup-private.pem -pubout -out kv-backup-public.pem
   ```
   Özel anahtar repoya, Railway'e, issue'ya **asla** girmez. Açık anahtar Railway değişkeni olur.
2. **Yedek bucket'ı:** Uygulamanın bucket'larından ayrı; anahtarı **yalnız PutObject** yetkili, okuma/silme yok. Saklama yaşam döngüsü kuralıyla, süre ayrıca teyit edilir. Uygulama bucket'ıyla aynı ad verilirse mevcut-worker yapılandırması reddedilir. Sağlayıcıda yazma yetkisi kapsamını ayrıca doğrula; kod IAM politikasını oluşturmaz.
3. **Mevcut worker** (ek servis yok):
   - `BACKUP_ENABLED=false` varsayılanını kurulum ve kabul bitene kadar koru. Worker başlarken yedek almaz.
   - Etkinleştirme `BACKUP_ENABLED=true`; pg-boss aynı DB'de UTC `30 0 * * *` zamanlamasını tutar. `stately` politika tek aktif iş sağlar; 300 saniye arayla en çok iki retry vardır. Tekrar kapatıldığında zamanlama kaldırılır; o sırada çalışan işin bitmesi beklenir.
   - Tek çalıştırmalık araç hâlâ `node apps/worker/scripts/scheduled-backup.ts`; zamanlayıcıdan bağımsız kabul/restore için kullanılabilir.
   - Değişkenler: `DATABASE_URL` (Postgres servisinin **iç** adresi, referansla), `APP_ENV`, `BACKUP_PUBLIC_KEY` (PEM; tek satırda `\n` ile yazılabilir), `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_DESTINATION` (ör. `r2`), `BACKUP_PREFIX` (varsayılan `db/<APP_ENV>`).
   - `pg_dump` sunucuyla **aynı major** olmalı (staging PG 18). Mevcut servis imajına PostgreSQL 18 istemci araçları eklenmeden etkinleştirme yapılmaz; gerekirse `PG_BIN` ile yolu verilir. Bu PR canlı servis imajını veya anahtarlarını değiştirmez. CI ise kendi PostgreSQL 17 sunucusu için 17 istemcisini zorunlu doğrular.
4. **Doğrulama:**
   - İlk çalıştırmadan sonra bucket'ta iki dosya var mı, panelde `backup.status = ok` mu?
   - Bir yedeği aşağıdaki gibi çözüp boş bir veritabanına restore et.
   - Bu tatbikat KV-48 restore runbook'unun kendisidir.

**Şifreli yedekten restore:** Restore runbook'unun 3. adımından önce:
```
node apps/worker/scripts/decrypt-backup.ts --in <ad>.dump.enc --out <ad>.dump --key kv-backup-private.pem
```
Dosya değiştirilmiş ya da kesikse çözme reddedilir, geçici düz metin temizlenir; mevcut çıktı ve kaynak dosya korunur. Hedef yalnız doğrulamadan sonra, üzerine yazılmadan oluşturulur. Manifest aynı klasöre `<ad>.dump.manifest.json` olarak konur, sonra `db:restore --file <ad>.dump`.

## Zamanlanmış yedek: private repo (0 TL, #186 / #311; Neon + Render Free)

Render Free 15 dk trafiksizlikte uyuduğu için worker içindeki `BACKUP_ENABLED` zamanlaması güvenilir değil. Yedek, uygulamadan bağımsız olarak GitHub Actions'ta alınır.

**Owner kararı (7 Kasım 2026, #311):** Gerçek DB yedeği public `mehmetalisahingm/kararver` reposunda **çalışmaz**, artifact'ı oraya **konmaz**. Şifreli olsa da indirilmiş kopyalar, özel anahtar ileride sızarsa geri alınamaz. Gece işi, DB secret'ı ve artifact saklama ayrı bir **private yedek reposundadır**. Private repo yoksa iş **çalışmaz** (fail-closed); public artifact'a otomatik geri dönüş yoktur.

**Public repoda ne var:**
- `.github/workflows/backup-validate.yml`: yalnız secret'sız doğrulama. Yedek kodunun birim testleri. Ayrıca iki kapı: public workflow'larda DB yedek secret'ı kullanan iş yoktur; private şablon "yalnız private repoda çalış", şifreli manifest ve 30 gün saklama adımlarını taşır.
- `ops/private-backup-repo/workflows/`: private repoya kopyalanacak **şablonlar**. `.github` dışında oldukları için public repoda çalışmazlar.

**Private repodaki iş (`nightly-backup.yml`, her gece UTC 00:30, elle tetikleme yalnız Mehmet ve Faruk):**
0. Repo `private` değilse ilk adım FAIL olur. Kod public KararVer reposundan token'sız alınır. `vars.KARARVER_REF` **zorunlu** ve **onaylı 40 haneli commit SHA'sı** olmalı; dal ya da etiket adı verilirse ya da değer boşsa iş FAIL olur. Böylece DB secret'ını taşıyan iş, main'e sonradan giren koda kendiliğinden geçmez. SHA yalnız incelemeden sonra, Mehmet ya da Faruk tarafından güncellenir. Şablondaki action'lar da commit SHA ile sabitlenmiştir; `backup-validate.yml` bu iki kuralı denetler.
1. **Tek döküm, doğrulanmış:** `db:backup --no-record` (`pg_dump` 18, tutarlı snapshot + manifest). **Aynı dosya** runner'da **ayrı, temiz bir PostgreSQL 18**'e `db:restore` ile geri yüklenir (52 migration + 6/6 tutarlılık).
2. **Şifreleme:** `scheduled-backup.ts`, `BACKUP_FROM_FILE` ile aynı dökümü şifreler; sha256 manifestle eşleşmezse durur. Manifest de şifrelenir (`BACKUP_ENCRYPT_MANIFEST=true`). Zarf şifrelemesi RSA-OAEP + AES-256-GCM. Düz döküm hemen silinir.
3. **Saklama:** Yalnız `.enc` dosyaları (`<ad>.dump.enc`, `<ad>.dump.manifest.json.enc`) **30 gün** saklanan private artifact olur. Artifact'ta `.enc` dışında dosya olmadığı denetlenir.
4. **Kayıt:** **Ancak artifact yüklendikten sonra** `ops_backup_runs`'a "github-actions" kaydı yazılır (`record-backup-run.ts`, düz manifest yalnız runner'da). Yükleme düşerse `/admin/ops` "son yedek" eskimiş görünür.
5. **Log:** Araç çıktısı (satır sayıları, tablo/kontrol adları) yalnız runner'daki dosyaya yazılır; loga yalnız sonuç satırı düşer.
6. **Alarm:** Yapılandırma eksikse ya da bir adım düşerse iş FAIL olur ve private repoda `backup-alarm` issue'su açılır; başarı onu kapatır.
7. **Sessiz durma:** `backup-freshness.yml` 6 saatte bir gece işinin etkin olduğunu ve son başarılı koşunun **26 saatten** yeni olduğunu denetler; değilse `backup-alarm` açar. Sorumlu Faruk.

**Kurulum (Mehmet; hiçbir değer issue'ya yazılmaz):**
1. Ayrı **private** repo aç (ör. `kararver-backups`). Erişim yalnız Mehmet + Faruk. Repo boş kalabilir; yalnız `.github/workflows/` altına iki şablon kopyalanır.
2. **Kota kapısı:** GitHub Free'de private repo için aylık 2.000 Actions dakikası ve 500 MB artifact/paket deposu dahil. Tahmin: ~6 dk × 30 gece ≈ 180 dk; ~7 MB × 2 dosya × 30 gün ≈ 210 MB (öngörü; gerçek boyut/kota ölçülmeli). Settings → Billing'de harcama limitinin **0 $** olduğu, kart ya da otomatik aşım faturası olmadığı doğrulanmalı. Aşımda iş durur, ücret çıkmaz; freshness alarmı bunu gösterir.
3. Private repoda secret `STAGING_BACKUP_DATABASE_URL` (Neon **doğrudan** adres; en az yetki: tablolara okuma + yalnız `ops_backup_runs`'a ekleme), değişken `BACKUP_PUBLIC_KEY` (RSA ≥ 3072 bit açık anahtar) ve değişken `KARARVER_REF` (onaylı main commit'inin 40 haneli SHA'sı). Adresin sorgu kısmında **yalnız** `sslmode=require` (ya da `verify-full`) bulunur. Neon panelinden kopyalanan adresteki `channel_binding=require` gibi diğer parametreler silinir; aksi hâlde #412 kapısı yedeği bağlantı kurmadan durdurur.
4. **Özel anahtar:** iki sahip (öneri Mehmet + Faruk), şifre yöneticisinde ve çevrimdışı. Repoya, Actions'a, issue'ya **asla** girmez; MFA anahtarıyla (#300) aynı yerde saklanmaz; sahiplerden biri değişirse yeni anahtar çifti üretilir.
5. İlk koşu elle tetiklenir. Faruk artifact'ı indirip çözer, temiz PG 18'e restore eder ve yalnız sayılarla #186'ya yazar.

**Merge kapıları (owner, #311):** (1) private depo erişimi ve 0 $ kota doğrulandı; (2) restore yetkili bağlantı ve çevrimdışı özel anahtar sahipliği belli; (3) aynı şifreli snapshot'tan temiz PG 18 restore, 52/52 migration ve kontroller; (4) kayıt yalnız yüklemeden sonra, şifreli manifest, alarm ve yaş izlemesi; (5) KVKK aktarım/saklama kararı #288/#291 ile uyumlu. Kod (4)'ü karşılar; (1)–(3) ve (5) kurulum ve kararla kapanır.

**Geri yükleme (yetkili kişi, kendi makinesinde; aylık elle tatbikat önerilir):**
1. Private repo → Actions → ilgili koşu → artifact'ı indir.
2. Dökümü çöz: `node apps/worker/scripts/decrypt-backup.ts --in <ad>.dump.enc --out <ad>.dump --key kv-backup-private.pem`.
3. Manifesti çöz: `node apps/worker/scripts/decrypt-backup.ts --in <ad>.dump.manifest.json.enc --out <ad>.dump.manifest.json --key kv-backup-private.pem` (dökümle aynı klasöre).
4. Boş bir DB'ye `db:restore --file <ad>.dump`.

**4–5 Kasım yerel kanıt:** tek döküm + temiz PG 18'e restore (tutarlı); `BACKUP_FROM_FILE` ile aynı dosyanın şifrelenmesi, düz döküm silindi; `BACKUP_SKIP_RECORD` ile kayıt sayısı değişmedi (5 → 5), `record-backup-run.ts` sonrası 6; şifreli dosya özel anahtarla çözülüp boş PG 18'e restore edildi (6/6).

**Kapsam dışı:** Medya nesneleri (Neon Object Storage) bu işe dahil değil; nesne envanteri ve checksum'lı kurtarma noktası #302 ile birlikte.

## Restore runbook'u

1. **Karar ve kapsam:** Hangi ana dönülecek (en son yedek / deploy öncesi yedek / PITR)? Bu andan sonraki yazımlar kaybolur.
2. **Yazımı durdur:** API'yi bakım moduna al (`maintenance.enabled`) ve worker'ı durdur. Restore sırasında eski DB'ye yazım olmasın.
3. **Yeni, boş veritabanı:** Zamanlanmış yedekse önce çöz ("Şifreli yedekten restore"). `RESTORE_DATABASE_URL=... db:restore --file <yedek>`. Var olan veritabanı silinmez; inceleme için kalır.
4. **Sonuç `SONUÇ: yedek eksiksiz ve tutarlı geri yüklendi` değilse dur.** Fark listesi neyin eksik olduğunu söyler.
5. **Şema:** Yedek eski bir sürüme aitse `prisma migrate status` bekleyen migration'ları gösterir. Uygulamanın sürümüne göre `prisma migrate deploy`, ardından `db:verify`.
6. **Medya:** Bucket'ları aynı ana döndür (yedek bucket'ından), sonra `media:check`. Public bucket'ı APPROVED kayıtlardan yeniden üret. Sahipsiz public nesneleri sil.
7. **KVKK: yedekten sonra yapılmış anonimleştirmeleri yeniden uygula (#228, #236).** Restore edilen veritabanı yedeğin anındadır. O andan sonra anonimleştirilen (yönetici ya da kullanıcının kendi silmesi) hesaplar **kişisel verileriyle geri gelir**; `account_erasures` kaydı da yeni veritabanında yoktur. Trafiğe açmadan önce:
   - Eski veritabanından (3. adımda silinmeden kalan) yedek anından sonraki kayıtların **yalnız kimliklerini** al: `SELECT user_id, created_at FROM account_erasures WHERE created_at > '<yedek createdAt>' ORDER BY created_at`.
   - Her biri için restore edilen veritabanında, bakım modu açıkken SUPER_ADMIN ile `admin.users.erasure.create` çalıştır. Gerekçe: "restore sonrası yeniden uygulama (KV-48)"; yazılı teyit için kullanıcı adı restore edilen veritabanından okunur. Engel (`legal_hold`, `active_sanction`, `has_role`) çıkarsa durup hukuk/Mehmet kararı alınır; kendiliğinden atlanmaz.
   - Avatar dosyalarını `account-erasure.cleanup` işi siler. Panelde `account.erasure.storage` kuyruğu sıfırlanana kadar izlenir.
   - **Eski veritabanı yoksa** (felaket), bu liste de yoktur. Anonimleştirilen kimliklerin veritabanı dışında, yedek bucket'ında ayrıca tutulması kararı Mehmet/hukuk'ta (açık karar).
8. **Yönlendir:** API ve worker'ın `DATABASE_URL`'ini yeni veritabanına çevir, yeniden başlat, bakım modunu kapat.
9. **Smoke:** `pnpm smoke --api … --web …`, ardından giriş, oy ve feed kontrolü. Gerekirse trend ve snapshot işlerini elle tetikle (`trends.refresh`, `snapshots.daily`).

Ölçülen veri adımı (aşağıda) birkaç saniyedir. Toplam süreyi insan adımları belirler: karar, bakım modu, ortam değişkeni değişikliği, yeniden başlatma. Bu adımların süresi staging'de ölçülecek.

## Arındırılmış kopya (#299; #297 sonrası)

**Durum (3 Kasım):** #297 ile Neon staging'e gerçek staging verisi, oturum ve MFA kayıtlarıyla **arındırılmadan** taşındı. Bu araç **canlı Neon staging'e ya da production'a uygulanmaz**; oradaki hesap ve oturumlar kalıcı etkilenir. Yalnız **izole bir kopyada** çalışır. Kullanım alanları:
- erişimi sınırlı yerel test/tatbikat için **takma adlı, hâlâ kişisel veri içerebilen** kopya üretmek;
- staging'in ileride sentetikleştirilmesi için izole ortamda yöntem denemek.

**Anonim veri garantisi yoktur.** Telefon, T.C. kimlik numarası, IBAN, adres, üçüncü kişi adları, medya ve serbest metindeki diğer tanımlayıcılar kalabilir. `demote` seçeneği de tek başına anonimlik sağlamaz. Kopya kişisel veri olarak korunur; üçüncü tarafa veya başka sağlayıcıya aktarım yapılmaz. Böyle bir aktarım ancak #288 kapsamındaki yetkili karar, veri envanteri ve bağımsız risk/anonimlik değerlendirmesi tamamlandıktan sonra ayrı süreçte değerlendirilebilir.

Canlı staging'in sentetikleştirilmesi ayrı, kullanıcıya etkisi olan bir işlem planı ve #288/#291 kararı ister (Mehmet).

**Akış:**
1. **Yedek:** `db:backup` (sunucuyla aynı major `pg_dump`; staging PG 18).
2. **Yerel restore:** `RESTORE_DATABASE_URL=postgresql://…@localhost:…/kararver_restore_<tarih> db:restore --file <yedek>`.
3. **Deneme:** `SANITIZE_DATABASE_URL=<aynı yerel kopya> db:sanitize [--role-holders keep|demote]`. Her şeyi yapar, doğrular ve **geri alır**; rapor yalnız sayı içerir.
4. **Uygula:** aynı komut `--apply` ile. Doğrulama commit'ten **önce**, transaction içinde yapılır; herhangi bir iz, oturum, MFA kaydı ya da tutarlılık ihlali varsa geri alınır, çıkış kodu 1.

**Hedef güvenliği (fail-closed):**
- adres yalnız `localhost`/`127.0.0.1`/`::1`;
- **sorgu parametresi yok** (`?host=…` ile başka sunucuya yönlendirme reddedilir);
- bağlandıktan sonra veritabanında **izole kopya işareti** aranır. `db:restore`, yalnız boş hedefe restore ederken bu işareti yazar (`COMMENT ON DATABASE`). Canlı Neon, Railway ya da production DB'sinde işaret olmadığı için **ağ yapısından bağımsız** olarak reddedilir;
- DB adı `restore`/`sanitize` içerir ya da `_test` ile biter; `DATABASE_URL` ile aynı olamaz.

**Rol sahipleri (`--role-holders`), tek SUPER_ADMIN kilitlenmesin diye:**
- **`keep` (varsayılan):** Gerçek e-postalı MODERATOR/ADMIN/SUPER_ADMIN hesaplarının kimliği ve parolası **korunur**; kopyada giriş yapabilirler, bootstrap gerekmez. Bu hesapların kişisel verisi kopyada **bilerek kalır**; rapor sayısını verir.
- **`demote`:** Rol sahipleri de arındırılır ve rol satırları silinir. Kopyada gerçek kişiye ait SUPER_ADMIN kalmaz. Hiç SUPER_ADMIN kalmazsa `admin:bootstrap` ile yeni bir test sahibi atanır; test alanlı bir SUPER_ADMIN varsa o kalır.

**Ne değişir (`packages/db/ops/sanitize.ts`):**
- **Gerçek görünümlü hesap** (e-postası example.*, .test, .invalid, .example, .localhost, .local dışında):
  - e-posta, kullanıcı adı ve görünen ad sentetik olur (`user_<20 hex>`, `…@example.test`);
  - bio ve avatar boşalır;
  - parola özeti geçersiz olur: giriş yapılamaz, doğrulama hata vermez, `false` döner.
- **Herkes için silinenler:** oturumlar (IP, user-agent), MFA kayıtları ve kurtarma kodları, token'lar, e-posta değişikliği talepleri, idempotency anahtarları, hız sınırı sayaçları, dışa aktarma talepleri.
- **Serbest metin ve JSON DEĞERLERİ** (anahtarlar değişmez):
  - test alan adında olmayan **her** e-posta `redacted@example.test` olur; hesabı olmayan üçüncü kişiler dahil;
  - **kullanıcı adı** harf duyarlı tam kelime olarak değişir;
  - **görünen ad**, Türkçe harfler dahil harf duyarsız tam kelime olarak değişir (yerelden bağımsız karakter sınıflarıyla). Kullanıcı adıyla aynıysa harf duyarlıdır;
  - **kelime sınırı** nokta, alt çizgi, @ ve tireyi de içerir. Örneğin "admin" adlı hesap, `admin.users.list` işlem adını ya da `"ADMIN"` rol değerini değiştirmez;
  - **slug'lar** yapısaldır. Yalnız `polls.slug`'daki kullanıcı adı kısa sentetik değere (`u` + 8 hane) döner; sütun sınırına sığar.
- **Tetikleyiciler:** Ekleme-yalnız tetikleyiciler yalnız bu transaction içinde kapatılıp geri açılır; audit satırı eklenmez ya da silinmez.
- **Bağımsız doğrulama:** Bütün metin/JSON sütunlarında, test alanı dışında e-posta kalmadığı ayrıca taranır.

**Kapsam dışı:** Medya nesneleri (avatar, dışa aktarma paketleri) depoda kalır. Araç yalnız veritabanını işler; nesne deposu ayrı ele alınır (#302).

**Sınır:** Genel kelime olan kullanıcı adları (ör. "admin") başka bir kelimenin parçası olarak kalabilir. Repodaki migration adları kişisel veri değildir. Sıfır e-posta veya tanımlayıcı eşleşmesi yalnız bu sınırlı taramanın sonucudur; anonimlik ya da dışa aktarım onayı değildir. `keep` gerçek rol sahiplerinin kimlik ve parola özetlerini koruduğundan sadece izole, erişimi kısıtlı tatbikat için kullanılır. Medya referansları/anahtarları ve nesneler ayrıca değerlendirilir (#302).

**3 Kasım izole klon kanıtı** (1 Kasım staging yedeği; 52 migration, 2470 satır; yerel PG 18.6):
- **`keep` deneme:**
  - 10 gerçek görünümlü hesap, 2'si rol sahibi ve korunuyor;
  - roller önce/sonra aynı (`ADMIN` 1, `SUPER_ADMIN` 2); audit 92 → 92;
  - oturum 86 → 0;
  - kalan iz, yabancı e-posta, oturum ve MFA 0; 6/6 tutarlılık.
- **`demote` deneme:**
  - rol satırı 2 silindi; kalan yalnız test alanlı `SUPER_ADMIN` 1;
  - 4 alan yeniden yazıldı (`audit_logs.reason`, `poll_revisions.snapshot`, `polls.slug`, `polls.title`);
  - kalan 0; 6/6.
- **`keep --apply` + bağımsız alt dize taraması** (arındırılan hesapların tanımlayıcıları önceden belleğe alındı, 118 sütun): isabetler yalnız korunan rol sahiplerinin kendi kayıtlarında ve migration adlarında.

## Migration ve deploy geri dönüşü

Prisma'da down migration yoktur. Geri dönüşün üç yolu var; hangisinin seçileceği hatanın türüne bağlı.

| Durum | Yöntem | Veri kaybı |
|---|---|---|
| Yeni kodda hata, migration sorunsuz | **Uygulamayı bir önceki sürüme döndür, DB'ye dokunma.** Bunun çalışması için her migration bir önceki sürümle uyumlu olmalı (aşağıdaki kurallar). | Yok |
| Migration yarıda kaldı (P3018) | Dosya `BEGIN; … COMMIT;` ile sarılıysa hiçbir şey uygulanmamıştır: düzelt, `prisma migrate resolve --rolled-back <ad>`, `prisma migrate deploy`. Sarılı değilse önce uygulanmış kısmı elle geri al. | Yok |
| Migration veriyi bozdu | Deploy öncesi yedekten yeni veritabanına restore ([runbook](#restore-runbooku)). İleri düzeltme (forward fix) mümkünse o tercih edilir. | Deploy'dan sonraki yazımlar |

### Migration kuralları (expand/contract)

- **Önce genişlet, sonra daralt:** Kolon/tablo silme, yeniden adlandırma, tip değiştirme ve `SET NOT NULL` aynı sürümde yapılmaz.
  1. Yeni yapıyı ekle; kod ikisini birden yazsın.
  2. Kod artık eskisini okumasın (bir sürüm yayında kalsın).
  3. Eskisini sil.
- **Varsayılansız `NOT NULL` kolon eklenmez:** Eski sürümün INSERT'ü kırılır. `DEFAULT` ver ya da önce NULL'lı ekle.
- **`db:check-migrations`:** Bu ifadeleri yeni migration'larda (`20261002120000` sonrası) bulur: `DROP TABLE/COLUMN/TYPE/SCHEMA`, `TRUNCATE`, `DELETE FROM`, `ALTER COLUMN … TYPE`, `SET NOT NULL`, `RENAME`, varsayılansız `ADD COLUMN … NOT NULL`. Bilerek yapılan yıkıcı adım dosyada onaylanır, reviewer görür:
  ```sql
  -- kv:destructive legacy_x kolonu PR #130'dan beri okunmuyor; deploy öncesi yedek alınacak
  ```
  Onaysız bulgu varsa komut 1 ile çıkar. CI'a eklenmesi KV-06 sahibinde (@Utkuuzun14).
- **Transaction:** Prisma migration dosyasını transaction'a **sarmaz**. Tatbikatta denendi: `CREATE TABLE; SELECT 1/0;` → tablo oluşmuş, migration başarısız işaretli. Aynı dosya `BEGIN; … COMMIT;` ile sarılınca hiçbir şey uygulanmadı; düzeltme, `resolve --rolled-back` ve tekrar `deploy` ile sorunsuz tamamlandı. Yeni migration'lar `BEGIN;` ile başlayıp `COMMIT;` ile bitmeli. Denetim sarılmamış dosyayı **uyarı** olarak raporlar (şimdilik çıkışı etkilemez). Transaction içinde çalışamayan ifade varsa (`CREATE INDEX CONCURRENTLY`) dosyaya `-- kv:no-transaction <gerekçe>` yazılır.
- **Geçmiş migration'lar** değiştirilemez (Prisma checksum). KV-48'de tek tek incelendi; hepsi canlı veri yokken uygulanmıştı:
  - `mert_kv16_media_assets`, `mert_kv31_community`: varsayılansız `NOT NULL` kolonlar (tablolar boştu).
  - `mert_contract_alignment`: enum `RENAME VALUE` (veriyi korur).
  - `faruk_kv17_comment_reactions`: `DROP TABLE comment_likes` (yerine `comment_reactions`).

## Tatbikat (2026-10-02)

Ortam: Windows 11, yerel PostgreSQL 17.10, `pg_dump`/`pg_restore` 17.10. Veri: KV-47 kabul profili (`kararver_perf`).

| Adım | Sonuç | Süre |
|---|---|---|
| A. Deploy öncesi yedek (16 migration, 34 tablo, 280.753 satır, 25,1 MB) | ✅ | pg_dump 1,9 sn (ilk sürümde kontroller 30 sn sürdü → toplu SQL'e çevrildi) |
| B. `prisma migrate deploy`: dolu DB'ye 2 bekleyen migration (KV-43, KV-38) | ✅, `db:verify` tutarlı | 1,2 sn |
| C. Rollback: uygulamanın önceki sürümü (`872c936`, iki yeni migration'dan habersiz) yeni şemada | ✅ 50 kullanıcı × 60 sn, 2.650 istek, **%0 hata**; KV-47 doğruluk 9/9; `db:verify` tutarlı | — |
| D. Deploy öncesi yedeğe dönüş (yeni boş DB) | ✅ manifestle birebir; `migrate status` 2 bekleyen migration gösterdi (beklenen) | restore 1,5 sn + doğrulama 1,9 sn |
| E1. Deploy sonrası yedek (18 migration, 35 tablo, 25,2 MB) | ✅ | 2,2 sn |
| E2. Boş DB'ye restore, `--jobs=4` | ✅ manifestle birebir, kontroller 6/6 | restore 1,6 sn + doğrulama 0,9 sn = **3,1 sn** |
| E3. Aynısı tek transaction (`--jobs=1`) | ✅ | 3,7 sn + 0,7 sn = 4,3 sn |
| E4. Güncel API restore edilmiş DB'de | ✅ 50 kullanıcı × 60 sn, 2.884 istek, **%0 hata**; feed p95 127 ms, oy p95 133 ms; KV-47 doğruluk 9/9 (sayaçlar, oy olayları, trendler, cache gizliliği) | — |
| F. Yarım kalan migration | Sarılmamış: kısmen uygulandı. `BEGIN/COMMIT`: hiç uygulanmadı; `resolve --rolled-back` + `deploy` ile tamamlandı | — |

- C'deki p95'in yüksek olması beklenen bir durum: o sürümde KV-47'nin "Senin İçin" optimizasyonu yok. Hedefler yine tuttu (feed < 800 ms, oy < 500 ms).
- Ölçek: V1 hedef verisinde (bu profil) veri adımı saniyeler sürüyor. Sürelerin veri boyutuyla büyümesi beklenir; daha büyük veride staging'de yeniden ölçülür. Sıkıştırılmış yedek, satır başına ~90 bayt.

## Staging tatbikatı (2026-10-05)

Ortam: Railway `kararver-staging` (`api`, Postgres 18.6, Mailpit, iki bucket), web Vercel'de. Tatbikat yerel makineden, Postgres'e geçici TCP proxy üzerinden yapıldı (Mehmet açtı; iş bitince kapatılacak). Araç: `scripts/staging-drill.mjs` ve `pg_dump`/`pg_restore` 18.6. Canlı `railway` veritabanına yazılmadı; restore'lar ayrı geçici veritabanlarına yapıldı ve işlem sonunda silindi.

| Adım | Sonuç | Süre |
|---|---|---|
| Smoke (önce) | 4 PASS, 3 WARN (web güvenlik başlıkları), 0 FAIL | 1,7 sn |
| Canlı staging DB yedeği (23 migration, 40 tablo, 46 satır) | ✅ | 46–51 sn |
| Boş DB'ye restore + manifestle doğrulama | ✅ birebir, kontroller 6/6 | 82 + 17 sn |
| Hacimli deneme: KV-47 verisi (280.755 satır, 25 MB) staging sunucusunda geçici DB'lerde | ✅ birebir, kontroller 6/6 | yedek 59 sn, restore + doğrulama 97 sn |
| **Geçiş:** staging API `DATABASE_URL` → restore edilen DB, yeniden deploy | ✅ yeni DB'de API bağlantısı 1, eski DB'de 0 | deploy 144 sn |
| Smoke (restore edilen DB ile) | 4 PASS, 3 WARN, 0 FAIL | — |
| **Geri dönüş:** `DATABASE_URL` → `${{Postgres.DATABASE_URL}}`, yeniden deploy | ✅ değer orijinalle aynı; API eski DB'de, smoke 0 FAIL | 110 sn |

- **RTO (ölçülen):** başlangıçtan smoke geçişine **314,7 sn ≈ 5,2 dk**: yedek ~52 sn + restore ve doğrulama ~100 sn + Railway yeniden deploy ve smoke ~160 sn. Süreler bu makineden internet üzerinden ölçüldü; aynı ağdan (Railway içinden) veri adımı daha kısa sürer. İnsan adımları (karar, bakım modu) dahil değildir.
- **RPO:** Restore, yedeğin alındığı anın görüntüsüdür. Geçiş süresince restore edilen DB'ye yazılanlar geri dönüşte kaybolur (tatbikat için kabul edildi; gerçek geri dönüşte API yeni DB'de kalır).
- **Yazımı durdurmak:** Staging'de bakım modu henüz yok (`/v1/config` 404, KV-40); gerçek bir geri dönüşte yazım API kapatılarak durdurulur.
- **Geri dönüş değeri:** API'nin `DATABASE_URL`'i önceden Postgres servisinin adresine birebir eşitti; geri dönüşte Railway referansı (`${{Postgres.DATABASE_URL}}`) olarak yazıldı. Çözülen değer orijinalle aynı; parola değişirse kendiliğinden güncellenir.

### Staging bulguları

1. **Public bucket'a erişim yok (403).** API'nin `S3_*` anahtarı private bucket'ı okuyabiliyor, public bucket'ta `HeadBucket`/`ListObjects` 403. Railway her bucket'a ayrı anahtar veriyor. Bu hâliyle onaylanan görsel public bucket'a kopyalanamaz (`admin.media.decide`, worker `writePublic`). Medya denetimi bu yüzden staging'de tamamlanamadı. Sahip: Mehmet/Utku (staging yapılandırması), Mert (medya).
2. **Worker servisi yok.** Görsel işleme, `trends.refresh`, `snapshots.daily`, `sanctions.expire` ve bildirim dağıtıcısı staging'de çalışmıyor. Sahip: Utku (#51).
3. **PostgreSQL sürümü farklı.** Staging 18.6; TECH_DECISIONS, yerel ve CI 17. `pg_dump` sunucudan eski olamadığı için yedek araçları da 18 olmalı. Karar: ya staging 17'ye ya da karar ve CI 18'e. Sahip: ekip.
4. **Web güvenlik başlıkları yok.** Smoke'taki 3 WARN. Sahip: Ümit (API tarafı #117 ile tamam).

Tatbikatta bulunan ve düzeltilen araç hatası: PostgreSQL 18, dökümden geri gelen CHECK ifadesini farklı yazıyor (`ANY ((ARRAY[...])::text[])` → `ANY (ARRAY[(...)::text])`). Karşılaştırma artık yazım farkını eşitliyor; ad, değer ve mantık farkı yine yakalanıyor (test).

## Tekrarlamak

```bash
# İstemci araçları (17.x) PATH'te değilse:
export PG_BIN=/path/to/postgresql-17/bin
# Testler: birim + uçtan uca (TEST_DATABASE_URL'in yanında <ad>_opssrc / _opsdst veritabanlarını açıp siler)
TEST_DATABASE_URL=... pnpm --filter @kararver/db test:ops
# Tatbikat: yukarıdaki tablo, adım adım
DATABASE_URL=.../kararver_perf pnpm --filter @kararver/db db:backup --out ./drill
DATABASE_URL=.../kararver_perf pnpm --filter @kararver/db exec prisma migrate deploy
RESTORE_DATABASE_URL=.../kararver_restored_perf pnpm --filter @kararver/db db:restore --file ./drill/<yedek>.dump
# API'yi restore edilmiş DB ile aç, sonra docs/KV-47_PERFORMANCE.md'deki yük + doğrulama
```

Staging:

```bash
# DATABASE_URL (TCP proxy), RESTORE_DATABASE_URL (aynı sunucuda yeni DB), S3_*, STAGING_API_URL, STAGING_WEB_URL, PG_BIN (18.x)
node scripts/staging-drill.mjs prepare   # staging'e yazmaz: smoke, yedek, restore, doğrulama, medya denetimi
# API ve worker DATABASE_URL → RESTORE_DATABASE_URL, yeniden deploy; ardından:
node scripts/staging-drill.mjs switch    # API sağlıklı ve smoke geçene kadar bekler, RTO'yu yazar
```

CI'da `pnpm test`, ops testlerini de koşar. Database işi PostgreSQL 17 `pg_dump` ve `pg_restore` araçlarını doğrular; yoksa resmi PGDG deposundan istemci kurar ve `PG_BIN` ile testlere verir. Araç kurulamazsa iş başarısız olur. Yerelde istemci veya test DB yoksa eski atlama kuralı sürer; bu gerçek staging restore kabulü değildir. Kurulum kaynağı: [PostgreSQL resmi Ubuntu yönergesi](https://www.postgresql.org/download/linux/ubuntu/).

## İzole şifreli restore tatbikatı (#375)

`apps/api/test/restore-drill.test.ts`, yukarıdaki adımları **tek zincirde** ve yalnız sentetik veriyle koşar. Hedef, ilk bağlantıdan önce doğrulanır: yerel host, sorgusuz URL, `_test` taban adı ve güvenli identifier. Uzak ya da yönlendirilmiş hedefte hiç bağlanmaz. Çalışmaya özel `<test>_drill_<run>_src` ve `_restore` veritabanlarını açar ve yalnız kendi açtıklarını siler; önceden var olan bir adı sahiplenmez. Anahtar çifti testte üretilir ve diske yazılmaz.

| Adım | Ne gösterir |
| --- | --- |
| Migration'lı kaynak → `backup` → zarf şifreleme (`KVBK1`), düz döküm silinir | Sunucu tarafında yalnız şifreli dosya kalır |
| Yedekten **sonra** bir hesap anonimleştirilir | Restore edilen kopya o anın öncesindedir |
| Yanlış anahtar, kesik dosya, değiştirilmiş dosya | Üçü de reddedilir; hedef adla düz metin ve geçici çözme klasörü kalmaz |
| `assertIsolatedRestoreTarget` | Canlı DB'yi gösteren, karantina adı taşımayan, uzak veya eksik hedef reddedilir |
| Çöz → boş hedefe restore → manifestle birebir; dolu hedefe ikinci restore reddedilir | Bütünlük |
| `migrationGate` | Restore edilen şema repodaki migration'larla aynı; bir migration eksikse kapı kapanır ve eksik adı raporlar |
| `checkNoResurrection` (1) | Silinen hesap e-postası, oturumu ve yorumuyla **geri gelmiş**: `BLOCKED_RESURRECTED_DATA` (exit 2) durumu |
| Restore runbook'u 7. adım: günlükteki kimlik yeniden anonimleştirilir; ikinci uygulama `unchanged` | Silme tekrarı idempotent |
| `checkNoResurrection` (2) | Dirilen veri yok; yalnız #321'in bilinçli tombstone'ları kalır: `BLOCKED_RETAINED_TOMBSTONES` (exit 3), hâlâ NO-GO. Günlükte olmayan kontrol hesabı etkilenmez |

**Sınırlar:** Tatbikat, kendi silme yolunu (`self`) kullanır. Runbook'taki yönetici yolu ek olarak MFA step-up ister; aynı anonimleştirme transaction'ı çalışır. Gerçek private yedek reposu, gerçek anahtar sahipliği, imzalı silme günlüğü (#321) ve staging/Neon üzerinde restore bu testin dışındadır. Bunlar tamamlanmadan bu test "restore kabulü" sayılmaz.

```bash
TEST_DATABASE_URL=... PG_BIN=/path/to/postgresql-17/bin node --test apps/api/test/restore-drill.test.ts
```

### Parola korumalı kurtarma anahtarı — 4 Aralık 2026

Yerel kurtarma aracı parola korumalı PKCS#8 PEM için `--passphrase-stdin` seçeneğini destekler. Parola güvenli yerel parola girişinden UTF-8 pipe ile tek satır olarak verilir; komut argümanına, ortam değişkenine, GitHub secret'ına, dosyaya veya loga yazılmaz. TTY üzerinden açık parola girişi reddedilir; yanlış/eksik parola çıktıyı oluşturmaz. Şifrelenmiş özel anahtar ve parolası farklı güvenli çevrimdışı konumlarda saklanır. Açık anahtar dışında GitHub'a anahtar yüklenmez. Eski parolasız PEM ile uyumluluk korunur, KVBK1 biçimi değişmez. Döküm ve manifest ayrı ayrı doğrulanıp çözülür; izole restore ve silme tekrarı kabulü tamamlanmadan uygulama trafiği bu DB'ye yönlendirilmez.

4 Aralık private kurulum kanıtı: preflight run 47330528160 PASS (staging login, TLS, sınırlı rol ve RSA açık anahtar biçimi); owner bütçe ekranında Actions 0 USD ve ücretli kullanım engelli. Önceki 0b586cb sentetik PG18 restore 3/3, 0 skip. Bu kanıtlar yeni birleşik adayın CI ve bağımsız onayı, offline anahtar kurtarma, gerçek artifact/restore veya #288/#291 hukuki kabul yerine geçmez. Gece işi kapalı kalır.
