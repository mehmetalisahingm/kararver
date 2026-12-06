// Yönetim ekranlarının API istemcisi (KV-14, KV-24, KV-32, KV-37, KV-38, KV-41). Her çağrı sözleşme endpoint'ine gider ve
// cevap sözleşme şemasıyla doğrulanır (HttpClient). Yetki sunucudadır: istemci rol kontrolü yalnız menü/düğme
// gizlemedir, ret 403 olarak gelir ve ekranda gösterilir.
import type {
  EmailChangeView,
  AccountErasurePreview,
  AccountErasureResult,
  LegalHold,
  UserTimelineItem,
  UserTimelineSummary,
  BulkApprovalDecision,
  UndoActionPreview,
  UndoActionResult,
  BulkApprovalDetail,
  BulkApprovalView,
  UndoPreview,
  UndoResult,
  BulkPreview,
  BulkResult,
  ModerationBatchView as WireBatch,
  AdminUserSummary, AdminUserDetail, AdminUserActivity, AdminSession, Sanction, Metrics, OpsStatus,
  AdminCategory,
  AdminCommentItem,
  AdminCommunityOverview,
  AdminCommunityRow,
  CommunityMember,
  CommunityOwnerRef,
  CommunityThreshold,
  AdminPollItem,
  AuditEntry,
  AuditExportFile,
  Announcement,
  ContentJob,
  ContentJobPreview,
  DataExport,
  BannedMediaView,
  FeaturedPlacement,
  Category as PublicCategory,
  CommunityCard,
  CommunityDetail,
  CommunityRequestView,
  ContentHistoryItem,
  MediaView,
  ReportView,
  Setting,
} from "@kararver/contracts";
import { AdminAppealDetail, AdminAppealQueueItem, AppealRejectionReason, RejectedModerationAppealReceipt, dataOf, pageOf } from "@kararver/contracts";
import type { HttpClient } from "../../lib/http-client.ts";

