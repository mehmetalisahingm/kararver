import { UiError } from "./model.ts";

// The free API host sleeps when idle and needs up to about a minute to wake. The first session read can
// therefore time out for the first visitor. This allows exactly one more attempt, only for a transient
// network or timeout failure, with its own deadline and the caller's cancellation. No polling, no parallel
// requests; HTTP errors (4xx/5xx, invalid responses) are never retried and surface unchanged.

export const WAKE_RETRY_DELAY_MS = 2_000;
export const WAKE_RETRY_TIMEOUT_MS = 45_000;

const TRANSIENT = new Set(["REQUEST_TIMEOUT", "NETWORK_ERROR"]);

export function isTransientReadFailure(error: unknown): boolean {
  return error instanceof UiError && TRANSIENT.has(error.code);
}

type Read = { signal: AbortSignal; timeoutMs?: number };

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(() => { signal.removeEventListener("abort", stop); resolve(); }, ms);
    const stop = () => { clearTimeout(timer); reject(signal.reason); };
    signal.addEventListener("abort", stop, { once: true });
  });
}

export async function restoreWithWakeRetry<T>(
  attempt: (read: Read) => Promise<T>,
  signal: AbortSignal,
  onWaking: () => void,
  timing: { delayMs?: number; timeoutMs?: number } = {},
): Promise<T> {
  try {
    return await attempt({ signal });
  } catch (error) {
    if (signal.aborted || !isTransientReadFailure(error)) throw error;
  }
  onWaking();
  await wait(timing.delayMs ?? WAKE_RETRY_DELAY_MS, signal);
  return attempt({ signal, timeoutMs: timing.timeoutMs ?? WAKE_RETRY_TIMEOUT_MS });
}
