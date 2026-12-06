// #378 ilk içerik paketi: 15 anketin doğrulaması ve güvenli yayın planı. Yayın onayı değildir.
//
//   node scripts/launch-content.mjs                                   çevrimdışı: sözleşme + seed kategorileri + kurallar
//   node scripts/launch-content.mjs --api <origin> --web <origin> [--author <kullanıcı adı>]
//                                                                     salt okuma: gerçek kategori kimlikleri ve yayın planı
//   KV_SESSION_COOKIE=… node scripts/launch-content.mjs --api … --web … --author … --apply
//                                                                     yalnız resmi hesapla, onaydan sonra
//
// Güvenlik kuralları (bkz. #378, #303):
// - Varsayılan hiçbir şey yazmaz. --apply olmadan POST yok.
// - Hedef yalnız izinli staging origin'i ya da yerel izole ortam (localhost/127.0.0.1) olabilir.
// - Tek bir kategori eşleşmezse ya da paket geçersizse hiçbir anket oluşturulmaz.
// - Yazar /me ile doğrulanır. Başlıklar atlanır; sabit idempotency anahtarı yalnız sunucu TTL süresince korur.
// - Tek çalışma günlüğü repo kökünde ilk POST öncesinde özel olarak oluşturulur. Günlük varsa yeniden yazma yok;
//   kesinti veya 202 sonrasında manuel uzlaştırma gerekir. Farklı checkout/makineler arasında kilit sağlamaz.
// - İlk hatada durur; başarılı kayıtların kimlikleri sonuç dosyasına yazılır. Oy, yorum ya da sahte etkileşim eklenmez.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { getEndpoint } from "../packages/contracts/src/index.ts";
import { STAGING_API_ORIGINS, STAGING_WEB_ORIGINS } from "./staging-origins.mjs";

export const PACK_URL = new URL("./launch-content/launch-polls.json", import.meta.url);
export const EXPECTED_COUNT = 15;
const SEED_MIGRATION = new URL("../packages/db/prisma/migrations/20260928220000_faruk_kv26_categories_search/migration.sql", import.meta.url);
const PLACEHOLDER_ID = "01a0ea08-2f00-71b0-a833-66a50d4bfdcd";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const loadPack = (url = PACK_URL) => JSON.parse(readFileSync(url, "utf8"));

