// Sözleşme örnekleri: her endpoint için en az bir başarılı istek/cevap ve önemli hata senaryoları.
// Frontend mock'ları (KV-06) ve contract testleri bunları kullanır. Üretim verisi değildir.
// Her örnek, testte endpoint'in request ve response şemalarına karşı doğrulanır.

export type Example = {
  endpoint: string;
  name: string;
  request?: { params?: unknown; query?: unknown; body?: unknown };
  status: number;
  body: unknown;
};

// ─── Sabit kimlikler ve zamanlar ──────────────────────────────
const id = (n: number) => `01998b9a-0000-7000-8000-${String(n).padStart(12, "0")}`;
const U1 = id(1); // deniz (anket sahibi)
const U2 = id(2); // ümit (izleyici)
const CAT = id(10);
const COMM = id(11);
const POLL = id(20);
const DISC = id(21);
const OPT_A = id(30);
const OPT_B = id(31);
const COMMENT = id(40);
const REPLY = id(41);
const MEDIA = id(50);
const REPORT = id(60);
const NOTIF = id(70);
const SANCTION = id(80);
const FEATURED = id(90);
const ANN = id(91);
const LEDGER = id(92);
const AUDIT = id(93);
const VOTE = id(94);
const T0 = "2026-09-27T09:00:00.000Z";
const T1 = "2026-09-28T09:00:00.000Z";
const T_CLOSE = "2026-09-30T09:00:00.000Z";
const requestId = "req_01998b9a00007000";

const error = (code: string, message: string, details: unknown[] = []) => ({ error: { code, message, details }, requestId });
const data = (value: unknown) => ({ data: value });
const page = (items: unknown[], nextCursor: string | null = null) => ({ data: items, page: { nextCursor, hasMore: nextCursor !== null } });

// ─── Paylaşılan görünümler ────────────────────────────────────
const deniz = { id: U1, username: "deniz", displayName: "Deniz", avatarUrl: null };
const umit = { id: U2, username: "umit", displayName: "Ümit", avatarUrl: "https://cdn.kararver.test/a/umit.webp" };
const me = {
  ...umit,
  email: "umit@example.test",
  emailVerified: true,
  bio: null,
  status: "ACTIVE",
  roles: ["USER"],
  createdAt: T0,
};
const categoryRef = { id: CAT, slug: "otomobil", name: "Otomobil" };
const category = { ...categoryRef, description: null, iconKey: "car", sortOrder: 2 };
const communityRef = { id: COMM, slug: "samsun-universitesi", name: "Samsun Üniversitesi" };
const bannedMedia = { id: id(51), sourceMediaId: MEDIA, reason: "Tekrar yüklenen uygunsuz görsel", matchesExact: true, matchesSimilar: true, createdBy: deniz, createdAt: T0 };
const mediaRef = { id: MEDIA, url: "https://cdn.kararver.test/m/araba.webp", width: 1280, height: 960 };
const noReactions = { likes: 0, dislikes: 0, viewer: null };
const hidden = { visible: false };
const visible = {
  visible: true,
  total: 10,
  options: [
    { id: OPT_A, votes: 6, percent: 60 },
    { id: OPT_B, votes: 4, percent: 40 },
  ],
};
const guestViewer = null;
const viewer = (vote: string | null) => ({
  vote,
  voteInvalidated: false,
  reaction: null,
  bookmarked: false,
  following: false,
  isAuthor: false,
  canVote: true,
  voteBlockedReason: null,
});
/** Anket sahibi: oy veremez, sonuçları her zaman görür. */
const authorViewer = { ...viewer(null), isAuthor: true, canVote: false, voteBlockedReason: "OWN_POLL" };
const emptyResults = {
  visible: true,
  total: 0,
  options: [
    { id: OPT_A, votes: 0, percent: 0 },
    { id: OPT_B, votes: 0, percent: 0 },
  ],
};

const card = (results: unknown, v: unknown = guestViewer) => ({
  id: POLL,
  publicId: "ab12cd34",
  slug: "bu-araba-bu-fiyata-alinir-mi",
  kind: "POLL",
  title: "Bu araba bu fiyata alınır mı?",
  excerpt: "2019 model, 85 bin km, sağ çamurluk boyalı.",
  author: deniz,
  category: categoryRef,
  community: null,
  coverImage: mediaRef,
  status: "ACTIVE",
  createdAt: T0,
  closesAt: T_CLOSE,
  closed: false,
  commentCount: 3,
  reactions: noReactions,
  results,
  viewer: v,
});

const detail = (results: unknown, v: unknown = guestViewer, extra: Record<string, unknown> = {}) => ({
  ...card(results, v),
  description: "2019 model, 85 bin km, sağ çamurluk boyalı. Fiyat piyasaya göre nasıl?",
  extraInfo: null,
  price: { amount: "1250000.00", currency: "TRY" },
  tags: ["ikinci-el"],
  media: [mediaRef],
  options: [
    { id: OPT_A, label: "Alınır", position: 0 },
    { id: OPT_B, label: "Alınmaz", position: 1 },
  ],
  resultsVisibility: "AFTER_VOTE",
  allowComments: true,
  contentLocked: true,
  opensAt: T0,
  closedAt: null,
  addenda: [],
  canonicalPath: "/karar/bu-araba-bu-fiyata-alinir-mi-ab12cd34",
  ...extra,
});

const discussion = {
  ...detail(null, guestViewer, {
    options: [],
    resultsVisibility: null,
    contentLocked: false,
    price: null,
    tags: [],
    media: [],
  }),
  id: DISC,
  publicId: "zz98yy76",
  slug: "bu-butceyle-hangi-arabayi-almaliyim",
  kind: "DISCUSSION",
  title: "Bu bütçeyle hangi arabayı almalıyım?",
  coverImage: null,
  closesAt: null,
  canonicalPath: "/karar/bu-butceyle-hangi-arabayi-almaliyim-zz98yy76",
};

const comment = (overrides: Record<string, unknown> = {}) => ({
  id: COMMENT,
  pollId: POLL,
  parentId: null,
  kind: "COMMENT",
  body: "Boyalı parça fiyatı düşürür, pazarlık payı var.",
  deleted: false,
  author: umit,
  reactions: noReactions,
  replyCount: 1,
  editedAt: null,
  createdAt: T1,
  viewer: null,
  ...overrides,
});

const mediaView = (status: string, extra: Record<string, unknown> = {}) => ({
  id: MEDIA,
  purpose: "POLL",
  status,
  url: null,
  preview: { url: "https://storage.kararver.test/private/x?sig=abc", expiresAt: "2026-09-27T09:05:00.000Z" },
  width: 1280,
  height: 960,
  createdAt: T0,
  ...extra,
});

const report = {
  id: REPORT,
  target: { type: "COMMENT", id: COMMENT },
  excerpt: "Boyalı parça fiyatı düşürür.",
  contentStatus: "ACTIVE",
  targetUser: { id: U2, username: "umit" },
  reason: "SPAM",
  note: null,
  status: "OPEN",
  reportCount: 2,
  communityId: null,
  createdAt: T1,
  resolvedAt: null,
};
const adminPoll = {
  id: POLL,
  publicId: "ab12cd34",
  slug: "bu-araba-bu-fiyata-alinir-mi",
  kind: "POLL",
  title: "Bu araba bu fiyata alınır mı?",
  status: "ACTIVE",
  trendExcluded: false,
  commentsClosed: false,
  contentLocked: true,
  author: deniz,
  category: categoryRef,
  community: communityRef,
  voteCount: 12,
  commentCount: 3,
  openReportCount: 1,
  createdAt: T0,
};
const adminComment = { id: COMMENT, pollId: POLL, pollTitle: "Bu araba bu fiyata alınır mı?", parentId: null, body: "Boyalı parça fiyatı düşürür.", status: "ACTIVE", author: umit, openReportCount: 2, createdAt: T1 };
const communityCard = { ...communityRef, description: "Kampüs, yemekhane, ulaşım.", imageUrl: null, memberCount: 128 };
const communityDetail = { ...communityCard, membersVisibility: "MEMBERS", createdAt: T0, viewer: { role: "MEMBER" } };
const notification = { id: NOTIF, type: "COMMENT_ON_POLL", subject: { type: "POLL", id: POLL }, actor: umit, data: {}, readAt: null, createdAt: T1 };
const sanction = { id: SANCTION, type: "SUSPEND", reason: "Tekrarlayan spam", startsAt: T1, endsAt: T_CLOSE, liftedAt: null, createdBy: deniz, liftedBy: null, liftReason: null };
const adminUser = { ...umit, email: "umit@example.test", status: "ACTIVE", roles: ["USER"], createdAt: T0, reportCount: 0 };
const setting = { key: "polls.voteChangeAllowed", value: true, version: 3, updatedAt: T1, updatedBy: deniz };
const featured = { id: FEATURED, pollId: POLL, surface: "HOME_SPOTLIGHT", scopeId: null, priority: 10, badge: "Editörün Seçimi", startsAt: T0, endsAt: T_CLOSE };
const announcement = { id: ANN, title: "Kapalı beta başladı", body: "Geri bildirimlerinizi bekliyoruz.", level: "INFO", audience: "ALL", startsAt: T0, endsAt: null };
const ledger = { id: LEDGER, delta: -10, balanceAfter: 10, reason: "PUBLISH", referenceId: POLL, createdAt: T1 };
const features = { registration: true, pollCreation: true, comments: true, uploads: true };
const publicConfig = {
  polls: { minOptions: 2, maxOptions: 6, minDurationHours: 1, maxDurationHours: 720, titleMaxLength: 200, descriptionMaxLength: 5000, voteChangeAllowed: true },
  comments: { bodyMaxLength: 2000 },
  media: { maxBytes: 8 * 1024 * 1024, maxPerPoll: 10, allowedTypes: ["image/jpeg", "image/png", "image/webp"] },
  points: { initialGrant: 20, publishCost: 10 },
  features,
  maintenance: false,
};
const createPoll = {
  kind: "POLL",
  title: "Bu araba bu fiyata alınır mı?",
  description: "2019 model, 85 bin km.",
  categoryId: CAT,
  mediaIds: [MEDIA],
  price: { amount: "1250000.00", currency: "TRY" },
  durationHours: 72,
  resultsVisibility: "AFTER_VOTE",
  options: [{ label: "Alınır" }, { label: "Alınmaz" }],
};
const pollParams = { id: POLL };
const reason = "Topluluk kurallarına aykırı";

