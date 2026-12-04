// ModerationStore'un PostgreSQL uygulaması — polls, comments, moderation_actions, reports (DATA_MODEL.md §7.1, §9).
// Kilit sırası Faruk'un yorum modülüyle aynıdır: önce anket, sonra yorum (KV-17); böylece eşzamanlı yorum
// yazma/silme ile moderasyon sayaçlarda deadlock veya çift sayım üretmez.
import type { Prisma, PrismaClient } from "@kararver/db";
import { writeAudit } from "../audit/write.ts";
import { refundRejectedReviewPoints } from "../points/moderation-refund.ts";
import { detectSensitiveSurvey } from "../polls/sensitive-policy.ts";
import { writeEvent } from "../events/write.ts";
import { communityOfTarget } from "./community-of.ts";
import { listComments, listPolls } from "./content-list.ts";
import { history } from "./history.ts";
import { movePoll } from "./move.ts";
import { closeOpenReports, eventOf } from "./trail.ts";
import { findWarnTarget, warnReportTarget } from "./warn.ts";
import {
  closesReports,
  counterDelta,
  statusTransition,
  type ApplyInput,
  type ApplyResult,
  type ApplyTrail,
  type ContentStatus,
  type ModerationStore,
  type StatusAction,
} from "./store.ts";

type Tx = Prisma.TransactionClient;

type Snapshot = Record<string, string | boolean | null>;

const COMMENT_ACTIONS: readonly string[] = ["CLOSE_COMMENTS", "OPEN_COMMENTS"];

/**
 * Geçmiş (moderation_actions), kapanan raporlar (report.resolved), audit ve moderation.applied olayı: hepsi çağıranın
 * transaction'ında. Audit gerekçeyi ve önce/sonra özetini taşır; olay bildirim ve analitik tüketicileri içindir.
 */
async function recordTrail(tx: Tx, input: ApplyInput, from: ContentStatus, to: ContentStatus, before: Snapshot, after: Snapshot): Promise<ApplyTrail> {
  const column = input.kind === "polls" ? { pollId: input.id } : { commentId: input.id };
  const type = input.kind === "polls" ? "POLL" : "COMMENT";
  const recorded = await tx.moderationAction.create({
    data: { actorId: input.actorId, action: input.action, ...column, fromStatus: from, toStatus: to, reason: input.reason, undoOfId: input.undoOf ?? null },
    select: { id: true },
  });
  // Yayını kısıtlayan işlem raporu karşılar; kuyrukta içeriği zaten görünmeyen ölü kayıt kalmaz.
  const closedReports = closesReports(input.action) ? await closeOpenReports(tx, { type, id: input.id }, input.actorId, input.reason, input.now) : 0;
  await writeAudit(tx, {
    source: "API",
    actorId: input.actorId,
    action: input.kind === "polls" ? "moderation.poll.apply" : "moderation.comment.apply",
    operation: input.action.toLowerCase(),
    target: { type, id: input.id },
    reason: input.reason,
    before,
    after: { ...after, closedReports, ...(input.undoOf ? { undoOfActionId: input.undoOf } : {}) },
    requestId: input.requestId,
    at: input.now,
  });
  await writeEvent(
    tx,
    eventOf("moderation.applied", input.actorId, { type, id: input.id }, input.now, {
      moderationActionId: recorded.id,
      action: input.action,
      fromStatus: from,
      toStatus: to,
      reportId: null,
    }),
  );
  return { actionId: recorded.id, from, to };
}

