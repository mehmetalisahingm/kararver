/**
 * V1 #67 yayın puanı. Gerçek PostgreSQL gerekir: satır kilidi, koşullu bakiye düşümü,
 * idempotency ve append-only trigger bellek içinde yeterince güvenilir taklit edilemez.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, describe, test } from "node:test";
import { ErrorBody, PointsSummary } from "@kararver/contracts";
import type { PrismaClient } from "@kararver/db";
import { createPrismaAccountErasureStore } from "../src/modules/account-erasure/prisma-store.ts";
import { createPrismaModerationAppealStore } from "../src/modules/moderation/appeals-store.ts";
import { createHarness, prismaBackend, sessionCookie, tokenFrom, WEB_ORIGIN, type Harness } from "./support/harness.ts";

const backend = prismaBackend();

describe("yayın puanı (postgres)", { skip: backend ? false : "TEST_DATABASE_URL yok (CI'da çalışır)" }, () => {
  let h: Harness;
  let db: PrismaClient;
  let categoryId: string;
  let titleSeq = 0;

  before(async () => {
    h = await createHarness(backend!);
    db = h.prisma!;
    h.pollSettings.publishCostPoints = 10;
    categoryId = (await db.category.create({ data: { slug: `puan-${randomUUID().slice(0, 8)}`, name: "Puan Testi" } })).id;
  });

  after(async () => {
    await h?.close();
  });

  function send(method: "POST" | "GET", url: string, body?: unknown, cookie?: string, key?: string) {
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
    });
  }

  function pollBody() {
    return {
      kind: "POLL",
      title: `Puan harcaması yapılan gerçek anket ${++titleSeq}`,
      categoryId,
      durationHours: 72,
      resultsVisibility: "ALWAYS",
      options: [{ label: "Evet" }, { label: "Hayır" }],
    };
  }

  async function registerVerified() {
    const id = randomUUID().replaceAll("-", "").slice(0, 10);
    const account = { email: `puan_${id}@example.test`, username: `puan_${id}`, displayName: "Puan", password: "guclu-bir-sifre-1" };
    const mailIndex = h.mails.length;
    assert.equal((await send("POST", "/auth/register", account)).statusCode, 202);
    assert.equal((await send("POST", "/auth/email/verify", { token: tokenFrom(h.mails[mailIndex]) })).statusCode, 200);
    return account;
  }

  async function login(account: { email: string; password: string }) {
    const response = await send("POST", "/auth/login", { email: account.email, password: account.password });
    assert.equal(response.statusCode, 200, response.body);
    return { cookie: sessionCookie(response.headers["set-cookie"]), id: response.json().data.id as string };
  }

  async function summary(cookie: string) {
    const response = await send("GET", "/me/points", undefined, cookie);
    assert.equal(response.statusCode, 200, response.body);
    return PointsSummary.parse(response.json().data);
  }

  test("ilk başarılı login +20 verir; tekrar ve paralel login grant'i çoğaltmaz", async () => {
    const account = await registerVerified();
    const [a, b] = await Promise.all([login(account), login(account)]);
    assert.equal(a.id, b.id);
    assert.deepEqual(await summary(a.cookie), { balance: 20, publishCost: 10 });

    const third = await login(account);
    assert.deepEqual(await summary(third.cookie), { balance: 20, publishCost: 10 });
    assert.equal(await db.pointLedgerEntry.count({ where: { userId: a.id, reason: "INITIAL_GRANT" } }), 1);
  });

  test("iki başarılı yayın bakiyeyi 0 yapar; retry çift harcamaz; üçüncü yayın atomik reddedilir", async () => {
    const account = await registerVerified();
    const owner = await login(account);

    const firstKey = `points-${randomUUID()}`;
    const firstBody = pollBody();
    const first = await send("POST", "/polls", firstBody, owner.cookie, firstKey);
    assert.equal(first.statusCode, 201, first.body);
    assert.deepEqual(await summary(owner.cookie), { balance: 10, publishCost: 10 });

    const retry = await send("POST", "/polls", firstBody, owner.cookie, firstKey);
    assert.equal(retry.statusCode, 201, retry.body);
    assert.equal(retry.json().data.id, first.json().data.id);
    assert.deepEqual(await summary(owner.cookie), { balance: 10, publishCost: 10 });

    const second = await send("POST", "/polls", pollBody(), owner.cookie, `points-${randomUUID()}`);
    assert.equal(second.statusCode, 201, second.body);
    assert.deepEqual(await summary(owner.cookie), { balance: 0, publishCost: 10 });

    const beforeCount = await db.poll.count({ where: { authorId: owner.id } });
    const third = await send("POST", "/polls", pollBody(), owner.cookie, `points-${randomUUID()}`);
    assert.equal(third.statusCode, 409, third.body);
    ErrorBody.parse(third.json());
    assert.equal(third.json().error.code, "INSUFFICIENT_POINTS");
    assert.equal(await db.poll.count({ where: { authorId: owner.id } }), beforeCount, "reddedilen yayın DB'de kalmamalı");
    assert.deepEqual(await summary(owner.cookie), { balance: 0, publishCost: 10 });
    assert.equal(await db.pointLedgerEntry.count({ where: { userId: owner.id, reason: "PUBLISH" } }), 2);
  });

  test("tartışma yayını da 10 puan harcar; retry çift harcamaz", async () => {
    const account = await registerVerified();
    const owner = await login(account);
    const key = `discussion-${randomUUID()}`;
    const body = {
      kind: "DISCUSSION",
      title: `Puan harcaması yapılan tartışma ${++titleSeq}`,
      description: "Seçeneksiz tartışma da yayın maliyetine tabidir.",
      categoryId,
      allowComments: true,
    };

    const first = await send("POST", "/polls", body, owner.cookie, key);
    assert.equal(first.statusCode, 201, first.body);
    assert.equal(first.json().data.kind, "DISCUSSION");
    assert.deepEqual(await summary(owner.cookie), { balance: 10, publishCost: 10 });

    const retry = await send("POST", "/polls", body, owner.cookie, key);
    assert.equal(retry.statusCode, 201, retry.body);
    assert.equal(retry.json().data.id, first.json().data.id);
    assert.deepEqual(await summary(owner.cookie), { balance: 10, publishCost: 10 });
    assert.equal(await db.pointLedgerEntry.count({ where: { userId: owner.id, reason: "PUBLISH" } }), 1);
  });

  test("son 10 puanla iki paralel yayın yarışırsa yalnız biri commit olur", async () => {
    const account = await registerVerified();
    const owner = await login(account);
    const warmup = await send("POST", "/polls", pollBody(), owner.cookie, `points-${randomUUID()}`);
    assert.equal(warmup.statusCode, 201, warmup.body);
    assert.equal((await summary(owner.cookie)).balance, 10);

    const [a, b] = await Promise.all([
      send("POST", "/polls", pollBody(), owner.cookie, `points-${randomUUID()}`),
      send("POST", "/polls", pollBody(), owner.cookie, `points-${randomUUID()}`),
    ]);
    assert.deepEqual([a.statusCode, b.statusCode].sort(), [201, 409], `${a.body}\n${b.body}`);
    assert.equal((await summary(owner.cookie)).balance, 0);
    assert.equal(await db.pointLedgerEntry.count({ where: { userId: owner.id, reason: "PUBLISH" } }), 2);
    assert.equal(await db.poll.count({ where: { authorId: owner.id } }), 2);
  });

  test("moderation waits for author before taking poll lock (erasure lock order)", async () => {
    const owner = await login(await registerVerified());
    const reviewer = await login(await registerVerified());
    await db.userRole.create({ data: { userId: reviewer.id, role: "SUPER_ADMIN" } });
    const queued = await send("POST", "/polls", { ...pollBody(), title: "Siyasi partilerin ulaşım projeleri " + randomUUID() }, owner.cookie, `lock-${randomUUID()}`);
    assert.equal(queued.statusCode, 202, queued.body);
    const pollId = queued.json().data.id as string;
    // Mimic the first erasure lock while a real moderation HTTP request runs.
    // Once blocked on this transaction, the request must NOT own the poll lock.
    let pending: Promise<Awaited<ReturnType<typeof send>>> | undefined;
    try {
      await db.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM users WHERE id=${owner.id}::uuid FOR NO KEY UPDATE`;
        const [holder] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
        pending = Promise.resolve(send("POST", `/admin/polls/${pollId}/moderation`,
          { action: "REMOVE", reason: "Kilit sırası sentetik regresyonu" }, reviewer.cookie));
        let blocked = false;
        for (let i = 0; i < 100; i++) {
          const [state] = await tx.$queryRaw<{ blocked: boolean }[]>`
            SELECT EXISTS (SELECT 1 FROM pg_stat_activity a
              WHERE ${holder!.pid}::int = ANY(pg_blocking_pids(a.pid))) AS blocked`;
          if (state?.blocked) { blocked = true; break; }
          await delay(25);
        }
        assert.ok(blocked, "moderation must wait on the held author lock");
        // NOWAIT makes the old poll->user ordering fail immediately.
        await tx.$queryRaw`SELECT id FROM polls WHERE id=${pollId}::uuid FOR UPDATE NOWAIT`;
      }, { timeout: 15000 });
    } finally {
      if (pending) {
        const result = await pending;
        assert.equal(result.statusCode, 200, result.body);
      }
    }
    assert.equal(await db.pointLedgerEntry.count({ where: { userId: owner.id, referenceId: pollId, reason: "MODERATION_REFUND" } }), 1);
    assert.equal((await summary(owner.cookie)).balance, 20);
  });

  test("UNDER_REVIEW moderatör reddi gerçek yayın ücretini tek sefer iade eder; tekrar ve yanlış kaldırma iade etmez", async () => {
    const owner = await login(await registerVerified());
    const reviewerAccount = await registerVerified();
    const reviewer = await login(reviewerAccount);
    await db.userRole.create({ data: { userId: reviewer.id, role: "SUPER_ADMIN" } });

    const pendingBody = {
      ...pollBody(),
      title: `Siyasi partilerin ulaşım projelerini değerlendirelim ${++titleSeq}`,
    };
    const pendingKey = `points-pending-${randomUUID()}`;
    const queued = await send("POST", "/polls", pendingBody, owner.cookie, pendingKey);
    assert.equal(queued.statusCode, 202, queued.body);
    const pollId: string = queued.json().data.id;
    assert.equal(queued.json().data.status, "UNDER_REVIEW");
    assert.equal((await summary(owner.cookie)).balance, 10);
    const publish = await db.pointLedgerEntry.findFirstOrThrow({
      where: { referenceId: pollId, userId: owner.id, reason: "PUBLISH" },
    });
    assert.equal(publish.delta, -10);

    const retries = await send("POST", "/polls", pendingBody, owner.cookie, pendingKey);
    assert.equal(retries.statusCode, 202, retries.body);
    assert.equal(retries.json().data.id, pollId);
    assert.equal(await db.pointLedgerEntry.count({ where: { userId: owner.id, referenceId: pollId, reason: "PUBLISH" } }), 1);

    const denied = await send("POST", `/admin/polls/${pollId}/moderation`,
      { action: "REMOVE", reason: "İnceleme sonucunda uygunsuz içerik tespit edildi." }, owner.cookie);
    assert.equal(denied.statusCode, 403, denied.body);
    assert.equal((await summary(owner.cookie)).balance, 10);

    const rejection = await send("POST", `/admin/polls/${pollId}/moderation`,
      { action: "REMOVE", reason: "İnceleme sonucunda uygunsuz içerik tespit edildi." }, reviewer.cookie);
    assert.equal(rejection.statusCode, 200, rejection.body);
    assert.equal(rejection.json().data.status, "REMOVED");
    assert.equal((await summary(owner.cookie)).balance, 20, "reddedilen içerik için tek yayın ücreti iade edilir");

    const refund = await db.pointLedgerEntry.findFirstOrThrow({
      where: { userId: owner.id, referenceId: pollId, reason: "MODERATION_REFUND" },
    });
    assert.equal(refund.delta, 10);
    assert.equal(refund.balanceAfter, 20);
    assert.equal(refund.idempotencyKey, `moderation-refund:${pollId}`);
    const history = await send("GET", "/me/points/ledger?limit=10", undefined, owner.cookie);
    assert.equal(history.statusCode, 200, history.body);
    assert.ok(history.json().data.some((e: { referenceId: string; reason: string; delta: number }) =>
      e.referenceId === pollId && e.reason === "MODERATION_REFUND" && e.delta === 10));

    assert.equal(await db.pointLedgerEntry.count({ where: { userId: owner.id, referenceId: pollId, reason: "MODERATION_REFUND" } }), 1);
    assert.equal((await db.poll.findUniqueOrThrow({ where: { id: pollId } })).status, "REMOVED");

    const duplicate = await send("POST", `/admin/polls/${pollId}/moderation`,
      { action: "REMOVE", reason: "Yinelenen reddetme talebi" }, reviewer.cookie);
    assert.equal(duplicate.statusCode, 200, duplicate.body);
    assert.equal((await summary(owner.cookie)).balance, 20);
    assert.equal(await db.pointLedgerEntry.count({ where: { userId: owner.id, referenceId: pollId, reason: "MODERATION_REFUND" } }), 1);

    // A plain ADMIN RESTORE is NOT an accepted appeal. The reversal must
    // refer to the specific, still-latest human rejection via preview/digest.
    const restore = await send("POST", `/admin/polls/${pollId}/moderation`,
      { action: "RESTORE", reason: "Karara itiraz" }, reviewer.cookie);
    assert.equal(restore.statusCode, 409, restore.body);
    assert.equal((await db.poll.findUniqueOrThrow({ where: { id: pollId } })).status, "REMOVED");
    assert.equal((await summary(owner.cookie)).balance, 20);

    const rejectedAction = await db.moderationAction.findFirstOrThrow({
      where: { pollId, action: "REMOVE", fromStatus: "UNDER_REVIEW", toStatus: "REMOVED" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true },
    });
    // No in-app delivery proof or user filing: even the real ADMIN must not
    // freely reinstate the rejection with a forged appeal claim.
    const noDeliveryRead = await send("GET", `/me/moderation-appeals/${rejectedAction.id}`,
      undefined, owner.cookie);
    assert.equal(noDeliveryRead.statusCode, 404, noDeliveryRead.body);
    const inboxDeliveredAt = h.clock.now;
    const appealWindow = await db.moderationAppealWindow.create({
      data: {
        rejectionActionId: rejectedAction.id, recipientId: owner.id,
        notificationId: randomUUID(), deliveredAt: inboxDeliveredAt,
        deadlineAt: new Date(inboxDeliveredAt.getTime() + 30 * 24 * 60 * 60 * 1000),
      },
    });
    // The production store uses the database clock even while the HTTP harness
    // intentionally runs with a fixed, unrelated clock.
    const [dbBefore] = await db.$queryRaw<Array<{ at: Date }>>`SELECT clock_timestamp()::timestamptz(3) AS at`;
    const realReceipt = await createPrismaModerationAppealStore(db).get(owner.id, rejectedAction.id);
    const [dbAfter] = await db.$queryRaw<Array<{ at: Date }>>`SELECT clock_timestamp()::timestamptz(3) AS at`;
    assert.ok(realReceipt);
    assert.ok(realReceipt.evaluatedAt.getTime() >= dbBefore!.at.getTime());
    assert.ok(realReceipt.evaluatedAt.getTime() <= dbAfter!.at.getTime());
    // #339 lower-bound regression on the canonical #360 model. A clock
    // one millisecond before delivery cannot expose or file an open window.
    const beforeDeliveryStore = createPrismaModerationAppealStore(db, {
      testClock: () => new Date(inboxDeliveredAt.getTime() - 1),
    });
    assert.equal(await beforeDeliveryStore.get(owner.id, rejectedAction.id), null);
    assert.deepEqual(await beforeDeliveryStore.file({
      userId: owner.id, rejectionActionId: rejectedAction.id,
      reason: "Teslimden önce başvuru kabul edilmemeli.",
    }), { kind: "not_reviewable" });
    assert.equal((await db.moderationAppealWindow.findUniqueOrThrow({
      where: { rejectionActionId: rejectedAction.id },
    })).filedAt, null);
    const otherViewer = await login(await registerVerified());
    const forbiddenRead = await send("GET", `/me/moderation-appeals/${rejectedAction.id}`, undefined, otherViewer.cookie);
    assert.equal(forbiddenRead.statusCode, 404, forbiddenRead.body);
    const beforeFiling = await send("GET", `/me/moderation-appeals/${rejectedAction.id}`, undefined, owner.cookie);
    assert.equal(beforeFiling.statusCode, 200, beforeFiling.body);
    assert.equal(beforeFiling.json().data.status, "OPEN");
    assert.equal(beforeFiling.json().data.deadlineAt, appealWindow.deadlineAt.toISOString());

    const submittedAppeal = await send("POST", `/me/moderation-appeals/${rejectedAction.id}`,
      { reason: "Yanlış ret kararı verildi; genel ulaşım hizmeti değerlendirmesi yapıyorum." }, owner.cookie);
    assert.equal(submittedAppeal.statusCode, 200, submittedAppeal.body);
    assert.equal(submittedAppeal.json().data.status, "FILED");
    assert.equal(submittedAppeal.json().data.filedAt, inboxDeliveredAt.toISOString());
    const duplicateFiling = await send("POST", `/me/moderation-appeals/${rejectedAction.id}`,
      { reason: "Tekrarlanan ve asıl gerekçeyi değiştirmemesi gereken başvuru." }, owner.cookie);
    assert.equal(duplicateFiling.statusCode, 200, duplicateFiling.body);
    assert.equal(duplicateFiling.json().data.filedAt, inboxDeliveredAt.toISOString());
    assert.equal((await db.moderationAppealWindow.findUniqueOrThrow({
      where: { rejectionActionId: rejectedAction.id },
    })).filedReason, "Yanlış ret kararı verildi; genel ulaşım hizmeti değerlendirmesi yapıyorum.");

    const acceptedPath = `/me/moderation-appeals/${rejectedAction.id}/accepted-receipt`;
    assert.equal((await send("GET", acceptedPath, undefined, owner.cookie)).statusCode, 404);
    const queuePath = "/admin/moderation/appeals";
    assert.equal((await send("GET", queuePath)).statusCode, 401);
    assert.equal((await send("GET", queuePath, undefined, owner.cookie)).statusCode, 403);
    const queue = await send("GET", queuePath, undefined, reviewer.cookie);
    assert.equal(queue.statusCode, 200, queue.body);
    assert.match(String(queue.headers["cache-control"]), /no-store/);
    const entry = queue.json().data.find((r: { rejectionActionId: string }) => r.rejectionActionId === rejectedAction.id);
    assert.deepEqual(entry, { rejectionActionId: rejectedAction.id, pollId, filedAt: inboxDeliveredAt.toISOString(),
      resolutionTargetAt: new Date(inboxDeliveredAt.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString(), urgency: "OPEN" });
    assert.equal((await send("GET", queuePath + "?cursor=bad", undefined, reviewer.cookie)).statusCode, 400);

    const preview = await send("GET", `/admin/moderation/actions/${rejectedAction.id}/undo/preview`,
      undefined, reviewer.cookie);
    assert.equal(preview.statusCode, 200, preview.body);
    assert.equal(preview.json().data.outcome, "WILL_UNDO");
    const digest: string = preview.json().data.digest;
    const unauthorizedUndo = await send("POST", `/admin/moderation/actions/${rejectedAction.id}/undo`,
      { digest, reason: "Karara itiraz kabul edildi" }, owner.cookie);
    assert.equal(unauthorizedUndo.statusCode, 403, unauthorizedUndo.body);

    // The same moderator must not accidentally restore a poll for a banned
    // user, nor one edited to solicit forbidden respondent details.
    await db.user.update({ where: { id: owner.id }, data: { status: "BANNED" } });
    const bannedUndo = await send("POST", `/admin/moderation/actions/${rejectedAction.id}/undo`,
      { digest, reason: "Bu kullanıcı yasaklıyken yayımlama denemesi" }, reviewer.cookie);
    assert.equal(bannedUndo.statusCode, 409, bannedUndo.body);
    await db.user.update({ where: { id: owner.id }, data: { status: "ACTIVE" } });

    await db.poll.update({ where: { id: pollId }, data: { title: "Hangi partiye oy verdin?" } });
    const sensitiveUndo = await send("POST", `/admin/moderation/actions/${rejectedAction.id}/undo`,
      { digest, reason: "Hassas veriyi açıkça soran anketi açma denemesi" }, reviewer.cookie);
    assert.equal(sensitiveUndo.statusCode, 409, sensitiveUndo.body);
    await db.poll.update({ where: { id: pollId }, data: { title: pendingBody.title } });
    const unsafeAddendum = await db.pollAddendum.create({ data: { pollId, body: "Hangi partiye oy verdin?" } });
    const addendumUndo = await send("POST", `/admin/moderation/actions/${rejectedAction.id}/undo`,
      { digest, reason: "Hassas ek açıklama içeren anketi açma denemesi" }, reviewer.cookie);
    assert.equal(addendumUndo.statusCode, 409, addendumUndo.body);
    await db.pollAddendum.delete({ where: { id: unsafeAddendum.id } });
    assert.equal((await db.poll.findUniqueOrThrow({ where: { id: pollId } })).status, "REMOVED");
    assert.equal((await summary(owner.cookie)).balance, 20);

    const beforeRestore = await db.poll.findUniqueOrThrow({
      where: { id: pollId }, select: { opensAt: true, closesAt: true },
    });
    h.clock.advance(75 * 60 * 60 * 1000);
    const appealAccepted = await send("POST", `/admin/moderation/actions/${rejectedAction.id}/undo`,
      { digest, reason: "Yanlış ön moderasyon reddi: itiraz kabul edildi." }, reviewer.cookie);
    assert.equal(appealAccepted.statusCode, 200, appealAccepted.body);
    assert.equal(appealAccepted.json().data.outcome.status, "ACTIVE");
    const reopened = await db.poll.findUniqueOrThrow({ where: { id: pollId } });
    assert.equal(reopened.status, "ACTIVE");
    const accepted = await send("GET", acceptedPath, undefined, owner.cookie);
    assert.equal(accepted.statusCode, 200, accepted.body);
    assert.match(String(accepted.headers["cache-control"]), /no-store/);
    assert.equal(accepted.json().data.outcome, "ACCEPTED");
    assert.equal(accepted.json().data.rejectionActionId, rejectedAction.id);
    assert.equal(accepted.json().data.pollId, pollId);
    assert.equal((await send("GET", acceptedPath, undefined, otherViewer.cookie)).statusCode, 404);
    assert.equal((await send("GET", acceptedPath)).statusCode, 401);
    assert.ok(!accepted.body.includes(reviewer.id));
    const afterQueue = await send("GET", queuePath, undefined, reviewer.cookie);
    assert.equal(afterQueue.statusCode, 200, afterQueue.body);
    assert.equal(afterQueue.json().data.some((r: { rejectionActionId: string }) => r.rejectionActionId === rejectedAction.id), false);
    assert.equal(reopened.opensAt.getTime(), h.clock.now.getTime());
    assert.equal(reopened.closesAt!.getTime() - reopened.opensAt.getTime(),
      beforeRestore.closesAt!.getTime() - beforeRestore.opensAt.getTime(),
      "itirazla ücretsiz yayımlanan ankete tam oylama süresi verilir");
    assert.equal((await send("GET", `/polls/${pollId}`)).statusCode, 200);
    assert.equal((await summary(owner.cookie)).balance, 20,
      "yanlış ret iadesi kullanıcıda kalır, yeniden 10 puan kesilmez");

    const appealAction = await db.moderationAction.findFirstOrThrow({
      where: { pollId, action: "RESTORE", undoOfId: rejectedAction.id },
      select: { fromStatus: true, toStatus: true, undoOfId: true },
    });
    assert.deepEqual(appealAction, { fromStatus: "REMOVED", toStatus: "ACTIVE", undoOfId: rejectedAction.id });
    const duplicateAppeal = await send("POST", `/admin/moderation/actions/${rejectedAction.id}/undo`,
      { digest, reason: "Tekrarlanan itiraz kabulü" }, reviewer.cookie);
    assert.equal(duplicateAppeal.statusCode, 409, duplicateAppeal.body);
    assert.equal(await db.moderationAction.count({ where: { pollId, action: "RESTORE", undoOfId: rejectedAction.id } }), 1);
    assert.equal(await db.pointLedgerEntry.count({ where: { userId: owner.id, referenceId: pollId, reason: "PUBLISH" } }), 1);
    assert.equal(await db.pointLedgerEntry.count({ where: { userId: owner.id, referenceId: pollId, reason: "MODERATION_REFUND" } }), 1);
    assert.equal((await summary(owner.cookie)).balance, 20);

    // The first submission sets a 75-hour publishing cooldown; test a second, unrelated poll after it expires.
    h.clock.advance(76 * 60 * 60 * 1000);
    const normal = await send("POST", "/polls", pollBody(), owner.cookie, `normal-${randomUUID()}`);
    assert.equal(normal.statusCode, 201, normal.body);
    assert.equal((await summary(owner.cookie)).balance, 10);
    const normalId: string = normal.json().data.id;
    const takedown = await send("POST", `/admin/polls/${normalId}/moderation`,
      { action: "REMOVE", reason: "Yayımlandıktan sonra kaldırma" }, reviewer.cookie);
    assert.equal(takedown.statusCode, 200, takedown.body);
    assert.equal((await summary(owner.cookie)).balance, 10, "yayın sonrası kaldırmada iade yok");
    assert.equal(await db.pointLedgerEntry.count({ where: { referenceId: normalId, reason: "MODERATION_REFUND" } }), 0);

    // Exactly 30 days is still within the filing window. After 30 days +
    // one millisecond, the user's own private endpoint must reject filing;
    // the moderator decision time or outbox occurredAt must not override it.
    const deadlineAccount = await registerVerified();
    const deadlineOwner = await login(deadlineAccount);
    const late = await send("POST", "/polls", {
      ...pollBody(), title: `Siyasi partilerin trafik projeleri tartışması ${++titleSeq}`,
    }, deadlineOwner.cookie, `deadline-${randomUUID()}`);
    assert.equal(late.statusCode, 202, late.body);
    const latePollId: string = late.json().data.id;
    assert.equal((await send("POST", `/admin/polls/${latePollId}/moderation`,
      { action: "REMOVE", reason: "Ön moderasyonda reddedildi." }, reviewer.cookie)).statusCode, 200);
    const rejectionId = (await db.moderationAction.findFirstOrThrow({
      where: { pollId: latePollId, action: "REMOVE", fromStatus: "UNDER_REVIEW" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    })).id;
    const deliveredAt = h.clock.now;
    await db.moderationAppealWindow.create({
      data: {
        rejectionActionId: rejectionId, recipientId: deadlineOwner.id,
        notificationId: randomUUID(), deliveredAt,
        deadlineAt: new Date(deliveredAt.getTime() + 30 * 24 * 60 * 60 * 1000),
      },
    });
    // Use a separate rejection for the exact-boundary success. The first filing
    // is naturally idempotent, so reusing it cannot test a later failed filing.
    const boundaryAccount = await registerVerified();
    const boundaryOwner = await login(boundaryAccount);
    const boundaryPoll = await send("POST", "/polls", {
      ...pollBody(), title: `Siyasi partilerin ulaşım seçenekleri ${++titleSeq}`,
    }, boundaryOwner.cookie, `boundary-${randomUUID()}`);
    assert.equal(boundaryPoll.statusCode, 202, boundaryPoll.body);
    const boundaryPollId: string = boundaryPoll.json().data.id;
    const boundaryRejection = await send("POST", `/admin/polls/${boundaryPollId}/moderation`,
      { action: "REMOVE", reason: "Son başvuru anı için bağımsız ret." }, reviewer.cookie);
    assert.equal(boundaryRejection.statusCode, 200, boundaryRejection.body);
    const boundaryRejectionId = (await db.moderationAction.findFirstOrThrow({
      where: { pollId: boundaryPollId, action: "REMOVE", fromStatus: "UNDER_REVIEW" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    })).id;
    await db.moderationAppealWindow.create({ data: {
      rejectionActionId: boundaryRejectionId, recipientId: boundaryOwner.id,
      notificationId: randomUUID(), deliveredAt,
      deadlineAt: new Date(deliveredAt.getTime() + 30 * 24 * 60 * 60 * 1000),
    } });
    h.clock.advance(30 * 24 * 60 * 60 * 1000);
    // The original session's 30-day TTL has elapsed. Reauthenticate so these
    // requests exercise the appeal deadline rather than fail at authentication.
    const boundarySession = await login(boundaryAccount);
    const lastInstant = await send("POST", `/me/moderation-appeals/${boundaryRejectionId}`,
      { reason: "Son başvuru anında kullanıcı tarafından yapılan itiraz kabul edilmeli." }, boundarySession.cookie);
    assert.equal(lastInstant.statusCode, 200, lastInstant.body);
    assert.equal(lastInstant.json().data.status, "FILED");
    h.clock.advance(1);
    const lateSession = await login(deadlineAccount);
    const tooLate = await send("POST", `/me/moderation-appeals/${rejectionId}`,
      { reason: "Bu itiraz son tarihten bir milisaniye sonra gönderildi." }, lateSession.cookie);
    assert.equal(tooLate.statusCode, 409, tooLate.body);
    assert.equal(tooLate.json().error.details[0].code, "appeal_window_closed");
    assert.equal((await send("GET", `/me/moderation-appeals/${rejectionId}`, undefined, lateSession.cookie)).json().data.status, "EXPIRED");
    assert.equal((await db.moderationAppealWindow.findUniqueOrThrow({ where: { rejectionActionId: rejectionId } })).filedAt, null);

    // A live account cannot silently redact or rewrite its filing.
    await assert.rejects(() => db.moderationAppealWindow.update({
      where: { rejectionActionId: boundaryRejectionId }, data: { filedReason: null },
    }), /APPEAL_FILING_IMMUTABLE/);
    const freshReviewer = await login(reviewerAccount);
    const rejectPath = `/admin/moderation/appeals/${boundaryRejectionId}/reject`;
    const reasonCode = { reason: "ORIGINAL_DECISION_UPHELD" };
    assert.equal((await send("POST", rejectPath, reasonCode, boundarySession.cookie)).statusCode, 403);
    const ledgerCount = await db.pointLedgerEntry.count({ where: { referenceId: boundaryPollId } });
    const reject = await send("POST", rejectPath, reasonCode, freshReviewer.cookie);
    assert.equal(reject.statusCode, 200, reject.body);
    const retryReject = await send("POST", rejectPath, reasonCode, freshReviewer.cookie);
    assert.deepEqual(retryReject.json().data, reject.json().data);
    assert.equal((await send("POST", rejectPath, { reason: "SENSITIVE_DATA_REQUEST" }, freshReviewer.cookie)).statusCode, 409);
    const receiptPath = `/me/moderation-appeals/${boundaryRejectionId}/rejected-receipt`;
    const privateReceipt = await send("GET", receiptPath, undefined, boundarySession.cookie);
    assert.deepEqual(privateReceipt.json().data, reject.json().data);
    assert.equal((await send("GET", receiptPath, undefined, lateSession.cookie)).statusCode, 404);
    assert.equal((await send("GET", receiptPath)).statusCode, 401);
    assert.equal(await db.pointLedgerEntry.count({ where: { referenceId: boundaryPollId } }), ledgerCount);
    assert.equal((await db.poll.findUniqueOrThrow({ where: { id: boundaryPollId } })).status, "REMOVED");
    assert.equal(await db.auditLog.count({ where: { action: "moderation.appeal.reject", targetId: boundaryPollId } }), 1);
    await assert.rejects(() => db.moderationAppealWindow.update({
      where: { rejectionActionId: boundaryRejectionId },
      data: { rejectionReasonCode: "CONTENT_POLICY_VIOLATION" },
    }), /APPEAL_REJECTION_IMMUTABLE/);
    const deniedPreview = await send("GET", `/admin/moderation/actions/${boundaryRejectionId}/undo/preview`, undefined, freshReviewer.cookie);
    assert.equal(deniedPreview.statusCode, 200, deniedPreview.body);
    // The preview may already block the attempt; the actual mutation must
    // also fail closed when a current digest is available.
    const deniedDigest = deniedPreview.json().data.digest;
    if (typeof deniedDigest === "string") {
      const deniedRestore = await send("POST", `/admin/moderation/actions/${boundaryRejectionId}/undo`,
        { digest: deniedDigest, reason: "Reddedilen itirazı yanlışlıkla geri alma denemesi" }, freshReviewer.cookie);
      assert.equal(deniedRestore.statusCode, 409, deniedRestore.body);
    }
    assert.equal(await db.moderationAction.count({ where: { undoOfId: boundaryRejectionId, action: "RESTORE" } }), 0);
    assert.equal((await db.poll.findUniqueOrThrow({ where: { id: boundaryPollId } })).status, "REMOVED");
    assert.equal((await send("GET", `/me/moderation-appeals/${boundaryRejectionId}/accepted-receipt`, undefined, boundarySession.cookie)).statusCode, 404);
    const beforeErasure = await db.moderationAppealWindow.findUniqueOrThrow({ where: { rejectionActionId: boundaryRejectionId } });
    const erasure = await createPrismaAccountErasureStore(db).anonymize({
      userId: boundaryOwner.id, actorId: boundaryOwner.id, self: true,
      reason: "Sentetik silme testi", confirmUsername: boundaryAccount.username,
      now: h.clock.now, requestId: randomUUID(),
    });
    assert.equal(erasure.kind, "anonymized");
    const afterErasure = await db.moderationAppealWindow.findUniqueOrThrow({ where: { rejectionActionId: boundaryRejectionId } });
    assert.equal(afterErasure.filedReason, null);
    assert.deepEqual(afterErasure.filedAt, beforeErasure.filedAt);
    assert.deepEqual(afterErasure.deadlineAt, beforeErasure.deadlineAt);
    const appealStore = createPrismaModerationAppealStore(db, { testClock: () => h.clock.now });
    assert.equal(await appealStore.get(boundaryOwner.id, boundaryRejectionId), null);
    assert.deepEqual(await appealStore.file({ userId: boundaryOwner.id, rejectionActionId: boundaryRejectionId,
      reason: "Silme sonrasında tekrar yazılmaması gereken gerekçe" }), { kind: "not_found" });
    await assert.rejects(() => db.moderationAppealWindow.update({
      where: { rejectionActionId: boundaryRejectionId }, data: { filedReason: "Silinen gerekçeyi geri yazma" },
    }), /APPEAL_FILING_IMMUTABLE/);
    const erasedQueue = await send("GET", "/admin/moderation/appeals", undefined, freshReviewer.cookie);
    assert.equal(erasedQueue.statusCode, 200, erasedQueue.body);
    assert.equal(erasedQueue.json().data.some((r: { rejectionActionId: string }) => r.rejectionActionId === boundaryRejectionId), false);
  });

  test("ledger sayfalı okunur ve DB'de UPDATE/DELETE edilemez", async () => {
    const account = await registerVerified();
    const owner = await login(account);
    assert.equal((await send("POST", "/polls", pollBody(), owner.cookie, `points-${randomUUID()}`)).statusCode, 201);

    const page1 = await send("GET", "/me/points/ledger?limit=1", undefined, owner.cookie);
    assert.equal(page1.statusCode, 200, page1.body);
    assert.equal(page1.json().data.length, 1);
    assert.equal(page1.json().page.hasMore, true);
    assert.ok(page1.json().page.nextCursor);
    const page2 = await send("GET", `/me/points/ledger?limit=1&cursor=${encodeURIComponent(page1.json().page.nextCursor)}`, undefined, owner.cookie);
    assert.equal(page2.statusCode, 200, page2.body);
    assert.equal(page2.json().data.length, 1);
    assert.notEqual(page2.json().data[0].id, page1.json().data[0].id);

    await assert.rejects(
      db.$executeRaw`UPDATE point_ledger_entries SET delta = 1 WHERE user_id = ${owner.id}::uuid`,
      /KV_POINT_LEDGER_APPEND_ONLY/,
    );
    await assert.rejects(
      db.$executeRaw`DELETE FROM point_ledger_entries WHERE user_id = ${owner.id}::uuid`,
      /KV_POINT_LEDGER_APPEND_ONLY/,
    );
  });
});