export type Report = ReturnType<typeof ReportView.parse>;
export type AdminMedia = ReturnType<typeof MediaView.parse>;
export type BannedMedia = ReturnType<typeof BannedMediaView.parse>;
export type Community = ReturnType<typeof CommunityCard.parse>;
export type CommunityRequestRecord = ReturnType<typeof CommunityRequestView.parse>;
export type CommunityDetailView = ReturnType<typeof CommunityDetail.parse>;
export type Category = ReturnType<typeof AdminCategory.parse>;
export type PollCategory = ReturnType<typeof PublicCategory.parse>;
export type BulkPreviewView = ReturnType<typeof BulkPreview.parse>;
export type BulkResultView = ReturnType<typeof BulkResult.parse>;
export type UserTimelineItemView = ReturnType<typeof UserTimelineItem.parse>;
export type UserTimelineSummaryView = ReturnType<typeof UserTimelineSummary.parse>;
export type BulkApprovalRecord = ReturnType<typeof BulkApprovalView.parse>;
export type BulkApprovalDetailView = ReturnType<typeof BulkApprovalDetail.parse>;
export type BulkApprovalDecisionView = ReturnType<typeof BulkApprovalDecision.parse>;
/** `bulkApply` sonucu: eşik altında uygulanır (200), eşik aşılırsa ikinci onay talebi açılır (202, içerik değişmez). */
export type BulkApplyOutcome = { kind: "applied"; result: BulkResultView } | { kind: "pending"; approval: BulkApprovalRecord };
export type BulkApprovalFilter = "PENDING" | "APPROVED" | "REJECTED" | "CANCELED" | "EXPIRED";
export type UndoPreviewView = ReturnType<typeof UndoPreview.parse>;
export type UndoResultView = ReturnType<typeof UndoResult.parse>;
export type ModerationBatch = ReturnType<typeof WireBatch.parse>;
export type AdminPoll = ReturnType<typeof AdminPollItem.parse>;
export type AdminComment = ReturnType<typeof AdminCommentItem.parse>;
export type HistoryItem = ReturnType<typeof ContentHistoryItem.parse>;
export type HistoryAction = Extract<HistoryItem, { kind: "ACTION" }>;
export type UndoActionPreviewView = ReturnType<typeof UndoActionPreview.parse>;
export type UndoActionResultView = ReturnType<typeof UndoActionResult.parse>;
export type Featured = ReturnType<typeof FeaturedPlacement.parse>;
export type AnnouncementView = ReturnType<typeof Announcement.parse>;
export type AuditRecord = ReturnType<typeof AuditEntry.parse>;
export type AuditExportFileView = ReturnType<typeof AuditExportFile.parse>;
export type SettingView = ReturnType<typeof Setting.parse>;
export type CommunityRowView = ReturnType<typeof AdminCommunityRow.parse>;
export type CommunityOverviewView = ReturnType<typeof AdminCommunityOverview.parse>;
export type CommunityThresholdView = ReturnType<typeof CommunityThreshold.parse>;
export type CommunityMemberView = ReturnType<typeof CommunityMember.parse>;
export type CommunityOwnerView = ReturnType<typeof CommunityOwnerRef.parse>;
export type DataExportView = ReturnType<typeof DataExport.parse>;
export type EmailChangeAdminView = ReturnType<typeof EmailChangeView.parse>;
export type ErasurePreviewView = ReturnType<typeof AccountErasurePreview.parse>;
export type ErasureResultView = ReturnType<typeof AccountErasureResult.parse>;
export type LegalHoldView = ReturnType<typeof LegalHold.parse>;
export type ContentJobView = ReturnType<typeof ContentJob.parse>;
export type ContentJobPreviewView = ReturnType<typeof ContentJobPreview.parse>;
export type ContentJobAction = "HIDE" | "REMOVE";
export type ContentJobScope = "all" | "polls" | "comments";
export type UserSummary = ReturnType<typeof AdminUserSummary.parse>;
export type UserDetail = ReturnType<typeof AdminUserDetail.parse>;
export type UserActivity = ReturnType<typeof AdminUserActivity.parse>;
export type UserSanction = ReturnType<typeof Sanction.parse>;
export type MetricsView = ReturnType<typeof Metrics.parse>;
export type OpsView = ReturnType<typeof OpsStatus.parse>;
export type EmergencyState = { registration: boolean; pollCreation: boolean; comments: boolean; uploads: boolean; maintenance: boolean };
/** admin.audit.list süzgeçleri (KV-39, #185). from dahil, to hariç (ISO zaman). reasonContains from/to (≤ 31 gün) ister. */
export type AuditSearch = { action?: string; operation?: string; targetType?: string; targetId?: string; actorId?: string; source?: "API" | "CLI" | "WORKER"; from?: string; to?: string; requestId?: string; reasonContains?: string; outcome?: "APPLIED" | "DENIED" | "REJECTED" | "CANCELLED" };

export type Page<T> = { items: T[]; next: string | null };
type Wire<T> = { data: T[]; page: { nextCursor: string | null } };

export type ReportStatus = "OPEN" | "ACTIONED" | "DISMISSED";
export type ReportTargetType = "POLL" | "COMMENT" | "MEDIA" | "USER";
export type MediaQueueStatus = "QUARANTINED" | "PENDING" | "REJECTED";
export type ContentKind = "polls" | "comments";
export type ModerationAction =
  | "HIDE"
  | "RESTORE"
  | "LOCK"
  | "UNLOCK"
  | "REMOVE"
  | "EXCLUDE_FROM_TRENDS"
  | "INCLUDE_IN_TRENDS"
  | "CLOSE_COMMENTS"
  | "OPEN_COMMENTS";
export type ModerationOutcome = { id: string; status: string; trendExcluded: boolean | null; commentsClosed: boolean | null };
export type ContentStatus = "ACTIVE" | "HIDDEN" | "UNDER_REVIEW" | "LOCKED" | "REMOVED";
export type PollSearch = { q?: string; status?: ContentStatus; communityId?: string; categoryId?: string; reported?: boolean; trendExcluded?: boolean };
export type CommentSearch = { q?: string; status?: ContentStatus; communityId?: string; pollId?: string; reported?: boolean };
/** categoryId / communityId: yalnız verilen alan değişir; communityId null topluluktan çıkarır (yalnız yönetici). */
export type PollPlacement = { categoryId?: string; communityId?: string | null };
export type StrongSanction = "RESTRICT_COMMENTS" | "RESTRICT_POSTING" | "SUSPEND" | "BAN";
export type CommunityInput = { slug: string; name: string; description?: string; membersVisibility: "PUBLIC" | "MEMBERS" | "MODERATORS" };
export type CommunityPatch = Partial<CommunityInput> & { status?: "ACTIVE" | "HIDDEN" };
export type CategoryInput = {
  slug: string;
  name: string;
  description?: string | null;
  iconKey?: string | null;
  sortOrder?: number;
  isActive?: boolean;
};
export type CategoryPatch = Partial<CategoryInput>;
export type FeaturedInput = {
  pollId: string;
  surface: "HOME_SPOTLIGHT" | "FEED_TOP" | "DAILY_PICK" | "CATEGORY" | "COMMUNITY" | "EDITORS_CHOICE";
  scopeId: string | null;
  priority: number;
  badge: string | null;
  startsAt: string;
  endsAt: string;
};
export type AnnouncementInput = {
  title: string;
  body: string;
  level: "INFO" | "WARNING";
  audience: "ALL" | "AUTHENTICATED";
  startsAt: string;
  endsAt: string | null;
};