/** Seed migration'daki kategori slug → ad eşlemesi (çevrimdışı doğrulama için). */
export function seedCategories(sql = readFileSync(SEED_MIGRATION, "utf8")) {
  return new Map([...sql.matchAll(/\('[0-9a-f-]{36}', '([a-z0-9-]+)', '([^']+)', \d+, true/g)].map((m) => [m[1], m[2]]));
}

export const toRequest = (poll, categoryId) => ({
  kind: "POLL",
  title: poll.title,
  description: poll.description,
  categoryId,
  durationHours: poll.durationHours,
  options: poll.options.map((label) => ({ label })),
});

/** Başlık karşılaştırması: büyük/küçük harf, Türkçe i/ı ve aksan farkı yok sayılır ("YENI" = "yeni" = "Yeni"). */
const lower = (text) => text.toLocaleLowerCase("tr").replaceAll("ı", "i").normalize("NFKD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();

/** Paket kuralları. `categories`: slug → ad. Dönen hatalar boşsa paket yayına hazırdır (insan moderasyonu ayrıca gerekir). */
export function validatePack(pack, categories = seedCategories()) {
  const errors = [];
  if (typeof pack?.pack !== "string" || !/^[a-z0-9-]{1,64}$/.test(pack.pack)) errors.push("paket kimliği geçersiz");
  const polls = Array.isArray(pack?.polls) ? pack.polls : [];
  if (polls.length !== EXPECTED_COUNT) errors.push(`paket ${EXPECTED_COUNT} anket içermeli, ${polls.length} var`);
  const schema = getEndpoint("polls.create").request.body;
  const seenIds = new Set();
  const seenTitles = new Set();
  for (const poll of polls) {
    const label = poll.id ?? "(kimliksiz)";
    if (!/^launch-\d{2}$/.test(poll.id ?? "")) errors.push(`${label}: kimlik launch-NN biçiminde olmalı`);
    if (seenIds.has(poll.id)) errors.push(`${label}: kimlik tekrarı`);
    seenIds.add(poll.id);
    if (seenTitles.has(lower(poll.title ?? ""))) errors.push(`${label}: başlık tekrarı`);
    seenTitles.add(lower(poll.title ?? ""));
    const parsed = schema.safeParse(toRequest(poll, PLACEHOLDER_ID));
    if (!parsed.success) errors.push(`${label}: sözleşmeye uymuyor (${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")})`);
    if (!poll.description?.trim()) errors.push(`${label}: kısa açıklama gerekli`);
    if (!poll.editorialRisk?.trim()) errors.push(`${label}: editoryal risk notu gerekli`);
    if (!Number.isInteger(poll.durationHours) || poll.durationHours < 24 || poll.durationHours > 14 * 24) errors.push(`${label}: süre 1–14 gün arasında olmalı`);
    const name = categories.get(poll.categorySlug);
    if (!name) errors.push(`${label}: kategori bulunamadı (${poll.categorySlug})`);
    else if (lower(name) !== lower(poll.matrixCategory ?? name) && !poll.categoryNote?.trim()) {
      errors.push(`${label}: matristeki "${poll.matrixCategory}" ile "${name}" farklı; categoryNote ile gerekçe yazılmalı`);
    }
    if ("mediaIds" in poll || "votes" in poll || "comments" in poll) errors.push(`${label}: görsel, oy ya da yorum pakete konmaz`);
  }
  return errors;
}

/** Yayın planı: kategori kimliklerini eşler, var olan başlıkları atlar. Eşleşmeyen kategori varsa hiçbir şey planlanmaz. */
export function planPublish(pack, { categoryIdBySlug, existingTitles = [] }) {
  const missing = [...new Set(pack.polls.map((p) => p.categorySlug).filter((slug) => !categoryIdBySlug.has(slug)))];
  if (missing.length) return { missing, rows: [] };
  const existing = new Set(existingTitles.map(lower));
  return {
    missing,
    rows: pack.polls.map((poll) => ({
      id: poll.id,
      action: existing.has(lower(poll.title)) ? "skip" : "create",
      request: toRequest(poll, categoryIdBySlug.get(poll.categorySlug)),
    })),
  };
}

/** Hedef origin'i doğrular: izinli staging ya da yerel izole ortam. Değer hata mesajına yazılmaz. */
export function checkTarget(name, value, allowed) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${name}: geçerli bir origin değil`); }
  const bare = !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
  const local = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  if (!bare || !(allowed.includes(url.origin) || local)) throw new Error(`${name}: izinli staging origin'i ya da yerel ortam değil`);
  return url.origin;
}

/** --apply için cookie sahibi ile seçilen yazar birebir eşleşmeli; cevap içeriği loglanmaz. */
export async function assertAuthor({ api, web, cookie, author, fetchImpl = fetch }) {
  if (!cookie || !author) throw new Error("--apply için KV_SESSION_COOKIE ve --author gerekli");
  const res = await fetchImpl(`${api}/v1/me`, { headers: { accept: "application/json", origin: web, cookie }, redirect: "error" });
  if (res.status !== 200) throw new Error("Oturum sahibi doğrulanamadı");
  const body = await res.json().catch(() => null);
  if (body?.data?.username !== author) throw new Error("--author oturum sahibiyle eşleşmiyor");
}

/** Tek seferlik yerel günlük. Belirsiz bir POST sonrasında otomatik tekrar yayın yok. */
export function createLaunchJournal(path, pack) {
  const save = (outcome, flag = "w") => writeFileSync(path, JSON.stringify({ pack, ...outcome }, null, 2), { flag, mode: 0o600 });
  try { save({ ok: false, state: "STARTED", results: [] }, "wx"); }
  catch (e) { if (e.code === "EEXIST") throw new Error("Yayın günlüğü zaten var; tekrar yayınlamadan önce manuel uzlaştırma gerekli"); throw e; }
  return save;
}

/** Planı uygular. İlk hatada durur. Sonuçta yalnız kimlikler ve durumlar vardır (kişisel veri yok). */
export async function applyPlan(plan, { api, web, cookie, fetchImpl = fetch, pack = "launch-2026-11", record = () => {} }) {
  if (!cookie) throw new Error("KV_SESSION_COOKIE gerekli (resmi ürün/test hesabı)");
  if (plan.missing.length) throw new Error(`kategori eşleşmedi: ${plan.missing.join(", ")}`);
  const results = [];
  for (const row of plan.rows) {
    if (row.action === "skip") { results.push({ id: row.id, result: "SKIPPED_EXISTING" }); record({ ok: false, state: "RUNNING", results: [...results] }); continue; }
    record({ ok: false, state: "POST_PENDING", results: [...results, { id: row.id, result: "UNKNOWN" }] });
    const res = await fetchImpl(`${api}/v1/polls`, {
      method: "POST", redirect: "error",
      headers: { "content-type": "application/json", origin: web, cookie, "idempotency-key": `${pack}-${row.id}` },
      body: JSON.stringify(row.request),
    });
    const body = await res.json().catch(() => null);
    if (res.status === 202 && typeof body?.data?.id === "string" && body.data.status === "UNDER_REVIEW") {
      results.push({ id: row.id, result: "QUEUED_FOR_REVIEW", pollId: body.data.id, status: body.data.status });
      record({ ok: false, state: "RUNNING", results: [...results] });
      continue;
    }
    if (res.status !== 201 || typeof body?.data?.id !== "string" || typeof body?.data?.publicId !== "string") {
      results.push({ id: row.id, result: "FAILED", status: res.status, code: body?.error?.code ?? null });
      record({ ok: false, state: "FAILED", results: [...results] });
      return { ok: false, results };
    }
    results.push({ id: row.id, result: "CREATED", pollId: body.data.id, publicId: body.data.publicId, status: body.data.status });
    record({ ok: false, state: "RUNNING", results: [...results] });
  }
  return { ok: true, results };
}

async function readJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${new URL(url).pathname}: ${res.status}`);
  return res.json();
}

async function runCli() {
  const { values } = parseArgs({
    options: { api: { type: "string" }, web: { type: "string" }, author: { type: "string" }, apply: { type: "boolean", default: false }, out: { type: "string", default: "launch-results.json" } },
  });
  const pack = loadPack();
  const errors = validatePack(pack);
  for (const poll of pack.polls) console.log(`${poll.id}  ${poll.categorySlug.padEnd(11)} ${String(poll.durationHours / 24).padStart(2)} gün  ${poll.options.length} seçenek  ${poll.title}${poll.categoryNote ? `  [kategori notu: ${poll.categoryNote}]` : ""}`);
  if (errors.length) {
    for (const e of errors) console.error(`FAIL ${e}`);
    return 1;
  }
  console.log(`PASS paket: ${pack.polls.length}/${EXPECTED_COUNT} anket sözleşmeye ve kurallara uygun (insan moderasyonu ayrıca gerekir).`);
  if (!values.api) return 0;

  const api = checkTarget("--api", values.api, STAGING_API_ORIGINS);
  const web = checkTarget("--web", values.web ?? "", STAGING_WEB_ORIGINS);
  const categories = (await readJson(`${api}/v1/categories`)).data;
  const categoryIdBySlug = new Map(categories.map((c) => [c.slug, c.id]));
  const remote = validatePack(pack, new Map(categories.map((c) => [c.slug, c.name])));
  if (remote.length) {
    for (const e of remote) console.error(`FAIL ${e}`);
    return 1;
  }
  const cookie = process.env.KV_SESSION_COOKIE;
  if (values.apply) await assertAuthor({ api, web, cookie, author: values.author });
  // Resmi içerik hesabının ilk 100 public anketi; gizli/incelemedeki kayıtları yerel günlük korur.
  const existingTitles = values.author ? (await readJson(`${api}/v1/profiles/${encodeURIComponent(values.author)}/polls?limit=100`)).data.map((p) => p.title) : [];
  const plan = planPublish(pack, { categoryIdBySlug, existingTitles });
  for (const row of plan.rows) console.log(`${row.action === "create" ? "OLUŞTUR" : "ATLA   "} ${row.id}`);
  if (!values.apply) {
    console.log("Salt okuma: hiçbir şey yazılmadı. Yazmak için onaydan sonra --apply ve KV_SESSION_COOKIE gerekir.");
    return 0;
  }
  if (!values.author) {
    console.error("FAIL --apply için --author gerekli (aynı başlıkların tekrar oluşturulmaması için)");
    return 1;
  }
  const journal = fileURLToPath(new URL("../launch-results.json", import.meta.url));
  if (resolve(values.out) !== resolve("launch-results.json") && resolve(values.out) !== journal) throw new Error("--out sabit yayın günlüğünü değiştiremez");
  const record = createLaunchJournal(journal, pack.pack);
  const outcome = await applyPlan(plan, { api, web, cookie, pack: pack.pack, record });
  record({ ...outcome, state: outcome.ok ? "COMPLETE" : "FAILED", at: new Date().toISOString() });
  for (const r of outcome.results) console.log(`${r.result.padEnd(16)} ${r.id}${r.status ? ` ${r.status}` : ""}`);
  console.log(outcome.ok ? "PASS yayın planı uygulandı; ACTIVE ve görünürlük kanıtı ayrıca alınmalı." : "FAIL ilk hatada durdu; başarılı kimlikler sonuç dosyasında.");
  return outcome.ok ? 0 : 1;
}

if (import.meta.main) process.exitCode = await runCli();
