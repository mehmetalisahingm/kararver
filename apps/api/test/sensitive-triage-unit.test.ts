import assert from "node:assert/strict";
import { test } from "node:test";
import { assertTriageConnection, triageSensitiveContent, type TriageHit } from "../src/modules/polls/sensitive-triage.ts";

test("poll inventory detects combined choices and addendum without duplicate poll hits", async () => {
  const poll = { id: "p1", status: "ACTIVE", title: "Genel bir soru", description: null, extraInfo: null,
    options: [{ label: "Alevi" }, { label: "Sünni" }], addenda: [{ body: "Hangisisin?" }, { body: "Hangisisin?" }] };
  let requestedAddenda = false;
  const tx = {
    poll: { findMany: async (args: { select: { addenda?: unknown } }) => { requestedAddenda = Boolean(args.select.addenda); return [poll]; } },
    pollAddendum: { findMany: async () => [{ id: "a1", pollId: "p1", body: "Hangisisin?", poll: { status: "ACTIVE" } }] },
    comment: { findMany: async () => [] },
  };
  const hits: TriageHit[] = [];
  const summary = await triageSensitiveContent(tx as never, hit => { hits.push(hit); });
  assert.equal(requestedAddenda, true);
  assert.deepEqual(hits, [{ kind: "poll", id: "p1", pollId: "p1", status: "ACTIVE", category: "belief", field: "options.0.label" }]);
  assert.equal(summary.poll.flagged, 1);
  assert.equal(summary.addendum.scanned, 1);
  assert.equal(summary.addendum.flagged, 0);
});

 test("triage enforces TLS and rejects alternate connection targets before I/O", () => {
  for (const url of ["postgresql://user@localhost/test", "postgresql://user@127.0.0.1/test", "postgresql://user@[::1]/test", "postgresql://user@db.invalid/test?sslmode=require", "postgresql://user@db.invalid/test?sslmode=verify-full"])
    assert.doesNotThrow(() => assertTriageConnection(url, {}));
  for (const url of ["postgresql://user:secret@db.invalid/test", "postgresql://user@db.invalid/test?sslmode=disable", "postgresql://user@localhost/test?host=db.invalid", "postgresql://user@localhost/test?sslmode=require&sslmode=disable", "postgresql://user@localhost/test#fragment", "https://localhost/test", "not-a-url"])
    assert.throws(() => assertTriageConnection(url, {}), (e: unknown) => e instanceof Error && !e.message.includes("secret") && !e.message.includes("db.invalid"));
  assert.throws(() => assertTriageConnection("postgresql://user@localhost/test", { PGHOSTADDR: "203.0.113.1" }), /environment_unsupported/);
  assert.doesNotThrow(() => assertTriageConnection("postgresql://user@localhost/test", { PG_BIN: "/tools" }));
});

test("soft review candidates counted separately without duplicating hard hits or exposing text", async () => {
  const poll = (id: string, title: string) => ({ id, status: "ACTIVE", title, description: null, extraInfo: null, options: [], addenda: [] });
  const tx = {
    poll: { findMany: async () => [poll("soft", "Seçimde kime oy vereceksin?"), poll("hard", "Gey misin?"), poll("neutral", "Kahve mi çay mı?")] },
    pollAddendum: { findMany: async () => [] },
    comment: { findMany: async () => [{ id: "c1", pollId: "neutral", status: "ACTIVE", body: "Ben Kürdüm" }, { id: "c2", pollId: "neutral", status: "ACTIVE", body: "Ben kahve içerim" }] },
  };
  const hits: TriageHit[] = [];
  const summary = await triageSensitiveContent(tx as never, hit => { hits.push(hit); });
  assert.deepEqual(hits.map(h => [h.id, h.category]), [["soft", "review"], ["hard", "sexual"], ["c1", "review"]]);
  assert.equal(summary.poll.flagged, 2);
  assert.equal(summary.poll.reviewOnly, 1);
  assert.equal(summary.comment.reviewOnly, 1);
  assert.ok(!JSON.stringify({ hits, summary }).includes("Ben Kürdüm"));
});
