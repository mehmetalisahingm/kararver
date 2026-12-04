// #378 içerik paketi: kurallar ve yayın planı ağsız sınanır (sahte fetch). Gerçek API kabulü apps/api/test/launch-content.test.ts.
import assert from "node:assert/strict";
import test from "node:test";
import { applyPlan, checkTarget, EXPECTED_COUNT, loadPack, planPublish, seedCategories, validatePack } from "./launch-content.mjs";

const pack = loadPack();
const clone = () => structuredClone(pack);
const categoryIdBySlug = new Map([...seedCategories().keys()].map((slug, i) => [slug, `01a0ea08-2f0${i.toString(16)}-7000-8000-000000000000`]));

test("paket 15 anket, sözleşmeye ve editoryal kurallara uygun; kategoriler seed'de var", () => {
  assert.equal(pack.polls.length, EXPECTED_COUNT);
  assert.deepEqual(validatePack(pack), []);
  assert.ok(seedCategories().size >= 13, "seed kategori listesi okunabilmeli");
});

test("matristeki kategori seed'de yoksa gerekçesiz eşleme reddedilir", () => {
  const broken = clone();
  const target = broken.polls.find((p) => p.categoryNote);
  delete target.categoryNote;
  assert.ok(validatePack(broken).some((e) => e.includes(target.id) && e.includes("categoryNote")));
  const unknown = clone();
  unknown.polls[0].categorySlug = "eglence";
  assert.ok(validatePack(unknown).some((e) => e.includes("kategori bulunamadı")));
});

test("sözleşme dışı ve sahte etkileşimli satırlar reddedilir", () => {
  const cases = [
    (p) => { p.polls[1].options = ["Evet"]; },
    (p) => { p.polls[1].options = ["Uyku", "uyku"]; },
    (p) => { p.polls[2].title = "Kısa"; },
    (p) => { p.polls[3].durationHours = 24 * 30; },
    (p) => { p.polls[4].votes = 120; },
    (p) => { p.polls[5].id = p.polls[6].id; },
    (p) => { p.polls[7].title = p.polls[8].title.toUpperCase(); },
    (p) => { p.polls.pop(); },
  ];
  for (const mutate of cases) {
    const broken = clone();
    mutate(broken);
    assert.ok(validatePack(broken).length > 0, mutate.toString());
  }
});

test("plan: eşleşmeyen tek kategori bile varsa hiçbir anket planlanmaz; var olan başlık atlanır", () => {
  const partial = new Map(categoryIdBySlug);
  partial.delete("universite");
  const blocked = planPublish(pack, { categoryIdBySlug: partial });
  assert.deepEqual(blocked.missing, ["universite"]);
  assert.equal(blocked.rows.length, 0);

  const plan = planPublish(pack, { categoryIdBySlug, existingTitles: [pack.polls[0].title.toLocaleUpperCase("tr")] });
  assert.equal(plan.rows.filter((r) => r.action === "skip").length, 1);
  assert.equal(plan.rows.filter((r) => r.action === "create").length, EXPECTED_COUNT - 1);
  assert.ok(plan.rows.every((r) => r.request.categoryId && r.request.options.length >= 2));
});

test("hedef yalnız izinli staging ya da yerel ortam; kimlik bilgisi, yol ve yabancı origin reddedilir, değer mesaja yazılmaz", () => {
  const allowed = ["https://kararver-api-free-preview.onrender.com"];
  assert.equal(checkTarget("--api", "https://kararver-api-free-preview.onrender.com", allowed), allowed[0]);
  assert.equal(checkTarget("--api", "http://localhost:4012", allowed), "http://localhost:4012");
  for (const bad of ["https://evil.example", "https://user:secret@kararver-api-free-preview.onrender.com", "https://kararver-api-free-preview.onrender.com/v1", "https://localhost:4012", "not-a-url"]) {
    assert.throws(() => checkTarget("--api", bad, allowed), (error) => !String(error.message).includes("secret") && !String(error.message).includes("evil"));
  }
});

test("uygulama: oturum olmadan çalışmaz; ilk hatada durur, sabit Idempotency-Key gönderir, atlananlara istek atmaz", async () => {
  const plan = planPublish(pack, { categoryIdBySlug, existingTitles: [pack.polls[0].title] });
  await assert.rejects(applyPlan(plan, { api: "http://localhost:1", web: "http://localhost:2", cookie: "" }), /KV_SESSION_COOKIE/);

  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const body = JSON.parse(init.body);
    if (calls.length === 3) return new Response(JSON.stringify({ error: { code: "RATE_LIMITED" } }), { status: 429 });
    return new Response(JSON.stringify({ data: { id: `id-${calls.length}`, publicId: `p${calls.length}`, status: "ACTIVE", title: body.title } }), { status: 201 });
  };
  const outcome = await applyPlan(plan, { api: "http://localhost:4012", web: "http://localhost:3000", cookie: "kv_session=test", fetchImpl });
  assert.equal(outcome.ok, false);
  assert.equal(calls.length, 3, "üçüncü hatada durur");
  assert.deepEqual(outcome.results.map((r) => r.result), ["SKIPPED_EXISTING", "CREATED", "CREATED", "FAILED"]);
  assert.equal(outcome.results.at(-1).code, "RATE_LIMITED");
  assert.equal(calls[0].init.headers["idempotency-key"], "launch-2026-11-launch-02");
  assert.ok(calls.every((c) => c.url === "http://localhost:4012/v1/polls" && c.init.method === "POST"));
  assert.ok(!JSON.stringify(outcome).includes("kv_session"), "sonuç oturum bilgisini içermez");
});