const page = <T>(wire: unknown): Page<T> => {
  const { data, page: info } = wire as Wire<T>;
  return { items: data, next: info.nextCursor };
};
const data = <T>(wire: unknown) => (wire as { data: T }).data;
/** Boolean süzgeç sorgusu: yalnız verilen değer gönderilir ("true" | "false"). */
const flag = (value: boolean | undefined) => (value === undefined ? undefined : String(value));

export type AdminAppealQueueView = ReturnType<typeof AdminAppealQueueItem.parse>;
export type AdminAppealDetailView = ReturnType<typeof AdminAppealDetail.parse>;
export type AppealRejectCode = ReturnType<typeof AppealRejectionReason.parse>;
export class AdminClient {
  async rejectAppeal(id: string, reason: AppealRejectCode) {
    return dataOf(RejectedModerationAppealReceipt).parse(await this.http.request("admin.moderation.appeals.reject", { params: { id }, body: { reason } })).data;
  }
  async appealDetail(id: string, signal?: AbortSignal): Promise<AdminAppealDetailView> {
    return dataOf(AdminAppealDetail).parse(await this.http.request("admin.moderation.appeals.detail", { params: { id }, signal })).data;
  }
  async appealQueue(cursor?: string, signal?: AbortSignal): Promise<Page<AdminAppealQueueView>> {
    const result = pageOf(AdminAppealQueueItem).parse(await this.http.request("admin.moderation.appeals.list", { query: { cursor, limit: "20" }, signal }));
    return {items: result.data, next: result.page.nextCursor};
  }
  async ops(signal?: AbortSignal) {
    return data<OpsView>(await this.http.request("admin.ops.status", { signal }));
  }
  async users(q?: string, cursor?: string, signal?: AbortSignal) {
    return page<UserSummary>(await this.http.request("admin.users.list", { query: { q: q || undefined, cursor, limit: "20" }, signal }));
  }
  async userSessions(id: string, cursor?: string, signal?: AbortSignal, status: "active" | "revoked" | "expired" = "active") {
    return page<ReturnType<typeof AdminSession.parse>>(await this.http.request("admin.users.sessions.list", { params: { id }, query: { cursor, limit: "20", status }, signal }));
  }
  async revokeUserSessions(id: string, reason: string, sessionId?: string) {
    return this.http.request("admin.users.sessions.revoke", { params: { id }, body: { reason, ...(sessionId ? { sessionId } : {}) } });
  }
  /** #181 toplu içerik işlemi: salt okuma önizleme (etki sayacı). */
  async previewContentJob(id: string, action: ContentJobAction, scope: ContentJobScope, signal?: AbortSignal) {
    return data<ContentJobPreviewView>(await this.http.request("admin.users.contentJobs.preview", { params: { id }, query: { action, scope }, signal }));
  }
  /** Ayrı onay: sunucu sayıları cutoffAt ile yeniden hesaplar; farklıysa 409 preview_stale. */
  async createContentJob(id: string, input: { action: ContentJobAction; scope: ContentJobScope; cutoffAt: string; expected: { polls: number; comments: number }; reason: string }) {
    return data<ContentJobView>(await this.http.request("admin.users.contentJobs.create", { params: { id }, body: input }));
  }
  async contentJobs(id: string, signal?: AbortSignal) {
    return data<ContentJobView[]>(await this.http.request("admin.users.contentJobs.list", { params: { id }, signal }));
  }
  async undoContentJob(id: string, jobId: string, reason: string) {
    return data<ContentJobView>(await this.http.request("admin.users.contentJobs.undo", { params: { id, jobId }, body: { reason } }));
  }
  async cancelContentJob(id: string, jobId: string, reason: string) {
    return data<ContentJobView>(await this.http.request("admin.users.contentJobs.cancel", { params: { id, jobId }, body: { reason } }));
  }
  /** #181 KVKK: hesabın veri dışa aktarma talepleri (son 20). Paket içeriği hiçbir yanıtta yoktur. */
  async dataExports(id: string, signal?: AbortSignal) {
    return data<DataExportView[]>(await this.http.request("admin.users.dataExports.list", { params: { id }, signal }));
  }
  /** Idempotent: açık talep varsa aynısı döner. Yalnız SUPER_ADMIN. */
  async requestDataExport(id: string, reason: string) {
    return data<DataExportView>(await this.http.request("admin.users.dataExports.create", { params: { id }, body: { reason } }));
  }
  /** Hazır paketin indirme bağlantısını kullanıcının e-postasına gönderir; yanıtta bağlantı/token yoktur. */
  async deliverDataExport(id: string, exportId: string, reason: string) {
    return data<{ sent: boolean; linkExpiresAt: string }>(await this.http.request("admin.users.dataExports.deliver", { params: { id, exportId }, body: { reason } }));
  }
  /** #181 e-posta değişimi (destek yolu, yalnız SUPER_ADMIN): yeni adres doğrulaması yine zorunludur; adresler maskeli döner. */
  async emailChanges(id: string, signal?: AbortSignal) {
    return data<EmailChangeAdminView[]>(await this.http.request("admin.users.emailChange.list", { params: { id }, signal }));
  }
  async startEmailChange(id: string, newEmail: string, reason: string) {
    return data<{ status: "VERIFICATION_SENT" | "SEND_FAILED"; expiresAt: string | null }>(await this.http.request("admin.users.emailChange.start", { params: { id }, body: { newEmail, reason } }));
  }
  async cancelEmailChange(id: string, reason: string) {
    return data<{ cancelled: boolean }>(await this.http.request("admin.users.emailChange.cancel", { params: { id }, body: { reason } }));
  }
  /** #181 KVKK anonimleştirme önizlemesi (salt okuma): etki sayıları ve engeller. Yalnız SUPER_ADMIN. */
  async erasurePreview(id: string, signal?: AbortSignal) {
    return data<ErasurePreviewView>(await this.http.request("admin.users.erasure.preview", { params: { id }, signal }));
  }
  /** GERİ ALINAMAZ. Gerekçe ve hesabın kullanıcı adı (yazılı teyit) gerekir; zaten anonimleştirilmişse status=unchanged. */
  async anonymizeUser(id: string, reason: string, confirmUsername: string) {
    return data<ErasureResultView>(await this.http.request("admin.users.erasure.create", { params: { id }, body: { reason, confirmUsername } }));
  }
  /** Yasal saklama koyar (idempotent); açıkken anonimleştirme engellenir. */
  async putLegalHold(id: string, reason: string) {
    return data<{ legalHold: LegalHoldView }>(await this.http.request("admin.users.legalHold.put", { params: { id }, body: { reason } }));
  }
  async releaseLegalHold(id: string, reason: string) {
    return data<{ legalHold: null }>(await this.http.request("admin.users.legalHold.release", { params: { id }, body: { reason } }));
  }
  /** #181: kullanıcıya sıfırlama bağlantısı e-postası; yanıtta token yoktur. sent=false: e-posta servisi cevap vermedi. */
  async sendPasswordReset(id: string, reason: string) {
    return data<{ sent: boolean; expiresAt: string }>(await this.http.request("admin.users.passwordReset.send", { params: { id }, body: { reason } }));
  }
  async user(id: string, signal?: AbortSignal) {
    return data<UserDetail>(await this.http.request("admin.users.get", { params: { id }, signal }));
  }
  async userActivity(id: string, cursor?: string, signal?: AbortSignal) {
    return page<UserActivity>(await this.http.request("admin.users.activity", { params: { id }, query: { cursor, limit: "20" }, signal }));
  }
  async setUserRole(id: string, role: "USER" | "MODERATOR" | "ADMIN" | "SUPER_ADMIN", reason: string, approvalId?: string) {
    return this.http.request("admin.roles.put", { params: { id }, body: { role, reason, ...(approvalId ? { approvalId } : {}) } });
  }
  async sanctionUser(id: string, type: "WARNING" | StrongSanction, reason: string, endsAt: string | null) {
    return data<UserSanction>(await this.http.request("admin.sanctions.create", { params: { id }, body: { type, reason, endsAt } }));
  }
  async liftSanction(id: string, sanctionId: string, reason: string) {
    return this.http.request("admin.sanctions.lift", { params: { id, sanctionId }, body: { reason } });
  }
  /** Return server-calculated aggregates; never substitute demo counters on API errors. */
  async metrics(signal?: AbortSignal, range: "7d" | "30d" = "7d") {
    return data<MetricsView>(await this.http.request("admin.metrics.get", { query: { range }, signal }));
  }
  /** Değiştirilemez yönetim geçmişi (KV-39); yalnız ADMIN+. Boş süzgeç gönderilmez. */
  async audit(search: AuditSearch, cursor?: string, signal?: AbortSignal) {
    const query: Record<string, string> = { limit: "30" };
    for (const [k, v] of Object.entries(search)) if (v) query[k] = v;
    if (cursor) query.cursor = cursor;
    return page<AuditRecord>(await this.http.request("admin.audit.list", { query, signal }));
  }
  /**
   * #185 sunucu export'u: yalnız SUPER_ADMIN; oturumda taze MFA step-up gerekir (`stepUp`) ve export onu tüketir.
   * from/to zorunlu (≤ 31 gün); 10.000 kaydı aşan aralık too_many_rows ile reddedilir. Boş süzgeç gönderilmez.
   */
  async exportAudit(search: AuditSearch & { from: string; to: string }, format: "csv" | "json", reason: string) {
    const body: Record<string, string> = { format, reason };
    for (const [k, v] of Object.entries(search)) if (v) body[k] = v;
    return data<AuditExportFileView>(await this.http.request("admin.audit.export", { body }));
  }

