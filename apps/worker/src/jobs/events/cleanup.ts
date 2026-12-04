// Outbox saklaması — KV-21 PR-2 (#23), karar: docs/KV-21_NOTIFICATIONS.md §4; hata kaydı kuralı #285 (Mehmet 2 Aralık).
//
// İki silme kuralı, ikisi de 30 gün ve 5000'lik gruplar:
// 1. İşlenmiş olay: bütün teslimleri DONE ve son DONE'u (teslimsiz olayda dağıtım anı) 30 günden eski.
// 2. Hata kaydı (#285): ayrıştırılamamış olay (dispatch_error) ya da en az bir teslimi DEAD olan dağıtılmış olay,
//    dağıtım anından (dispatched_at) 30 gün sonra gider. Bütün tüketicilere aynı süre; muafiyet yok. dispatch_error
//    için dispatched_at DB'de zorunludur (domain_events_dispatch_error_check); dispatched_at NULL olay bu kurala girmez.
// Teslim satırları ve last_error ON DELETE CASCADE ile gider. Asla silinmeyen: PENDING teslimi olan olay ve dağıtılmamış
// (dispatch_error'suz) olay — bunlar hata değil, sırada bekleyen iştir. audit_logs'a dokunulmaz.
// Olay satırı kilitlenmez; işleme ve dağıtmayla çakışmaz (DONE/DEAD teslime kimse yazmaz, PENDING'li olay silinmez).
// Her çalışmada izleme sayıları loglanır: DEAD teslim, eski PENDING, eski dağıtılmamış ve ayrıştırılamamış olay. Kural 2
// silmeden önce silinecek DEAD teslimleri tüketici bazında ayrıca loglar (puan/trend tüketicisinde DEAD veri kaybı işaretidir).
import { Prisma, type PrismaClient } from "@kararver/db";
import type { EventLog } from "./consumers.ts";

export const RETENTION_DAYS = 30;
export const CLEANUP_BATCH = 5000;
/** Bu kadar eski PENDING teslim veya dağıtılmamış olay izleme uyarısıdır. */
export const STALE_MS = 10 * 60_000;

export type CleanupDeps = { prisma: PrismaClient; now: () => Date; log: EventLog; batchSize?: number };
export type CleanupResult = {
  deleted: number;
  /** Kural 2 ile silinen hata kaydı olayları (deleted'a dahil). */
  expiredErrors: number;
  /** Kural 2 silmeden önce: süresi dolan olaylardaki DEAD teslim sayısı, tüketici başına. */
  expiredDeadByConsumer: Record<string, number>;
  /** Kural 2 silmeden önce: süresi dolan ayrıştırılamamış olay sayısı. */
  expiredUnparseable: number;
  dead: number;
  stalePending: number;
  staleUndispatched: number;
  unparseable: number;
};

export function retentionCutoff(now: Date): Date {
  return new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60_000);
}

/** Kural 2: süresi dolmuş hata kaydı olayı (e takma adıyla). */
function expiredErrorEvent(cutoff: string): Prisma.Sql {
  return Prisma.sql`e.dispatched_at < ${cutoff}::timestamptz
    AND (e.dispatch_error IS NOT NULL
         OR EXISTS (SELECT 1 FROM domain_event_deliveries d WHERE d.event_id = e.id AND d.status = 'DEAD'))
    AND NOT EXISTS (SELECT 1 FROM domain_event_deliveries d WHERE d.event_id = e.id AND d.status = 'PENDING')`;
}

async function deleteInBatches(prisma: PrismaClient, where: Prisma.Sql, batch: number): Promise<number> {
  let deleted = 0;
  for (;;) {
    const n = await prisma.$executeRaw(Prisma.sql`
      DELETE FROM domain_events WHERE id IN (SELECT e.id FROM domain_events e WHERE ${where} LIMIT ${batch})`);
    deleted += n;
    if (n < batch) return deleted;
  }
}

export async function cleanupEvents(deps: CleanupDeps): Promise<CleanupResult> {
  const now = deps.now();
  const cutoff = retentionCutoff(now).toISOString();
  const batch = deps.batchSize ?? CLEANUP_BATCH;

  // Kural 1: işlenmiş olay.
  let deleted = await deleteInBatches(
    deps.prisma,
    Prisma.sql`e.dispatched_at < ${cutoff}::timestamptz AND e.dispatch_error IS NULL
      AND NOT EXISTS (SELECT 1 FROM domain_event_deliveries d
                      WHERE d.event_id = e.id AND (d.status <> 'DONE' OR d.processed_at >= ${cutoff}::timestamptz))`,
    batch,
  );

  // Kural 2: hata kaydı. Önce tüketici bazında sayım, sonra silme.
  const expired = expiredErrorEvent(cutoff);
  const [byConsumer, [unparseableRow]] = await Promise.all([
    deps.prisma.$queryRaw<{ consumer: string; n: bigint }[]>(Prisma.sql`
      SELECT d.consumer, count(*) AS n FROM domain_event_deliveries d JOIN domain_events e ON e.id = d.event_id
      WHERE d.status = 'DEAD' AND ${expired} GROUP BY d.consumer ORDER BY d.consumer`),
    deps.prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`
      SELECT count(*) AS n FROM domain_events e WHERE e.dispatch_error IS NOT NULL AND ${expired}`),
  ]);
  const expiredDeadByConsumer = Object.fromEntries(byConsumer.map((r) => [r.consumer, Number(r.n)]));
  const expiredUnparseable = Number(unparseableRow?.n ?? 0);
  if (byConsumer.length > 0 || expiredUnparseable > 0) {
    deps.log("warn", "events.cleanup hata kaydı süresi doldu", { expiredDeadByConsumer, expiredUnparseable });
  }
  const expiredErrors = await deleteInBatches(deps.prisma, expired, batch);
  deleted += expiredErrors;

  const stale = new Date(now.getTime() - STALE_MS);
  const [dead, stalePending, staleUndispatched, unparseable] = await Promise.all([
    deps.prisma.eventDelivery.count({ where: { status: "DEAD" } }),
    deps.prisma.eventDelivery.count({ where: { status: "PENDING", createdAt: { lt: stale } } }),
    deps.prisma.domainEvent.count({ where: { dispatchedAt: null, createdAt: { lt: stale } } }),
    deps.prisma.domainEvent.count({ where: { dispatchError: { not: null } } }),
  ]);
  const result = { deleted, expiredErrors, expiredDeadByConsumer, expiredUnparseable, dead, stalePending, staleUndispatched, unparseable };
  deps.log(dead + stalePending + staleUndispatched + unparseable > 0 ? "warn" : "info", "events.cleanup bitti", result);
  return result;
}