/** Telafi koşulu (ApplyInput.expect): kilit altında çağrılır; null = koşul sağlandı. */
async function expectationFails(tx: Tx, input: ApplyInput, currentStatus: ContentStatus): Promise<"superseded" | "author_erased" | null> {
  if (!input.expect) return null;
  const owner =
    input.kind === "polls"
      ? await tx.poll.findUnique({ where: { id: input.id }, select: { author: { select: { deletedAt: true } } } })
      : await tx.comment.findUnique({ where: { id: input.id }, select: { author: { select: { deletedAt: true } } } });
  if (owner?.author.deletedAt) return "author_erased";
  const latest = await tx.moderationAction.findFirst({
    where: input.kind === "polls" ? { pollId: input.id } : { commentId: input.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  return currentStatus === input.expect.status && latest?.id === input.expect.actionId ? null : "superseded";
}

async function applyToPoll(tx: Tx, input: ApplyInput): Promise<ApplyResult> {
  // Account erasure, appeal intake/rejection and point changes serialize on
  // the author before the poll. NO KEY UPDATE also permits unrelated FK
  // key-share locks (e.g. audit actor), unlike a full FOR UPDATE on users.
  const [owner] = await tx.$queryRaw<{ id: string }[]>`
    SELECT u.id::text AS id FROM users u JOIN polls p ON p.author_id = u.id
    WHERE p.id = ${input.id}::uuid FOR NO KEY UPDATE OF u`;
  if (!owner) return { kind: "not_found" };
  const [row] = await tx.$queryRaw<{ author_id: string; status: ContentStatus; trend_excluded_at: Date | null; comments_closed_at: Date | null; community_id: string | null; opens_at: Date; closes_at: Date | null }[]>`
    SELECT author_id::text AS author_id, status::text AS status, trend_excluded_at, comments_closed_at, community_id::text AS community_id, opens_at, closes_at
      FROM polls WHERE id = ${input.id}::uuid FOR UPDATE`;
  if (!row) return { kind: "not_found" };
  if (row.author_id !== owner.id) return { kind: "conflict", reason: "removed" };
  if (await tx.accountErasure.count({ where: { user: { polls: { some: { id: input.id } } } } }))
    return { kind: "conflict", reason: "removed" };
  // Yetki, anketin okunan topluluğuna göre verildi; bu arada taşındıysa karar geçersizdir.
  if (row.community_id !== input.communityId) return { kind: "conflict", reason: "community_changed" };
  const stale = await expectationFails(tx, input, row.status);
  if (stale) return { kind: "conflict", reason: stale };
  const excluded = row.trend_excluded_at !== null;
  const closed = row.comments_closed_at !== null;
  const outcome = (status: ContentStatus, trendExcluded: boolean, commentsClosed = closed) => ({ id: input.id, status, trendExcluded, commentsClosed });
  const snap = (status: ContentStatus, trendExcluded: boolean, commentsClosed: boolean): Snapshot => ({ status, trendExcluded, commentsClosed });

  if (input.action === "EXCLUDE_FROM_TRENDS" || input.action === "INCLUDE_IN_TRENDS") {
    if (row.status === "REMOVED") return { kind: "conflict", reason: "removed" };
    const want = input.action === "EXCLUDE_FROM_TRENDS";
    if (want === excluded) return { kind: "unchanged", outcome: outcome(row.status, excluded) };
    await tx.poll.update({ where: { id: input.id }, data: { trendExcludedAt: want ? input.now : null } });
    const trail = await recordTrail(tx, input, row.status, row.status, snap(row.status, excluded, closed), snap(row.status, want, closed));
    return { kind: "applied", outcome: outcome(row.status, want), trail };
  }

  // Yalnız yorumları kapat/aç: oy ve anket görünürlüğü değişmez; LOCK'tan farkı budur.
  if (COMMENT_ACTIONS.includes(input.action)) {
    if (row.status === "REMOVED") return { kind: "conflict", reason: "removed" };
    const want = input.action === "CLOSE_COMMENTS";
    if (want === closed) return { kind: "unchanged", outcome: outcome(row.status, excluded) };
    await tx.poll.update({ where: { id: input.id }, data: { commentsClosedAt: want ? input.now : null } });
    const trail = await recordTrail(tx, input, row.status, row.status, snap(row.status, excluded, closed), snap(row.status, excluded, want));
    return { kind: "applied", outcome: outcome(row.status, excluded, want), trail };
  }

  const next = statusTransition(row.status, input.action as StatusAction);
  if (next === "invalid") return { kind: "conflict", reason: "invalid_transition" };
  if (next === "same") return { kind: "unchanged", outcome: outcome(row.status, excluded) };
  if (row.status === "REMOVED" && !input.actorIsAdmin) return { kind: "forbidden", reason: "admin_required" };
  // A rejected review poll is FREE to reinstate after a proven wrong
  // decision. Direct RESTORE is deliberately NOT equivalent to an appeal:
  // require an ADMIN+ version-checked single-decision undo of the ORIGINAL
  // UNDER_REVIEW -> REMOVED action. A refunded user's 10 points stay intact.
  let correctedRejection = false;
  if (row.status === "REMOVED" && next === "ACTIVE") {
    const [latest, refunded] = await Promise.all([
      tx.moderationAction.findFirst({
        where: { pollId: input.id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, action: true, fromStatus: true, toStatus: true, undoOfId: true },
      }),
      tx.pointLedgerEntry.findFirst({
        where: { referenceId: input.id, reason: "MODERATION_REFUND" },
        select: { userId: true, delta: true },
      }),
    ]);
    const wasReviewRejection = latest?.action === "REMOVE" &&
      latest.fromStatus === "UNDER_REVIEW" && latest.toStatus === "REMOVED" &&
      latest.undoOfId === null;
    // A past refund is NEVER permission to restore arbitrary removed polls.
    if (wasReviewRejection || refunded) {
      if (!wasReviewRejection || !latest || !input.actorIsAdmin || !input.undoOf ||
        input.undoOf !== latest.id || input.expect?.actionId !== latest.id ||
        input.expect?.status !== "REMOVED") {
        return { kind: "conflict", reason: "invalid_transition" };
      }
      const author = await tx.poll.findUniqueOrThrow({
        where: { id: input.id },
        select: { authorId: true, author: { select: { status: true, deletedAt: true } } },
      });
      // An ADMIN cannot decide their own appeal via the generic undo endpoint.
      // The rejection endpoint already enforces the same conflict of interest.
      if (author.authorId === input.actorId) return { kind: "conflict", reason: "invalid_transition" };
      // An erased, suspended, banned or otherwise restricted account cannot
      // get an old rejected poll republished as a side effect of appeal undo.
      if (author.author.deletedAt !== null) return { kind: "conflict", reason: "author_erased" };
      if (author.author.status !== "ACTIVE") return { kind: "conflict", reason: "invalid_transition" };
      // A user-initiated corrected rejection must have a REAL confirmed
      // notification delivery and a timely first filing. A moderator cannot
      // invent/backdate a receipt or use a free RESTORE without an appeal.
      const appeal = await tx.moderationAppealWindow.findUnique({
        where: { rejectionActionId: latest.id },
        select: { recipientId: true, deliveredAt: true, deadlineAt: true, filedAt: true, rejectedAt: true },
      });
      if (!appeal || appeal.rejectedAt || appeal.recipientId !== author.authorId || !appeal.filedAt ||
          appeal.filedAt < appeal.deliveredAt || appeal.filedAt > appeal.deadlineAt) {
        return { kind: "conflict", reason: "invalid_transition" };
      }
      if (refunded) {
        // Preserve immutable debit/refund history and reject corrupted or
        // unrelated credits; NEVER charge again on an accepted appeal.
        const original = await tx.pointLedgerEntry.findFirst({
          where: { userId: author.authorId, referenceId: input.id, reason: "PUBLISH", delta: { lt: 0 } },
          select: { delta: true },
        });
        if (!original || refunded.userId !== author.authorId || refunded.delta !== -original.delta) {
          return { kind: "conflict", reason: "invalid_transition" };
        }
      }
      correctedRejection = true;
    }
  }

  // Reviewing either initially or after a corrected wrongful rejection must
  // grant the full vote duration, not reuse an already elapsed private clock.
  const releasingReview = (row.status === "UNDER_REVIEW" && next === "ACTIVE") || correctedRejection;
  if (releasingReview) {
    const content = await tx.poll.findUniqueOrThrow({
      where: { id: input.id },
      select: { title: true, description: true, extraInfo: true, options: { select: { label: true } }, addenda: { select: { body: true } } },
    });
    // A human reversal may correct a mistaken risk flag, but it cannot
    // override V1's categorical ban on collecting sensitive respondent data.
    if (detectSensitiveSurvey({ ...content, addenda: content.addenda.map(a => a.body) })) return { kind: "conflict", reason: "invalid_transition" };
    // A moderator may not make the poll public before every linked image has
    // passed media moderation. Previously approved images remain governed by
    // their independent media revoke/hide pipeline.
    const pendingMedia = await tx.$queryRaw<{ id: string }[]>`
      SELECT pm.media_id::text AS id FROM poll_media pm
      JOIN media_assets ma ON ma.id = pm.media_id
      WHERE pm.poll_id = ${input.id}::uuid AND ma.status <> 'APPROVED'
      LIMIT 1`;
    if (pendingMedia.length) return { kind: "conflict", reason: "invalid_transition" };
  }
  const durationMs = row.closes_at === null ? null : Math.max(0, row.closes_at.getTime() - row.opens_at.getTime());
  await tx.poll.update({
    where: { id: input.id },
    // REMOVED ⇔ deleted_at dolu; geri yüklemede boşalır.
    data: {
      status: next,
      deletedAt: next === "REMOVED" ? input.now : row.status === "REMOVED" ? null : undefined,
      ...(releasingReview ? {
        opensAt: input.now,
        closesAt: durationMs === null ? null : new Date(input.now.getTime() + durationMs),
      } : {}),
    },
  });
  // ONLY the first human rejection of a never-published review submission
  // triggers a credit. Public takedowns and user deletions never refund.
  // Poll row lock + points account update + unique ledger key keep it exact-once.
  if (row.status === "UNDER_REVIEW" && next === "REMOVED" && input.action === "REMOVE") {
    await refundRejectedReviewPoints(tx, { pollId: input.id, authorId: owner.id, now: input.now });
  }
  const trail = await recordTrail(tx, input, row.status, next, snap(row.status, excluded, closed), snap(next, excluded, closed));
  return { kind: "applied", outcome: outcome(next, excluded), trail };
}

async function applyToComment(tx: Tx, input: ApplyInput): Promise<ApplyResult> {
  const meta = await tx.comment.findUnique({ where: { id: input.id }, select: { pollId: true, parentId: true } });
  if (!meta) return { kind: "not_found" };
  if (await tx.accountErasure.count({ where: { user: { comments: { some: { id: input.id } } } } }))
    return { kind: "conflict", reason: "removed" };
  const [poll] = await tx.$queryRaw<{ community_id: string | null }[]>`
    SELECT community_id::text AS community_id FROM polls WHERE id = ${meta.pollId}::uuid FOR UPDATE`;
  if (!poll) return { kind: "not_found" };
  if (poll.community_id !== input.communityId) return { kind: "conflict", reason: "community_changed" };
  const [row] = await tx.$queryRaw<{ status: ContentStatus }[]>`
    SELECT status::text AS status FROM comments WHERE id = ${input.id}::uuid FOR UPDATE`;
  if (!row) return { kind: "not_found" };
  const stale = await expectationFails(tx, input, row.status);
  if (stale) return { kind: "conflict", reason: stale };
  const outcome = (status: ContentStatus) => ({ id: input.id, status, trendExcluded: null, commentsClosed: null });

  // Yorumda "kilitli" durumu yok: LOCKED yorum listelenmez (KV-17 yalnız ACTIVE gösterir); kilit anket düzeyindedir.
  if (input.action === "LOCK" || input.action === "UNLOCK" || input.action === "EXCLUDE_FROM_TRENDS" || input.action === "INCLUDE_IN_TRENDS" || COMMENT_ACTIONS.includes(input.action)) {
    return { kind: "conflict", reason: "unsupported_action" };
  }
  const next = statusTransition(row.status, input.action as StatusAction);
  if (next === "invalid") return { kind: "conflict", reason: "invalid_transition" };
  if (next === "same") return { kind: "unchanged", outcome: outcome(row.status) };
  if (row.status === "REMOVED" && !input.actorIsAdmin) return { kind: "forbidden", reason: "admin_required" };

  await tx.comment.update({
    where: { id: input.id },
    data: { status: next, deletedAt: next === "REMOVED" ? input.now : row.status === "REMOVED" ? null : undefined },
  });
  // polls.comment_count ve üst yorumun reply_count'u yalnız ACTIVE yorumları sayar (KV-17).
  const delta = counterDelta(row.status, next);
  if (delta !== 0) {
    await tx.poll.update({ where: { id: meta.pollId }, data: { commentCount: { increment: delta } } });
    if (meta.parentId) await tx.comment.update({ where: { id: meta.parentId }, data: { replyCount: { increment: delta } } });
  }
  const trail = await recordTrail(tx, input, row.status, next, { status: row.status }, { status: next });
  return { kind: "applied", outcome: outcome(next), trail };
}

export function createPrismaModerationStore(prisma: PrismaClient): ModerationStore {
  return {
    async findTarget(kind, id) {
      if (kind === "polls") {
        const poll = await prisma.poll.findUnique({ where: { id }, select: { id: true, status: true } });
        return poll ? { id: poll.id, status: poll.status, communityId: await communityOfTarget(prisma, { type: "POLL", id }) } : null;
      }
      const comment = await prisma.comment.findUnique({ where: { id }, select: { id: true, status: true } });
      return comment ? { id: comment.id, status: comment.status, communityId: await communityOfTarget(prisma, { type: "COMMENT", id }) } : null;
    },

    async apply(input) {
      try {
        return await prisma.$transaction((tx) => (input.kind === "polls" ? applyToPoll(tx, input) : applyToComment(tx, input)));
      } catch (err) {
        // Aynı kararın eşzamanlı ikinci geri alması: UNIQUE(undo_of_id) son güvenceyi verir (sürüm koşulu zaten kilit altındadır).
        if (input.undoOf && (err as { code?: string }).code === "P2002") return { kind: "conflict", reason: "superseded" };
        throw err;
      }
    },

    listPolls: (filter, limit) => listPolls(prisma, filter, limit),
    listComments: (filter, limit) => listComments(prisma, filter, limit),
    history: (kind, id, after, limit) => history(prisma, kind, id, after, limit),
    movePoll: (input) => movePoll(prisma, input),
    findWarnTarget: (reportId) => findWarnTarget(prisma, reportId),
    warnReportTarget: (input) => warnReportTarget(prisma, input),
  };
}
