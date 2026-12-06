// #378 içerik paketi: kurallar ve yayın planı yalnız sentetik girdilerle sınanır. Gerçek API kabulü apps/api/test/launch-content.test.ts.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { applyPlan, assertAuthor, createLaunchJournal, checkTarget, EXPECTED_COUNT, loadPack, planPublish, seedCategories, validatePack } from "./launch-content.mjs";

const pack = loadPack();
const clone = () => structuredClone(pack);
const categoryIdBySlug = new Map([...seedCategories().keys()].map((slug, i) => [slug, `01a0ea08-2f0${i.toString(16)}-7000-8000-000000000000`]));

test("paket 15 anket, sözleşmeye ve editoryal kurallara uygun; kategoriler seed'de var", () => {
  assert.equal(pack.polls.length, EXPECTED_COUNT);
  assert.deepEqual(validatePack(pack), []);
  assert.ok(seedCategories().size >= 13, "seed kategori listesi okunabilmeli");
});

test("salt okuma CLI tüm planı yazar ve HTTP isteğinden sonra çıkış kodu 0 döner", async (t) => {
  const categories = [...seedCategories()].map(([slug, name]) => ({ slug, name, id: categoryIdBySlug.get(slug) }));
  const requests = [];
  const server = createServer((req, res) => {
    requests.push([req.method, req.url]);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: categories }));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const origin = `http://127.0.0.1:${server.address().port}`;
  const cli = fileURLToPath(new URL("./launch-content.mjs", import.meta.url));
  const { stdout, stderr } = await promisify(execFile)(process.execPath, [cli, "--api", origin, "--web", origin], { timeout: 15000 });
  assert.equal(stderr, "");
  assert.equal((stdout.match(/^OLUŞTUR launch-/gm) ?? []).length, EXPECTED_COUNT);
  assert.match(stdout, /^Salt okuma:/m);
  assert.deepEqual(requests, [["GET", "/v1/categories"]]);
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
    (p) => { delete p.pack; },
    (p) => { p.pack = "bad pack"; },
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


test("yazar oturumla eşleşmeli; yanlış hesap veya 401 yazma öncesi reddedilir", async () => {
  const options = { api: "http://localhost:4012", web: "http://localhost:3000", cookie: "kv_session=test", author: "official" };
  const response = (username, status = 200) => async (url, init) => {
    assert.equal(url, options.api + "/v1/me");
    assert.equal(init.headers.cookie, options.cookie);
    assert.equal(init.redirect, "error");
    return new Response(JSON.stringify({ data: { username } }), { status });
  };
  await assertAuthor({ ...options, fetchImpl: response("official") });
  await assert.rejects(assertAuthor({ ...options, fetchImpl: response("other") }), /eşleşmiyor/);
  await assert.rejects(assertAuthor({ ...options, fetchImpl: response("official", 401) }), /doğrulanamadı/);
});

test("202 ayrı kaydedilir; belirsiz POST önceden işaretlenir ve ikinci çalışma bloklanır", async () => {
  const dir = mkdtempSync(join(tmpdir(), "launch-journal-"));
  const file = join(dir, "launch-results.json");
  try {
    const record = createLaunchJournal(file, "test");
    assert.throws(() => createLaunchJournal(file, "test"), /manuel uzlaştırma/);
    const plan = planPublish(pack, { categoryIdBySlug, existingTitles: pack.polls.slice(2).map(p => p.title) });
    let calls = 0;
    const result = await applyPlan(plan, { api: "http://localhost:4012", web: "http://localhost:3000", cookie: "kv_session=test", record, fetchImpl: async () => {
      const snapshot = JSON.parse(readFileSync(file, "utf8"));
      assert.equal(snapshot.state, "POST_PENDING");
      assert.equal(snapshot.results.at(-1).result, "UNKNOWN");
      calls++;
      return new Response(JSON.stringify({ data: calls === 1 ? { id: "queued", status: "UNDER_REVIEW" } : { id: "active", publicId: "public", status: "ACTIVE" } }), { status: calls === 1 ? 202 : 201 });
    } });
    assert.equal(result.ok, true);
    assert.equal(calls, 2);
    assert.deepEqual(result.results.slice(0, 2).map(r => r.result), ["QUEUED_FOR_REVIEW", "CREATED"]);
    assert.throws(() => createLaunchJournal(file, "test"), /manuel uzlaştırma/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

 test("idempotency anahtarı seçilen paket kimliğini kullanır", async () => {
  const plan = planPublish(pack, { categoryIdBySlug, existingTitles: pack.polls.slice(1).map(p => p.title) });
  const result = await applyPlan(plan, { api: "http://localhost:4012", web: "http://localhost:3000", cookie: "kv_session=test", pack: "launch-v2", fetchImpl: async (url, init) => {
    assert.equal(init.headers["idempotency-key"], "launch-v2-launch-01");
    return new Response(JSON.stringify({ data: { id: "active", publicId: "public", status: "ACTIVE" } }), { status: 201 });
  } });
  assert.equal(result.ok, true);
});