  private http: HttpClient;
  constructor(http: HttpClient) {
    this.http = http;
  }

  // ── Rapor kuyruğu (KV-24) ──
  async reports(query: { status: ReportStatus; targetType?: ReportTargetType; communityId?: string; cursor?: string }, signal?: AbortSignal) {
    return page<Report>(await this.http.request("admin.reports.list", { query: { status: query.status, targetType: query.targetType, communityId: query.communityId, cursor: query.cursor, limit: "20" }, signal }));
  }
  async resolveReport(id: string, resolution: "ACTIONED" | "DISMISSED", note: string) {
    return data<Report>(await this.http.request("admin.reports.resolve", { params: { id }, body: { resolution, note } }));
  }

  /** Kuyruktan içerik sahibini uyar (WARNING); hedefin açık raporlarını kapatır. */
  async warn(reportId: string, reason: string) {
    return data<{ sanctionId: string; userId: string; closedReports: number }>(await this.http.request("admin.reports.warn", { params: { id: reportId }, body: { reason } }));
  }
  /** Sert yaptırım (yalnız yönetici): reportId ile rapora ve moderasyon geçmişine bağlanır. SUSPEND için endsAt gerekir. */
  async sanction(userId: string, type: StrongSanction, reason: string, reportId: string, endsAt: string | null) {
    return data<{ id: string }>(await this.http.request("admin.sanctions.create", { params: { id: userId }, body: { type, reason, endsAt, reportId } }));
  }

