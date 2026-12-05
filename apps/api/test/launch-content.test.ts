/**
 * #378 ilk içerik paketi: scripts/launch-content.mjs yayın planı gerçek API'ye karşı (izole PostgreSQL, sentetik hesap).
 * 15 anket gerçek kategori kimlikleriyle 201 + ACTIVE olur ve kendi kategorisinin akışında görünür; ikinci çalıştırma hiçbirini
 * tekrar oluşturmaz; oy, yorum ya da kayıt eklenmez. Staging/canlı yayın kanıtı değildir.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import type { PrismaClient } from "@kararver/db";
import { applyPlan, EXPECTED_COUNT, loadPack, planPublish, validatePack } from "../../../scripts/launch-content.mjs";
import { createHarness, prismaBackend, sessionCookie, tokenFrom, WEB_ORIGIN, type Harness } from "./support/harness.ts";

const backend = prismaBackend();

describe("#378 içerik paketi gerçek API'de (postgres)", { skip: backend ? false : "TEST_DATABASE_URL yok (CI'da çalışır)" }, () => {
  let h: Harness;
  let db: PrismaClient;
  let cookie: string;
  let username: string;

  /** applyPlan'ın fetch'i: istekleri ağ yerine aynı Fastify uygulamasına verir. */
  const fetchImpl = async (url: string | URL, init: RequestInit = {}) => {
    const target = new URL(String(url));
    const res = await h.app.inject({
      method: (init.method ?? "GET") as "GET" | "POST",
      url: target.pathname + target.search,
      headers: init.headers as Record<string, string>,
      payload: init.body as string | undefined,
    });
    return new Response(res.body, { status: res.statusCode, headers: { "content-type": "application/json" } });
  };
  const get = async (path: string) => {
    const res = await h.app.inject({ method: "GET", url: `/v1${path}`, headers: { origin: WEB_ORIGIN } });
    assert.equal(res.statusCode, 200, `${path}: ${res.body}`);
    return res.json();
  };

  before(async () => {
    h = await createHarness(backend!);
    db = h.prisma!;
    const id = randomUUID().replaceAll("-", "").slice(0, 10);
    username = `kv_icerik_${id}`;
    const account = { email: `icerik_${id}@example.test`, username, displayName: "KararVer İçerik", password: "guclu-bir-sifre-1" };
    const send = (url: string, body: unknown) => h.app.inject({ method: "POST", url: `/v1${url}`, headers: { origin: WEB_ORIGIN, "content-type": "application/json" }, payload: JSON.stringify(body) });
    const mails = h.mails.length;
    assert.equal((await send("/auth/register", account)).statusCode, 202);
    assert.equal((await send("/auth/email/verify", { token: tokenFrom(h.mails[mails]) })).statusCode, 200);
    const login = await send("/auth/login", { email: account.email, password: account.password });
    assert.equal(login.statusCode, 200, login.body);
    cookie = sessionCookie(login.headers["set-cookie"] as string);
  });
  after(async () => {
    await h?.close();
  });

  test("15 anket gerçek kategorilerle ACTIVE oluşur, akışta görünür; ikinci çalıştırma tekrar oluşturmaz, etkileşim eklenmez", async () => {
    const pack = loadPack();
    const categories = (await get("/categories")).data as { id: string; slug: string; name: string }[];
    assert.deepEqual(validatePack(pack, new Map(categories.map((c) => [c.slug, c.name]))), [], "paket API'deki kategorilere göre geçerli");
    const categoryIdBySlug = new Map(categories.map((c) => [c.slug, c.id]));

    const first = await applyPlan(planPublish(pack, { categoryIdBySlug }), { api: "http://localhost", web: WEB_ORIGIN, cookie, fetchImpl });
    assert.equal(first.ok, true, JSON.stringify(first.results));
    assert.equal(first.results.filter((r) => r.result === "CREATED").length, EXPECTED_COUNT);
    for (const created of first.results) {
      if (created.result !== "CREATED") continue;
      assert.equal(created.status, "ACTIVE", created.id);
      const poll = pack.polls.find((p) => p.id === created.id)!;
      const feed = await get(`/feed?tab=new&categoryId=${categoryIdBySlug.get(poll.categorySlug)}&limit=100`);
      assert.ok((feed.data as { id: string }[]).some((card) => card.id === created.pollId), `${created.id} kendi kategorisinin akışında`);
      const detail = (await get(`/polls/${created.pollId}`)).data;
      assert.deepEqual(detail.options.map((o: { label: string }) => o.label), poll.options);
      assert.equal(detail.description, poll.description);
    }

    // Yeniden çalıştırma: yazarın profilindeki başlıklar atlanır, yeni anket oluşmaz.
    const existingTitles = ((await get(`/profiles/${username}/polls?limit=100`)).data as { title: string }[]).map((p) => p.title);
    const second = await applyPlan(planPublish(pack, { categoryIdBySlug, existingTitles }), { api: "http://localhost", web: WEB_ORIGIN, cookie, fetchImpl });
    assert.equal(second.ok, true);
    assert.ok(second.results.every((r) => r.result === "SKIPPED_EXISTING"));

    const pollIds = first.results.flatMap((r) => (r.result === "CREATED" ? [r.pollId] : []));
    assert.equal(await db.poll.count({ where: { authorId: (await db.user.findFirstOrThrow({ where: { username } })).id } }), EXPECTED_COUNT, "tekrar kayıt yok");
    assert.equal(await db.vote.count({ where: { pollId: { in: pollIds } } }), 0, "sahte oy yok");
    assert.equal(await db.comment.count({ where: { pollId: { in: pollIds } } }), 0, "sahte yorum yok");
  });
});
