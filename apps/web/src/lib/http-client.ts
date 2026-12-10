import { ErrorBody, getEndpoint } from "@kararver/contracts";
import { UiError } from "./model.ts";

/** timeoutMs: per-call read deadline (GET only); defaults to the client's readTimeoutMs. Never causes an automatic retry. */
type Options = { params?: Record<string, string>; query?: Record<string, string | undefined>; body?: unknown; key?: string; signal?: AbortSignal; timeoutMs?: number };
export class HttpClient {
  readonly baseUrl: string;
  private fetcher: typeof fetch;
  private readonly readTimeoutMs: number;
  onUnauthorized: () => void = () => {};
  constructor(baseUrl: string, fetcher: typeof fetch = fetch, readTimeoutMs = 15_000) {
    this.baseUrl = baseUrl ? baseUrl.replace(/\/$/, "").replace(/\/v1$/, "") + "/v1" : "";
    // Do not call the browser's native fetch with this HttpClient as its receiver.
    this.fetcher = (input, init) => fetcher(input, init);
    this.readTimeoutMs = readTimeoutMs;
  }
  async request(id: string, options: Options = {}): Promise<unknown> {
    if (!this.baseUrl) throw new UiError("API_UNCONFIGURED", "API adresi yapılandırılmamış.");
    const endpoint = getEndpoint(id);
    let path = endpoint.path;
    for (const [key, value] of Object.entries(options.params ?? {})) path = path.replace(`:${key}`, encodeURIComponent(value));
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(options.query ?? {})) if (value !== undefined && value !== "") query.set(key, value);
    const headers: Record<string, string> = { Accept: "application/json" };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (options.key) headers["Idempotency-Key"] = options.key;
    // Bound reads through body consumption, including session restoration.
    // Writes retain their caller's signal: a timeout must not trigger a replay.
    const deadline = endpoint.method === "GET" ? new AbortController() : null;
    const cancelRead = () => deadline?.abort(options.signal?.reason);
    options.signal?.addEventListener("abort", cancelRead, { once: true });
    let timedOut = false;
    const timer = deadline ? setTimeout(() => { timedOut = true; deadline.abort(); }, options.timeoutMs ?? this.readTimeoutMs) : undefined;
    let response: Response;
    let text: string;
    try {
      options.signal?.throwIfAborted();
      response = await this.fetcher(`${this.baseUrl}${path}${query.size ? `?${query}` : ""}`, {
        method: endpoint.method, credentials: "include", cache: "no-store", headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body), signal: deadline?.signal ?? options.signal,
      });
      if (response.status === 401 && id !== "auth.login") this.onUnauthorized();
      text = await response.text();
    } catch (error) {
      if (options.signal?.aborted) throw error;
      if (timedOut) throw new UiError("REQUEST_TIMEOUT", "Sunucunun yanıtı gecikti. Tekrar deneyebilirsin.");
      throw new UiError("NETWORK_ERROR", "Sunucuya ulaşılamadı. İşlemin durumunu kontrol edip tekrar deneyebilirsin.");
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      options.signal?.removeEventListener("abort", cancelRead);
    }
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; } catch { /* Rejected below, never render proxy HTML. */ }
    if (!response.ok) {
      const parsed = ErrorBody.safeParse(body);
      if (parsed.success) {
        const fields: Record<string, string> = {};
        const aliases: Record<string, string> = { categoryId: "category", durationHours: "hours", resultsVisibility: "visibility", displayName: "name" };
        for (const detail of parsed.data.error.details) {
          if (typeof detail === "object" && detail !== null && "field" in detail && typeof detail.field === "string") {
            const key = detail.field.replace(/^body\./, "");
            const option = /^options\.(\d+)\.label$/.exec(key);
            fields[option ? `option-${option[1]}` : (aliases[key] ?? key)] = "message" in detail && typeof detail.message === "string" ? detail.message : parsed.data.error.message;
          }
        }
        const coded = parsed.data.error.details.find((d): d is { code: string } => typeof d === "object" && d !== null && "code" in d && typeof d.code === "string");
        throw new UiError(parsed.data.error.code, parsed.data.error.message, fields, coded?.code);
      }
      throw new UiError(response.status === 404 ? "ENDPOINT_UNAVAILABLE" : "HTTP_ERROR", response.status === 404 ? "Bu hizmet henüz kullanıma açılmamış." : `İstek tamamlanamadı (${response.status}).`);
    }
    const schema = endpoint.responses[response.status];
    const parsed = schema?.safeParse(body);
    if (!parsed?.success) throw new UiError("INVALID_RESPONSE", "Sunucudan beklenmeyen bir yanıt alındı. Lütfen tekrar dene.");
    return parsed.data;
  }
}
