// PollStore'un PostgreSQL/Prisma uygulaması. Tablolar: polls, poll_options, tags, poll_tags,
// poll_media, poll_addenda, votes, poll_reactions, idempotency_keys (DATA_MODEL.md, API_CONTRACTS.md §6).
import { createEvent, newEventId } from "@kararver/contracts";
import type { PrismaClient } from "@kararver/db";
import { ApiError } from "../../http/errors.ts";
import { assertNoCommittedKey, findIdempotentResult, runIdempotent } from "../../http/idempotency.ts";
import { writeEvent } from "../events/write.ts";
import { spendPublishPoints } from "../points/store.ts";
import { writeRevision } from "../revisions/write.ts";
import { detectSensitiveSurvey } from "./sensitive-policy.ts";
import { screenV1Publication } from "./risk-review.ts";
import {
  PollLimitError,
  PollReferenceError,
  type IdempotencyScope,
  type IdempotentResult,
  type NewPoll,
  type PollRecord,
  type PollSettings,
  type PollStore,
} from "./store.ts";

type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

const pollInclude = (viewerId: string | null) =>
  ({
    author: {
      select: {
        id: true,
        username: true,
        displayName: true,
        avatarMedia: { select: { status: true, publicObjectKey: true } },
      },
    },
    category: { select: { id: true, slug: true, name: true } },
    community: { select: { id: true, slug: true, name: true } },
    options: { select: { id: true, label: true, position: true, voteCount: true }, orderBy: { position: "asc" } },
    tags: { select: { tag: { select: { slug: true } } }, orderBy: { createdAt: "asc" } },
    media: {
      where: { media: { status: "APPROVED" } },
      select: { media: { select: { id: true, publicObjectKey: true, width: true, height: true } } },
      orderBy: { position: "asc" },
    },
    addenda: { select: { id: true, body: true, createdAt: true }, orderBy: { createdAt: "asc" } },
    // İzleyicinin kendi oyu; misafirde hiçbir oy okunmaz.
    votes: { where: { userId: viewerId ?? undefined }, select: { optionId: true, invalidatedAt: true }, take: viewerId ? 1 : 0 },
    // İzleyicinin kendi tepkisi (#66); misafirde hiçbiri okunmaz.
    reactions: { where: { userId: viewerId ?? undefined }, select: { value: true }, take: viewerId ? 1 : 0 },
  }) as const;

/**
 * Anketin başvurduğu satırları FOR SHARE ile kilitleyip yeniden kontrol eder. Kilit commit'e kadar
 * sürer: arada kategori pasife alınamaz, üyelik silinemez, görsel REJECTED yapılamaz; bu işlemler
 * anket yazılana kadar bekler. Kontrol ile yazma arasında değişiklik kalmaz.
 */
async function lockReferences(tx: Tx, poll: NewPoll): Promise<void> {
  const category = await tx.$queryRaw<{ ok: boolean }[]>`
    SELECT is_active AS ok FROM categories WHERE id = ${poll.categoryId}::uuid FOR SHARE`;
  if (!category[0]?.ok) throw new PollReferenceError("categoryId", "not_found");

  if (poll.communityId) {
    const community = await tx.$queryRaw<{ active: boolean }[]>`
      SELECT status = 'ACTIVE' AS active FROM communities WHERE id = ${poll.communityId}::uuid FOR SHARE`;
    if (!community[0]?.active) throw new PollReferenceError("communityId", "not_found");
    const membership = await tx.$queryRaw<{ one: number }[]>`
      SELECT 1 AS one FROM community_memberships
      WHERE community_id = ${poll.communityId}::uuid AND user_id = ${poll.authorId}::uuid FOR SHARE`;
    if (membership.length === 0) throw new PollReferenceError("communityId", "not_member");
  }

  const mediaIds = [...new Set(poll.mediaIds)];
  if (mediaIds.length > 0) {
    const usable = await tx.$queryRaw<{ id: string }[]>`
      SELECT id::text FROM media_assets
      WHERE id = ANY(${mediaIds}::uuid[]) AND uploader_id = ${poll.authorId}::uuid
        AND purpose = 'POLL' AND status <> 'REJECTED'
      FOR SHARE`;
    if (usable.length !== mediaIds.length) throw new PollReferenceError("mediaIds", "not_usable");
  }
}

