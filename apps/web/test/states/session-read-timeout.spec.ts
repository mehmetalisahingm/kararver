import { test, expect, type Page } from "@playwright/test";
import { api, failure } from "./api";

// Free API host cold start: the first session read may time out (15 s). The app then makes exactly one
// cancellable retry (after 2 s, 45 s deadline) before showing the error; see src/lib/session-restore.ts.
async function hangingSession(page: Page) {
  await page.clock.install();
  const mock = await api(page);
  const state = { requests: 0, recover: false, releases: [] as (() => void)[] };
  mock.handlers.set("me.get", route => {
    state.requests++;
    if (state.recover) return route.fulfill({status:401,json:failure("UNAUTHENTICATED")});
    return new Promise<void>(resolve => {
      state.releases.push(() => { void route.fulfill({status:401,json:failure("UNAUTHENTICATED")}).catch(() => {}).finally(resolve); });
    });
  });
  return { mock, state };
}

test("a session read that never responds gets one announced retry, then an accessible error; explicit retry recovers", async ({page}) => {
  const { mock, state } = await hangingSession(page);
  try {
    await page.goto("/giris");
    await expect(page.getByRole("heading", {name:"Oturum kontrol ediliyor…"})).toBeVisible();
    await expect.poll(() => state.requests).toBeGreaterThan(0);
    // Advance the real application deadline; do not synthesize a network abort.
    await page.clock.fastForward(15_001);
    await expect(page.getByRole("heading", {name:"Sunucu uyanıyor…"})).toBeVisible();
    await expect(page.getByRole("status").filter({hasText:"bir dakika kadar sürebilir"})).toHaveCount(1);
    await expect(page.getByRole("button", {name:"Vazgeç",exact:true})).toBeVisible();
    await expect(page.getByRole("heading", {name:"Bağlantı kurulamadı."})).toHaveCount(0);
    // Development StrictMode may run initial restoration twice; only the surviving one retries, once.
    const initialReads = state.requests;
    await page.clock.fastForward(2_001);
    await expect.poll(() => state.requests).toBe(initialReads + 1);
    await page.clock.fastForward(45_001);
    await expect(page.getByRole("heading", {name:"Bağlantı kurulamadı."})).toBeVisible();
    await expect(page.getByRole("alert").filter({hasText:"Sunucunun yanıtı gecikti"})).toHaveCount(1);
    // No further automatic attempts.
    await page.clock.fastForward(60_001);
    expect(state.requests).toBe(initialReads + 1);
    state.recover = true;
    const retry = page.getByRole("button", {name:"Tekrar dene",exact:true});
    await retry.focus(); await page.keyboard.press("Enter");
    await expect(page.getByLabel("E-posta", {exact:true})).toBeVisible();
    await expect(page.getByLabel("Şifre", {exact:true})).toBeVisible();
    await expect(page.getByRole("heading", {name:"Bağlantı kurulamadı."})).toHaveCount(0);
    expect(state.requests).toBe(initialReads + 2);
    expect(mock.unexpected).toEqual([]);
  } finally { for (const release of state.releases) release(); }
});

test("Vazgeç cancels the cold-start retry before it is sent", async ({page}) => {
  const { mock, state } = await hangingSession(page);
  try {
    await page.goto("/giris");
    await expect.poll(() => state.requests).toBeGreaterThan(0);
    await page.clock.fastForward(15_001);
    const cancel = page.getByRole("button", {name:"Vazgeç",exact:true});
    await expect(cancel).toBeVisible();
    const reads = state.requests;
    await cancel.focus(); await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", {name:"Bağlantı kurulamadı."})).toBeVisible();
    await expect(page.getByRole("alert").filter({hasText:"Bağlantı denemesini durdurdun."})).toHaveCount(1);
    await page.clock.fastForward(60_001);
    expect(state.requests).toBe(reads);
    expect(mock.unexpected).toEqual([]);
  } finally { for (const release of state.releases) release(); }
});