  // ── İçerik moderasyonu (KV-37) ──
  async moderate(kind: ContentKind, id: string, action: ModerationAction, reason: string) {
    return data<ModerationOutcome>(await this.http.request(`admin.moderation.${kind}`, { params: { id }, body: { action, reason } }));
  }
  /** #183 toplu moderasyon: önizleme salt okumadır; kayıt başına sonuç ve onayda aynen gönderilecek digest döner. */
  async bulkPreview(kind: ContentKind, ids: string[], action: "HIDE" | "REMOVE" | "RESTORE") {
    return data<BulkPreviewView>(await this.http.request(`admin.moderation.${kind}.bulkPreview`, { query: { ids: ids.join(","), action } }));
  }
  /** Önizlenen durumda uygular; durum değiştiyse 409 preview_stale. Kayıt başına sonuç (kısmi başarısızlık dahil) döner. */
  async bulkApply(kind: ContentKind, input: { ids: string[]; action: "HIDE" | "REMOVE" | "RESTORE"; reason: string; digest: string }): Promise<BulkApplyOutcome> {
    const wire = data<BulkResultView | BulkApprovalRecord>(await this.http.request(`admin.moderation.${kind}.bulk`, { body: input }));
    // 200 sonuç partisi (batchId), 202 bekleyen onay talebi (status): gövde şekli ayırt eder.
    return "batchId" in wire && "summary" in wire ? { kind: "applied", result: wire } : { kind: "pending", approval: wire as BulkApprovalRecord };
  }
  /** #183 ikinci onay: talepler (moderatör kendi taleplerini, ADMIN+ hepsini görür). */
  async bulkApprovals(status: BulkApprovalFilter | undefined, cursor?: string, signal?: AbortSignal) {
    return page<BulkApprovalRecord>(await this.http.request("admin.moderation.bulkApprovals.list", { query: { status, cursor, limit: "20" }, signal }));
  }
  async bulkApproval(id: string, signal?: AbortSignal) {
    return data<BulkApprovalDetailView>(await this.http.request("admin.moderation.bulkApprovals.get", { params: { id }, signal }));
  }
  /** Başlatandan farklı ADMIN+; oturumda taze MFA step-up gerekir (`stepUp`). Onay partiyi başlatan adına uygular. */
  async approveBulk(id: string, reason: string) {
    return data<BulkApprovalDecisionView>(await this.http.request("admin.moderation.bulkApprovals.approve", { params: { id }, body: { reason } }));
  }
  async rejectBulk(id: string, reason: string) {
    return data<BulkApprovalRecord>(await this.http.request("admin.moderation.bulkApprovals.reject", { params: { id }, body: { reason } }));
  }
  async cancelBulk(id: string, reason: string) {
    return data<BulkApprovalRecord>(await this.http.request("admin.moderation.bulkApprovals.cancel", { params: { id }, body: { reason } }));
  }
  /** Oturum için 5 dakikalık, tek kullanımlık MFA doğrulaması (me.mfa.stepup). */
  async stepUp(code: string) {
    await this.http.request("me.mfa.stepup", { body: { code } });
  }
  /** #183 kullanıcı birleşik geçmişi (salt okuma, ADMIN+): süzgeçler API sorgusu olarak verilir (timeline-model.toQuery). */
  async userTimeline(id: string, query: Record<string, string>, cursor?: string, signal?: AbortSignal) {
    return page<UserTimelineItemView>(await this.http.request("admin.users.timeline", { params: { id }, query: { ...query, cursor, limit: "30" }, signal }));
  }
  async userTimelineSummary(id: string, signal?: AbortSignal) {
    return data<UserTimelineSummaryView>(await this.http.request("admin.users.timeline.summary", { params: { id }, signal }));
  }
  /** #183 güvenli geri alma önizlemesi (salt okuma): kayıt başına WILL_UNDO / BLOCKED / ALREADY_UNDONE + digest. */
  async undoPreview(batchId: string, signal?: AbortSignal) {
    return data<UndoPreviewView>(await this.http.request("admin.moderation.batches.undoPreview", { params: { id: batchId }, signal }));
  }
  /** Telafi kararlarını uygular (sürüm koşullu); durum değiştiyse 409 preview_stale. Yeni geri alma partisi döner. */
  async undoBatch(batchId: string, reason: string, digest: string) {
    return data<UndoResultView>(await this.http.request("admin.moderation.batches.undo", { params: { id: batchId }, body: { reason, digest } }));
  }
  async moderationBatches(cursor?: string, signal?: AbortSignal) {
    return page<ModerationBatch>(await this.http.request("admin.moderation.batches.list", { query: { cursor, limit: "20" }, signal }));
  }
  async polls(search: PollSearch, cursor?: string, signal?: AbortSignal) {
    const query = { ...search, reported: flag(search.reported), trendExcluded: flag(search.trendExcluded), cursor, limit: "20" };
    return page<AdminPoll>(await this.http.request("admin.content.polls", { query, signal }));
  }
  async comments(search: CommentSearch, cursor?: string, signal?: AbortSignal) {
    const query = { ...search, reported: flag(search.reported), cursor, limit: "20" };
    return page<AdminComment>(await this.http.request("admin.content.comments", { query, signal }));
  }
  async history(kind: ContentKind, id: string, cursor?: string, signal?: AbortSignal) {
    return page<HistoryItem>(await this.http.request(`admin.moderation.history.${kind}`, { params: { id }, query: { cursor, limit: "20" }, signal }));
  }
  /** #183 tek kararın güvenli geri alma önizlemesi (salt okuma). */
  async actionUndoPreview(actionId: string, signal?: AbortSignal) {
    return data<UndoActionPreviewView>(await this.http.request("admin.moderation.actions.undoPreview", { params: { id: actionId }, signal }));
  }
  /** Telafi kararını uygular (sürüm koşullu); durum değiştiyse 409. */
  async undoAction(actionId: string, reason: string, digest: string) {
    return data<UndoActionResultView>(await this.http.request("admin.moderation.actions.undo", { params: { id: actionId }, body: { reason, digest } }));
  }
  async movePoll(id: string, placement: PollPlacement, reason: string) {
    return data<AdminPoll>(await this.http.request("admin.moderation.polls.move", { params: { id }, body: { ...placement, reason } }));
  }
  /** Taşıma penceresindeki kategori seçenekleri: aktif kategoriler (public; yönetici listesi yalnız admin'e açık). */
  async pollCategories(signal?: AbortSignal) {
    return data<PollCategory[]>(await this.http.request("categories.list", { signal }));
  }