type PollRow = NonNullable<Awaited<ReturnType<PrismaClient["poll"]["findUnique"]>>> & {
  author: { id: string; username: string; displayName: string; avatarMedia: { status: string; publicObjectKey: string | null } | null };
  category: { id: string; slug: string; name: string };
  community: { id: string; slug: string; name: string } | null;
  options: { id: string; label: string; position: number; voteCount: number }[];
  tags: { tag: { slug: string } }[];
  media: { media: { id: string; publicObjectKey: string | null; width: number | null; height: number | null } }[];
  addenda: { id: string; body: string; createdAt: Date }[];
  votes: { optionId: string; invalidatedAt: Date | null }[];
  reactions: { value: "LIKE" | "DISLIKE" }[];
};

function toRecord(poll: PollRow): PollRecord {
  const vote = poll.votes[0];
  const avatar = poll.author.avatarMedia;
  const record: PollRecord = {
    id: poll.id,
    publicId: poll.publicId,
    slug: poll.slug,
    kind: poll.kind,
    title: poll.title,
    description: poll.description,
    extraInfo: poll.extraInfo,
    priceAmount: poll.priceAmount === null ? null : poll.priceAmount.toFixed(2),
    priceCurrency: poll.priceCurrency,
    status: poll.status,
    resultsVisibility: poll.resultsVisibility,
    voteStatisticsSuppressed: poll.voteStatisticsSuppressed,
    // Etkin değer: moderasyon yorumları kapattıysa (CLOSE_COMMENTS, KV-37) sahibin ayarı ne olursa olsun kapalı.
    allowComments: poll.allowComments && poll.commentsClosedAt === null,
    opensAt: poll.opensAt,
    closesAt: poll.closesAt,
    closedAt: poll.closedAt,
    firstValidVoteAt: poll.firstValidVoteAt,
    commentCount: poll.commentCount,
    createdAt: poll.createdAt,
    author: {
      id: poll.author.id,
      username: poll.author.username,
      displayName: poll.author.displayName,
      avatarPublicKey: avatar?.status === "APPROVED" ? avatar.publicObjectKey : null,
    },
    category: poll.category,
    community: poll.community,
    options: poll.options,
    tags: poll.tags.map((t) => t.tag.slug),
    media: poll.media
      .filter((m) => m.media.publicObjectKey !== null)
      .map((m) => ({ id: m.media.id, publicKey: m.media.publicObjectKey!, width: m.media.width, height: m.media.height })),
    addenda: poll.addenda,
    viewerVote: vote ? { optionId: vote.optionId, invalidated: vote.invalidatedAt !== null } : null,
    reactions: { likes: poll.likeCount, dislikes: poll.dislikeCount, viewer: poll.reactions[0]?.value ?? null },
  };
  return record;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * Yayın limitleri (KV-20). Yazarın satırı kilitli olduğu için aynı yazarın eşzamanlı istekleri sıraya
 * girer ve sayım güvenilirdir. Kaldırılmış anketler de sayılır: sil-yeniden-aç limiti aşamaz.
 */
async function enforcePublishLimits(tx: Tx, poll: NewPoll, userCreatedAt: Date, limits: PollSettings): Promise<void> {
  const now = poll.opensAt;
  const isNewAccount = now.getTime() - userCreatedAt.getTime() < limits.newAccountPeriodDays * DAY_MS;
  const dailyLimit = isNewAccount ? limits.newAccountDailyLimit : limits.dailyLimit;
  const cooldownMs = (isNewAccount ? limits.newAccountCooldownMinutes : limits.cooldownMinutes) * MINUTE_MS;
  const windowStart = new Date(now.getTime() - DAY_MS);

  const recent = await tx.poll.findMany({
    where: { authorId: poll.authorId, opensAt: { gt: windowStart } },
    select: { opensAt: true },
    orderBy: { opensAt: "asc" },
  });
  const seconds = (ms: number) => Math.max(1, Math.ceil(ms / 1000));
  if (recent.length >= dailyLimit) {
    // Pencerede limit - 1 anket kalınca yeni yayın açılır: en eski (count - limit + 1). anket düşmeli.
    const expiring = recent[recent.length - dailyLimit]!.opensAt;
    throw new PollLimitError("DAILY_PUBLISH_LIMIT", seconds(expiring.getTime() + DAY_MS - now.getTime()));
  }
  const last = recent[recent.length - 1]?.opensAt;
  if (last && now.getTime() - last.getTime() < cooldownMs) {
    throw new PollLimitError("PUBLISH_COOLDOWN", seconds(last.getTime() + cooldownMs - now.getTime()));
  }

  // Aynı başlık: yazarın hâlâ açık (kapanmamış, kaldırılmamış) bir gönderisiyle aynı başlık, Türkçe
  // karakter ve büyük/küçük harf farkı gözetmeden (kv_normalize). Tartışma süresizdir: kaldırılana kadar açık sayılır.
  const duplicate = await tx.$queryRaw<{ one: number }[]>`
    SELECT 1 AS one FROM polls
    WHERE author_id = ${poll.authorId}::uuid AND status <> 'REMOVED'
      AND closed_at IS NULL AND (closes_at IS NULL OR closes_at > ${now.toISOString()}::timestamptz)
      AND kv_normalize(title) = kv_normalize(${poll.title})
    LIMIT 1`;
  if (duplicate.length > 0) throw new PollLimitError("DUPLICATE_TITLE", null);
}

export function createPrismaPollStore(prisma: PrismaClient): PollStore {
  async function followingIds(ids: string[], viewerId: string | null): Promise<Set<string>> {
    if (!viewerId || !ids.length) return new Set();
    return new Set((await prisma.pollFollow.findMany({ where: { userId: viewerId, pollId: { in: ids } }, select: { pollId: true } })).map(r => r.pollId));
  }
  async function replaceTags(tx: Tx, pollId: string, slugs: string[]): Promise<void> {
    await tx.pollTag.deleteMany({ where: { pollId } });
    for (const slug of [...new Set(slugs)]) {
      const tag = await tx.tag.upsert({ where: { slug }, create: { slug, name: slug }, update: {}, select: { id: true } });
      await tx.pollTag.create({ data: { pollId, tagId: tag.id } });
    }
  }

  /** runIdempotent'in "rejected" sonucu anket işlerinde oluşmaz: ret istisna olarak fırlatılır. */
  async function idempotent(scope: IdempotencyScope | null, work: (tx: Tx) => Promise<string>, responseStatus: 201 | 202 = 201): Promise<IdempotentResult> {
    const result = await runIdempotent(prisma, scope, responseStatus, async (tx) => ({ ok: true as const, value: await work(tx) }));
    if (result.kind === "rejected") throw new Error("beklenmeyen rejected sonucu");
    return result;
  }

  return {
    findIdempotentResult: (scope) => findIdempotentResult(prisma, scope),

    async findPoll(by, viewerId) {
      const poll = await prisma.$transaction(tx =>
        tx.poll.findFirst({ where: { ...by, author: { deletedAt: null } }, include: pollInclude(viewerId) }),
      { isolationLevel: "RepeatableRead" });
      if (!poll) return null;
      const follows = await followingIds([poll.id], viewerId);
      return { ...toRecord(poll as PollRow), viewerFollowing: follows.has(poll.id) };
    },

    async listByIds(ids, viewerId) {
      if (ids.length === 0) return [];
      const rows = await prisma.$transaction(tx => tx.poll.findMany({
        where: { id: { in: ids }, status: { in: ["ACTIVE", "LOCKED"] }, author: { deletedAt: null } },
        include: pollInclude(viewerId),
      }), { isolationLevel: "RepeatableRead" });
      const follows = await followingIds(ids, viewerId);
      const byId = new Map(rows.map((row) => [row.id, { ...toRecord(row as PollRow), viewerFollowing: follows.has(row.id) }]));
      return ids.flatMap((id) => byId.get(id) ?? []);
    },

    async listFeed({ tab, categoryId, communityId, after, limit, viewerId }) {
      // Sıralama: new → opensAt ↓, id ↓ · top → voteCount ↓, opensAt ↓, id ↓ (deterministik).
      const fields = tab === "top" ? (["voteCount", "opensAt"] as const) : (["opensAt"] as const);
      const value = (name: string, k: string | number) => (name === "opensAt" ? new Date(k as string) : Number(k));
      const keyset = after
        ? {
            OR: [...fields, "id" as const].map((_, i) => {
              const clause: Record<string, unknown> = {};
              for (let j = 0; j < i; j++) clause[fields[j]!] = value(fields[j]!, after.keys[j]!);
              if (i < fields.length) clause[fields[i]!] = { lt: value(fields[i]!, after.keys[i]!) };
              else clause.id = { lt: after.id };
              return clause;
            }),
          }
        : {};
      const rows = await prisma.$transaction(tx => tx.poll.findMany({
        where: {
          // Gizli, incelemede ve kaldırılmış içerik feed'e girmez.
          status: { in: ["ACTIVE", "LOCKED"] },
          author: { deletedAt: null },
          ...(tab === "top" ? { voteStatisticsSuppressed: false } : {}),
          ...(categoryId ? { categoryId } : {}),
          ...(communityId ? { communityId } : {}),
          ...keyset,
        },
        include: pollInclude(viewerId),
        orderBy: [...fields.map((f) => ({ [f]: "desc" as const })), { id: "desc" as const }],
        take: limit,
      }), { isolationLevel: "RepeatableRead" });
      const follows = await followingIds(rows.map(r => r.id), viewerId);
      return rows.map((row) => ({ ...toRecord(row as PollRow), viewerFollowing: follows.has(row.id), voteCount: row.voteCount }));
    },

    findPollMeta: (id) =>
      prisma.poll.findUnique({
        where: { id },
        select: { kind: true, authorId: true, status: true, firstValidVoteAt: true, closedAt: true, closesAt: true },
      }),

    async isActiveCategory(categoryId) {
      return (await prisma.category.count({ where: { id: categoryId, isActive: true } })) > 0;
    },

    async communityAccess(communityId, userId) {
      const community = await prisma.community.findUnique({
        where: { id: communityId },
        select: { status: true, memberships: { where: { userId }, select: { role: true }, take: 1 } },
      });
      if (!community || community.status !== "ACTIVE") return "not_found";
      return community.memberships.length > 0 ? "ok" : "not_member";
    },

    async areUsablePollMedia(userId, mediaIds) {
      if (mediaIds.length === 0) return true;
      const unique = [...new Set(mediaIds)];
      const count = await prisma.mediaAsset.count({
        where: { id: { in: unique }, uploaderId: userId, purpose: "POLL", status: { not: "REJECTED" } },
      });
      return count === unique.length;
    },

    async publicIdExists(publicId) {
      return (await prisma.poll.count({ where: { publicId } })) > 0;
    },

    createPoll: (poll, scope, limits) =>
      idempotent(scope, async (tx) => {
        const [author] = await tx.$queryRaw<{ created_at: Date; deleted_at: Date | null }[]>`
          SELECT created_at,deleted_at FROM users WHERE id = ${poll.authorId}::uuid FOR UPDATE`;
        if (!author || author.deleted_at) throw new ApiError("FORBIDDEN", "Silinmiş hesap paylaşım yapamaz.");
        // Kilidi beklerken aynı anahtarlı istek tamamlandıysa limit değil kayıtlı sonuç döner.
        await assertNoCommittedKey(tx, scope);
        await enforcePublishLimits(tx, poll, author!.created_at, limits);
        await lockReferences(tx, poll);
        const created = await tx.poll.create({
          data: {
            publicId: poll.publicId,
            slug: poll.slug,
            status: poll.status ?? "ACTIVE",
            authorId: poll.authorId,
            categoryId: poll.categoryId,
            communityId: poll.communityId,
            kind: poll.kind,
            title: poll.title,
            description: poll.description,
            priceAmount: poll.priceAmount,
            priceCurrency: poll.priceCurrency,
            extraInfo: poll.extraInfo,
            allowComments: poll.allowComments,
            resultsVisibility: poll.resultsVisibility,
            opensAt: poll.opensAt,
            closesAt: poll.closesAt,
            // DISCUSSION'da seçenek yok (DB trigger KV_NOT_A_POLL da reddeder).
            ...(poll.options.length > 0 ? { options: { create: poll.options.map((label, position) => ({ label, position })) } } : {}),
            media: { create: [...new Set(poll.mediaIds)].map((mediaId, position) => ({ mediaId, position })) },
          },
          select: { id: true },
        });
        await replaceTags(tx, created.id, poll.tagSlugs);
        // Sürüm 1: ilk paylaşım (#66 içerik geçmişi).
        await writeRevision(tx, "poll", created.id, poll.authorId, poll.opensAt);
        await spendPublishPoints(tx, {
          userId: poll.authorId,
          referenceId: created.id,
          idempotencyKey: `publish:${scope.route}:${scope.key}`,
          now: scope.now,
          cost: limits.publishCostPoints,
        });
        return created.id;
      }, poll.status === "UNDER_REVIEW" ? 202 : 201),

    async updatePoll(id, patch, editor) {
      const { tagSlugs, options, ...fields } = patch;
      await prisma.$transaction(async (tx) => {
        // Satır kilidi: aynı ankete eşzamanlı iki düzenleme sürüm numarasında çakışmaz.
        await tx.$queryRaw`SELECT 1 FROM polls WHERE id = ${id}::uuid FOR UPDATE`;
        // Same-row serialization: two individually innocent concurrent PATCH requests must
        // not jointly publish a sensitive question + sensitive answers. Validate the
        // effective persisted state INSIDE the transaction, after FOR UPDATE.
        const persisted = await tx.poll.findUniqueOrThrow({
          where: { id }, select: { title: true, description: true, extraInfo: true, status: true, kind: true },
        });
        const effectiveOptions = options ?? await tx.pollOption.findMany({
          where: { pollId: id }, select: { label: true }, orderBy: { position: "asc" },
        });
        const persistedAddenda = await tx.pollAddendum.findMany({
          where: { pollId: id }, select: { body: true }, orderBy: { createdAt: "asc" },
        });
        const risk = detectSensitiveSurvey({
          title: fields.title ?? persisted.title,
          description: fields.description === undefined ? persisted.description : fields.description,
          extraInfo: fields.extraInfo === undefined ? persisted.extraInfo : fields.extraInfo,
          options: effectiveOptions,
          addenda: persistedAddenda.map((a) => a.body),
        });
        if (risk) {
          throw new ApiError(
            "VALIDATION_ERROR",
            "KararVer V1'de kişilerin hassas bilgilerini açığa çıkarabilecek içerikler yayımlanamaz.",
            [{ field: risk.field, code: "sensitive_survey_not_allowed_v1" }],
          );
        }
        // #327: POST queues uncertain content. A later PATCH must NOT make that
        // same content public without review. Until an edit-review workflow exists,
        // reject the edit atomically rather than exposing it on an ACTIVE poll.
        if (persisted.status === "ACTIVE" || persisted.status === "LOCKED") {
          const linkedMedia = await tx.pollMedia.findMany({
            where: { pollId: id }, select: { mediaId: true },
          });
          const screening = screenV1Publication({
            kind: persisted.kind, title: fields.title ?? persisted.title,
            description: fields.description === undefined ? persisted.description : fields.description,
            extraInfo: fields.extraInfo === undefined ? persisted.extraInfo : fields.extraInfo,
            options: effectiveOptions,
            addenda: persistedAddenda.map(a => a.body),
            tagSlugs: tagSlugs ?? [],
            mediaIds: linkedMedia.map(m => m.mediaId),
          });
          if (screening.action === "REVIEW") throw new ApiError(
            "VALIDATION_ERROR",
            "Bu değişiklik yayın öncesi inceleme gerektiriyor; mevcut yayımlanmış ankette doğrudan uygulanamaz.",
            [{ field: "description", code: "moderation_review_required" }],
          );
        }
        if (Object.keys(fields).length > 0) await tx.poll.update({ where: { id }, data: fields });
        if (tagSlugs) await replaceTags(tx, id, tagSlugs);
        if (options) {
          // Kilitsiz ankette hiç oy yoktur (ilk geçerli oy anketi kalıcı kilitler; DATA_MODEL §6),
          // bu yüzden seçenekler silinip aynı id'lerle yeniden yazılabilir. Bu, (poll_id, position)
          // unique kısıtına takılmadan yeniden sıralamayı mümkün kılar. Kilitliyse trigger reddeder.
          await tx.pollOption.deleteMany({ where: { pollId: id } });
          await tx.pollOption.createMany({
            data: options.map((o, position) => ({ ...(o.id ? { id: o.id } : {}), pollId: id, label: o.label, position })),
          });
        }
        await writeRevision(tx, "poll", id, editor.id, editor.at);
      });
    },

    async closePoll(id, actorId, now) {
      await prisma.$transaction(async (tx) => {
        // Oy ve yorumla aynı kilit (anket satırı): süre dolumu job'u (worker polls.expire) da bu satırı kilitler; ikisinden
        // yalnız biri kapatır. Koşul kilitten sonra okunur.
        await tx.$queryRaw`SELECT 1 FROM polls WHERE id = ${id}::uuid FOR UPDATE`;
        const { count } = await tx.poll.updateMany({ where: { id, closedAt: null, closesAt: { gt: now } }, data: { closedAt: now } });
        if (count === 0) return;
        // KV-21 (#23): natural key poll.closed:<anket>; süre dolumu ile aynı anket için tek olay.
        await writeEvent(tx, createEvent({ id: newEventId(now), type: "poll.closed", occurredAt: now.toISOString(), actorId, subject: { type: "POLL", id }, payload: { reason: "OWNER", closedAt: now.toISOString() } }));
      });
    },

    async removePoll(id, now) {
      await prisma.poll.updateMany({ where: { id, status: { not: "REMOVED" } }, data: { status: "REMOVED", deletedAt: now } });
    },

    createAddendum: (pollId, body, scope) =>
      idempotent(scope, async (tx) => {
        // Serialize with PATCH. No addendum can turn existing options into an
        // identity question, and no later PATCH can exploit an earlier addendum.
        await tx.$queryRaw`SELECT 1 FROM polls WHERE id = ${pollId}::uuid FOR UPDATE`;
        const poll = await tx.poll.findUniqueOrThrow({
          where: { id: pollId }, select: { title: true, description: true, extraInfo: true, kind: true, status: true },
        });
        const options = await tx.pollOption.findMany({
          where: { pollId }, select: { label: true }, orderBy: { position: "asc" },
        });
        const existing = await tx.pollAddendum.findMany({
          where: { pollId }, select: { body: true }, orderBy: { createdAt: "asc" },
        });
        const risk = detectSensitiveSurvey({
          ...poll, options, addenda: [...existing.map((a) => a.body), body],
        });
        if (risk) throw new ApiError(
          "VALIDATION_ERROR",
          "KararVer V1'de kişilerin hassas bilgilerini açığa çıkarabilecek içerikler yayımlanamaz.",
          [{ field: risk.field, code: "sensitive_survey_not_allowed_v1" }],
        );
        // A published poll cannot bypass prepublication review through an
        // addendum. Check the persisted projection under the same row lock as PATCH.
        if (poll.status === "ACTIVE" || poll.status === "LOCKED") {
          const linkedMedia = await tx.pollMedia.findMany({ where: { pollId }, select: { mediaId: true } });
          const screening = screenV1Publication({
            kind: poll.kind, title: poll.title, description: poll.description, extraInfo: poll.extraInfo,
            options, addenda: [...existing.map(a => a.body), body], mediaIds: linkedMedia.map(m => m.mediaId),
          });
          if (screening.action === "REVIEW") throw new ApiError(
            "VALIDATION_ERROR",
            "Bu ek açıklama yayın öncesi inceleme gerektiriyor; doğrudan yayımlanamaz.",
            [{ field: "body", code: "moderation_review_required" }],
          );
        }
        const addendum = await tx.pollAddendum.create({ data: { pollId, body }, select: { id: true } });
        return addendum.id;
      }),

    setReaction(pollId, userId, value) {
      return prisma.$transaction(async (tx) => {
        // Gönderi satırı kilitlenir: aynı hesabın eşzamanlı istekleri sıraya girer, sayaçlar kaymaz (KV-17 ile aynı).
        const [poll] = await tx.$queryRaw<{ status: string }[]>`
          SELECT status::text AS status FROM polls WHERE id = ${pollId}::uuid FOR UPDATE`;
        if (!poll || (poll.status !== "ACTIVE" && poll.status !== "LOCKED")) return { kind: "not_found" as const };
        // Kilitli içerikte yeni tepki verilemez; mevcut tepki kaldırılabilir (sözleşme: DELETE hata listesi boş).
        if (value !== null && poll.status === "LOCKED") return { kind: "locked" as const };

        const current = await tx.pollReaction.findUnique({ where: { pollId_userId: { pollId, userId } }, select: { value: true } });
        const counter = (v: "LIKE" | "DISLIKE") => (v === "LIKE" ? "likeCount" : "dislikeCount");
        if ((current?.value ?? null) !== value) {
          const delta: Record<string, { increment: number } | { decrement: number }> = {};
          if (current) delta[counter(current.value)] = { decrement: 1 };
          if (value) delta[counter(value)] = { increment: 1 };
          if (value === null) await tx.pollReaction.delete({ where: { pollId_userId: { pollId, userId } } });
          else await tx.pollReaction.upsert({ where: { pollId_userId: { pollId, userId } }, create: { pollId, userId, value }, update: { value } });
          await tx.poll.update({ where: { id: pollId }, data: delta });
        }
        const counts = await tx.poll.findUniqueOrThrow({ where: { id: pollId }, select: { likeCount: true, dislikeCount: true } });
        return { kind: "ok" as const, summary: { likes: counts.likeCount, dislikes: counts.dislikeCount, viewer: value } };
      });
    },

    findAddendum: (id) => prisma.pollAddendum.findUnique({ where: { id }, select: { id: true, body: true, createdAt: true } }),
  };
}
