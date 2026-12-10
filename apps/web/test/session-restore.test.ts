import { test } from "node:test";
import assert from "node:assert/strict";
import { UiError } from "../src/lib/model.ts";
import { restoreWithWakeRetry } from "../src/lib/session-restore.ts";

const fast = { delayMs: 1, timeoutMs: 50 };

test("a cold-start timeout gets exactly one retry with its own deadline", async () => {
  const reads: (number | undefined)[] = [];
  let waking = 0;
  const result = await restoreWithWakeRetry(async read => {
    reads.push(read.timeoutMs);
    if (reads.length === 1) throw new UiError("REQUEST_TIMEOUT", "late");
    return "user";
  }, new AbortController().signal, () => waking++, fast);
  assert.equal(result, "user");
  assert.deepEqual(reads, [undefined, 50]);
  assert.equal(waking, 1);
});

test("a network failure is retried once and a second failure surfaces unchanged", async () => {
  let calls = 0;
  const second = new UiError("REQUEST_TIMEOUT", "still asleep");
  await assert.rejects(restoreWithWakeRetry(async () => {
    calls++;
    throw calls === 1 ? new UiError("NETWORK_ERROR", "offline") : second;
  }, new AbortController().signal, () => {}, fast), e => e === second);
  assert.equal(calls, 2);
});

test("HTTP and response errors are never retried or hidden", async () => {
  for (const code of ["HTTP_ERROR", "INVALID_RESPONSE", "ENDPOINT_UNAVAILABLE", "FORBIDDEN"]) {
    let calls = 0, waking = 0;
    const error = new UiError(code, "permanent");
    await assert.rejects(restoreWithWakeRetry(async () => { calls++; throw error; }, new AbortController().signal, () => waking++, fast), e => e === error);
    assert.equal(calls, 1, code);
    assert.equal(waking, 0, code);
  }
});

test("cancelling during the wait stops the retry before any second request", async () => {
  const controller = new AbortController();
  let calls = 0;
  const run = restoreWithWakeRetry(async () => { calls++; throw new UiError("REQUEST_TIMEOUT", "late"); },
    controller.signal, () => controller.abort(new DOMException("Vazgeç", "AbortError")), { delayMs: 1_000, timeoutMs: 50 });
  await assert.rejects(run, { name: "AbortError" });
  assert.equal(calls, 1);
});

test("a cancelled first attempt is not retried", async () => {
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(restoreWithWakeRetry(async () => {
    calls++;
    controller.abort();
    throw new UiError("NETWORK_ERROR", "aborted underneath");
  }, controller.signal, () => {}, fast));
  assert.equal(calls, 1);
});
