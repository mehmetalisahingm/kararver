import { DataExportPackage, SelfDeletionDone, SelfDeletionPreview, SelfDeletionStarted, EmailChangeCancelled, EmailChangeConfirmed, EmailChangeStarted, EmailChangeView, DecisionState, DecisionUpdate, Category, CommentView, CommunityCard, Me, PointsSummary, PollCard, PollDetail, PendingPollReceipt, PublicProfile as WirePublicProfile, VoteResult, SearchResult as WireSearchResult, TrendPage as WireTrendPage, dataOf, pageOf } from "@kararver/contracts";
import { HttpClient } from "./http-client.ts";
import { MyModerationAppealView, AcceptedModerationAppealReceipt, RejectedModerationAppealReceipt, LedgerEntry } from "@kararver/contracts";
import { AdminClient } from "../features/admin/admin-client.ts";
import { CommunityClient, ReportClient } from "../features/community/community-client.ts";
import { NotificationClient } from "../features/notifications/notification-client.ts";
import { MediaClient } from "./media-client.ts";
import { UiError } from "./model.ts";
import { mapPoll } from "./poll-mapper.ts";
import type { Draft, PageResult, Poll, ProductClient, ProfileComment, PublicProfile, User } from "./model.ts";
import { ApiEngagement } from "../features/social/api-engagement.ts";
import type { CommentDraft, Reaction } from "../features/social/model.ts";
import type { FeedTab, SearchType, SearchResult, TrendFormat, TrendPage } from "../features/discovery/model.ts";

export { mapPoll } from "./poll-mapper.ts";

