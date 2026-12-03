/**
 * #289 karar 54A: eski hesaplardan sonraki girişte 18+ öz beyanı.
 * Beyan yokken katılım (anket, oy, yorum, görsel) ADULT_DECLARATION_REQUIRED alır; okuma ve veri hakları açık kalır.
 * Öz beyan gerçek yaş doğrulaması değildir; eski hesaplar silinmez veya yasaklanmaz.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import type { PrismaClient } from "@kararver/db";
import { createHarness, memoryBackend, prismaBackend, sessionCookie, tokenFrom, WEB_ORIGIN, type Harness } from "./support/harness.ts";
import { createArgon2Hasher } from "../src/modules/auth/crypto.ts";
import { rbacSeeds } from "./support/rbac-probe.ts";
import { OpsStatus } from "@kararver/contracts";

const backend = prismaBackend();
const json = { origin: WEB_ORIGIN, "content-type": "application/json" };

for (const enforced of [false, true]) test(`login and me separate pending declaration from enforcement=${enforced} (memory)`, async () => {
  const h = await createHarness(memoryBackend, { adultDeclarationRequired: true, legacyAdultDeclarationEnforced: enforced });
  try {
    // Isolated pre-policy account; no staging/database account is created or changed.
    const password = "synthetic-password-18";
    const created = await h.store.createUser({email:"legacy@example.test",emailNormalized:"legacy@example.test",username:"legacy",usernameNormalized:"legacy",displayName:"Legacy",passwordHash:await createArgon2Hasher().hash(password),adultDeclaredAt:null},
      {purpose:"EMAIL_VERIFICATION",tokenHash:"synthetic-unused-token",expiresAt:new Date("2035-01-01T00:00:00Z")});
    assert.equal(created.ok,true);
    const login = await h.app.inject({method:"POST",url:"/v1/auth/login",headers:json,payload:JSON.stringify({email:"legacy@example.test",password})});
    assert.equal(login.statusCode,200,login.body);
    assert.equal(login.json().data.adultDeclarationRequired,true);
    assert.equal(login.json().data.adultDeclarationEnforced,enforced);
    const headers = {...json,cookie:sessionCookie(login.headers["set-cookie"])};
    const me = await h.app.inject({method:"GET",url:"/v1/me",headers});
    assert.equal(me.statusCode,200,me.body);
    assert.equal(me.json().data.adultDeclarationRequired,true);
    assert.equal(me.json().data.adultDeclarationEnforced,enforced);
    const profile = await h.app.inject({method:"PATCH",url:"/v1/me",headers,payload:JSON.stringify({displayName:"Legacy updated"})});
    assert.equal(profile.statusCode,200,profile.body);
    assert.equal(profile.json().data.adultDeclarationRequired,true);
    assert.equal(profile.json().data.adultDeclarationEnforced,enforced);
    const declaration = await h.app.inject({method:"POST",url:"/v1/me/adult-declaration",headers,payload:JSON.stringify({adultConfirmed:true})});
    assert.equal(declaration.statusCode,200,declaration.body);
    const after = await h.app.inject({method:"GET",url:"/v1/me",headers});
    assert.equal(after.json().data.adultDeclarationRequired,false);
    assert.equal(after.json().data.adultDeclarationEnforced,false);
    const registration = await h.app.inject({method:"POST",url:"/v1/auth/register",headers:json,payload:JSON.stringify({email:"new@example.test",username:"newuser",displayName:"New",password})});
    assert.equal(registration.statusCode,400,"new signup declaration remains mandatory regardless of legacy flag");
  } finally { await h.close(); }
});

async function signUp(h: Harness, adultConfirmed: boolean | undefined) {
  const nonce = randomUUID().replaceAll("-", "").slice(0, 12);
  const account = { email: `adult_${nonce}@example.test`, username: `ad_${nonce}`, displayName: "Beyan Testi", password: "strong-test-password-18" };
  const reg = await h.app.inject({ method: "POST", url: "/v1/auth/register", headers: json,
    payload: JSON.stringify({ ...account, ...(adultConfirmed === undefined ? {} : { adultConfirmed }) }) });
  assert.equal(reg.statusCode, 202, reg.body);
  const mail = h.mails.filter((m) => m.to === account.email).at(-1);
  const verify = await h.app.inject({ method: "POST", url: "/v1/auth/email/verify", headers: json, payload: JSON.stringify({ token: tokenFrom(mail) }) });
  assert.ok(verify.statusCode < 300, verify.body);
  const login = await h.app.inject({ method: "POST", url: "/v1/auth/login", headers: json,
    payload: JSON.stringify({ email: account.email, password: account.password }) });
  assert.equal(login.statusCode, 200, login.body);
  return { ...account, id: login.json().data.id as string, cookie: sessionCookie(login.headers["set-cookie"]) };
}

for (const [required, enforced] of [[true, false], [true, true], [false, true]] as const) {
  test(`owner ops shows effective legacy participation gate: required=${required}, enforced=${enforced}`, async () => {
    const h = await createHarness(memoryBackend, { adultDeclarationRequired: required, legacyAdultDeclarationEnforced: enforced });
    try {
      const root = await signUp(h, true);
      const admin = await signUp(h, true);
      const seeds = rbacSeeds(h);
      await seeds.setRole(root.id, "SUPER_ADMIN", null);
      await seeds.setRole(admin.id, "ADMIN", root.id);
      const getOps = (cookie?: string) => h.app.inject({
        method: "GET", url: "/v1/admin/ops",
        headers: { origin: WEB_ORIGIN, ...(cookie ? { cookie } : {}) },
      });
      assert.equal((await getOps()).statusCode, 401);
      assert.equal((await getOps(admin.cookie)).statusCode, 403);
      const response = await getOps(root.cookie);
      assert.equal(response.statusCode, 200, response.body);
      assert.match(String(response.headers["cache-control"]), /no-store/);
      const data = OpsStatus.parse(response.json().data);
      assert.equal(data.legacyAdultDeclarationEnforced, required && enforced);
      const { legacyAdultDeclarationEnforced: _removed, ...older } = data;
      assert.equal(OpsStatus.parse(older).legacyAdultDeclarationEnforced, null);
    } finally { await h.close(); }
  });
}

describe("eski hesap 18+ öz beyanı (postgres)", { skip: backend ? false : "TEST_DATABASE_URL yok (CI'da çalışır)" }, () => {
  let h: Harness;
  let db: PrismaClient;
  let categoryId: string;


  before(async () => {
    h = await createHarness(backend!, { adultDeclarationRequired: true, legacyAdultDeclarationEnforced: true });
    db = h.prisma!;
    categoryId = (await db.category.create({ data: { slug: `adult-${randomUUID().slice(0, 8)}`, name: "18+ beyan testi" } })).id;
  });
  after(async () => {
    // Audit ve oy olayları append-only'dir; sentetik satırlar diğer testler gibi yerinde kalır.
    await h?.close();
  });

  const send = (method: "GET" | "POST" | "PUT", url: string, cookie: string, body?: unknown) =>
    h.app.inject({ method, url, headers: { ...json, cookie, "idempotency-key": randomUUID() }, ...(body === undefined ? {} : { payload: JSON.stringify(body) }) });

  test("kayıtta verilen beyan kalıcıdır; yeni hesaba tekrar sorulmaz", async () => {
    const u = await signUp(h, true);

    const row = await db.user.findUniqueOrThrow({ where: { id: u.id }, select: { adultDeclaredAt: true } });
    assert.ok(row.adultDeclaredAt, "kayıt anında adult_declared_at yazılır");
    const me = await send("GET", "/v1/me", u.cookie);
    assert.equal(me.json().data.adultDeclarationRequired, false);
  });

  test("beyanı olmayan eski hesap: katılım 403, okuma ve veri hakları açık; beyandan sonra katılım açılır", async () => {
    const owner = await signUp(h, true);
    const legacy = await signUp(h, true);

    // Kural öncesi açılmış hesabı taklit eder: beyan kaydı yok.
    await db.user.update({ where: { id: legacy.id }, data: { adultDeclaredAt: null } });
    const poll = await db.poll.create({
      data: {
        authorId: owner.id, categoryId, publicId: randomUUID().replaceAll("-", "").slice(0, 12), slug: "beyan", title: "Beyan anketi",
        closesAt: new Date("2031-01-01T00:00:00Z"), options: { create: [{ position: 0, label: "Evet" }, { position: 1, label: "Hayır" }] },
      },
      select: { id: true, options: { select: { id: true }, orderBy: { position: "asc" } } },
    });

    const me = await send("GET", "/v1/me", legacy.cookie);
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().data.adultDeclarationRequired, true);

    const blocked = [
      await send("PUT", `/v1/polls/${poll.id}/vote`, legacy.cookie, { optionId: poll.options[0]!.id }),
      await send("POST", `/v1/polls/${poll.id}/comments`, legacy.cookie, { body: "Beyansız yorum" }),
      await send("POST", "/v1/polls", legacy.cookie, { kind: "DISCUSSION", title: "Beyansız anket", categoryId }),
    ];
    for (const r of blocked) {
      assert.equal(r.statusCode, 403, r.body);
      assert.equal(r.json().error.code, "ADULT_DECLARATION_REQUIRED");
    }
    assert.equal(await db.vote.count({ where: { userId: legacy.id } }), 0);
    assert.equal(await db.comment.count({ where: { authorId: legacy.id } }), 0);
    assert.equal(await db.poll.count({ where: { authorId: legacy.id } }), 0);

    // Veri hakları ve okuma beyan istemez.
    assert.equal((await send("GET", `/v1/polls/${poll.id}`, legacy.cookie)).statusCode, 200);
    assert.equal((await send("GET", "/v1/me/deletion", legacy.cookie)).statusCode, 200);
    const emailChange = await send("POST", "/v1/me/email-change", legacy.cookie, { newEmail: `new_${randomUUID().slice(0, 8)}@example.test`, password: legacy.password });
    assert.notEqual(emailChange.json()?.error?.code, "ADULT_DECLARATION_REQUIRED", emailChange.body);

    // Yanlış/eksik beyan kabul edilmez.
    for (const body of [{}, { adultConfirmed: false }, { adultConfirmed: "true" }]) {
      assert.equal((await send("POST", "/v1/me/adult-declaration", legacy.cookie, body)).statusCode, 400);
    }
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: legacy.id } })).adultDeclaredAt, null);

    const first = await send("POST", "/v1/me/adult-declaration", legacy.cookie, { adultConfirmed: true });
    assert.equal(first.statusCode, 200, first.body);
    const declaredAt = first.json().data.declaredAt as string;
    h.clock.now = new Date(h.clock.now.getTime() + 60_000);
    const again = await send("POST", "/v1/me/adult-declaration", legacy.cookie, { adultConfirmed: true });
    assert.equal(again.json().data.declaredAt, declaredAt, "ilk beyan zamanı korunur");
    const audits = await db.auditLog.findMany({ where: { actorId: legacy.id, action: "account.adult.declare" } });
    assert.equal(audits.length, 1, "yalnız ilk beyan audit üretir");
    assert.equal(audits[0]!.operation, "declare");
    assert.equal(audits[0]!.targetId, legacy.id);

    assert.equal((await send("GET", "/v1/me", legacy.cookie)).json().data.adultDeclarationRequired, false);
    const vote = await send("PUT", `/v1/polls/${poll.id}/vote`, legacy.cookie, { optionId: poll.options[0]!.id });
    assert.ok(vote.statusCode === 200 || vote.statusCode === 201, vote.body);
    assert.equal(await db.vote.count({ where: { userId: legacy.id } }), 1);
  });

  test("54A: beyansız eski hesapta beğeni, takip ve topluluğa katılma 403; kaldırma, ayrılma ve şikâyet açık", async () => {
    const owner = await signUp(h, true);
    const legacy = await signUp(h, true);
    const poll = await db.poll.create({
      data: {
        authorId: owner.id, categoryId, publicId: randomUUID().replaceAll("-", "").slice(0, 12), slug: "beyan-54a", title: "54A anketi",
        closesAt: new Date("2031-01-01T00:00:00Z"), options: { create: [{ position: 0, label: "Evet" }, { position: 1, label: "Hayır" }] },
      },
      select: { id: true },
    });
    const community = await db.community.create({ data: { slug: `a54-${randomUUID().slice(0, 8)}`, name: "54A topluluğu", createdById: owner.id, memberCount: 1 } });
    const del = (url: string) => h.app.inject({ method: "DELETE", url, headers: { origin: json.origin, cookie: legacy.cookie, "idempotency-key": randomUUID() } });

    // Kural öncesinden kalan katılım: beyan alınmadan önce verilmiş tepki, takip ve üyelik (beyan kaydı sonra silinir).
    assert.ok([200, 201].includes((await send("PUT", `/v1/polls/${poll.id}/reaction`, legacy.cookie, { value: "LIKE" })).statusCode));
    assert.ok([200, 201].includes((await send("PUT", `/v1/polls/${poll.id}/follow`, legacy.cookie)).statusCode));
    assert.ok([200, 201].includes((await send("PUT", `/v1/communities/${community.id}/membership`, legacy.cookie)).statusCode));
    await db.user.update({ where: { id: legacy.id }, data: { adultDeclaredAt: null } });

    const blocked = [
      await send("PUT", `/v1/polls/${poll.id}/reaction`, legacy.cookie, { value: "DISLIKE" }),
      await send("PUT", `/v1/polls/${poll.id}/follow`, legacy.cookie),
      await send("PUT", `/v1/communities/${community.id}/membership`, legacy.cookie),
    ];
    for (const r of blocked) {
      assert.equal(r.statusCode, 403, r.body);
      assert.equal(r.json().error.code, "ADULT_DECLARATION_REQUIRED");
    }
    assert.equal((await db.pollReaction.findFirstOrThrow({ where: { pollId: poll.id, userId: legacy.id } })).value, "LIKE", "403 tepkiyi değiştirmez");

    // Geri alma ve şikâyet beyan istemez.
    for (const url of [`/v1/polls/${poll.id}/reaction`, `/v1/polls/${poll.id}/follow`, `/v1/communities/${community.id}/membership`]) {
      const r = await del(url);
      assert.ok(r.statusCode < 400, `${url}: ${r.statusCode} ${r.body}`);
    }
    assert.equal(await db.pollReaction.count({ where: { pollId: poll.id, userId: legacy.id } }), 0);
    assert.equal(await db.communityMembership.count({ where: { communityId: community.id, userId: legacy.id } }), 0);
    const report = await send("POST", "/v1/reports", legacy.cookie, { target: { type: "POLL", id: poll.id }, reason: "SPAM" });
    assert.equal(report.statusCode, 202, report.body);
  });

  test("beyan uç noktası oturum ister", async () => {
    const r = await h.app.inject({ method: "POST", url: "/v1/me/adult-declaration", headers: json, payload: JSON.stringify({ adultConfirmed: true }) });
    assert.equal(r.statusCode, 401);
  });
});

describe("yayın anahtarı kapalı: eski hesap kilitlenmez ama beyan bekleniyor görünür (postgres)", { skip: backend ? false : "TEST_DATABASE_URL yok (CI'da çalışır)" }, () => {
  test("LEGACY_ADULT_DECLARATION_ENFORCED=false (varsayılan): oy açık, /me beyan ister, yeni kayıt şartı sürer", async () => {
    const h = await createHarness(backend!, { adultDeclarationRequired: true });
    try {
      const db = h.prisma!;
      const owner = await signUp(h, true);
      const legacy = await signUp(h, true);
      await db.user.update({ where: { id: legacy.id }, data: { adultDeclaredAt: null } });
      const categoryId = (await db.category.create({ data: { slug: `adult-off-${randomUUID().slice(0, 8)}`, name: "18+ anahtar kapalı" } })).id;
      const poll = await db.poll.create({
        data: {
          authorId: owner.id, categoryId, publicId: randomUUID().replaceAll("-", "").slice(0, 12), slug: "anahtar", title: "Anahtar kapalı",
          closesAt: new Date("2031-01-01T00:00:00Z"), options: { create: [{ position: 0, label: "Evet" }, { position: 1, label: "Hayır" }] },
        },
        select: { id: true, options: { select: { id: true }, orderBy: { position: "asc" } } },
      });
      const headers = { ...json, cookie: legacy.cookie, "idempotency-key": randomUUID() };
      const me = await h.app.inject({ method: "GET", url: "/v1/me", headers });
      assert.equal(me.json().data.adultDeclarationRequired, true, "web beyan ekranı için bekleyen beyan bildirilir");
      const vote = await h.app.inject({ method: "PUT", url: `/v1/polls/${poll.id}/vote`, headers, payload: JSON.stringify({ optionId: poll.options[0]!.id }) });
      assert.ok(vote.statusCode === 200 || vote.statusCode === 201, vote.body);

      const nonce = randomUUID().replaceAll("-", "").slice(0, 12);
      const reg = await h.app.inject({ method: "POST", url: "/v1/auth/register", headers: json,
        payload: JSON.stringify({ email: `off_${nonce}@example.test`, username: `off_${nonce}`, displayName: "Anahtar", password: "strong-test-password-18" }) });
      assert.equal(reg.statusCode, 400, "yeni kayıtta beyan şartı yayın anahtarından bağımsızdır");
    } finally {
      await h.close();
    }
  });
});

test("kural kapalı eski test düzenekleri etkilenmez (bellek)", async () => {
  const h = await createHarness(memoryBackend);
  try {
    const u = await signUp(h, undefined);
    const me = await h.app.inject({ method: "GET", url: "/v1/me", headers: { origin: WEB_ORIGIN, cookie: u.cookie } });
    assert.equal(me.json().data.adultDeclarationRequired, false);
  } finally {
    await h.close();
  }
});
