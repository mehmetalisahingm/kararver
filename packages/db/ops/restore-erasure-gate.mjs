/**
 * #181/#285/#311 — read-only privacy gate for a QUARANTINED, isolated restore.
 *
 * An ordinary pg_restore + manifest equality can resurrect a user deleted
 * AFTER the snapshot was taken. This checker compares the restored database to
 * a separately held, signed authoritative erasure journal. The journal and
 * its signing key MUST live outside backups and the public repository.
 *
 * A PASS is NOT authorization to expose the restored database: journal
 * completeness, key custody, media/CDN/backup cleanup and legal exceptions
 * still need separately recorded operational/human acceptance.
 */
import { createPublicKey, verify } from "node:crypto";

import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { assertOpsConnectionEnvironment, assertRemoteTls } from "./pg-tools.ts";

export const MAX_JOURNAL_STALENESS_MS = 10 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function asTime(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) throw new Error("invalid_timestamp");
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) throw new Error("invalid_timestamp");
  return ms;
}

/** Pure validation; do not emit journal content or user IDs to logs. */
export function validateJournal(bytes, signature, publicKeyPem, backupCreatedAt, now = Date.now()) {
  const key = createPublicKey(publicKeyPem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("journal_key_not_ed25519");
  if (!Buffer.isBuffer(signature) || signature.length !== 64 || !verify(null, bytes, key, signature)) {
    throw new Error("journal_signature_invalid");
  }
  const data = JSON.parse(bytes.toString("utf8"));
  if (data?.version !== 1 || data?.kind !== "kararver-independent-erasure-journal" || !Array.isArray(data.erasedUserIds)) {
    throw new Error("journal_schema_invalid");
  }
  if (Object.keys(data).sort().join(",") !== ["erasedUserIds","kind","sealedThrough","version"].sort().join(",")) {
    throw new Error("journal_unknown_fields");
  }
  const sealed = asTime(data.sealedThrough);
  const snapshot = asTime(backupCreatedAt);
  if (snapshot > now + 60_000 || sealed > now + 60_000 || sealed < snapshot ||
      now - sealed > MAX_JOURNAL_STALENESS_MS) throw new Error("journal_not_fresh_for_restore");
  if (data.erasedUserIds.length > 100_000 || data.erasedUserIds.some(id => typeof id !== "string" || !UUID.test(id)) ||
      new Set(data.erasedUserIds).size !== data.erasedUserIds.length) {
    throw new Error("journal_subjects_invalid");
  }
  return { sealedThrough: sealed, subjectIds: data.erasedUserIds };
}

export function assertIsolatedRestoreTarget(target, live, env = process.env) {
  if (!target) throw new Error("missing_quarantined_restore_url");
  const restored = new URL(target);
  if (!["postgresql:", "postgres:"].includes(restored.protocol)) throw new Error("not_postgres");
  if (!["localhost","127.0.0.1","[::1]"].includes(restored.hostname)) throw new Error("restore_not_local_isolated");
  if (restored.search || restored.hash) throw new Error("restore_url_query_not_allowed");
  assertRemoteTls(target);
  try { assertOpsConnectionEnvironment(env); } catch { throw new Error("restore_ambient_pg_environment"); }
  const name = decodeURIComponent(restored.pathname.slice(1));
  if (!/(?:restore|_test|quarantine)/i.test(name)) throw new Error("restore_db_not_quarantined");
  if (live) {
    const production = new URL(live);
    const loopback = host => ["localhost", "127.0.0.1", "[::1]"].includes(host.toLowerCase());
    const sameHost = restored.hostname.toLowerCase() === production.hostname.toLowerCase() ||
      (loopback(restored.hostname) && loopback(production.hostname));
    if (sameHost && (restored.port || "5432") === (production.port || "5432") &&
        name === decodeURIComponent(production.pathname.slice(1))) throw new Error("restore_points_to_live_db");
  }
}

/**
 * Check the complete signed set, bounded query size, with NO writes.
 *
 * Two separate results, both fail closed:
 * - `resurrected`: state that only exists BEFORE an erasure ran (live account,
 *   unremoved content, sessions/tokens/MFA, votes, published media, ready
 *   export). This is what a pre-erasure snapshot looks like -> exit 2.
 * - `retained`: any row at all under a journaled ID, including the tombstones
 *   today's account-erasure flow intentionally keeps (user row with
 *   deleted_at, REMOVED polls/comments, REJECTED media). Strict #321 target:
 *   still blocks (exit 3) until physical deletion lands, but it is no longer
 *   indistinguishable from a resurrected account.
 * A tombstoned user is still retained data, not an anonymous stat.
 *
 * `actorEvents` (#372, Utku): domain_events rows whose actor, or USER subject, is a journaled ID. Account erasure
 * deletes these rows in the same transaction (#372 §3), so any such row in a restored copy is RESURRECTED (exit 2).
 */
export async function checkNoResurrection(db, subjectIds) {
  // Each counter is an explicit name → query pair, so adding one cannot silently shift the others (#389 review).
  const retainedQueries = {
    restoredUsers: (id) => db.user.count({ where: { id } }),
    authoredPolls: (id) => db.poll.count({ where: { authorId: id } }),
    authoredComments: (id) => db.comment.count({ where: { authorId: id } }),
    linkedVotes: (id) => db.vote.count({ where: { userId: id } }),
    sessions: (id) => db.session.count({ where: { userId: id } }),
    authTokens: (id) => db.authToken.count({ where: { userId: id } }),
    mediaAssets: (id) => db.mediaAsset.count({ where: { uploaderId: id } }),
  };
  const resurrectedQueries = {
    liveUsers: (id) => db.user.count({ where: { id, deletedAt: null } }),
    liveAuthoredPolls: (id) => db.poll.count({ where: { authorId: id, OR: [{ deletedAt: null }, { status: { not: "REMOVED" } }] } }),
    liveAuthoredComments: (id) => db.comment.count({ where: { authorId: id, OR: [{ deletedAt: null }, { status: { not: "REMOVED" } }] } }),
    linkedVotes: (id) => db.vote.count({ where: { userId: id } }),
    sessions: (id) => db.session.count({ where: { userId: id } }),
    authTokens: (id) => db.authToken.count({ where: { userId: id } }),
    mfaCredentials: (id) => db.userMfaCredential.count({ where: { userId: id } }),
    publishedMedia: (id) => db.mediaAsset.count({ where: { uploaderId: id, OR: [{ publicObjectKey: { not: null } }, { status: { not: "REJECTED" } }] } }),
    readyExports: (id) => db.dataExport.count({ where: { userId: id, status: "READY" } }),
    // Same four subject-match paths as account erasure: actor, USER subject, payload and natural_key.
    // A restored row whose only reference is payload/natural_key is still a resurrection (#372).
    actorEvents: async (whereId) => {
      const rows = await db.$queryRaw`
        SELECT COUNT(*)::bigint AS total
        FROM domain_events AS event
        WHERE EXISTS (
          SELECT 1 FROM unnest(${whereId.in}::text[]) AS subject(id)
          WHERE event.actor_id = subject.id::uuid
             OR (event.subject_type = 'USER' AND event.subject_id = subject.id)
             OR event.payload::text LIKE ('%' || subject.id || '%')
             OR event.natural_key LIKE ('%' || subject.id || '%')
        )
      `;
      return Number(rows[0]?.total ?? 0);
    },
  };
  const tally = async (queries, whereId, into) => {
    const entries = Object.entries(queries);
    const values = await Promise.all(entries.map(([, query]) => query(whereId)));
    entries.forEach(([name], j) => { into[name] += values[j]; });
  };
  const zero = (queries) => Object.fromEntries(Object.keys(queries).map((k) => [k, 0]));
  const retained = zero(retainedQueries);
  const resurrected = zero(resurrectedQueries);
  for (let i = 0; i < subjectIds.length; i += 250) {
    const whereId = { in: subjectIds.slice(i, i + 250) };
    await tally(retainedQueries, whereId, retained);
    await tally(resurrectedQueries, whereId, resurrected);
  }
  const none = counts => Object.values(counts).every(v => v === 0);
  const noResurrection = none(resurrected);
  return { safe: noResurrection && none(retained), noResurrection, resurrected, retained, counts: retained };
}

function report(errorCode, values) {
  // Never print backup paths, ledger subjects, emails, connection strings or signing material.
  process.stdout.write(JSON.stringify({ gate: "restore-erasure", result: errorCode, ...values }) + "\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const { values } = parseArgs({ options: {
      ledger: { type: "string" },
      signature: { type: "string" },
      manifest: { type: "string" },
    } });
    if (!values.ledger || !values.signature || !values.manifest || !process.env.ERASURE_JOURNAL_PUBLIC_KEY_PEM) {
      throw new Error("independent_signed_journal_required");
    }
    assertIsolatedRestoreTarget(process.env.RESTORE_DATABASE_URL, process.env.DATABASE_URL);
    const { createPrismaClient } = await import("../src/index.ts");
    const manifest = JSON.parse(await readFile(values.manifest, "utf8"));
    if (manifest.kind !== "kararver-db-backup" || manifest.version !== 1) throw new Error("backup_manifest_invalid");
    const subject = validateJournal(
      await readFile(values.ledger), await readFile(values.signature),
      process.env.ERASURE_JOURNAL_PUBLIC_KEY_PEM, manifest.createdAt,
    );
    const db = createPrismaClient(process.env.RESTORE_DATABASE_URL);
    try {
      const outcome = await checkNoResurrection(db, subject.subjectIds);
      const result = !outcome.noResurrection ? "BLOCKED_RESURRECTED_DATA"
        : !outcome.safe ? "BLOCKED_RETAINED_TOMBSTONES" : "READ_ONLY_VERIFIED_PENDING_HUMAN_GO";
      report(result, { checkedSubjects: subject.subjectIds.length, resurrected: outcome.resurrected, retained: outcome.retained });
      // 2: pre-erasure data is back (never promote). 3: only erasure tombstones remain (#321 strict target, still NO-GO).
      if (!outcome.noResurrection) process.exitCode = 2;
      else if (!outcome.safe) process.exitCode = 3;
    } finally {
      await db.$disconnect();
    }
  } catch (error) {
    report("NO_GO", { reason: error instanceof Error && /^(?:journal_|restore_|backup_|missing_|independent_|not_postgres)/.test(error.message) ? error.message : "validation_failed" });
    process.exitCode = 2;
  }
}