export class ApiClient implements ProductClient {
  async moderationAppeal(id: string, signal?: AbortSignal) {
    const view = dataOf(MyModerationAppealView).parse(await this.http.request("me.moderationAppeals.get", { params: { id }, signal })).data;
    if (view.rejectionActionId.toLowerCase() !== id.toLowerCase()) throw new UiError("INVALID_RESPONSE", "Başvuru bilgisi doğrulanamadı.");
    return view;
  }
  async fileModerationAppeal(id: string, reason: string, signal?: AbortSignal) {
    const view = dataOf(MyModerationAppealView).parse(await this.http.request("me.moderationAppeals.file", { params: { id }, body: { reason }, signal })).data;
    if (view.rejectionActionId.toLowerCase() !== id.toLowerCase() || view.status !== "FILED" || !view.filedAt) throw new UiError("INVALID_RESPONSE", "Başvurunun kaydedildiği doğrulanamadı. Durumunu tekrar kontrol et.");
    return view;
  }
  async appealOutcome(id: string, signal?: AbortSignal) {
    // Both endpoints are private and use 404 for absent outcomes. Never infer
    // acceptance from a filed request or from a public poll status.
    const absent = (e: unknown) => { if (e instanceof UiError && e.code === "NOT_FOUND") return null; throw e; };
    const [accepted, rejected] = await Promise.all([
      this.http.request("me.moderationAppeals.acceptedReceipt", { params: { id }, signal })
        .then(v => dataOf(AcceptedModerationAppealReceipt).parse(v).data).catch(absent),
      this.http.request("me.moderationAppeals.rejectedReceipt", { params: { id }, signal })
        .then(v => dataOf(RejectedModerationAppealReceipt).parse(v).data).catch(absent),
    ]);
    if (accepted && rejected) throw new UiError("INVALID_RESPONSE", "İtiraz sonucu doğrulanamadı.");
    const result = accepted ?? rejected;
    if (result && result.rejectionActionId.toLowerCase() !== id.toLowerCase())
      throw new UiError("INVALID_RESPONSE", "İtiraz sonucu doğrulanamadı.");
    return result;
  }
  async pointsLedger(cursor?: string, signal?: AbortSignal) {
    return pageOf(LedgerEntry).parse(await this.http.request("points.ledger", { query: { cursor }, signal }));
  }
  readonly media: MediaClient;
  /** Yönetim ekranları (KV-14/24/32/37/38); demo adapter'da yoktur, ekran yer tutucuya düşer. */
  readonly admin: AdminClient;
  /** Topluluk ekranları (KV-31) ve rapor gönderme (KV-24); demo adapter'da yoktur. */
  readonly community: CommunityClient;
  readonly reports: ReportClient;
  /** Bildirim merkezi (KV-35); demo adapter'da yoktur. */
  readonly notifications: NotificationClient;
  private social: ApiEngagement;
  protected http: HttpClient;
  private user: User | null = null;
  private listeners = new Set<() => void>();
  constructor(baseUrl: string, fetcher?: typeof fetch, uploadFetcher?: typeof fetch) {
    this.http = new HttpClient(baseUrl, fetcher);
    this.media = new MediaClient(this.http, uploadFetcher);
    this.admin = new AdminClient(this.http);
    this.community = new CommunityClient(this.http, mapPoll as (wire: never) => Poll);
    this.reports = new ReportClient(this.http);
    this.notifications = new NotificationClient(this.http);
    this.social = new ApiEngagement(this.http);
    this.http.onUnauthorized = () => this.setUser(null);
  }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private setUser(user: User | null) { if (this.user === user) return user; this.social.clear(); this.user = user; this.listeners.forEach((listener) => listener()); return user; }
  getEngagement(id: string, signal?: AbortSignal) { return this.social.getEngagement(id,signal); }
  loadMoreEngagement(id: string) { return this.social.loadMoreEngagement(id); }
  react(id: string, commentId: string | null, value: Reaction) { return this.social.react(id,commentId,value); }
  addComment(id: string, draft: CommentDraft, key: string) { return this.social.addComment(id,draft,key); }
  editComment(id: string, commentId: string, text: string) { return this.social.editComment(id,commentId,text); }
  deleteComment(id: string, commentId: string) { return this.social.deleteComment(id,commentId); }
  /** #181 KVKK: kendi veri paketini indirir (e-postadaki bağlantı token'ı + oturum). Paket sunucuda çözülüp JSON döner. */
  async downloadDataExport(token: string) {
    return dataOf(DataExportPackage).parse(await this.http.request("dataExports.download", { body: { token } })).data;
  }
  /** #181 e-posta değişimi: parola ile başlatır; bağlantılar yeni ve eski adrese gider. Ayar kapalıyken FEATURE_DISABLED. */
  async requestEmailChange(newEmail: string, password: string) {
    return dataOf(EmailChangeStarted).parse(await this.http.request("me.emailChange.request", { body: { newEmail, password } })).data;
  }
  async getEmailChange() {
    return dataOf(EmailChangeView.nullable()).parse(await this.http.request("me.emailChange.get")).data;
  }
  async cancelEmailChange() {
    return dataOf(EmailChangeCancelled).parse(await this.http.request("me.emailChange.cancel")).data;
  }
  /** E-postadaki bağlantının token'ı (oturum gerekmez). */
  async confirmEmailChange(token: string) {
    return dataOf(EmailChangeConfirmed).parse(await this.http.request("auth.emailChange.confirm", { body: { token } })).data;
  }
  async denyEmailChange(token: string) {
    await this.http.request("auth.emailChange.deny", { body: { token } });
  }
  /** #181 hesabımı sil: önizleme (silinecek/korunacak, engeller, açık talep). */
  async getDeletionPreview() {
    return dataOf(SelfDeletionPreview).parse(await this.http.request("me.deletion.preview")).data;
  }
  /** Parola (+ MFA açıksa önce mfaStepUp) ve yazılı teyit; hesabı SİLMEZ, e-postaya onay bağlantısı gönderir. */
  async requestDeletion(password: string, confirmUsername: string) {
    return dataOf(SelfDeletionStarted).parse(await this.http.request("me.deletion.request", { body: { password, confirmUsername } })).data;
  }
  async cancelDeletion() {
    return dataOf(EmailChangeCancelled).parse(await this.http.request("me.deletion.cancel")).data;
  }
  /** E-postadaki onay bağlantısının token'ı (oturum gerekmez): geri alınamaz silme. */
  async confirmDeletion(token: string) {
    return dataOf(SelfDeletionDone).parse(await this.http.request("auth.deletion.confirm", { body: { token } })).data;
  }
  /** E-postadaki "bu ben değilim" bağlantısı: talep iptal, oturumlar kapanır. */
  async cancelDeletionByLink(token: string) {
    await this.http.request("auth.deletion.cancel", { body: { token } });
  }
  /** Taze MFA doğrulaması (5 dk, tek kullanımlık): hesap silme talebinden önce. */
  async mfaStepUp(code: string) {
    await this.http.request("me.mfa.stepup", { body: { code } });
  }
  async getDecision(id: string, signal?: AbortSignal) {
    return dataOf(DecisionState).parse(await this.http.request("decisions.get", { params: { id }, signal })).data;
  }
  async setDecision(id: string, input: { chosenOptionId: string | null; note: string }) {
    return dataOf(DecisionUpdate).parse(await this.http.request("decisions.put", { params: { id }, body: input })).data;
  }
  async setFollow(id: string, following: boolean) {
    await this.http.request(following ? "follows.put" : "follows.delete", { params: { id } });
    return following;
  }
  current() { return this.user; }
  private acceptUser(value: unknown) {
    const { data } = dataOf(Me).parse(value);
    const previous = this.user?.id === data.id ? this.user : null;
    return this.setUser({
      id: data.id,
      name: data.displayName,
      email: data.email,
      verified: data.emailVerified,
      adultDeclarationRequired: data.adultDeclarationRequired ?? false,
      adultDeclarationEnforced: data.adultDeclarationEnforced,
      balance: previous?.balance ?? null,
      publishCost: previous?.publishCost ?? null,
      username: data.username,
      bio: data.bio,
      avatarUrl: data.avatarUrl,
      createdAt: data.createdAt,
    })!;
  }
  private async refreshPoints(read: { signal?: AbortSignal; timeoutMs?: number } = {}) {
    if (!this.user) return null;
    const { data } = dataOf(PointsSummary).parse(await this.http.request("points.get", read));
    return this.setUser({ ...this.user, balance: data.balance, publishCost: data.publishCost });
  }
  /** read: optional cancellation and read deadline, used by the one-time cold-start retry (session-restore.ts). */
  async restore(read: { signal?: AbortSignal; timeoutMs?: number } = {}) {
    try {
      this.acceptUser(await this.http.request("me.get", read));
      return (await this.refreshPoints(read))!;
    }
    catch (error) { if (error instanceof UiError && error.code === "UNAUTHENTICATED") return this.setUser(null); throw error; }
  }
  async login(email: string, password: string) {
    this.acceptUser(await this.http.request("auth.login", { body: { email, password } }));
    return (await this.refreshPoints())!;
  }
  /** Own 18+ self-declaration. The server records the first accepted timestamp. */
  async confirmAdultDeclaration() {
    await this.http.request("me.adultDeclaration.confirm", { body: { adultConfirmed: true } });
    const user = await this.restore();
    if (!user) throw new UiError("UNAUTHENTICATED", "Oturumun sona erdi. Yeniden giriş yap.");
    if (user.adultDeclarationRequired) throw new UiError("DECLARATION_PENDING", "Beyan henüz doğrulanamadı. Durumunu kontrol edip tekrar dene.");
    return user;
  }
  async register(name: string, email: string, password: string, username?: string, adultConfirmed?: boolean) {
    await this.http.request("auth.register", { body: { displayName: name, email, password, username, ...(adultConfirmed === undefined ? {} : { adultConfirmed }) } });
  }
  async verify(_email: string, token: string) { await this.http.request("auth.email.verify", { body: { token } }); if (this.user) await this.restore(); }
  async resendVerification() { await this.http.request("auth.email.resend"); }
  async requestReset(email: string) { await this.http.request("auth.password.forgot", { body: { email } }); }
  async reset(_email: string, token: string, password: string) { await this.http.request("auth.password.reset", { body: { token, password } }); this.setUser(null); }
  async logout() {
    try { await this.http.request("auth.logout"); }
    catch (error) { if (!(error instanceof UiError && error.code === "UNAUTHENTICATED")) throw error; }
    this.setUser(null);
  }
  async list() { return pageOf(PollCard).parse(await this.http.request("feed.list")).data.map(mapPoll); }
  async get(id: string) {
    const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
    const publicId = id.match(/-([A-Za-z0-9]{8})$/)?.[1];
    if (!uuid && !publicId) throw new UiError("NOT_FOUND", "İçerik bağlantısı geçersiz.");
    return mapPoll(dataOf(PollDetail).parse(await this.http.request(uuid ? "polls.get" : "polls.lookup", uuid ? { params: { id } } : { query: { publicId } })).data);
  }
  async getProfile(username: string): Promise<PublicProfile> {
    return dataOf(WirePublicProfile).parse(await this.http.request("profiles.get", { params: { username } })).data;
  }
  async updateProfile(input: { displayName?: string; bio?: string | null }) {
    return this.acceptUser(await this.http.request("me.update", { body: input }));
  }
  async getProfilePolls(username: string, cursor?: string): Promise<PageResult<Poll>> {
    const page = pageOf(PollCard).parse(await this.http.request("profiles.polls", { params: { username }, query: { cursor } }));
    return { ...page, data: page.data.map(mapPoll) };
  }
  async getProfileComments(username: string, cursor?: string): Promise<PageResult<ProfileComment>> {
    const page = pageOf(CommentView).parse(await this.http.request("profiles.comments", { params: { username }, query: { cursor } }));
    return {
      ...page,
      data: page.data.map((comment) => ({
        id: comment.id,
        pollId: comment.pollId,
        body: comment.body ?? "",
        createdAt: comment.createdAt,
        likes: comment.reactions.likes,
        dislikes: comment.reactions.dislikes,
      })),
    };
  }
  async getBookmarks(cursor?: string): Promise<PageResult<Poll>> {
    const page = pageOf(PollCard).parse(await this.http.request("bookmarks.list", { query: { cursor } }));
    return { ...page, data: page.data.map(mapPoll) };
  }
  async setBookmark(id: string, saved: boolean) {
    const response = await this.http.request(saved ? "bookmarks.put" : "bookmarks.delete", { params: { id } }) as { data: { saved: boolean } };
    return response.data.saved;
  }
  async publicationCategories() { return dataOf(Category.array()).parse(await this.http.request("categories.list")).data; }
  async interests() {
    const response = await this.http.request("interests.get") as { data: { categoryIds: string[] } };
    return response.data.categoryIds;
  }
  async saveInterests(categoryIds: string[]) {
    const response = await this.http.request("interests.put", { body: { categoryIds } }) as { data: { categoryIds: string[] } };
    return response.data.categoryIds;
  }
  async onboardingCommunities(limit = 3) {
    return pageOf(CommunityCard).parse(await this.http.request("communities.list", { query: { limit: String(limit) } })).data;
  }
  async getCategories(signal?: AbortSignal) {
    return dataOf(Category.array()).parse(await this.http.request("categories.list",{signal})).data.map(c=>({...c,description:c.description??""}));
  }
  async getFeed(tab: FeedTab, categoryId?: string, cursor?: string, signal?: AbortSignal) {
    const page=pageOf(PollCard).parse(await this.http.request("feed.list",{query:{tab,categoryId,cursor},signal}));
    return {...page,data:page.data.map(mapPoll)};
  }
  async search(q: string, type: SearchType, cursor?: string, signal?: AbortSignal) {
    const page=pageOf(WireSearchResult).parse(await this.http.request("search.query",{query:{q,type,cursor},signal}));
    const data: SearchResult[]=page.data.map(item=>item.type==="poll"?{type:"poll",poll:mapPoll(item.poll)}:item.type==="category"?{type:"category",category:{...item.category,description:item.category.description??""}}:item);
    return {...page,data};
  }
  async getTrends(format: TrendFormat, categoryId?: string, cursor?: string, signal?: AbortSignal): Promise<TrendPage> {
    const page=WireTrendPage.parse(await this.http.request("trends.list",{params:{format},query:{categoryId,cursor},signal}));
    const data=await Promise.all(page.data.map(async item=>{
      const detail=dataOf(PollDetail).parse(await this.http.request("polls.get",{params:{id:item.poll.id},signal})).data;
      const poll=mapPoll(detail);
      poll.results=poll.results.visible && item.poll.results?.visible ? item.poll.results : {visible:false};
      const movement=format==="WEEKLY_MOVERS" && poll.results.visible && (detail.resultsVisibility==="ALWAYS" || detail.closed) ? item.movement : null;
      return {rank:item.rank,poll,movement};
    }));
    return {...page,data};
  }
  async create(draft: Draft, key: string) {
    const common = { title: draft.title.trim(), description: draft.description.trim(), categoryId: draft.categoryId, allowComments: draft.commentsEnabled, mediaIds: draft.mediaIds };
    const body = draft.kind === "discussion" ? { ...common, kind: "DISCUSSION" } : {
      ...common, kind: "POLL", durationHours: draft.hours, resultsVisibility: draft.visibility === "always" ? "ALWAYS" : "AFTER_VOTE",
      options: draft.options.map((label) => ({ label: label.trim() })),
    };
    try {
      const response = await this.http.request("polls.create", { body, key });
      const pending = dataOf(PendingPollReceipt).safeParse(response);
      if (this.user) await this.refreshPoints().catch(() => null);
      if (pending.success) return pending.data.data;
      return mapPoll(dataOf(PollDetail).parse(response).data);
    } catch (error) {
      if (this.user && error instanceof UiError && error.code === "INSUFFICIENT_POINTS") await this.refreshPoints().catch(() => null);
      throw error;
    }
  }
  async vote(id: string, optionId: string) {
    const poll = await this.get(id);
    const { data } = dataOf(VoteResult).parse(await this.http.request("votes.put", { params: { id: poll.id }, body: { optionId } }));
    return { ...poll, ownVote: data.vote.optionId, results: data.results };
  }
}
