/**
 * #376 itiraz regresyon paketi: #360 zincirinin (points.test.ts ana senaryosu) kapsamadığı negatif durumlar.
 * Gerçek PostgreSQL; sentetik hesaplar. Üretim kodu değişmez.
 *  1. Misafir hiçbir kişisel itiraz ucuna erişemez (401); başka üye başkasının ret kararına itiraz yazamaz (404), iz kalmaz.
 *  2. Topluluk moderatörü (ADMIN değil) itiraz kuyruğunu göremez, itirazı reddedemez, ret kararını geri alamaz (403); iz kalmaz.
 *  3. Aynı kullanıcının eşzamanlı başvuruları tek başvuru üretir: filedAt ve gerekçe ilk yazılanda kalır.
 *  4. 30 gün dolduktan sonra başvuru 409 appeal_window_closed; pencere kapalı kalır.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { ErrorBody } from "@kararver/contracts";
import type { PrismaClient } from "@kararver/db";
import { createHarness, prismaBackend, sessionCookie, tokenFrom, WEB_ORIGIN, type Harness } from "./support/harness.ts";

const backend = prismaBackend();
const DAY = 24 * 60 * 60 * 1000;

type User = { cookie: string; id: string };
type Res = { statusCode: number; body: string; json(): any };

describe("#376 itiraz negatifleri (postgres)", { skip: backend ? false : "TEST_DATABASE_URL yok (CI'da çalışır)" }, () => {
  let h: Harness;
  let db: PrismaClient;
  let categoryId: string;
  let reviewer: User;
  let seq = 0;

  function send(method: "GET" | "POST", url: string, body?: unknown, cookie?: string, key?: string): Promise<Res> {
    return h.app.inject({
      method,
      url: `/v1${url}`,
      headers: {
        origin: WEB_ORIGIN,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(cookie ? { cookie } : {}),
        ...(key ? { "idempotency-key": key } : {}),
      },
      payload: body === undefined ? undefined : JSON.stringify(body),
    }) as unknown as Promise<Res>;
  }
  function assertError(res: Res, status: number, code: string, label: string) {
    assert.equal(res.statusCode, status, `${label}: ${res.body}`);
    ErrorBody.parse(res.json());
    assert.equal(res.json().error.code, code, label);
  }
  async function user(): Promise<User> {
    const id = randomUUID().replaceAll("-", "").slice(0, 10);
    const account = { email: `r376_${id}@example.test`, username: `r376_${id}`, displayName: "İtiraz", password: "guclu-bir-sifre-1" };
    const mails = h.mails.length;
    assert.equal((await send("POST", "/auth/register", account)).statusCode, 202);
    assert.equal((await send("POST", "/auth/email/verify", { token: tokenFrom(h.mails[mails]) })).statusCode, 200);
    const login = await send("POST", "/auth/login", { email: account.email, password: account.password });
    assert.equal(login.statusCode, 200, login.body);
    return { cookie: sessionCookie((login as unknown as { headers: Record<string, string> }).headers["set-cookie"]), id: login.json().data.id };
  }
  /** Ön incelemeye düşen anket, yönetici reddi ve teslim edilmiş ret bildirimi (pencere `deliveredAt`'ten 30 gün). */
  async function deliveredRejection(owner: User, deliveredAt?: Date) {
    const queued = await send("POST", "/polls", {
      kind: "POLL", title: `Siyasi partilerin ulaşım projelerini değerlendirelim ${++seq} ${randomUUID().slice(0, 6)}`, categoryId,
      durationHours: 72, resultsVisibility: "ALWAYS", options: [{ label: "Evet" }, { label: "Hayır" }],
    }, owner.cookie, `r376-${randomUUID()}`);
    assert.equal(queued.statusCode, 202, queued.body);
    const pollId = queued.json().data.id as string;
    const rejection = await send("POST", `/admin/polls/${pollId}/moderation`, { action: "REMOVE", reason: "İnceleme sonucunda uygunsuz içerik." }, reviewer.cookie);
    assert.equal(rejection.statusCode, 200, rejection.body);
    const action = await db.moderationAction.findFirstOrThrow({
      where: { pollId, action: "REMOVE", fromStatus: "UNDER_REVIEW", toStatus: "REMOVED" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true },
    });
    // Test düzeneği itiraz deposuna kendi saatini verir (h.clock); teslim anı ona göre kurulur.
    const at = h.clock.now;
    const delivered = deliveredAt ?? new Date(at.getTime() - 60_000);
    await db.moderationAppealWindow.create({
      data: { rejectionActionId: action.id, recipientId: owner.id, notificationId: randomUUID(), deliveredAt: delivered, deadlineAt: new Date(delivered.getTime() + 30 * DAY) },
    });
    return { pollId, actionId: action.id };
  }
  const windowOf = (actionId: string) => db.moderationAppealWindow.findUniqueOrThrow({ where: { rejectionActionId: actionId } });

  before(async () => {
    h = await createHarness(backend!);
    db = h.prisma!;
    h.pollSettings.publishCostPoints = 10;
    categoryId = (await db.category.create({ data: { slug: `r376-${randomUUID().slice(0, 8)}`, name: "İtiraz Testi" } })).id;
    reviewer = await user();
    await db.userRole.create({ data: { userId: reviewer.id, role: "SUPER_ADMIN" } });
  });
  after(async () => {
    await h?.close();
  });

  test("misafir kişisel itiraz uçlarına 401 alır; başka üye başkasının ret kararına itiraz yazamaz, pencere değişmez", async () => {
    const owner = await user();
    const other = await user();
    const { actionId } = await deliveredRejection(owner);
    for (const path of [`/me/moderation-appeals/${actionId}`, `/me/moderation-appeals/${actionId}/rejected-receipt`, `/me/moderation-appeals/${actionId}/accepted-receipt`]) {
      assertError(await send("GET", path), 401, "UNAUTHENTICATED", `misafir GET ${path}`);
    }
    assertError(await send("POST", `/me/moderation-appeals/${actionId}`, { reason: "Misafirin yazamaması gereken başvuru." }), 401, "UNAUTHENTICATED", "misafir başvuru");
    const foreign = await send("POST", `/me/moderation-appeals/${actionId}`, { reason: "Başkasının kararına yazılmaması gereken başvuru." }, other.cookie);
    assertError(foreign, 404, "NOT_FOUND", "başka üye başvuru");
    const window = await windowOf(actionId);
    assert.equal(window.filedAt, null, "başkasının denemesi başvuru oluşturmamalı");
    assert.equal(window.filedReason, null);
  });

  test("topluluk moderatörü itiraz kuyruğunu göremez, reddedemez, ret kararını geri alamaz; karar ve audit yazılmaz", async () => {
    const owner = await user();
    const { actionId, pollId } = await deliveredRejection(owner);
    const filed = await send("POST", `/me/moderation-appeals/${actionId}`, { reason: "Genel kamu hizmeti değerlendirmesi yapıyorum, yanlış ret." }, owner.cookie);
    assert.equal(filed.statusCode, 200, filed.body);

    const moderator = await user();
    const community = await db.community.create({ data: { slug: `r376-${randomUUID().slice(0, 8)}`, name: "Topluluk", createdById: reviewer.id } });
    await db.userRole.create({ data: { userId: moderator.id, role: "MODERATOR", grantedById: reviewer.id } });
    await db.communityMembership.create({ data: { communityId: community.id, userId: moderator.id, role: "MODERATOR" } });

    const audits = await db.auditLog.count();
    const actions = await db.moderationAction.count({ where: { pollId } });
    assertError(await send("GET", "/admin/moderation/appeals", undefined, moderator.cookie), 403, "FORBIDDEN", "moderatör kuyruk");
    assertError(await send("POST", `/admin/moderation/appeals/${actionId}/reject`, { reason: "CONTENT_POLICY_VIOLATION" }, moderator.cookie), 403, "FORBIDDEN", "moderatör itiraz reddi");
    const undo = await send("POST", `/admin/moderation/actions/${actionId}/undo`, { reason: "Yetkisiz geri alma denemesi", digest: "a".repeat(64) }, moderator.cookie);
    assert.ok(undo.statusCode === 403 || undo.statusCode === 404, `moderatör geri alma reddedilmeli: ${undo.statusCode} ${undo.body}`);

    assert.equal(await db.auditLog.count(), audits, "reddedilen denemeler audit yazmamalı");
    assert.equal(await db.moderationAction.count({ where: { pollId } }), actions, "reddedilen denemeler karar yazmamalı");
    assert.equal((await db.poll.findUniqueOrThrow({ where: { id: pollId } })).status, "REMOVED");
    const window = await windowOf(actionId);
    assert.notEqual(window.filedAt, null);
    assert.equal(await db.pointLedgerEntry.count({ where: { userId: owner.id, referenceId: pollId, reason: "MODERATION_REFUND" } }), 1, "iade tek kalır");
  });

  test("tek dosya gerekçesi yalnız ADMIN+ için, audit metinsiz; kuyrukta gerekçe yok", async () => {
    const owner = await user();
    const other = await user();
    const moderator = await user();
    await db.userRole.create({ data: { userId: moderator.id, role: "MODERATOR", grantedById: reviewer.id } });
    const { actionId, pollId } = await deliveredRejection(owner);
    const detail = `/admin/moderation/appeals/${actionId}`;
    const reason = "Sentetik özel itiraz gerekçesi; yalnız incelemede okunabilir.";
    assert.equal((await send("GET", detail, undefined, reviewer.cookie)).statusCode, 404);
    assert.equal((await send("POST", `/me/moderation-appeals/${actionId}`, { reason }, owner.cookie)).statusCode, 200);
    assert.equal((await send("GET", detail)).statusCode, 401);
    for (const u of [owner, other, moderator]) assert.equal((await send("GET", detail, undefined, u.cookie)).statusCode, 403);
    const queue = await send("GET", "/admin/moderation/appeals", undefined, reviewer.cookie);
    assert.equal(queue.statusCode, 200, queue.body);
    assert.ok(!queue.body.includes(reason));
    const read = await send("GET", detail, undefined, reviewer.cookie);
    assert.equal(read.statusCode, 200, read.body);
    assert.equal(read.json().data.reason, reason);
    assert.equal(read.json().data.pollId, pollId);
    assert.equal(read.json().data.rejectionActionId, actionId);
    const logs = await db.auditLog.findMany({ where: { actorId: reviewer.id, action: "moderation.appeal.queue.read", targetId: pollId } });
    assert.equal(logs.length, 1);
    assert.equal(logs[0]!.operation, "detail");
    assert.ok(!JSON.stringify(logs).includes(reason));
  });

  test("ADMIN kendi itirazını genel undo endpoint'iyle kabul edemez veya reddedemez", async () => {
    const owner = await user();
    const { actionId, pollId } = await deliveredRejection(owner);
    assert.equal((await send("POST", `/me/moderation-appeals/${actionId}`, { reason: "Yanlış ret kararı olduğunu düşünüyorum." }, owner.cookie)).statusCode, 200);
    await db.userRole.create({ data: { userId: owner.id, role: "ADMIN", grantedById: reviewer.id } });
    const pv = await send("GET", `/admin/moderation/actions/${actionId}/undo/preview`, undefined, reviewer.cookie);
    assert.equal(pv.statusCode, 200, pv.body);
    assert.equal(pv.json().data.outcome, "WILL_UNDO");
    const before = await db.moderationAction.count({ where: { pollId } });
    const denied = await send("POST", `/admin/moderation/actions/${actionId}/undo`,
      { reason: "Kendi itirazını kabul etme denemesi", digest: pv.json().data.digest }, owner.cookie);
    assertError(denied, 409, "CONFLICT", "kendi itirazını kabul etme");
    assertError(await send("POST", `/admin/moderation/appeals/${actionId}/reject`,
      { reason: "ORIGINAL_DECISION_UPHELD" }, owner.cookie), 403, "FORBIDDEN", "kendi itirazını reddetme");
    assert.equal(await db.moderationAction.count({ where: { pollId } }), before);
    assert.equal((await db.poll.findUniqueOrThrow({ where: { id: pollId } })).status, "REMOVED");
    assert.equal((await windowOf(actionId)).rejectedAt, null);
    assert.equal(await db.pointLedgerEntry.count({ where: { userId: owner.id, referenceId: pollId, reason: "MODERATION_REFUND" } }), 1);
    const accepted = await send("POST", `/admin/moderation/actions/${actionId}/undo`,
      { reason: "Bağımsız yetkili tarafından yanlış karar düzeltildi", digest: pv.json().data.digest }, reviewer.cookie);
    assert.equal(accepted.statusCode, 200, accepted.body);
    assert.equal(accepted.json().data.outcome.status, "ACTIVE");
  });

  test("aynı kullanıcının eşzamanlı başvuruları tek başvuru üretir; sonraki tekrar gerekçeyi değiştirmez", async () => {
    const owner = await user();
    const { actionId } = await deliveredRejection(owner);
    const reasons = Array.from({ length: 5 }, (_, i) => `Eşzamanlı başvuru gerekçesi numara ${i + 1}, ret kararı yanlış.`);
    const responses = await Promise.all(reasons.map((reason) => send("POST", `/me/moderation-appeals/${actionId}`, { reason }, owner.cookie)));
    for (const res of responses) assert.equal(res.statusCode, 200, res.body);
    const filedAts = new Set(responses.map((r) => r.json().data.filedAt));
    assert.equal(filedAts.size, 1, "bütün cevaplar aynı başvuru anını göstermeli");
    const window = await windowOf(actionId);
    assert.ok(reasons.includes(window.filedReason!), "gerekçe gönderilenlerden biri olmalı");
    assert.equal(window.filedAt!.toISOString(), [...filedAts][0]);
    assert.equal(await db.moderationAppealWindow.count({ where: { rejectionActionId: actionId } }), 1);
    const retry = await send("POST", `/me/moderation-appeals/${actionId}`, { reason: "Sonraki tekrar ilk kayıt gerekçesini değiştirmemeli." }, owner.cookie);
    assert.equal(retry.statusCode, 200, retry.body);
    const afterRetry = await windowOf(actionId);
    assert.equal(afterRetry.filedReason, window.filedReason);
    assert.equal(afterRetry.filedAt?.toISOString(), window.filedAt?.toISOString());
  });

  test("30 gün dolduktan sonra başvuru 409 appeal_window_closed; pencere kapalı kalır", async () => {
    const owner = await user();
    const { actionId } = await deliveredRejection(owner, new Date(h.clock.now.getTime() - 30 * DAY - 60_000));
    const res = await send("POST", `/me/moderation-appeals/${actionId}`, { reason: "Süresi geçmiş başvuru kabul edilmemeli." }, owner.cookie);
    assertError(res, 409, "CONFLICT", "süresi dolmuş başvuru");
    assert.ok(JSON.stringify(res.json().error.details).includes("appeal_window_closed"), res.body);
    const window = await windowOf(actionId);
    assert.equal(window.filedAt, null);
    const read = await send("GET", `/me/moderation-appeals/${actionId}`, undefined, owner.cookie);
    assert.equal(read.statusCode, 200, read.body);
    assert.equal(read.json().data.status, "EXPIRED", "süresi dolan pencere kapalı olmalı");
    assert.equal(read.json().data.filedAt, null);
  });
});
