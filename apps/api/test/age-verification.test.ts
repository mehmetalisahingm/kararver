/**
 * #289: e-Devlet yaş doğrulama belirteci (RG 10.10.2026/33396 Md. 6–7) kayıt kapısı.
 * Rehber (Md. 12) yayımlanana kadar gerçek doğrulayıcı yok; testler sahte doğrulayıcı kullanır.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import type { AgeCheckResult, AgeVerifier } from "../src/modules/auth/age-verification.ts";
import { createHarness, memoryBackend, WEB_ORIGIN } from "./support/harness.ts";

const fakeVerifier = (seen: string[]): AgeVerifier => ({
  async verify(token) {
    seen.push(token);
    const map: Record<string, AgeCheckResult> = { "adult-token": "ADULT", "minor-token": "UNDER_18", "down-token": "UNAVAILABLE" };
    return map[token] ?? "INVALID";
  },
});

function account() {
  const nonce = randomUUID().replaceAll("-", "").slice(0, 12);
  return { email: `age_${nonce}@example.test`, username: `age_${nonce}`, displayName: "Age Tester", password: "strong-test-password-18", adultConfirmed: true };
}

async function setup(options: { ageVerificationRequired: boolean; ageVerifier?: AgeVerifier }) {
  const h = await createHarness(memoryBackend, { adultDeclarationRequired: true, ...options });
  const post = (body: unknown) => h.app.inject({
    method: "POST",
    url: "/v1/auth/register",
    headers: { origin: WEB_ORIGIN, "content-type": "application/json" },
    payload: JSON.stringify(body),
  });
  return { h, post };
}

test("age check off: registration works without an age token", async () => {
  const { h, post } = await setup({ ageVerificationRequired: false });
  try {
    const res = await post(account());
    assert.equal(res.statusCode, 202, res.body);
  } finally { await h.close(); }
});

test("age check on: missing, invalid, under-18 and unavailable tokens never create an account", async () => {
  const seen: string[] = [];
  const { h, post } = await setup({ ageVerificationRequired: true, ageVerifier: fakeVerifier(seen) });
  try {
    const cases: [string | undefined, number, string, string | null][] = [
      [undefined, 400, "VALIDATION_ERROR", "age_token_required"],
      ["forged-token", 400, "VALIDATION_ERROR", "age_token_invalid"],
      ["minor-token", 400, "VALIDATION_ERROR", "age_under_18"],
      ["down-token", 503, "FEATURE_DISABLED", null],
    ];
    for (const [token, status, code, field] of cases) {
      const body = account();
      const res = await post(token === undefined ? body : { ...body, ageToken: token });
      assert.equal(res.statusCode, status, `${token}: ${res.body}`);
      const error = res.json().error;
      assert.equal(error.code, code);
      if (field) assert.equal(error.details[0].code, field);
      assert.equal(await h.store.findUserByEmail(body.email), null, `${token} must not create a user`);
      assert.ok(!res.body.includes(token ?? "\u0000"), "token must not be echoed back");
    }
    assert.equal(h.mails.length, 0, "rejected signups send no mail");

    const ok = account();
    const res = await post({ ...ok, ageToken: "adult-token" });
    assert.equal(res.statusCode, 202, res.body);
    assert.ok(await h.store.findUserByEmail(ok.email));
    assert.ok(!h.mails.some(m => m.text.includes("adult-token")), "token must not reach outgoing mail");
    assert.deepEqual(seen, ["forged-token", "minor-token", "down-token", "adult-token"]);
  } finally { await h.close(); }
});

test("age check on with the default verifier fails closed until the official guide exists", async () => {
  const { h, post } = await setup({ ageVerificationRequired: true });
  try {
    const body = account();
    const res = await post({ ...body, ageToken: "anything" });
    assert.equal(res.statusCode, 503, res.body);
    assert.equal(res.json().error.code, "FEATURE_DISABLED");
    assert.equal(await h.store.findUserByEmail(body.email), null);
  } finally { await h.close(); }
});
