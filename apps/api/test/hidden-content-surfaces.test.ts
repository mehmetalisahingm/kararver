/**
 * #377 gizlenen/kaldırılan içerik: #417'nin kapsamadığı yüzeyler ve durumlar. Gerçek PostgreSQL gerektirir; üretim kodu değişmez.
 *  1. UNDER_REVIEW: moderasyon eylemiyle değil ön inceleme kuyruğuyla oluşur; burada doğrudan DB'de kurulur. Başkası 404
 *     alır; akış, arama, profil ve kayıtlılarda görünmez. Sahibinin görüp görmeyeceği henüz karara bağlı (aşağıda not).
 *  2. Önceden etkileşen kullanıcı (oy, kayıt, yorum): HIDDEN ve REMOVED sonrası kayıtlıları, yorumları ve günlük dağılımı
 *     anketi geri getirmez; yeni oy yazılamaz.
 *  3. Geri yayına alma yalnız yetkili akışta: sahibi ve sıradan kullanıcı RESTORE yapamaz, iz bırakmaz; yönetici RESTORE
 *     ettiğinde anket aynı yüzeylere geri döner.
 * Canlı CDN, sosyal önizleme ve sitemap ayrı kanıttır (web public-read testleri ve staging), burada iddia edilmez.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { ErrorBody } from "@kararver/contracts";
import type { PrismaClient } from "@kararver/db";
import { createHarness, prismaBackend, sessionCookie, tokenFrom, WEB_ORIGIN, type Harness } from "./support/harness.ts";

const backend = prismaBackend();

type User = { cookie: string; id: string; username: string };
type Res = { statusCode: number; body: string; headers: Record<string, unknown>; json(): any };
type Method = "GET" | "POST" | "PUT" | "DELETE";

describe("#377 gizli içerik: kalan yüzeyler ve yetkili geri yayın (postgres)", { skip: backend ? false : "TEST_DATABASE_URL yok (CI'da çalışır)" }, () => {
  let h: Harness;
  let db: PrismaClient;
  let categoryId: string;
  let superAdmin: User;
  let admin: User;

  function send(method: Method, url: string, body?: unknown, cookie?: string): Promise<Res> {
    return h.app.inject({
      method,
      url: `/v1${url}`,
      headers: {
        origin: WEB_ORIGIN,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(cookie ? { cookie } : {}),
        "idempotency-key": `r377-${randomUUID()}`,
      },
      payload: body === undefined ? undefined : JSON.stringify(body),
    }) as unknown as Promise<Res>;
  }
  const get = (url: string, cookie?: string) => send("GET", url, undefined, cookie);
  function assertError(res: Res, status: number, code: string, label: string) {
    assert.equal(res.statusCode, status, `${label}: ${res.body}`);
    ErrorBody.parse(res.json());
    assert.equal(res.json().error.code, code, label);
  }

  async function signUp(): Promise<User> {
    const id = randomUUID().replaceAll("-", "").slice(0, 10);
    const account = { email: `r377_${id}@example.test`, username: `r377_${id}`, displayName: "Kullanıcı", password: "guclu-bir-sifre-1" };
    const mailCount = h.mails.length;
    assert.equal((await send("POST", "/auth/register", account)).statusCode, 202);
    assert.equal((await send("POST", "/auth/email/verify", { token: tokenFrom(h.mails[mailCount]) })).statusCode, 200);
    const login = await send("POST", "/auth/login", { email: account.email, password: account.password });
    assert.equal(login.statusCode, 200, login.body);
    return { cookie: sessionCookie(login.headers["set-cookie"] as string), id: login.json().data.id as string, username: account.username };
  }
  const community = () => db.community.create({ data: { slug: `r377-${randomUUID().slice(0, 8)}`, name: "Görünürlük Topluluğu", createdById: superAdmin.id } });
  async function createPoll(author: User, communityId: string) {
    await db.$transaction([
      db.communityMembership.upsert({ where: { communityId_userId: { communityId, userId: author.id } }, create: { communityId, userId: author.id }, update: {} }),
      db.community.update({ where: { id: communityId }, data: { memberCount: { increment: 1 } } }),
    ]);
    const res = await send(
      "POST",
      "/polls",
      { kind: "POLL", title: `Görünürlük sorusu ${randomUUID().slice(0, 8)}`, categoryId, communityId, durationHours: 24, resultsVisibility: "ALWAYS", options: [{ label: "Evet" }, { label: "Hayır" }] },
      author.cookie,
    );
    assert.equal(res.statusCode, 201, res.body);
    const data = res.json().data;
    return { id: data.id as string, publicId: data.publicId as string, title: data.title as string, optionIds: (data.options as { id: string }[]).map((o) => o.id) };
  }
  const moderate = (id: string, action: string, cookie?: string) => send("POST", `/admin/polls/${id}/moderation`, { action, reason: "Görünürlük regresyonu" }, cookie);
  const statusOf = async (id: string) => (await db.poll.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;

  /** Listeler: anket ancak ACTIVE iken görünmeli. Kayıtlılar yalnız oturumlu izleyici için anlamlıdır. */
  function listPaths(poll: { title: string }, author: User, communityId: string, withBookmarks: boolean) {
    return [
      `/feed?tab=new&categoryId=${categoryId}&limit=100`,
      `/feed?tab=new&communityId=${communityId}&limit=100`,
      `/search?type=polls&q=${encodeURIComponent(poll.title)}&limit=100`,
      `/profiles/${author.username}/polls?limit=100`,
      ...(withBookmarks ? ["/me/bookmarks?limit=100"] : []),
    ];
  }
  async function expectListed(paths: string[], poll: { id: string }, cookie: string | undefined, listed: boolean, label: string) {
    for (const url of paths) {
      const res = await get(url, cookie);
      assert.equal(res.statusCode, 200, `${label} ${url}: ${res.body}`);
      assert.equal(res.body.includes(poll.id), listed, `${label}: ${url} ${listed ? "anketi göstermeli" : "anketi göstermemeli"}`);
    }
  }
  async function expectHidden(poll: { id: string; publicId: string; title: string }, cookie: string | undefined, label: string) {
    for (const url of [`/polls/${poll.id}`, `/polls/lookup?publicId=${poll.publicId}`, `/polls/${poll.id}/comments`]) {
      const res = await get(url, cookie);
      assertError(res, 404, "NOT_FOUND", `${label} ${url}`);
      assert.ok(!res.body.includes(poll.title), `${label}: ${url} başlığı sızdırmamalı`);
    }
    // Günlük dağılım uç noktası public; gizli ankette veri vermemeli (404 ya da görünmez).
    const history = await get(`/polls/${poll.id}/history`, cookie);
    assert.ok(history.statusCode === 404 || (history.statusCode === 200 && history.json().data.visible === false), `${label} history: ${history.statusCode} ${history.body}`);
  }

  before(async () => {
    h = await createHarness(backend!);
    db = h.prisma!;
    categoryId = (await db.category.create({ data: { slug: `r377-${randomUUID().slice(0, 8)}`, name: "Görünürlük" } })).id;
    superAdmin = await signUp();
    await db.userRole.create({ data: { userId: superAdmin.id, role: "SUPER_ADMIN" } });
    admin = await signUp();
    await db.userRole.create({ data: { userId: admin.id, role: "ADMIN", grantedById: superAdmin.id } });
  });
  after(async () => {
    await h?.close();
  });

  test("UNDER_REVIEW: misafir ve başka üye 404 alır, listelerde ve kayıtlılarda yok", async () => {
    const author = await signUp();
    const viewer = await signUp();
    const group = await community();
    const poll = await createPoll(author, group.id);
    assert.equal((await send("PUT", `/polls/${poll.id}/bookmark`, undefined, viewer.cookie)).statusCode, 200);
    // Kontrol: ACTIVE iken her yüzeyde görünür.
    await expectListed(listPaths(poll, author, group.id, true), poll, viewer.cookie, true, "ACTIVE");

    await db.poll.update({ where: { id: poll.id }, data: { status: "UNDER_REVIEW" } });
    await expectListed(listPaths(poll, author, group.id, false), poll, undefined, false, "UNDER_REVIEW misafir");
    await expectListed(listPaths(poll, author, group.id, true), poll, viewer.cookie, false, "UNDER_REVIEW üye");
    await expectHidden(poll, undefined, "UNDER_REVIEW misafir");
    await expectHidden(poll, viewer.cookie, "UNDER_REVIEW üye");
    // Sözleşme notu (polls.get) "sahibi kendi UNDER_REVIEW içeriğini görür" diyor; API bugün sahibine de 404 dönüyor
    // (polls/view.ts isPubliclyVisible). Hangisinin doğru olduğu #357 ön inceleme kararına bağlı: test ikisini de kabul eder,
    // ama sahibi görüyorsa durum alanı doğru olmalı. Sızıntı kontrolleri (başkaları) yukarıda kesin.
    const own = await get(`/polls/${poll.id}`, author.cookie);
    if (own.statusCode === 200) assert.equal(own.json().data.status, "UNDER_REVIEW");
    else assertError(own, 404, "NOT_FOUND", "sahibi UNDER_REVIEW (bugünkü davranış)");
  });

  test("önceden oy veren, kaydeden ve yorum yazan kullanıcı HIDDEN ve REMOVED sonrası anketi geri bulamaz; yeni oy yazılamaz", async () => {
    const author = await signUp();
    const viewer = await signUp();
    const group = await community();
    const poll = await createPoll(author, group.id);
    assert.equal((await send("PUT", `/polls/${poll.id}/vote`, { optionId: poll.optionIds[0] }, viewer.cookie)).statusCode, 201);
    assert.equal((await send("PUT", `/polls/${poll.id}/bookmark`, undefined, viewer.cookie)).statusCode, 200);
    assert.equal((await send("POST", `/polls/${poll.id}/comments`, { body: "Bence ilki." }, viewer.cookie)).statusCode, 201);
    await expectListed(["/me/bookmarks?limit=100"], poll, viewer.cookie, true, "ACTIVE");
    const votes = await db.vote.count({ where: { pollId: poll.id } });

    for (const [action, status] of [["HIDE", "HIDDEN"], ["REMOVE", "REMOVED"]] as const) {
      const res = await moderate(poll.id, action, admin.cookie);
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(await statusOf(poll.id), status);
      await expectListed(listPaths(poll, author, group.id, true), poll, viewer.cookie, false, status);
      await expectHidden(poll, viewer.cookie, status);
      const vote = await send("PUT", `/polls/${poll.id}/vote`, { optionId: poll.optionIds[1] }, viewer.cookie);
      assert.ok(vote.statusCode >= 400 && vote.statusCode < 500, `${status}: oy değiştirme reddedilmeli (${vote.statusCode})`);
      assert.ok(!vote.body.includes(poll.title), `${status}: oy cevabı başlığı sızdırmamalı`);
      assert.equal(await db.vote.count({ where: { pollId: poll.id } }), votes, `${status}: oy satırı değişmemeli`);
    }
  });

  test("geri yayına alma yalnız yetkili akışta: sahibi ve üye RESTORE yapamaz, iz bırakmaz; yönetici RESTORE edince yüzeylere döner", async () => {
    const author = await signUp();
    const viewer = await signUp();
    const group = await community();
    const poll = await createPoll(author, group.id);
    assert.equal((await moderate(poll.id, "HIDE", admin.cookie)).statusCode, 200);

    const actions = await db.moderationAction.count({ where: { pollId: poll.id } });
    const audits = await db.auditLog.count();
    for (const [label, cookie] of [["sahibi", author.cookie], ["üye", viewer.cookie]] as const) {
      assertError(await moderate(poll.id, "RESTORE", cookie), 403, "FORBIDDEN", `${label} RESTORE`);
    }
    assertError(await moderate(poll.id, "RESTORE"), 401, "UNAUTHENTICATED", "misafir RESTORE");
    assert.equal(await statusOf(poll.id), "HIDDEN");
    assert.equal(await db.moderationAction.count({ where: { pollId: poll.id } }), actions, "reddedilen deneme karar yazmamalı");
    assert.equal(await db.auditLog.count(), audits, "reddedilen deneme audit yazmamalı");
    await expectListed(listPaths(poll, author, group.id, false), poll, undefined, false, "reddedilen RESTORE sonrası");

    const restored = await moderate(poll.id, "RESTORE", admin.cookie);
    assert.equal(restored.statusCode, 200, restored.body);
    assert.equal(await statusOf(poll.id), "ACTIVE");
    await expectListed(listPaths(poll, author, group.id, false), poll, undefined, true, "yetkili RESTORE sonrası misafir");
    assert.equal((await get(`/polls/${poll.id}`)).statusCode, 200);
  });
});