  // ── Görsel inceleme ve yasak listesi (KV-16, KV-38) ──
  async media(query: { status: MediaQueueStatus; cursor?: string }, signal?: AbortSignal) {
    return page<AdminMedia>(await this.http.request("admin.media.list", { query: { status: query.status, cursor: query.cursor, limit: "20" }, signal }));
  }
  async decideMedia(id: string, decision: "APPROVE" | "REJECT", reason: string) {
    return data<AdminMedia>(await this.http.request("admin.media.decide", { params: { id }, body: { decision, reason } }));
  }
  async bans(cursor?: string, signal?: AbortSignal) {
    return page<BannedMedia>(await this.http.request("admin.media.bans.list", { query: { cursor, limit: "20" }, signal }));
  }
  async banMedia(mediaId: string, reason: string) {
    return data<BannedMedia>(await this.http.request("admin.media.bans.create", { body: { mediaId, reason } }));
  }
  async unban(id: string) {
    await this.http.request("admin.media.bans.delete", { params: { id } });
  }

  // ── Topluluk yönetimi (KV-32) ──
  async communityRequests(status: "PENDING" | "APPROVED" | "REJECTED" | "CLOSED" = "PENDING") {
    return data<CommunityRequestRecord[]>(await this.http.request("admin.communities.requests.list", { query: { status } }));
  }
  async decideCommunityRequest(id: string, decision: "APPROVE" | "REJECT", reason: string) {
    return data<CommunityRequestRecord>(await this.http.request("admin.communities.requests.decide", { params: { id }, body: { decision, reason } }));
  }
  async communities(cursor?: string, signal?: AbortSignal) {
    return page<Community>(await this.http.request("communities.list", { query: { cursor, limit: "20" }, signal }));
  }
  /** #184: kapalı topluluklar dahil liste; her satırda 7 gün / 10 üye eşiği özeti. */
  async communitiesAll(filter: { status?: "ACTIVE" | "HIDDEN"; q?: string; cursor?: string }, signal?: AbortSignal) {
    return page<CommunityRowView>(await this.http.request("admin.communities.listAll", { query: { status: filter.status, q: filter.q, cursor: filter.cursor, limit: "20" }, signal }));
  }
  async communityOverview(id: string, signal?: AbortSignal) {
    return data<CommunityOverviewView>(await this.http.request("admin.communities.overview", { params: { id }, signal }));
  }
  async communityMembers(id: string, filter: { q?: string; role?: "MEMBER" | "MODERATOR"; cursor?: string }, signal?: AbortSignal) {
    return page<CommunityMemberView>(await this.http.request("admin.communities.members", { params: { id }, query: { q: filter.q, role: filter.role, cursor: filter.cursor, limit: "20" }, signal }));
  }
  /** #184 / KV-54 S1: yönetici zorunlu sahip atama (yalnız SUPER_ADMIN; communities.ownershipEnabled kapalıyken 503). */
  async putCommunityOwner(id: string, userId: string, reason: string) {
    return data<{ owner: CommunityOwnerView | null }>(await this.http.request("admin.communities.owner.put", { params: { id }, body: { userId, reason } }));
  }
  /** Sahibi kaldırır; topluluk yönetici yönetimine döner (bayrak kapalıyken de çalışır). */
  async releaseCommunityOwner(id: string, reason: string) {
    return data<{ owner: null }>(await this.http.request("admin.communities.owner.release", { params: { id }, body: { reason } }));
  }
  async createCommunity(input: CommunityInput, key: string) {
    return data<CommunityDetailView>(await this.http.request("admin.communities.create", { body: input, key }));
  }
  async updateCommunity(id: string, patch: CommunityPatch, reason: string) {
    return data<CommunityDetailView>(await this.http.request("admin.communities.update", { params: { id }, body: { ...patch, reason } }));
  }
  async assignModerator(id: string, userId: string, reason: string) {
    await this.http.request("admin.communities.moderators.put", { params: { id, userId }, body: { reason } });
  }
  async removeModerator(id: string, userId: string) {
    await this.http.request("admin.communities.moderators.delete", { params: { id, userId } });
  }