export const examples: Example[] = [
  { endpoint: "admin.users.timeline", name: "ok", request: { params: { id: U1 }, query: { kinds: "POLL,COMMENT,REPORT_AGAINST,MODERATION" } }, status: 200, body: { data: [
    { kind: "MODERATION", id: id(971), at: "2026-09-27T12:00:00.000Z", title: null, status: "HIDDEN", detail: "HIDE", reason: "Moderatör incelemesi", refs: { pollId: id(960), commentId: null, mediaId: null, reportId: null, communityId: id(940) }, actor: { id: id(2), username: "moderator" } },
    { kind: "REPORT_AGAINST", id: id(970), at: "2026-09-27T11:00:00.000Z", title: null, status: "ACTIONED", detail: "HARASSMENT", reason: null, refs: { pollId: id(960), commentId: null, mediaId: null, reportId: id(970), communityId: id(940) }, actor: null },
    { kind: "COMMENT", id: id(961), at: "2026-09-27T10:30:00.000Z", title: "Bence kararın arkasındayım.", status: "ACTIVE", detail: null, reason: null, refs: { pollId: id(960), commentId: id(961), mediaId: null, reportId: null, communityId: id(940) }, actor: null },
    { kind: "POLL", id: id(960), at: "2026-09-27T10:00:00.000Z", title: "Bu karar doğru mu?", status: "HIDDEN", detail: null, reason: null, refs: { pollId: id(960), commentId: null, mediaId: null, reportId: null, communityId: id(940) }, actor: null },
  ], page: { nextCursor: null, hasMore: false } } },
  { endpoint: "admin.users.timeline", name: "invalid-cursor", request: { params: { id: U1 }, query: { cursor: "eski" } }, status: 400, body: error("INVALID_CURSOR", "Sayfa bilgisi geçersiz; listeyi baştan yükleyin.", [{ field: "cursor", code: "invalid" }]) },
  { endpoint: "admin.users.timeline.summary", name: "ok", request: { params: { id: U1 } }, status: 200, body: { data: { counts: { POLL: 4, COMMENT: 12, MEDIA: 1, REPORT_FILED: 1, REPORT_AGAINST: 2, MODERATION: 3, MODERATION_BY: 0, SANCTION: 1 }, firstAt: "2026-09-01T09:00:00.000Z", lastAt: "2026-09-27T12:00:00.000Z" } } },
  { endpoint: "admin.moderation.polls.bulkPreview", name: "ok", request: { query: { ids: [id(940), id(941), id(942), id(943)].join(","), action: "HIDE" } }, status: 200, body: { data: { kind: "polls", action: "HIDE", maxItems: 50, digest: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90", summary: { willChange: 1, noChange: 1, blocked: 2 }, approval: { required: false, threshold: 20, windowMinutes: 60, windowApplied: 3 }, items: [
    { id: id(940), label: "Bu karar doğru mu?", status: "ACTIVE", communityId: id(940), outcome: "WILL_CHANGE", blocked: null },
    { id: id(941), label: "Zaten gizli içerik", status: "HIDDEN", communityId: id(940), outcome: "NO_CHANGE", blocked: null },
    { id: id(942), label: null, status: "ACTIVE", communityId: id(941), outcome: "BLOCKED", blocked: "forbidden" },
    { id: id(943), label: null, status: null, communityId: null, outcome: "BLOCKED", blocked: "not_found" },
  ] } } },
  { endpoint: "admin.moderation.polls.bulk", name: "ok", request: { body: { ids: [id(940), id(941), id(942)], action: "HIDE", reason: "Toplu moderasyon incelemesi", digest: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90" } }, status: 200, body: { data: { batchId: id(950), summary: { total: 3, applied: 1, unchanged: 1, failed: 1 }, items: [
    { id: id(940), result: "APPLIED", code: null, fromStatus: "ACTIVE", toStatus: "HIDDEN" },
    { id: id(941), result: "UNCHANGED", code: null, fromStatus: "HIDDEN", toStatus: "HIDDEN" },
    { id: id(942), result: "FAILED", code: "forbidden", fromStatus: "ACTIVE", toStatus: null },
  ] } } },
  { endpoint: "admin.moderation.polls.bulk", name: "stale", request: { body: { ids: [id(940), id(941), id(942)], action: "HIDE", reason: "Toplu moderasyon incelemesi", digest: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90" } }, status: 409, body: error("CONFLICT", "Seçilen kayıtlar önizlemeden sonra değişti; önizlemeyi yenile.", [{ code: "preview_stale" }]) },
  { endpoint: "admin.moderation.comments.bulkPreview", name: "ok", request: { query: { ids: [id(940), id(941), id(942), id(943)].join(","), action: "HIDE" } }, status: 200, body: { data: { kind: "comments", action: "HIDE", maxItems: 50, digest: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90", summary: { willChange: 1, noChange: 1, blocked: 2 }, approval: { required: false, threshold: 20, windowMinutes: 60, windowApplied: 3 }, items: [
    { id: id(940), label: "Bu karar doğru mu?", status: "ACTIVE", communityId: id(940), outcome: "WILL_CHANGE", blocked: null },
    { id: id(941), label: "Zaten gizli içerik", status: "HIDDEN", communityId: id(940), outcome: "NO_CHANGE", blocked: null },
    { id: id(942), label: null, status: "ACTIVE", communityId: id(941), outcome: "BLOCKED", blocked: "forbidden" },
    { id: id(943), label: null, status: null, communityId: null, outcome: "BLOCKED", blocked: "not_found" },
  ] } } },
  { endpoint: "admin.moderation.comments.bulk", name: "ok", request: { body: { ids: [id(940), id(941), id(942)], action: "HIDE", reason: "Toplu moderasyon incelemesi", digest: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90" } }, status: 200, body: { data: { batchId: id(950), summary: { total: 3, applied: 1, unchanged: 1, failed: 1 }, items: [
    { id: id(940), result: "APPLIED", code: null, fromStatus: "ACTIVE", toStatus: "HIDDEN" },
    { id: id(941), result: "UNCHANGED", code: null, fromStatus: "HIDDEN", toStatus: "HIDDEN" },
    { id: id(942), result: "FAILED", code: "forbidden", fromStatus: "ACTIVE", toStatus: null },
  ] } } },
  { endpoint: "admin.moderation.comments.bulk", name: "stale", request: { body: { ids: [id(940), id(941), id(942)], action: "HIDE", reason: "Toplu moderasyon incelemesi", digest: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90" } }, status: 409, body: error("CONFLICT", "Seçilen kayıtlar önizlemeden sonra değişti; önizlemeyi yenile.", [{ code: "preview_stale" }]) },
  { endpoint: "admin.moderation.polls.bulk", name: "rate-limited", request: { body: { ids: [id(940), id(941), id(942)], action: "HIDE", reason: "Toplu moderasyon incelemesi", digest: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90" } }, status: 429, body: error("RATE_LIMITED", "Çok fazla istek gönderdiniz. Lütfen biraz sonra tekrar deneyin.", [{ code: "retry_after_seconds", message: "900" }]) },
  { endpoint: "admin.moderation.polls.bulk", name: "approval-required", request: { body: { ids: [id(940), id(941), id(942)], action: "HIDE", reason: "Spam dalgası temizliği", digest: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90" } }, status: 202, body: { data: { id: id(960), kind: "polls", action: "HIDE", reason: "Spam dalgası temizliği", itemCount: 24, status: "PENDING", initiator: { id: id(7), username: "moderator", displayName: "Moderatör", avatarUrl: null }, createdAt: T0, expiresAt: T1, decidedBy: null, decidedAt: null, decisionReason: null, batchId: null } } },
  { endpoint: "admin.moderation.polls.bulk", name: "too-many-pending", request: { body: { ids: [id(940), id(941), id(942)], action: "HIDE", reason: "Spam dalgası temizliği", digest: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90" } }, status: 409, body: error("CONFLICT", "Bekleyen onay talebi sınırına ulaştın; önce bekleyenleri sonuçlandır veya geri çek.", [{ code: "too_many_pending" }]) },
  { endpoint: "admin.spamScores.list", name: "ok", request: {}, status: 200, body: page([{ userId: U2, username: "umit", score: 55, signals: { duplicatePosts: 2, comments24h: 14, youngBurst: 1, actionedReports: 0, hiddenContent: 0 }, computedAt: T1 }]) },
  { endpoint: "admin.moderation.bulkApprovals.list", name: "ok", request: {}, status: 200, body: { data: [{ id: id(960), kind: "polls", action: "HIDE", reason: "Spam dalgası temizliği", itemCount: 24, status: "PENDING", initiator: { id: id(7), username: "moderator", displayName: "Moderatör", avatarUrl: null }, createdAt: T0, expiresAt: T1, decidedBy: null, decidedAt: null, decisionReason: null, batchId: null }], page: { nextCursor: null, hasMore: false } } },
  { endpoint: "admin.moderation.bulkApprovals.get", name: "ok", request: { params: { id: id(960) } }, status: 200, body: { data: { id: id(960), kind: "polls", action: "HIDE", reason: "Spam dalgası temizliği", itemCount: 24, status: "PENDING", initiator: { id: id(7), username: "moderator", displayName: "Moderatör", avatarUrl: null }, createdAt: T0, expiresAt: T1, decidedBy: null, decidedAt: null, decisionReason: null, batchId: null, stale: false, items: [{ id: id(940), label: "Bu karar doğru mu?", status: "ACTIVE", communityId: id(940), outcome: "WILL_CHANGE", blocked: null }, { id: id(941), label: "Zaten gizli içerik", status: "HIDDEN", communityId: id(940), outcome: "NO_CHANGE", blocked: null }] } } },
  { endpoint: "admin.moderation.bulkApprovals.approve", name: "ok", request: { params: { id: id(960) }, body: { reason: "Kayıtları inceledim" } }, status: 200, body: { data: { approval: { id: id(960), kind: "polls", action: "HIDE", reason: "Spam dalgası temizliği", itemCount: 24, status: "APPROVED", initiator: { id: id(2), username: "moderator", displayName: "Moderatör", avatarUrl: null }, createdAt: T0, expiresAt: T1, decidedBy: { id: id(3), username: "admin", displayName: "Yönetici", avatarUrl: null }, decidedAt: T0, decisionReason: "Kayıtları inceledim", batchId: id(950) }, result: { batchId: id(950), summary: { total: 3, applied: 1, unchanged: 1, failed: 1 }, items: [
    { id: id(940), result: "APPLIED", code: null, fromStatus: "ACTIVE", toStatus: "HIDDEN" },
    { id: id(941), result: "UNCHANGED", code: null, fromStatus: "HIDDEN", toStatus: "HIDDEN" },
    { id: id(942), result: "FAILED", code: "forbidden", fromStatus: "ACTIVE", toStatus: null },
  ] } } } },
  { endpoint: "admin.moderation.bulkApprovals.approve", name: "stale", request: { params: { id: id(960) }, body: { reason: "Kayıtları inceledim" } }, status: 409, body: error("CONFLICT", "Kayıtlar talepten sonra değişti; talebi reddet ve yeniden başlat.", [{ code: "preview_stale" }]) },
  { endpoint: "admin.moderation.bulkApprovals.approve", name: "self-approval", request: { params: { id: id(960) }, body: { reason: "Kayıtları inceledim" } }, status: 403, body: error("FORBIDDEN", "Kendi talebini onaylayamazsın.", [{ code: "self_approval" }]) },
  { endpoint: "admin.moderation.bulkApprovals.approve", name: "stepup-required", request: { params: { id: id(960) }, body: { reason: "Kayıtları inceledim" } }, status: 403, body: error("FORBIDDEN", "Önce doğrulayıcı kodunla kimliğini doğrula.", [{ code: "stepup_required" }]) },
  { endpoint: "admin.moderation.bulkApprovals.approve", name: "closed", request: { params: { id: id(960) }, body: { reason: "Kayıtları inceledim" } }, status: 409, body: error("CONFLICT", "Bu talep artık açık değil.", [{ code: "closed" }]) },
  { endpoint: "admin.moderation.bulkApprovals.reject", name: "ok", request: { params: { id: id(960) }, body: { reason: "Kapsam fazla geniş" } }, status: 200, body: { data: { id: id(960), kind: "polls", action: "HIDE", reason: "Spam dalgası temizliği", itemCount: 24, status: "REJECTED", initiator: { id: id(2), username: "moderator", displayName: "Moderatör", avatarUrl: null }, createdAt: T0, expiresAt: T1, decidedBy: { id: id(3), username: "admin", displayName: "Yönetici", avatarUrl: null }, decidedAt: T0, decisionReason: "Kayıtları inceledim", batchId: null } } },
  { endpoint: "admin.moderation.bulkApprovals.cancel", name: "ok", request: { params: { id: id(960) }, body: { reason: "Vazgeçtim" } }, status: 200, body: { data: { id: id(960), kind: "polls", action: "HIDE", reason: "Spam dalgası temizliği", itemCount: 24, status: "CANCELED", initiator: { id: id(2), username: "moderator", displayName: "Moderatör", avatarUrl: null }, createdAt: T0, expiresAt: T1, decidedBy: { id: id(3), username: "admin", displayName: "Yönetici", avatarUrl: null }, decidedAt: T0, decisionReason: "Kayıtları inceledim", batchId: null } } },
  { endpoint: "admin.moderation.actions.undoPreview", name: "ok", request: { params: { id: id(61) } }, status: 200, body: { data: { actionId: id(61), kind: "polls", targetId: id(940), label: "Bu karar doğru mu?", originalAction: "CLOSE_COMMENTS", undoAction: "OPEN_COMMENTS", currentStatus: "ACTIVE", outcome: "WILL_UNDO", blocked: null, digest: "c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2" } } },
  { endpoint: "admin.moderation.actions.undoPreview", name: "superseded", request: { params: { id: id(62) } }, status: 200, body: { data: { actionId: id(62), kind: "polls", targetId: id(940), label: "Bu karar doğru mu?", originalAction: "HIDE", undoAction: "RESTORE", currentStatus: "LOCKED", outcome: "BLOCKED", blocked: "status_changed", digest: "c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2" } } },
  { endpoint: "admin.moderation.actions.undo", name: "ok", request: { params: { id: id(61) }, body: { reason: "Yanlış karar: yorumlar yeniden açılıyor", digest: "c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2" } }, status: 200, body: { data: { actionId: id(63), undoOfId: id(61), outcome: { id: id(940), status: "ACTIVE", trendExcluded: false, commentsClosed: false } } } },
  { endpoint: "admin.moderation.actions.undo", name: "stale", request: { params: { id: id(61) }, body: { reason: "Yanlış karar: yorumlar yeniden açılıyor", digest: "c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2" } }, status: 409, body: error("CONFLICT", "Kayıt önizlemeden sonra değişti; önizlemeyi yenile.", [{ code: "preview_stale" }]) },
  { endpoint: "admin.moderation.actions.undo", name: "superseded", request: { params: { id: id(62) }, body: { reason: "Yanlış karar: içerik geri açılıyor", digest: "c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2" } }, status: 409, body: error("CONFLICT", "Araya daha yeni bir karar girdi; bu karar geri alınamaz.", [{ code: "superseded" }]) },
  { endpoint: "admin.moderation.batches.undoPreview", name: "ok", request: { params: { id: id(950) } }, status: 200, body: { data: { batchId: id(950), kind: "polls", originalAction: "HIDE", digest: "b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1", summary: { willUndo: 1, blocked: 2, alreadyUndone: 1 }, items: [
    { id: id(940), label: "Bu karar doğru mu?", status: "HIDDEN", undoAction: "RESTORE", outcome: "WILL_UNDO", blocked: null },
    { id: id(941), label: "Başka bir karar", status: "ACTIVE", undoAction: "RESTORE", outcome: "BLOCKED", blocked: "status_changed" },
    { id: id(942), label: null, status: "HIDDEN", undoAction: "RESTORE", outcome: "BLOCKED", blocked: "forbidden" },
    { id: id(943), label: null, status: null, undoAction: null, outcome: "ALREADY_UNDONE", blocked: null },
  ] } } },
  { endpoint: "admin.moderation.batches.undoPreview", name: "nothing", request: { params: { id: id(950) } }, status: 409, body: error("CONFLICT", "Geri alınacak karar kalmadı.", [{ code: "nothing_to_undo" }]) },
  { endpoint: "admin.moderation.batches.undo", name: "ok", request: { params: { id: id(950) }, body: { reason: "Yanlış pozitif: kararlar geri alınıyor", digest: "b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1" } }, status: 200, body: { data: { batchId: id(951), undoOfId: id(950), summary: { total: 2, applied: 1, unchanged: 0, failed: 1 }, items: [
    { id: id(940), result: "APPLIED", code: null, undoAction: "RESTORE", fromStatus: "HIDDEN", toStatus: "ACTIVE" },
    { id: id(941), result: "FAILED", code: "superseded", undoAction: "RESTORE", fromStatus: "HIDDEN", toStatus: null },
  ] } } },
  { endpoint: "admin.moderation.batches.undo", name: "stale", request: { params: { id: id(950) }, body: { reason: "Yanlış pozitif: kararlar geri alınıyor", digest: "b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1" } }, status: 409, body: error("CONFLICT", "Kayıtlar önizlemeden sonra değişti; önizlemeyi yenile.", [{ code: "preview_stale" }]) },
  { endpoint: "admin.moderation.batches.undo", name: "not-undoable", request: { params: { id: id(951) }, body: { reason: "Yanlış pozitif: kararlar geri alınıyor", digest: "b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1" } }, status: 409, body: error("CONFLICT", "Geri alma partisi tekrar geri alınamaz; gerekirse yeni bir toplu işlem yapın.", [{ code: "not_undoable" }]) },
  { endpoint: "admin.moderation.batches.list", name: "ok", request: {}, status: 200, body: { data: [{ id: id(950), kind: "polls", action: "HIDE", reason: "Toplu moderasyon incelemesi", actor: { id: U1, username: "deniz", displayName: "Deniz", avatarUrl: null }, total: 3, applied: 1, unchanged: 1, failed: 1, createdAt: T0, finishedAt: T0, undoOfId: null, undone: 0, undoable: true }], page: { nextCursor: null, hasMore: false } } },
  { endpoint: "admin.communities.owner.put", name: "ok", request: { params: { id: id(940) }, body: { userId: U1, reason: "Topluluğu kuran kullanıcı sahip olarak atandı" } }, status: 200, body: { data: { owner: { id: U1, username: "deniz", displayName: "Deniz" } } } },
  { endpoint: "admin.communities.owner.put", name: "disabled", request: { params: { id: id(940) }, body: { userId: U1, reason: "Topluluğu kuran kullanıcı sahip olarak atandı" } }, status: 503, body: error("FEATURE_DISABLED", "Topluluk sahipliği şu an kapalı.") },
  { endpoint: "admin.communities.owner.put", name: "limit", request: { params: { id: id(940) }, body: { userId: U1, reason: "Topluluğu kuran kullanıcı sahip olarak atandı" } }, status: 409, body: error("CONFLICT", "Kullanıcı en çok 3 topluluğa sahip olabilir.", [{ code: "owner_limit" }]) },
  { endpoint: "admin.communities.owner.release", name: "ok", request: { params: { id: id(940) }, body: { reason: "Sahip hesabı bırakmak istedi" } }, status: 200, body: { data: { owner: null } } },
  { endpoint: "communities.owner.release", name: "ok", request: { params: { id: id(940) } }, status: 200, body: { data: { owner: null } } },
  { endpoint: "admin.communities.listAll", name: "ok", request: { query: { status: "ACTIVE" } }, status: 200, body: { data: [{ id: id(940), slug: "samsun-universitesi", name: "Samsun Üniversitesi", status: "ACTIVE", membersVisibility: "MEMBERS", members: 4, moderators: 1, polls: 6, createdAt: T0, owner: null, threshold: { state: "IN_PROGRESS", requestId: id(950), requiredMembers: 10, members: 4, approvedAt: T0, approvalDeadline: "2026-10-04T09:00:00.000Z", closedAt: null, daysLeft: 3 } }], page: { nextCursor: null, hasMore: false } } },
  { endpoint: "admin.communities.overview", name: "ok", request: { params: { id: id(940) } }, status: 200, body: { data: { ...{ id: id(940), slug: "samsun-universitesi", name: "Samsun Üniversitesi", status: "ACTIVE", membersVisibility: "MEMBERS", members: 4, moderators: 1, polls: 6, createdAt: T0, owner: null, threshold: { state: "IN_PROGRESS", requestId: id(950), requiredMembers: 10, members: 4, approvedAt: T0, approvalDeadline: "2026-10-04T09:00:00.000Z", closedAt: null, daysLeft: 3 } }, description: "Kampüs kararları", createdBy: { id: U1, username: "deniz", displayName: "Deniz" }, impact: { members: 4, moderators: 1, polls: 6, activePolls: 5, openPolls: 3, comments: 12, openReports: 1 }, recentChanges: [{ at: T0, action: "community.update", operation: "update", reason: "Kurallar güncellendi", actor: { id: U1, username: "deniz", displayName: "Deniz" } }] } } },
  { endpoint: "admin.communities.members", name: "ok", request: { params: { id: id(940) }, query: { q: "den" } }, status: 200, body: { data: [{ user: { id: U1, username: "deniz", displayName: "Deniz", avatarUrl: null }, role: "MEMBER", joinedAt: T0 }], page: { nextCursor: null, hasMore: false } } },
  { endpoint: "admin.users.contentJobs.preview", name: "ok", request: { params: { id: U1 }, query: { action: "HIDE", scope: "all" } }, status: 200, body: { data: { action: "HIDE", scope: "all", affected: { polls: 2, comments: 5 }, total: 7, cutoffAt: T0, maxItems: 500 } } },
  { endpoint: "admin.users.contentJobs.create", name: "ok", request: { params: { id: U1 }, body: { action: "HIDE", scope: "all", cutoffAt: T0, expected: { polls: 2, comments: 5 }, reason: "Spam hesabı: tüm içerik gizlensin" } }, status: 202, body: { data: { id: id(910), kind: "HIDE", status: "QUEUED", scope: "all", reason: "Spam hesabı: tüm içerik gizlensin", expected: { polls: 2, comments: 5 }, applied: 0, unchanged: 0, failed: 0, skipped: 0, failure: null, undoOfId: null, canUndo: false, createdAt: T0, startedAt: null, finishedAt: null } } },
  { endpoint: "admin.users.contentJobs.create", name: "stale", request: { params: { id: U1 }, body: { action: "HIDE", scope: "all", cutoffAt: T0, expected: { polls: 2, comments: 5 }, reason: "Spam hesabı: tüm içerik gizlensin" } }, status: 409, body: error("CONFLICT", "Önizleme eskidi; sayılar değişti. Önizlemeyi yenile.", [{ code: "preview_stale" }]) },
  { endpoint: "admin.users.contentJobs.list", name: "ok", request: { params: { id: U1 } }, status: 200, body: { data: [{ id: id(910), kind: "HIDE", status: "DONE", scope: "all", reason: "Spam hesabı: tüm içerik gizlensin", expected: { polls: 2, comments: 5 }, applied: 7, unchanged: 0, failed: 0, skipped: 0, failure: null, undoOfId: null, canUndo: true, createdAt: T0, startedAt: T0, finishedAt: T0 }] } },
  { endpoint: "admin.users.contentJobs.undo", name: "ok", request: { params: { id: U1, jobId: id(910) }, body: { reason: "Hesap yanlışlıkla işaretlenmişti" } }, status: 202, body: { data: { ...{ id: id(910), kind: "HIDE", status: "DONE", scope: "all", reason: "Spam hesabı: tüm içerik gizlensin", expected: { polls: 2, comments: 5 }, applied: 7, unchanged: 0, failed: 0, skipped: 0, failure: null, undoOfId: null, canUndo: true, createdAt: T0, startedAt: T0, finishedAt: T0 }, id: id(911), kind: "UNDO", status: "QUEUED", applied: 0, canUndo: false, undoOfId: id(910), startedAt: null, finishedAt: null } } },
  { endpoint: "admin.users.contentJobs.cancel", name: "ok", request: { params: { id: U1, jobId: id(910) }, body: { reason: "Yanlış hesap seçilmiş" } }, status: 200, body: { data: { ...{ id: id(910), kind: "HIDE", status: "DONE", scope: "all", reason: "Spam hesabı: tüm içerik gizlensin", expected: { polls: 2, comments: 5 }, applied: 7, unchanged: 0, failed: 0, skipped: 0, failure: null, undoOfId: null, canUndo: true, createdAt: T0, startedAt: T0, finishedAt: T0 }, status: "CANCELLED", canUndo: true } } },
  { endpoint: "admin.users.dataExports.create", name: "ok", request: { params: { id: U1 }, body: { reason: "KVKK erişim talebi, kimlik destek kanalında doğrulandı" } }, status: 202, body: { data: { id: id(900), status: "PENDING", requestedAt: T0, readyAt: null, expiresAt: null, sizeBytes: null, failure: null, deliveredAt: null, downloadCount: 0 } } },
  { endpoint: "admin.users.dataExports.create", name: "restricted", request: { params: { id: U1 }, body: { reason: "KVKK erişim talebi, kimlik destek kanalında doğrulandı" } }, status: 409, body: error("CONFLICT", "Kısıtlı hesap veri paketini indiremez.", [{ code: "account_restricted" }]) },
  { endpoint: "admin.users.dataExports.list", name: "ok", request: { params: { id: U1 } }, status: 200, body: { data: [{ id: id(900), status: "READY", requestedAt: T0, readyAt: T0, expiresAt: "2026-10-04T09:00:00.000Z", sizeBytes: 18432, failure: null, deliveredAt: null, downloadCount: 0 }] } },
  { endpoint: "admin.users.erasure.preview", name: "ok", request: { params: { id: U1 } }, status: 200, body: { data: { userId: U1, username: "deniz", anonymized: false, anonymizedAt: null, canAnonymize: true, blockers: [], legalHold: null, willRemove: { polls: 4, comments: 12, media: 1, sessions: 2, dataExports: 0, avatar: 1, communityMemberships: 3, ownedCommunities: 1, pendingCommunityRequests: 0, preferences: 7 }, willRetain: { polls: 0, comments: 0, votes: 30, reportsFiled: 1 } } } },
  { endpoint: "admin.users.erasure.preview", name: "blocked", request: { params: { id: U1 } }, status: 200, body: { data: { userId: U1, username: "deniz", anonymized: false, anonymizedAt: null, canAnonymize: false, blockers: ["legal_hold", "active_sanction"], legalHold: { id: id(901), reason: "Devam eden hukuki süreç nedeniyle saklama", placedAt: T0, placedById: id(2) }, willRemove: { polls: 4, comments: 12, media: 1, sessions: 0, dataExports: 0, avatar: 0, communityMemberships: 0, ownedCommunities: 0, pendingCommunityRequests: 0, preferences: 0 }, willRetain: { polls: 0, comments: 0, votes: 30, reportsFiled: 1 } } } },
  { endpoint: "admin.users.erasure.create", name: "ok", request: { params: { id: U1 }, body: { reason: "KVKK silme talebi; kimlik destek kanalında doğrulandı", confirmUsername: "deniz" } }, status: 200, body: { data: { status: "anonymized", anonymizedAt: T0 } } },
  { endpoint: "admin.users.erasure.create", name: "unchanged", request: { params: { id: U1 }, body: { reason: "KVKK silme talebi; kimlik destek kanalında doğrulandı", confirmUsername: "deniz" } }, status: 200, body: { data: { status: "unchanged", anonymizedAt: T0 } } },
  { endpoint: "admin.users.erasure.create", name: "mismatch", request: { params: { id: U1 }, body: { reason: "KVKK silme talebi; kimlik destek kanalında doğrulandı", confirmUsername: "baska" } }, status: 409, body: error("CONFLICT", "Yazılı teyit hesabın kullanıcı adıyla eşleşmiyor; hiçbir şey değişmedi.", [{ code: "confirmation_mismatch" }]) },
  { endpoint: "admin.users.erasure.create", name: "legal-hold", request: { params: { id: U1 }, body: { reason: "KVKK silme talebi; kimlik destek kanalında doğrulandı", confirmUsername: "deniz" } }, status: 409, body: error("CONFLICT", "Hesapta yasal saklama var; kaldırılana kadar anonimleştirilemez.", [{ code: "legal_hold" }]) },
  { endpoint: "admin.users.legalHold.put", name: "ok", request: { params: { id: U1 }, body: { reason: "Devam eden hukuki süreç nedeniyle saklama" } }, status: 200, body: { data: { legalHold: { id: id(901), reason: "Devam eden hukuki süreç nedeniyle saklama", placedAt: T0, placedById: id(2) } } } },
  { endpoint: "admin.users.legalHold.put", name: "deleted", request: { params: { id: U1 }, body: { reason: "Devam eden hukuki süreç nedeniyle saklama" } }, status: 409, body: error("CONFLICT", "Anonimleştirilmiş hesaba yasal saklama konmaz.", [{ code: "user_deleted" }]) },
  { endpoint: "admin.users.legalHold.release", name: "ok", request: { params: { id: U1 }, body: { reason: "Hukuki süreç sona erdi" } }, status: 200, body: { data: { legalHold: null } } },
  { endpoint: "admin.users.dataExports.deliver", name: "ok", request: { params: { id: U1, exportId: id(900) }, body: { reason: "Kimlik doğrulandı, paket kullanıcıya gönderilsin" } }, status: 202, body: { data: { sent: true, linkExpiresAt: "2026-09-28T09:00:00.000Z" } } },
  { endpoint: "admin.users.dataExports.deliver", name: "not-ready", request: { params: { id: U1, exportId: id(900) }, body: { reason: "Kimlik doğrulandı, paket kullanıcıya gönderilsin" } }, status: 409, body: error("CONFLICT", "Paket henüz hazır değil.", [{ code: "not_ready" }]) },
  { endpoint: "dataExports.download", name: "ok", request: { body: { token: "bXlfZXhwb3J0X3Rva2VuX2Zvcl9maXh0dXJlcw" } }, status: 200, body: { data: { schemaVersion: 1, generatedAt: T0, profile: { id: U1, username: "deniz" }, collections: { polls: [], comments: [] } } } },
  { endpoint: "dataExports.download", name: "invalid-token", request: { body: { token: "bXlfZXhwb3J0X3Rva2VuX2Zvcl9maXh0dXJlcw" } }, status: 400, body: error("TOKEN_INVALID_OR_EXPIRED", "Bağlantı geçersiz veya süresi dolmuş.") },
  { endpoint: "admin.users.passwordReset.send", name: "ok", request: { params: { id: U1 }, body: { reason: "Kullanıcı erişimini kaybetti, kimlik doğrulandı" } }, status: 202, body: { data: { sent: true, expiresAt: "2026-09-27T13:00:00.000Z" } } },
  { endpoint: "admin.users.passwordReset.send", name: "banned", request: { params: { id: U1 }, body: { reason: "Kullanıcı erişimini kaybetti, kimlik doğrulandı" } }, status: 409, body: error("CONFLICT", "Yasaklı hesaba şifre sıfırlama bağlantısı gönderilemez.", [{ code: "user_banned" }]) },
  { endpoint: "admin.users.sessions.list", name: "ok", request: { params: { id: U1 } }, status: 200, body: { data: [], page: { nextCursor: null, hasMore: false } } },
  { endpoint: "admin.users.sessions.revoke", name: "ok", request: { params: { id: U1 }, body: { reason: "Şüpheli giriş nedeniyle oturumlar kapatıldı" } }, status: 200, body: { data: { revokedCount: 2 } } },
  // ── auth ──
  { endpoint: "auth.register", name: "ok", request: { body: { email: "yeni@example.test", username: "yeni_kullanici", displayName: "Yeni", password: "cok-guclu-sifre" } }, status: 202, body: data({ status: "VERIFICATION_SENT" }) },
  { endpoint: "auth.register", name: "username-taken", request: { body: { email: "a@example.test", username: "deniz", displayName: "D", password: "cok-guclu-sifre" } }, status: 409, body: error("USERNAME_TAKEN", "Bu kullanıcı adı alınmış.", [{ field: "username", code: "taken" }]) },
  { endpoint: "auth.login", name: "ok", request: { body: { email: "umit@example.test", password: "cok-guclu-sifre" } }, status: 200, body: data(me) },
  { endpoint: "auth.login", name: "invalid", request: { body: { email: "umit@example.test", password: "yanlis" } }, status: 401, body: error("INVALID_CREDENTIALS", "E-posta veya şifre hatalı.") },
  { endpoint: "auth.login", name: "banned", request: { body: { email: "umit@example.test", password: "cok-guclu-sifre" } }, status: 403, body: error("ACCOUNT_RESTRICTED", "Hesabınız askıya alındı.", [{ code: "login" }]) },
  { endpoint: "auth.logout", name: "ok", status: 204, body: null },
  { endpoint: "auth.email.verify", name: "ok", request: { body: { token: "tok_abcdefghijklmnopqrstuvwxyz" } }, status: 200, body: data({ verified: true }) },
  { endpoint: "auth.email.verify", name: "expired", request: { body: { token: "tok_abcdefghijklmnopqrstuvwxyz" } }, status: 400, body: error("TOKEN_INVALID_OR_EXPIRED", "Bağlantının süresi dolmuş.") },
  { endpoint: "auth.email.resend", name: "ok", status: 202, body: null },
  { endpoint: "auth.password.forgot", name: "ok", request: { body: { email: "kim@example.test" } }, status: 202, body: null },
  { endpoint: "auth.password.reset", name: "ok", request: { body: { token: "tok_abcdefghijklmnopqrstuvwxyz", password: "yeni-guclu-sifre" } }, status: 204, body: null },
  { endpoint: "me.deletion.preview", name: "ok", request: {}, status: 200, body: { data: { username: "deniz", enabled: true, canRequest: true, blockers: [], mfaRequired: false, request: null, willRemove: { polls: 4, comments: 12, media: 2, sessions: 2, dataExports: 0, avatar: 1, communityMemberships: 3, ownedCommunities: 1, pendingCommunityRequests: 0, preferences: 7 }, willRetain: { polls: 0, comments: 0, votes: 30, reportsFiled: 1 } } } },
  { endpoint: "me.deletion.preview", name: "pending", request: {}, status: 200, body: { data: { username: "deniz", enabled: true, canRequest: true, blockers: [], mfaRequired: true, request: { id: id(920), status: "OPEN", expiresAt: "2026-09-28T09:00:00.000Z", createdAt: T0, finishedAt: null, failure: null }, willRemove: { polls: 4, comments: 12, media: 2, sessions: 2, dataExports: 0, avatar: 1, communityMemberships: 3, ownedCommunities: 1, pendingCommunityRequests: 0, preferences: 7 }, willRetain: { polls: 0, comments: 0, votes: 30, reportsFiled: 1 } } } },
  { endpoint: "me.deletion.preview", name: "blocked", request: {}, status: 200, body: { data: { username: "deniz", enabled: true, canRequest: false, blockers: ["legal_hold"], mfaRequired: false, request: null, willRemove: { polls: 4, comments: 12, media: 2, sessions: 2, dataExports: 0, avatar: 1, communityMemberships: 3, ownedCommunities: 1, pendingCommunityRequests: 0, preferences: 7 }, willRetain: { polls: 0, comments: 0, votes: 30, reportsFiled: 1 } } } },
  { endpoint: "me.deletion.request", name: "ok", request: { body: { password: "guclu-bir-sifre-1", confirmUsername: "deniz" } }, status: 202, body: { data: { status: "CONFIRMATION_SENT", expiresAt: "2026-09-28T09:00:00.000Z" } } },
  { endpoint: "me.deletion.request", name: "wrong-password", request: { body: { password: "yanlis-parola-123", confirmUsername: "deniz" } }, status: 401, body: error("INVALID_CREDENTIALS", "Parola hatalı.") },
  { endpoint: "me.deletion.request", name: "mismatch", request: { body: { password: "guclu-bir-sifre-1", confirmUsername: "baska" } }, status: 409, body: error("CONFLICT", "Yazdığın kullanıcı adı hesabınkiyle eşleşmiyor; hiçbir şey değişmedi.", [{ code: "confirmation_mismatch" }]) },
  { endpoint: "me.deletion.request", name: "mfa-required", request: { body: { password: "guclu-bir-sifre-1", confirmUsername: "deniz" } }, status: 409, body: error("CONFLICT", "Hesabı silmeden önce bu oturumda MFA ile yeniden doğrula.", [{ code: "mfa_required" }]) },
  { endpoint: "me.deletion.request", name: "disabled", request: { body: { password: "guclu-bir-sifre-1", confirmUsername: "deniz" } }, status: 503, body: error("FEATURE_DISABLED", "Hesap silme şu an kapalı.") },
  { endpoint: "me.deletion.cancel", name: "ok", request: {}, status: 200, body: { data: { cancelled: true } } },
  { endpoint: "auth.deletion.confirm", name: "deleted", request: { body: { token: "bXlfZGVsZXRpb25fdG9rZW5fZm9yX2ZpeHR1cmVz" } }, status: 200, body: { data: { status: "deleted" } } },
  { endpoint: "auth.deletion.confirm", name: "unchanged", request: { body: { token: "bXlfZGVsZXRpb25fdG9rZW5fZm9yX2ZpeHR1cmVz" } }, status: 200, body: { data: { status: "unchanged" } } },
  { endpoint: "auth.deletion.confirm", name: "invalid", request: { body: { token: "bXlfZGVsZXRpb25fdG9rZW5fZm9yX2ZpeHR1cmVz" } }, status: 400, body: error("TOKEN_INVALID_OR_EXPIRED", "Bağlantı geçersiz veya süresi dolmuş.") },
  { endpoint: "auth.deletion.confirm", name: "blocked", request: { body: { token: "bXlfZGVsZXRpb25fdG9rZW5fZm9yX2ZpeHR1cmVz" } }, status: 409, body: error("CONFLICT", "Hesabın üzerinde bir saklama yükümlülüğü var; şu an silinemez. Destek ile iletişime geç.", [{ code: "legal_hold" }]) },
  { endpoint: "auth.deletion.cancel", name: "ok", request: { body: { token: "bXlfZGVsZXRpb25fdG9rZW5fZm9yX2ZpeHR1cmVz" } }, status: 200, body: { data: { cancelled: true } } },
  { endpoint: "auth.deletion.cancel", name: "already-deleted", request: { body: { token: "bXlfZGVsZXRpb25fdG9rZW5fZm9yX2ZpeHR1cmVz" } }, status: 409, body: error("CONFLICT", "Hesap zaten silinmiş; bu işlem geri alınamaz.", [{ code: "already_deleted" }]) },
  { endpoint: "me.emailChange.request", name: "ok", request: { body: { newEmail: "yeni@example.test", password: "guclu-bir-sifre-1" } }, status: 202, body: { data: { status: "VERIFICATION_SENT", expiresAt: "2026-09-28T09:00:00.000Z" } } },
  { endpoint: "me.emailChange.request", name: "wrong-password", request: { body: { newEmail: "yeni@example.test", password: "yanlis-parola-123" } }, status: 401, body: error("INVALID_CREDENTIALS", "Parola hatalı.") },
  { endpoint: "me.emailChange.request", name: "disabled", request: { body: { newEmail: "yeni@example.test", password: "guclu-bir-sifre-1" } }, status: 503, body: error("FEATURE_DISABLED", "E-posta değişimi şu an kapalı.") },
  { endpoint: "me.emailChange.request", name: "same-email", request: { body: { newEmail: "deniz@example.test", password: "guclu-bir-sifre-1" } }, status: 409, body: error("CONFLICT", "Yeni e-posta adresi mevcut adresle aynı.", [{ code: "same_email" }]) },
  { endpoint: "me.emailChange.get", name: "open", request: {}, status: 200, body: { data: { id: id(910), origin: "USER", status: "OPEN", newEmailMasked: "y***@example.test", requiresOld: true, newConfirmed: true, oldConfirmed: false, expiresAt: "2026-09-28T09:00:00.000Z", createdAt: T0, finishedAt: null, failure: null } } },
  { endpoint: "me.emailChange.get", name: "none", request: {}, status: 200, body: { data: null } },
  { endpoint: "me.emailChange.cancel", name: "ok", request: {}, status: 200, body: { data: { cancelled: true } } },
  { endpoint: "auth.emailChange.confirm", name: "waiting", request: { body: { token: "bXlfZW1haWxfY2hhbmdlX3Rva2VuX2Zvcl9maXh0dXJlcw" } }, status: 200, body: { data: { status: "waiting", step: "new" } } },
  { endpoint: "auth.emailChange.confirm", name: "applied", request: { body: { token: "bXlfZW1haWxfY2hhbmdlX3Rva2VuX2Zvcl9maXh0dXJlcw" } }, status: 200, body: { data: { status: "applied", step: "old" } } },
  { endpoint: "auth.emailChange.confirm", name: "invalid", request: { body: { token: "bXlfZW1haWxfY2hhbmdlX3Rva2VuX2Zvcl9maXh0dXJlcw" } }, status: 400, body: error("TOKEN_INVALID_OR_EXPIRED", "Bağlantı geçersiz veya süresi dolmuş.") },
  { endpoint: "auth.emailChange.confirm", name: "taken", request: { body: { token: "bXlfZW1haWxfY2hhbmdlX3Rva2VuX2Zvcl9maXh0dXJlcw" } }, status: 409, body: error("CONFLICT", "Yeni e-posta adresi bu arada başka bir hesapta kullanıldı; talep sonlandı.", [{ code: "email_taken" }]) },
  { endpoint: "auth.emailChange.deny", name: "ok", request: { body: { token: "bXlfZW1haWxfY2hhbmdlX3Rva2VuX2Zvcl9maXh0dXJlcw" } }, status: 200, body: { data: { denied: true } } },
  { endpoint: "auth.emailChange.deny", name: "already-applied", request: { body: { token: "bXlfZW1haWxfY2hhbmdlX3Rva2VuX2Zvcl9maXh0dXJlcw" } }, status: 409, body: error("CONFLICT", "E-posta zaten değiştirilmiş; destek ile iletişime geç.", [{ code: "already_applied" }]) },
  { endpoint: "admin.users.emailChange.start", name: "ok", request: { params: { id: U1 }, body: { newEmail: "yeni@example.test", reason: "Eski adrese erişim kaybı; kimlik destek kanalında doğrulandı" } }, status: 202, body: { data: { status: "VERIFICATION_SENT", expiresAt: "2026-09-28T09:00:00.000Z" } } },
  { endpoint: "admin.users.emailChange.start", name: "request-open", request: { params: { id: U1 }, body: { newEmail: "yeni@example.test", reason: "Eski adrese erişim kaybı; kimlik destek kanalında doğrulandı" } }, status: 409, body: error("CONFLICT", "Hesapta açık bir e-posta değişimi talebi var; önce iptal et.", [{ code: "request_open" }]) },
  { endpoint: "admin.users.emailChange.list", name: "ok", request: { params: { id: U1 } }, status: 200, body: { data: [{ id: id(910), origin: "USER", status: "OPEN", newEmailMasked: "y***@example.test", requiresOld: true, newConfirmed: true, oldConfirmed: false, expiresAt: "2026-09-28T09:00:00.000Z", createdAt: T0, finishedAt: null, failure: null }] } },
  { endpoint: "admin.users.emailChange.cancel", name: "ok", request: { params: { id: U1 }, body: { reason: "Destek talebi vazgeçildi" } }, status: 200, body: { data: { cancelled: true } } },
  { endpoint: "me.adultDeclaration.confirm", name: "ok", request: { body: { adultConfirmed: true } }, status: 200, body: data({ declaredAt: T1 }) },
  { endpoint: "me.mfa.status", name: "ok", status: 200, body: data({ enabled: false, stepUpExpiresAt: null }) },
  { endpoint: "me.mfa.setup", name: "ok", request: { body: { password: "correct-password123" } }, status: 200, body: data({ secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", uri: "otpauth://totp/KararVer%3Atest%40example.test?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=KararVer&algorithm=SHA1&digits=6&period=30", expiresAt: T1 }) },
  { endpoint: "me.mfa.confirm", name: "ok", request: { body: { code: "123456" } }, status: 200, body: data({ enabled: true, recoveryCodes: Array.from({ length: 10 }, (_, i) => i.toString(16).padStart(32, "0")) }) },
  { endpoint: "me.mfa.recover", name: "ok", request: { body: { password: "correct-password123", code: "abcdef0123456789abcdef0123456789" } }, status: 200, body: data({ stepUpExpiresAt: T1 }) },
  { endpoint: "me.mfa.reenroll.begin", name: "ok", request: { body: { password: "correct-password123" } }, status: 200, body: data({ secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", uri: "otpauth://totp/KararVer%3Atest%40example.test?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=KararVer&algorithm=SHA1&digits=6&period=30", expiresAt: T1 }) },
  { endpoint: "me.mfa.reenroll.begin", name: "stepup-required", request: { body: { password: "correct-password123" } }, status: 403, body: error("FORBIDDEN", "Önce doğrulayıcı kodunla kimliğini doğrula.", [{ code: "stepup_required" }]) },
  { endpoint: "me.mfa.reenroll.confirm", name: "ok", request: { body: { code: "123456" } }, status: 200, body: data({ enabled: true, recoveryCodes: Array.from({ length: 10 }, (_, i) => (i + 10).toString(16).padStart(32, "0")) }) },
  { endpoint: "me.mfa.stepup", name: "ok", request: { body: { code: "123456" } }, status: 200, body: data({ stepUpExpiresAt: T1 }) },
  { endpoint: "me.get", name: "ok", status: 200, body: data(me) },
  { endpoint: "me.get", name: "guest", status: 401, body: error("UNAUTHENTICATED", "Giriş yapmanız gerekiyor.") },
  { endpoint: "me.update", name: "ok", request: { body: { bio: "Araba meraklısı" } }, status: 200, body: data({ ...me, bio: "Araba meraklısı" }) },

  // ── polls ──
  { endpoint: "polls.create", name: "poll", request: { body: createPoll }, status: 201, body: data(detail(emptyResults, authorViewer, { contentLocked: false, commentCount: 0 })) },
  { endpoint: "polls.create", name: "discussion", request: { body: { kind: "DISCUSSION", title: "Bu bütçeyle hangi arabayı almalıyım?", categoryId: CAT } }, status: 201, body: data(discussion) },
  { endpoint: "polls.create", name: "insufficient-points", request: { body: createPoll }, status: 409, body: error("INSUFFICIENT_POINTS", "Yayın için yeterli puanınız yok.", [{ code: "balance", message: "0/10" }]) },
  { endpoint: "polls.create", name: "cooldown", request: { body: createPoll }, status: 429, body: error("PUBLISH_COOLDOWN", "Yeni gönderi için biraz beklemelisiniz.") },
  { endpoint: "polls.create", name: "missing-key", request: { body: createPoll }, status: 400, body: error("IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key başlığı gerekli.") },
  { endpoint: "polls.create", name: "unverified", request: { body: createPoll }, status: 403, body: error("EMAIL_NOT_VERIFIED", "Önce e-postanızı doğrulayın.") },
  { endpoint: "polls.get", name: "guest-hidden", request: { params: pollParams }, status: 200, body: data(detail(hidden)) },
  { endpoint: "polls.get", name: "author-sees-results", request: { params: pollParams }, status: 200, body: data(detail(visible, authorViewer)) },
  { endpoint: "polls.get", name: "unverified-cannot-vote", request: { params: pollParams }, status: 200, body: data(detail(hidden, { ...viewer(null), canVote: false, voteBlockedReason: "EMAIL_NOT_VERIFIED" })) },
  { endpoint: "polls.get", name: "voter-visible", request: { params: pollParams }, status: 200, body: data(detail(visible, viewer(OPT_A))) },
  { endpoint: "polls.get", name: "closed-visible-to-guest", request: { params: pollParams }, status: 200, body: data(detail(visible, guestViewer, { closed: true, closedAt: T1 })) },
  { endpoint: "polls.get", name: "discussion", request: { params: { id: DISC } }, status: 200, body: data(discussion) },
  { endpoint: "polls.get", name: "not-found", request: { params: pollParams }, status: 404, body: error("NOT_FOUND", "İçerik bulunamadı.") },
  { endpoint: "polls.lookup", name: "ok", request: { query: { publicId: "ab12cd34" } }, status: 200, body: data(detail(hidden)) },
  { endpoint: "polls.update", name: "ok", request: { params: pollParams, body: { extraInfo: "Ekspertiz raporu var." } }, status: 200, body: data(detail(visible, authorViewer, { extraInfo: "Ekspertiz raporu var." })) },
  { endpoint: "polls.update", name: "locked", request: { params: pollParams, body: { title: "Başlığı sonradan değiştirmek istiyorum" } }, status: 409, body: error("POLL_CONTENT_LOCKED", "İlk oydan sonra soru, açıklama ve seçenekler değiştirilemez.") },
  { endpoint: "polls.close", name: "ok", request: { params: pollParams }, status: 200, body: data(detail(visible, authorViewer, { closed: true, closedAt: T1 })) },
  { endpoint: "polls.delete", name: "ok", request: { params: pollParams }, status: 204, body: null },
  { endpoint: "polls.addenda.create", name: "ok", request: { params: pollParams, body: { body: "Satıcı 1.200.000'e indi." } }, status: 201, body: data({ id: id(22), body: "Satıcı 1.200.000'e indi.", createdAt: T1 }) },
  { endpoint: "votes.put", name: "self-vote-forbidden", request: { params: pollParams, body: { optionId: OPT_A } }, status: 403, body: error("SELF_VOTE_FORBIDDEN", "Kendi anketinize oy veremezsiniz.") },
  { endpoint: "votes.put", name: "first-vote", request: { params: pollParams, body: { optionId: OPT_A } }, status: 201, body: data({ vote: { optionId: OPT_A, changeCount: 0, updatedAt: T1 }, results: visible }) },
  { endpoint: "votes.put", name: "same-option-retry", request: { params: pollParams, body: { optionId: OPT_A } }, status: 200, body: data({ vote: { optionId: OPT_A, changeCount: 0, updatedAt: T1 }, results: visible }) },
  { endpoint: "votes.put", name: "change", request: { params: pollParams, body: { optionId: OPT_B } }, status: 200, body: data({ vote: { optionId: OPT_B, changeCount: 1, updatedAt: T1 }, results: visible }) },
  { endpoint: "votes.put", name: "change-disabled", request: { params: pollParams, body: { optionId: OPT_B } }, status: 409, body: error("VOTE_CHANGE_DISABLED", "Oy değiştirme kapalı.") },
  { endpoint: "votes.put", name: "closed", request: { params: pollParams, body: { optionId: OPT_A } }, status: 409, body: error("POLL_CLOSED", "Anket kapandı.") },
  { endpoint: "votes.put", name: "invalidated", request: { params: pollParams, body: { optionId: OPT_A } }, status: 409, body: error("VOTE_INVALIDATED", "Bu anketteki oyunuz geçersiz sayıldı.") },
  { endpoint: "votes.put", name: "discussion", request: { params: { id: DISC }, body: { optionId: OPT_A } }, status: 409, body: error("NOT_A_POLL", "Bu gönderide oylama yok.") },
  { endpoint: "votes.put", name: "foreign-option", request: { params: pollParams, body: { optionId: id(99) } }, status: 400, body: error("VALIDATION_ERROR", "Geçersiz seçenek.", [{ field: "optionId", code: "not_in_poll" }]) },
  { endpoint: "reactions.poll.put", name: "like", request: { params: pollParams, body: { value: "LIKE" } }, status: 200, body: data({ likes: 5, dislikes: 1, viewer: "LIKE" }) },
  { endpoint: "reactions.poll.delete", name: "ok", request: { params: pollParams }, status: 200, body: data({ likes: 4, dislikes: 1, viewer: null }) },
  { endpoint: "polls.history", name: "visible", request: { params: pollParams }, status: 200, body: data({ visible: true, days: [{ localDate: "2026-09-27", pollDay: 0, total: 10, options: visible.options }] }) },
  { endpoint: "polls.history", name: "hidden", request: { params: pollParams }, status: 200, body: data({ visible: false }) },

  // ── comments ──
  { endpoint: "comments.list", name: "ok", request: { params: pollParams, query: { sort: "top" } }, status: 200, body: page([comment()], "eyJ2IjoxfQ") },
  { endpoint: "comments.list", name: "tombstone", request: { params: pollParams }, status: 200, body: page([comment({ body: null, deleted: true, author: null })]) },
  { endpoint: "comments.replies", name: "ok", request: { params: { id: COMMENT } }, status: 200, body: page([comment({ id: REPLY, parentId: COMMENT, replyCount: 0 })]) },
  { endpoint: "comments.create", name: "alternative", request: { params: pollParams, body: { body: "Bu bütçeyle 2020 model de bakılabilir.", kind: "ALTERNATIVE" } }, status: 201, body: data(comment({ kind: "ALTERNATIVE", replyCount: 0, body: "Bu bütçeyle 2020 model de bakılabilir." })) },
  { endpoint: "comments.create", name: "depth", request: { params: pollParams, body: { body: "Cevaba cevap", parentId: REPLY } }, status: 400, body: error("COMMENT_DEPTH_EXCEEDED", "Cevaplara cevap verilemez.", [{ field: "parentId", code: "depth" }]) },
  { endpoint: "comments.create", name: "disabled", request: { params: pollParams, body: { body: "Merhaba" } }, status: 409, body: error("COMMENTS_DISABLED", "Bu gönderide yorumlar kapalı.") },
  { endpoint: "comments.update", name: "ok", request: { params: { id: COMMENT }, body: { body: "Düzeltme: sol çamurluk." } }, status: 200, body: data(comment({ body: "Düzeltme: sol çamurluk.", editedAt: T1 })) },
  { endpoint: "comments.delete", name: "ok", request: { params: { id: COMMENT } }, status: 204, body: null },
  { endpoint: "reactions.comment.put", name: "dislike", request: { params: { id: COMMENT }, body: { value: "DISLIKE" } }, status: 200, body: data({ likes: 2, dislikes: 1, viewer: "DISLIKE" }) },
  { endpoint: "reactions.comment.delete", name: "ok", request: { params: { id: COMMENT } }, status: 200, body: data({ likes: 2, dislikes: 0, viewer: null }) },

  // ── discovery ──
  { endpoint: "feed.list", name: "guest", request: { query: { tab: "new", limit: "2" } }, status: 200, body: page([card(hidden), { ...card(null), id: DISC, kind: "DISCUSSION", closesAt: null }], "eyJ2IjoxLCJrIjpbXX0") },
  { endpoint: "feed.list", name: "empty", request: { query: {} }, status: 200, body: page([]) },
  { endpoint: "feed.list", name: "bad-cursor", request: { query: { cursor: "eski" } }, status: 400, body: error("INVALID_CURSOR", "Sayfa bilgisi geçersiz; baştan yükleyin.") },
  { endpoint: "search.query", name: "ok", request: { query: { q: "isik" } }, status: 200, body: page([{ type: "poll", poll: card(hidden) }]) },
  { endpoint: "search.query", name: "users", request: { query: { q: "den", type: "users" } }, status: 200, body: page([{ type: "user", user: deniz }]) },
  { endpoint: "categories.list", name: "ok", status: 200, body: data([category]) },
  { endpoint: "trends.list", name: "movers", request: { params: { format: "WEEKLY_MOVERS" } }, status: 200, body: { data: [{ rank: 1, poll: card(visible), movement: { optionId: OPT_A, fromPercent: 82, toPercent: 46, deltaPoints: -36, sampleFrom: 50, sampleTo: 42, windowFromEnd: "2026-09-19T21:00:00.000Z", windowToEnd: "2026-09-26T21:00:00.000Z" } }], page: { nextCursor: null, hasMore: false }, meta: { format: "WEEKLY_MOVERS", computedAt: T1, calculationVersion: 1, windowStart: "2026-09-12T21:00:00.000Z", windowEnd: "2026-09-26T21:00:00.000Z" } } },
  { endpoint: "trends.list", name: "insufficient-history", request: { params: { format: "WEEKLY_MOVERS" } }, status: 200, body: { data: [], page: { nextCursor: null, hasMore: false }, meta: null, reason: "INSUFFICIENT_HISTORY" } },

  // ── growth ──
  { endpoint: "profiles.get", name: "ok", request: { params: { username: "deniz" } }, status: 200, body: data({ ...deniz, bio: null, joinedAt: T0, stats: { pollCount: 3, votesReceived: 120, commentCount: 14 } }) },
  { endpoint: "profiles.polls", name: "ok", request: { params: { username: "deniz" } }, status: 200, body: page([card(hidden)]) },
  { endpoint: "profiles.comments", name: "ok", request: { params: { username: "umit" } }, status: 200, body: page([comment()]) },
  { endpoint: "bookmarks.put", name: "ok", request: { params: pollParams }, status: 200, body: data({ saved: true }) },
  { endpoint: "bookmarks.delete", name: "ok", request: { params: pollParams }, status: 200, body: data({ saved: false }) },
  { endpoint: "bookmarks.list", name: "ok", status: 200, body: page([card(hidden, { ...viewer(null), bookmarked: true })]) },
  { endpoint: "follows.put", name: "ok", request: { params: pollParams }, status: 200, body: data({ following: true }) },
  { endpoint: "follows.delete", name: "ok", request: { params: pollParams }, status: 200, body: data({ following: false }) },
  { endpoint: "decisions.get", name: "ok", request: { params: pollParams }, status: 200, body: data({ decision: null, following: false, isAuthor: false }) },
  { endpoint: "decisions.put", name: "ok", request: { params: pollParams, body: { chosenOptionId: OPT_A, note: "Pazarlıkla aldım." } }, status: 200, body: data({ pollId: POLL, chosenOptionId: OPT_A, note: "Pazarlıkla aldım.", updatedAt: T1 }) },
  { endpoint: "interests.get", name: "ok", status: 200, body: data({ categoryIds: [CAT] }) },
  { endpoint: "interests.put", name: "ok", request: { body: { categoryIds: [CAT] } }, status: 200, body: data({ categoryIds: [CAT] }) },
  { endpoint: "shares.create", name: "ok", request: { params: pollParams, body: { channel: "whatsapp" } }, status: 201, body: data({ shareId: "sh_9x2k", url: "https://kararver.test/karar/bu-araba-bu-fiyata-alinir-mi-ab12cd34?s=sh_9x2k" }) },
  { endpoint: "featured.active", name: "ok", request: { query: { surface: "HOME_SPOTLIGHT" } }, status: 200, body: data([{ placementId: id(96), surface: "HOME_SPOTLIGHT", scopeId: null, priority: 100, badge: "Editör seçimi", startsAt: T0, endsAt: T1, poll: card(hidden) }]) },
  { endpoint: "announcements.active", name: "ok", status: 200, body: data([announcement]) },
  { endpoint: "points.get", name: "ok", status: 200, body: data({ balance: 10, publishCost: 10 }) },
  { endpoint: "points.ledger", name: "ok", status: 200, body: page([ledger, { ...ledger, id: id(94), delta: 20, balanceAfter: 20, reason: "INITIAL_GRANT", referenceId: null, createdAt: T0 }]) },

  // ── media ──
  { endpoint: "media.uploads.create", name: "ok", request: { body: { purpose: "POLL", mimeType: "image/webp", sizeBytes: 350000 } }, status: 201, body: data({ mediaId: MEDIA, upload: { method: "PUT", url: "https://storage.kararver.test/private/u?sig=abc", headers: { "Content-Type": "image/webp" }, expiresAt: "2026-09-27T09:10:00.000Z" } }) },
  { endpoint: "media.uploads.create", name: "svg-rejected", request: { body: { purpose: "POLL", mimeType: "image/webp", sizeBytes: 350000 } }, status: 415, body: error("MEDIA_TYPE_NOT_ALLOWED", "Sadece JPEG, PNG ve WebP yüklenebilir.") },
  { endpoint: "media.uploads.create", name: "too-large", request: { body: { purpose: "POLL", mimeType: "image/jpeg", sizeBytes: 20000000 } }, status: 413, body: error("MEDIA_TOO_LARGE", "Dosya en fazla 8 MB olabilir.") },
  { endpoint: "media.complete", name: "ok", request: { params: { id: MEDIA } }, status: 202, body: data(mediaView("PENDING")) },
  { endpoint: "media.get", name: "approved", request: { params: { id: MEDIA } }, status: 200, body: data(mediaView("APPROVED", { url: mediaRef.url, preview: null })) },

  // ── moderation ──
  { endpoint: "reports.create", name: "ok", request: { body: { target: { type: "COMMENT", id: COMMENT }, reason: "SPAM" } }, status: 202, body: data({ reportId: REPORT }) },
  { endpoint: "admin.reports.list", name: "ok", status: 200, body: page([report]) },
  { endpoint: "admin.reports.resolve", name: "ok", request: { params: { id: REPORT }, body: { resolution: "ACTIONED", note: "Yorum kaldırıldı" } }, status: 200, body: data({ ...report, status: "ACTIONED", resolvedAt: T1 }) },
  { endpoint: "admin.moderation.polls", name: "hide", request: { params: pollParams, body: { action: "HIDE", reason } }, status: 200, body: data({ id: POLL, status: "HIDDEN", trendExcluded: false, commentsClosed: false }) },
  { endpoint: "admin.moderation.polls", name: "close-comments", request: { params: pollParams, body: { action: "CLOSE_COMMENTS", reason } }, status: 200, body: data({ id: POLL, status: "ACTIVE", trendExcluded: false, commentsClosed: true }) },
  { endpoint: "admin.moderation.polls", name: "out-of-scope", request: { params: pollParams, body: { action: "HIDE", reason } }, status: 403, body: error("FORBIDDEN", "Bu topluluk için yetkiniz yok.") },
  { endpoint: "admin.moderation.comments", name: "remove", request: { params: { id: COMMENT }, body: { action: "REMOVE", reason } }, status: 200, body: data({ id: COMMENT, status: "REMOVED", trendExcluded: null, commentsClosed: null }) },
  { endpoint: "admin.content.polls", name: "ok", request: { query: { q: "araba", reported: "true" } }, status: 200, body: page([adminPoll]) },
  { endpoint: "admin.content.comments", name: "ok", request: { query: { q: "boyalı", status: "ACTIVE" } }, status: 200, body: page([adminComment]) },
  { endpoint: "admin.moderation.history.polls", name: "ok", request: { params: pollParams }, status: 200, body: page([
    { kind: "ACTION", id: id(61), at: T1, action: "CLOSE_COMMENTS", actor: deniz, fromStatus: "ACTIVE", toStatus: "ACTIVE", reason, reportId: null, undoOfId: null, undone: false },
    { kind: "ACTION", id: id(62), at: T0, action: "HIDE", actor: deniz, fromStatus: "ACTIVE", toStatus: "HIDDEN", reason, reportId: null, undoOfId: null, undone: true },
    { kind: "REPORT", id: REPORT, at: T0, reason: "SPAM", note: null, status: "ACTIONED", resolvedAt: T1, resolvedBy: deniz, resolutionNote: reason },
  ]) },
  { endpoint: "admin.moderation.history.comments", name: "ok", request: { params: { id: COMMENT } }, status: 200, body: page([{ kind: "REPORT", id: REPORT, at: T1, reason: "SPAM", note: null, status: "OPEN", resolvedAt: null, resolvedBy: null, resolutionNote: null }]) },
  { endpoint: "admin.moderation.polls.move", name: "ok", request: { params: pollParams, body: { categoryId: CAT, communityId: COMM, reason: "Yanlış kategoriye açılmış" } }, status: 200, body: data(adminPoll) },
  { endpoint: "admin.moderation.polls.move", name: "removed", request: { params: pollParams, body: { communityId: null, reason: "Topluluk dışı" } }, status: 409, body: error("CONFLICT", "Kaldırılmış anket taşınamaz.", [{ code: "removed" }]) },
  { endpoint: "admin.reports.warn", name: "ok", request: { params: { id: REPORT }, body: { reason: "Hakaret içeren yorum, ilk uyarı" } }, status: 200, body: data({ sanctionId: SANCTION, userId: U2, closedReports: 2 }) },
  { endpoint: "admin.reports.warn", name: "hedef-yok", request: { params: { id: REPORT }, body: { reason: "Hakaret içeren yorum, ilk uyarı" } }, status: 409, body: error("CONFLICT", "Raporun hedefinin sahibi bulunamadı.", [{ code: "no_target_user" }]) },
  { endpoint: "admin.media.list", name: "ok", status: 200, body: page([mediaView("QUARANTINED")]) },
  { endpoint: "admin.media.decide", name: "ok", request: { params: { id: MEDIA }, body: { decision: "APPROVE", reason: "Uygun içerik" } }, status: 200, body: data(mediaView("APPROVED", { url: mediaRef.url, preview: null })) },
  { endpoint: "admin.media.bans.list", name: "ok", status: 200, body: page([bannedMedia]) },
  { endpoint: "admin.media.bans.create", name: "ok", request: { body: { mediaId: MEDIA, reason: "Tekrar yüklenen uygunsuz görsel" } }, status: 201, body: data(bannedMedia) },
  { endpoint: "admin.media.bans.create", name: "zaten-yasakli", request: { body: { mediaId: MEDIA, reason: "Tekrar yüklenen uygunsuz görsel" } }, status: 200, body: data(bannedMedia) },
  { endpoint: "admin.media.bans.create", name: "reddedilmemis", request: { body: { mediaId: MEDIA, reason: "Henüz karara bağlanmadı" } }, status: 409, body: error("CONFLICT", "Yalnız reddedilmiş görsel yasaklanabilir.", [{ code: "not_rejected" }]) },
  { endpoint: "admin.media.bans.delete", name: "ok", request: { params: { id: id(51) } }, status: 204, body: null },
  { endpoint: "admin.revisions.polls", name: "ok", request: { params: pollParams }, status: 200, body: page([{ version: 1, editor: deniz, editedAt: T0, snapshot: { title: "Bu araba bu fiyata alınır mı?" } }]) },
  { endpoint: "admin.revisions.comments", name: "ok", request: { params: { id: COMMENT } }, status: 200, body: page([{ version: 1, editor: umit, editedAt: T1, snapshot: { body: "Boyalı parça fiyatı düşürür." } }]) },
  { endpoint: "admin.votes.invalidate", name: "hesaplar", request: { body: { target: { type: "ACCOUNTS", userIds: [U2], pollId: POLL }, reason: "Sahte hesap ağı doğrulandı" } }, status: 200, body: data({ changed: 1, unchanged: 0, notFound: [], affectedPollIds: [POLL] }) },
  { endpoint: "admin.votes.restore", name: "ok", request: { body: { voteIds: [VOTE], reason: "Yanlış tespit, itiraz kabul" } }, status: 200, body: data({ changed: 1, unchanged: 0, notFound: [], affectedPollIds: [POLL] }) },

  // ── communities ──
  { endpoint: "communities.list", name: "ok", status: 200, body: page([communityCard]) },
  { endpoint: "communities.get", name: "ok", request: { params: { slug: "samsun-universitesi" } }, status: 200, body: data(communityDetail) },
  { endpoint: "communities.members", name: "ok", request: { params: { id: COMM } }, status: 200, body: page([{ user: umit, role: "MEMBER", joinedAt: T1 }]) },
  { endpoint: "communities.join", name: "ok", request: { params: { id: COMM } }, status: 200, body: data({ role: "MEMBER" }) },
  { endpoint: "communities.leave", name: "ok", request: { params: { id: COMM } }, status: 204, body: null },
  { endpoint: "admin.communities.create", name: "ok", request: { body: { slug: "samsun-universitesi", name: "Samsun Üniversitesi" } }, status: 201, body: data({ ...communityDetail, memberCount: 0, viewer: null }) },
  { endpoint: "admin.communities.update", name: "ok", request: { params: { id: COMM }, body: { description: "Kampüs hayatı", reason: "Açıklama güncellendi" } }, status: 200, body: data({ ...communityDetail, description: "Kampüs hayatı", viewer: null }) },
  { endpoint: "admin.communities.moderators.put", name: "ok", request: { params: { id: COMM, userId: U2 }, body: { reason: "Aktif üye" } }, status: 200, body: data({ role: "MODERATOR" }) },
  { endpoint: "admin.communities.moderators.delete", name: "ok", request: { params: { id: COMM, userId: U2 } }, status: 204, body: null },

  {"endpoint":"communities.requests.create","name":"ok","request":{"body":{"name":"Yeni Topluluk","slug":"yeni-topluluk"}},"status":201,"body":{"data":{"id":"01998b9a-0000-7000-8000-000000000096","requesterId":"01998b9a-0000-7000-8000-000000000002","communityId":null,"name":"Yeni Topluluk","slug":"yeni-topluluk","description":null,"categoryId":null,"status":"PENDING","rejectionReason":null,"approvedAt":null,"approvalDeadline":null,"closedAt":null,"memberCount":0,"createdAt":"2026-09-27T09:00:00.000Z"}}},
  {"endpoint":"communities.requests.mine","name":"ok","status":200,"body":{"data":[{"id":"01998b9a-0000-7000-8000-000000000096","requesterId":"01998b9a-0000-7000-8000-000000000002","communityId":null,"name":"Yeni Topluluk","slug":"yeni-topluluk","description":null,"categoryId":null,"status":"PENDING","rejectionReason":null,"approvedAt":null,"approvalDeadline":null,"closedAt":null,"memberCount":0,"createdAt":"2026-09-27T09:00:00.000Z"}]}},
  {"endpoint":"admin.communities.requests.list","name":"ok","request":{"query":{"status":"PENDING"}},"status":200,"body":{"data":[{"id":"01998b9a-0000-7000-8000-000000000096","requesterId":"01998b9a-0000-7000-8000-000000000002","communityId":null,"name":"Yeni Topluluk","slug":"yeni-topluluk","description":null,"categoryId":null,"status":"PENDING","rejectionReason":null,"approvedAt":null,"approvalDeadline":null,"closedAt":null,"memberCount":0,"createdAt":"2026-09-27T09:00:00.000Z"}]}},
  {"endpoint":"admin.communities.requests.decide","name":"ok","request":{"params":{"id":"01998b9a-0000-7000-8000-000000000096"},"body":{"decision":"APPROVE","reason":"Kurallara uygun"}},"status":200,"body":{"data":{"id":"01998b9a-0000-7000-8000-000000000096","requesterId":"01998b9a-0000-7000-8000-000000000002","communityId":"01998b9a-0000-7000-8000-000000000011","name":"Yeni Topluluk","slug":"yeni-topluluk","description":null,"categoryId":null,"status":"APPROVED","rejectionReason":null,"approvedAt":"2026-09-27T09:00:00.000Z","approvalDeadline":"2026-10-04T09:00:00.000Z","closedAt":null,"memberCount":1,"createdAt":"2026-09-27T09:00:00.000Z"}}},

  { endpoint: "admin.moderation.appeals.detail", name: "ok", request: { params: { id: AUDIT } }, status: 200, body: data({ rejectionActionId: AUDIT, pollId: id(940), filedAt: T0, reason: "Sentetik inceleme gerekçesi." }) },
  { endpoint: "admin.moderation.appeals.list", name: "ok", request: {}, status: 200, body: page([{ rejectionActionId: AUDIT, pollId: id(940), filedAt: T0, resolutionTargetAt: "2026-10-11T09:00:00.000Z", urgency: "OPEN" }]) },
  { endpoint: "admin.moderation.appeals.reject", name: "ok", request: { params: { id: AUDIT }, body: { reason: "SENSITIVE_DATA_REQUEST" } }, status: 200, body: data({ rejectionActionId: AUDIT, resolvedAt: T1, outcome: "REJECTED", reason: "SENSITIVE_DATA_REQUEST" }) },
  { endpoint: "me.moderationAppeals.rejectedReceipt", name: "ok", request: { params: { id: AUDIT } }, status: 200, body: data({ rejectionActionId: AUDIT, resolvedAt: T1, outcome: "REJECTED", reason: "SENSITIVE_DATA_REQUEST" }) },
  { endpoint: "me.moderationAppeals.acceptedReceipt", name: "ok", request: { params: { id: AUDIT } }, status: 200, body: data({ rejectionActionId: AUDIT, pollId: id(940), resolvedAt: T1, outcome: "ACCEPTED", message: "İtirazın kabul edildi. Bu karar için yeniden yayın ücreti alınmadı." }) },
  // ── user-owned moderation appeal window: synthetic confirmed notification delivery ──
  { endpoint: "me.moderationAppeals.get", name: "delivered", request: { params: { id: AUDIT } }, status: 200,
    body: data({ rejectionActionId: AUDIT, deliveredAt: T0, deadlineAt: "2026-10-27T09:00:00.000Z", filedAt: null, status: "OPEN" }) },
  { endpoint: "me.moderationAppeals.file", name: "filed", request: { params: { id: AUDIT }, body: { reason: "İncelemenin yanlış olduğunu düşünüyorum." } }, status: 200,
    body: data({ rejectionActionId: AUDIT, deliveredAt: T0, deadlineAt: "2026-10-27T09:00:00.000Z", filedAt: T1, status: "FILED" }) },

  // ── notifications ──
  { endpoint: "notifications.list", name: "ok", request: { query: { unreadOnly: "true" } }, status: 200, body: page([notification]) },
  { endpoint: "notifications.unreadCount", name: "ok", status: 200, body: data({ count: 3 }) },
  { endpoint: "notifications.markRead", name: "all", request: { body: { all: true } }, status: 200, body: data({ updated: 3 }) },
  { endpoint: "notifications.preferences.get", name: "ok", status: 200, body: data({ types: { COMMENT_ON_POLL: true, POLL_TRENDING: false } }) },
  { endpoint: "notifications.preferences.update", name: "ok", request: { body: { types: { POLL_TRENDING: true } } }, status: 200, body: data({ types: { COMMENT_ON_POLL: true, POLL_TRENDING: true } }) },
  { endpoint: "notifications.mutes.put", name: "ok", request: { params: { pollId: POLL } }, status: 200, body: data({ muted: true }) },
  { endpoint: "notifications.mutes.delete", name: "ok", request: { params: { pollId: POLL } }, status: 200, body: data({ muted: false }) },

  // ── admin ──
  { endpoint: "config.get", name: "ok", status: 200, body: data(publicConfig) },
  { endpoint: "admin.users.list", name: "ok", request: { query: { q: "umit" } }, status: 200, body: page([adminUser]) },
  { endpoint: "admin.users.get", name: "ok", request: { params: { id: U2 } }, status: 200, body: data({ ...adminUser, emailVerified: true, lastLoginAt: T1, stats: { pollCount: 1, commentCount: 5, voteCount: 12 }, activeSanctions: [] }) },
  { endpoint: "admin.users.sanctions", name: "ok", request: { params: { id: U2 } }, status: 200, body: page([sanction]) },
  { endpoint: "admin.users.reports", name: "against", request: { params: { id: U2 }, query: { side: "against" } }, status: 200, body: page([{ id: REPORT, target: { type: "COMMENT", id: COMMENT }, reason: "SPAM", status: "OPEN", createdAt: T1, resolvedAt: null }]) },
  { endpoint: "admin.users.activity", name: "ok", request: { params: { id: U2 } }, status: 200, body: page([{ kind: "COMMENT", id: COMMENT, pollId: POLL, excerpt: "Bence ikinci seçenek daha mantıklı.", status: "ACTIVE", createdAt: T1 }]) },
  { endpoint: "admin.sanctions.create", name: "conflict", request: { params: { id: U2 }, body: { type: "SUSPEND", reason: "Tekrarlayan spam", endsAt: T_CLOSE } }, status: 409, body: error("CONFLICT", "Bu kullanıcıda aynı tipte aktif bir yaptırım var.", [{ code: "already_active" }]) },
  { endpoint: "admin.sanctions.create", name: "suspend-rapor-bagli", request: { params: { id: U2 }, body: { type: "SUSPEND", reason: "Tekrarlayan spam", endsAt: T_CLOSE, reportId: REPORT } }, status: 201, body: data(sanction) },
  { endpoint: "admin.sanctions.create", name: "suspend", request: { params: { id: U2 }, body: { type: "SUSPEND", reason: "Tekrarlayan spam", endsAt: T_CLOSE } }, status: 201, body: data(sanction) },
  { endpoint: "admin.sanctions.lift", name: "ok", request: { params: { id: U2, sanctionId: SANCTION }, body: { reason: "İtiraz kabul edildi" } }, status: 200, body: data({ ...sanction, liftedAt: T1, liftedBy: deniz, liftReason: "İtiraz kabul edildi" }) },
  { endpoint: "admin.roleApprovals.request", name: "ok", request: { body: { userId: U2, role: "ADMIN", reason: "Var olan süper admin rolünü düşürme" } }, status: 201, body: data({ id: id(200), userId: U2, role: "ADMIN", status: "PENDING", expiresAt: T1 }) },
  { endpoint: "admin.roleApprovals.approve", name: "ok", request: { params: { id: id(200) }, body: { reason: "Kimlik ve amaç ayrı kontrol edildi" } }, status: 200, body: data({ id: id(200), userId: U2, role: "ADMIN", status: "APPROVED", expiresAt: T1 }) },
  { endpoint: "admin.roleApprovals.get", name: "ok", request: { params: { id: id(200) } }, status: 200, body: data({ id: id(200), userId: U2, initiatorId: U1, role: "ADMIN", expectedRole: "SUPER_ADMIN", reason: "Var olan süper admin rolünü düşürme", status: "PENDING", expiresAt: T1 }) },
  { endpoint: "admin.roles.put", name: "ok", request: { params: { id: U2 }, body: { role: "MODERATOR", reason: "Topluluk moderatörü" } }, status: 200, body: data({ userId: U2, roles: ["MODERATOR"] }) },
  { endpoint: "admin.settings.list", name: "ok", status: 200, body: data([setting]) },
  { endpoint: "admin.settings.update", name: "ok", request: { params: { key: "polls.voteChangeAllowed" }, body: { value: false, version: 3, reason: "Beta kararı" } }, status: 200, body: data({ ...setting, value: false, version: 4 }) },
  { endpoint: "admin.settings.update", name: "stale", request: { params: { key: "polls.voteChangeAllowed" }, body: { value: false, version: 2, reason: "Beta kararı" } }, status: 409, body: error("VERSION_CONFLICT", "Ayar başka biri tarafından değiştirildi; yenileyin.") },
  { endpoint: "admin.emergency.put", name: "ok", request: { body: { switches: { uploads: false }, reason: "Görsel saldırısı" } }, status: 200, body: data({ ...features, uploads: false, maintenance: false }) },
  { endpoint: "admin.audit.list", name: "ok", status: 200, body: page([{ id: AUDIT, actor: deniz, source: "API", action: "user.sanction", operation: "apply", outcome: "APPLIED", target: { type: "USER", id: U2 }, before: { status: "ACTIVE" }, after: { status: "SUSPENDED" }, reason: "Tekrarlayan spam", requestId, createdAt: T1 }]) },
  { endpoint: "admin.audit.export", name: "ok", request: { body: { format: "json", from: T0, to: T1, action: "user.sanction", reason: "Çeyrek denetimi" } }, status: 200, body: data({ format: "json", filename: "kararver-audit-2026-09-01.json", contentType: "application/json", count: 1, generatedAt: T1, content: "{}" }) },
  { endpoint: "admin.audit.export", name: "stepup-required", request: { body: { format: "csv", from: T0, to: T1, reason: "Çeyrek denetimi" } }, status: 403, body: error("FORBIDDEN", "Önce doğrulayıcı kodunla kimliğini doğrula.", [{ code: "stepup_required" }]) },
  { endpoint: "admin.audit.export", name: "too-many-rows", request: { body: { format: "csv", from: T0, to: T1, reason: "Çeyrek denetimi" } }, status: 400, body: error("VALIDATION_ERROR", "Bu aralıkta 10000'den fazla kayıt var; aralığı daralt.", [{ code: "too_many_rows" }]) },
  { endpoint: "admin.points.adjust", name: "ok", request: { params: { id: U2 }, body: { delta: 10, reason: "Başarısız yayın iadesi" } }, status: 201, body: data({ ...ledger, delta: 10, balanceAfter: 20, reason: "ADMIN_ADJUSTMENT", referenceId: null }) },
  { endpoint: "admin.metrics.get", name: "ok", status: 200, body: data({ range: "7d", generatedAt: T1, totals: { users: 120, polls: 40, votes: 900, comments: 210, openReports: 2 }, series: [{ localDate: "2026-09-27", activeUsers: 60, registrations: 8, polls: 5, votes: 140, comments: 30 }] }) },
  { endpoint: "admin.ops.status", name: "ok", status: 200, body: data({ generatedAt: T1, release: { sha: "0123456789ab", env: "staging", startedAt: T1 }, components: { api: { status: "ok", uptimeSeconds: 3600 }, database: { status: "ok", latencyMs: 2.4, version: "18.6" }, worker: { status: "ok", lastSeenAt: T1, ageSeconds: 8 }, queue: { status: "ok", queues: [{ name: "events.dispatch", waiting: 0, active: 1, failed24h: 0, completed24h: 1440, oldestWaitingSeconds: null }] } }, http: { scope: "process", windowMinutes: 15, requests: 420, errors5xx: 0, errorRate: 0, latencyMs: { p50: 12, p95: 85, p99: 140 }, slowest: [{ method: "GET", route: "/v1/feed", count: 60, p95Ms: 110 }] }, security: { scope: "process", windowMinutes: 15, rateLimited: 2, loginLockouts: 1, byRule: [{ rule: "login.email", count: 1 }, { rule: "vote.min", count: 1 }], lockedLogins: { emails: 1, ips: 0 }, adminActions24h: [{ action: "user.sanction", operation: "apply", count: 3 }, { action: "user.role.assign", operation: "grant", count: 1 }] }, backup: { status: "unknown", lastBackupAt: null, restoreDrill: { at: "2026-10-05", environment: "staging", rtoSeconds: 315, reference: "#50" } }, switches: { propagationSeconds: 5, items: [{ name: "maintenance", key: "maintenance.enabled", enabled: false, changedAt: null }, { name: "registration", key: "features.registration", enabled: true, changedAt: null }, { name: "pollCreation", key: "features.pollCreation", enabled: true, changedAt: null }, { name: "comments", key: "features.comments", enabled: false, changedAt: T1 }, { name: "uploads", key: "features.uploads", enabled: true, changedAt: null }] } }) },
  { endpoint: "admin.featured.list", name: "ok", status: 200, body: page([featured]) },
  { endpoint: "admin.featured.create", name: "ok", request: { body: { pollId: POLL, surface: "HOME_SPOTLIGHT", startsAt: T0, endsAt: T_CLOSE, reason: "Editör seçimi" } }, status: 201, body: data(featured) },
  { endpoint: "admin.featured.update", name: "ok", request: { params: { id: FEATURED }, body: { priority: 20, reason: "Öncelik arttı" } }, status: 200, body: data({ ...featured, priority: 20 }) },
  { endpoint: "admin.featured.delete", name: "ok", request: { params: { id: FEATURED } }, status: 204, body: null },
  { endpoint: "admin.announcements.list", name: "ok", status: 200, body: page([announcement]) },
  { endpoint: "admin.announcements.create", name: "ok", request: { body: { title: "Kapalı beta başladı", body: "Geri bildirimlerinizi bekliyoruz.", audience: "ALL", startsAt: T0, reason: "Beta duyurusu" } }, status: 201, body: data(announcement) },
  { endpoint: "admin.announcements.update", name: "ok", request: { params: { id: ANN }, body: { endsAt: T_CLOSE, reason: "Süre belirlendi" } }, status: 200, body: data({ ...announcement, endsAt: T_CLOSE }) },
  { endpoint: "admin.announcements.delete", name: "ok", request: { params: { id: ANN } }, status: 204, body: null },
  { endpoint: "admin.categories.list", name: "ok", status: 200, body: page([{ ...category, isActive: true, pollCount: 40 }]) },
  { endpoint: "admin.categories.create", name: "ok", request: { body: { slug: "kariyer", name: "Kariyer", reason: "Yeni kategori" } }, status: 201, body: data({ ...category, id: id(12), slug: "kariyer", name: "Kariyer", iconKey: null, sortOrder: 12, isActive: true, pollCount: 0 }) },
  { endpoint: "admin.categories.update", name: "deactivate", request: { params: { id: CAT }, body: { isActive: false, reason: "Birleştirildi" } }, status: 200, body: data({ ...category, isActive: false, pollCount: 40 }) },
];

export { hidden, visible, card, detail, communityRef };