  // ── Kategori yönetimi (KV-41) ──
  async categories(cursor?: string, signal?: AbortSignal) {
    return page<Category>(await this.http.request("admin.categories.list", { query: { cursor, limit: "20" }, signal }));
  }
  async createCategory(input: CategoryInput, reason: string, key: string) {
    return data<Category>(await this.http.request("admin.categories.create", { body: { ...input, reason }, key }));
  }
  async updateCategory(id: string, patch: CategoryPatch, reason: string) {
    return data<Category>(await this.http.request("admin.categories.update", { params: { id }, body: { ...patch, reason } }));
  }

  // ── Öne çıkarma ve duyurular (KV-42) ──
  async featured(cursor?: string, signal?: AbortSignal) {
    return page<Featured>(await this.http.request("admin.featured.list", { query: { cursor, limit: "20" }, signal }));
  }
  async createFeatured(input: FeaturedInput, reason: string, key: string) {
    return data<Featured>(await this.http.request("admin.featured.create", { body: { ...input, reason }, key }));
  }
  async updateFeatured(id: string, patch: Partial<FeaturedInput>, reason: string) {
    return data<Featured>(await this.http.request("admin.featured.update", { params: { id }, body: { ...patch, reason } }));
  }
  async deleteFeatured(id: string) {
    await this.http.request("admin.featured.delete", { params: { id } });
  }

  async announcements(cursor?: string, signal?: AbortSignal) {
    return page<AnnouncementView>(await this.http.request("admin.announcements.list", { query: { cursor, limit: "20" }, signal }));
  }
  async createAnnouncement(input: AnnouncementInput, reason: string, key: string) {
    return data<AnnouncementView>(await this.http.request("admin.announcements.create", { body: { ...input, reason }, key }));
  }
  async updateAnnouncement(id: string, patch: Partial<AnnouncementInput>, reason: string) {
    return data<AnnouncementView>(await this.http.request("admin.announcements.update", { params: { id }, body: { ...patch, reason } }));
  }
  async deleteAnnouncement(id: string) {
    await this.http.request("admin.announcements.delete", { params: { id } });
  }

  // ── Sistem ayarları ve acil durum (KV-40) ──
  /** Bütün ayarlar (sayfalanmaz); satırı olmayan ayar sürüm 1 ve varsayılanla gelir. */
  async settings(signal?: AbortSignal) {
    return data<SettingView[]>(await this.http.request("admin.settings.list", { signal }));
  }
  /** version: listede görülen sürüm (iyimser kilit); eski ise VERSION_CONFLICT. Yalnız SUPER_ADMIN. */
  async updateSetting(key: string, value: unknown, version: number, reason: string) {
    return data<SettingView>(await this.http.request("admin.settings.update", { params: { key }, body: { value, version, reason } }));
  }
  /** Yalnız SUPER_ADMIN. Gönderilmeyen anahtar değişmez; yanıt bütün anahtarların güncel durumudur. */
  async putEmergency(switches: Partial<EmergencyState>, reason: string) {
    return data<EmergencyState>(await this.http.request("admin.emergency.put", { body: { switches, reason } }));
  }
}
