import {test,expect} from "@playwright/test";
import {api,failure,sample} from "./api";

test("first guest enters the scroll experience and returning guests browse without a login wall",async({page})=>{
  // This suite checks shell navigation, not the embedded WebGL simulation.
  // Software GPU rendering can starve Chromium's main thread on shared CI.
  // Keep the real iframe mount/URL contract, with a deterministic document.
  // 5dcbd13 "calm cabin": the home page embeds the calm variant.
  await page.route("**/experiences/cabin/index.html?embed=1&calm=1", route => route.fulfill({
    contentType:"text/html",
    body:"<!doctype html><html lang=\"tr\"><title>Kabin test sahnesi</title><body>Kabin</body></html>",
  }));
  const mock=await api(page);
  mock.handlers.set("me.get",r=>r.fulfill({status:401,json:failure("UNAUTHENTICATED")}));
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Bir fikre kapıl."})).toBeVisible();
  // The 3D engine must not load while visitors are reading the first scene.
  await expect(page.locator("#cabin-stage iframe")).toHaveCount(0);
  await page.getByRole("link",{name:/Aşağı in/}).click();
  await expect(page.locator("#cabin-stage iframe")).toHaveCount(1);
  await expect(page.locator("#cabin-stage iframe")).toHaveAttribute("src", "/experiences/cabin/index.html?embed=1&calm=1");
  await expect(page).toHaveURL(/#cabin-stage$/);
  await page.getByRole("link", {name:/Keşfetmeye devam et/}).click();
  await expect(page).toHaveURL(/#discovery-stage$/);
  await expect(page.getByRole("heading",{name:"Bugünün kararları"})).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Bugünün kararları"})).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".space-welcome").getByRole("heading",{name:"Dünyanın nabzını tut."})).toHaveCount(0);
  expect(mock.unexpected).toEqual([]);
});

test("authenticated first visit goes directly to feed",async({page})=>{
  await api(page);
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Bugünün kararları"})).toBeVisible();
  await expect(page.locator(".space-welcome").getByRole("heading",{name:"Dünyanın nabzını tut."})).toHaveCount(0);
});

test("premium onboarding saves real category ids once after login and never casts a demo vote",async({page})=>{
  const mock=await api(page);
  let interestWrites=0;
  let voteWrites=0;
  let savedIds:string[]=[];
  mock.handlers.set("me.get",r=>r.fulfill({status:401,json:failure("UNAUTHENTICATED")}));
  mock.handlers.set("interests.get",r=>r.fulfill({json:{data:{categoryIds:[]}}}));
  mock.handlers.set("interests.put",async r=>{
    interestWrites++;
    savedIds=(await r.request().postDataJSON()).categoryIds;
    await r.fulfill({json:{data:{categoryIds:savedIds}}});
  });
  mock.handlers.set("votes.put",async r=>{
    voteWrites++;
    await r.fulfill({json:sample("votes.put")});
  });

  await page.goto("/basla");
  await page.getByRole("button",{name:"Bir karar verelim"}).click();
  await page.getByRole("button",{name:"Kendin dene"}).click();
  await page.getByRole("button",{name:"Beklerim",exact:false}).click();
  await page.getByRole("button",{name:"Keşfetmeye devam et"}).click();
  const firstInterest=page.locator('button[aria-pressed="false"]').first();
  await expect(firstInterest).toBeVisible();
  await firstInterest.click();
  await page.getByRole("link",{name:/Sana göre olan kararları/}).click();

  await page.getByLabel("E-posta",{exact:true}).fill("welcome@example.test");
  await page.getByLabel("Şifre",{exact:true}).fill("test-password");
  await page.getByRole("button",{name:"Giriş yap",exact:true}).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading",{name:"Bugünün kararları"})).toBeVisible();
  expect(interestWrites).toBe(1);
  expect(savedIds.length).toBe(1);
  expect(voteWrites).toBe(0);
  expect(mock.unexpected).toEqual([]);
});

test("existing interests are preserved instead of being silently overwritten",async({page})=>{
  const mock=await api(page);
  const existingCategoryId="01998b9a-0000-7000-8000-000000000001";
  const draftedCategoryId="01998b9a-0000-7000-8000-000000000099";
  let interestWrites=0;
  mock.handlers.set("me.get",r=>r.fulfill({status:401,json:failure("UNAUTHENTICATED")}));
  mock.handlers.set("interests.get",r=>r.fulfill({json:{data:{categoryIds:[existingCategoryId]}}}));
  mock.handlers.set("interests.put",async r=>{
    interestWrites++;
    await r.fulfill({json:{data:{categoryIds:(await r.request().postDataJSON()).categoryIds}}});
  });

  await page.addInitScript(({categoryId})=>{
    // Run this fixture only on the first document: auth redirects may reload the page.
    // Re-seeding on every navigation would resurrect a draft cleared after a successful save.
    if (sessionStorage.getItem("kv-test-welcome-seeded") === "1") return;
    sessionStorage.setItem("kv-test-welcome-seeded", "1");
    localStorage.setItem("kv-welcome-v1","1");
    localStorage.setItem("kv-welcome-draft-v1",JSON.stringify({
      version:1,
      categoryIds:[categoryId],
      demoChoice:"wait",
      returnTo:"/",
    }));
  },{categoryId:draftedCategoryId});

  await page.goto("/giris?onboarding=1&returnTo=%2F");
  await page.getByLabel("E-posta",{exact:true}).fill("existing@example.test");
  await page.getByLabel("Şifre",{exact:true}).fill("test-password");
  await page.getByRole("button",{name:"Giriş yap",exact:true}).click();

  await expect(page).toHaveURL(/\/$/);
  expect(interestWrites).toBe(0);
  expect(mock.unexpected).toEqual([]);
});

test("direct content links bypass onboarding even for first-time guests",async({page})=>{
  const mock=await api(page);
  mock.handlers.set("me.get",r=>r.fulfill({status:401,json:failure("UNAUTHENTICATED")}));
  const path=sample("polls.get").data.canonicalPath as string;
  await page.goto(path);
  await expect(page.locator(".space-welcome").getByRole("heading",{name:"Dünyanın nabzını tut."})).toHaveCount(0);
  await expect(page.locator("main h1").first()).toBeVisible();
  expect(mock.unexpected).toEqual([]);
});

test("post-login interests API failure keeps draft and allows retry without logging in again", async ({page}) => {
  const mock = await api(page);
  const categoryId = sample("categories.list").data[0].id as string;
  let writes = 0;
  let successfulWrites = 0;
  mock.handlers.set("me.get", r => r.fulfill({status: 401, json: failure("UNAUTHENTICATED")}));
  mock.handlers.set("interests.get", r => r.fulfill({json: {data: {categoryIds: []}}}));
  mock.handlers.set("interests.put", async r => {
    writes++;
    if (writes === 1) return r.fulfill({status: 503, json: failure("INTERNAL_ERROR")});
    successfulWrites++;
    await r.fulfill({json: {data: {categoryIds: [categoryId]}}});
  });
  await page.addInitScript(({categoryId}) => {
    // Run this fixture only on the first document: auth redirects may reload the page.
    // Re-seeding on every navigation would resurrect a draft cleared after a successful save.
    if (sessionStorage.getItem("kv-test-welcome-seeded") === "1") return;
    sessionStorage.setItem("kv-test-welcome-seeded", "1");
    localStorage.setItem("kv-welcome-v1", "1");
    localStorage.setItem("kv-welcome-draft-v1", JSON.stringify({
      version: 1, categoryIds: [categoryId], demoChoice: "wait", returnTo: "/",
    }));
  }, {categoryId});
  await page.goto("/giris?onboarding=1&returnTo=%2F");
  await page.getByLabel("E-posta", {exact: true}).fill("retry@example.test");
  await page.getByLabel("Şifre", {exact: true}).fill("test-password");
  await page.getByRole("button", {name: "Giriş yap", exact: true}).click();

  await expect(page.getByRole("alert").filter({hasText: "Giriş başarılı, ancak ilgi alanların kaydedilemedi"})).toHaveCount(1);
  await expect(page.getByRole("button", {name: "İlgi alanlarını yeniden kaydet"})).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("kv-welcome-draft-v1"))).not.toBeNull();

  await page.getByRole("button", {name: "İlgi alanlarını yeniden kaydet"}).click();
  await expect(page).toHaveURL(/\/$/);
  expect(writes).toBe(2);
  expect(successfulWrites).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem("kv-welcome-draft-v1"))).toBeNull();
  expect(mock.unexpected).toEqual([]);
});

test("401 during post-login interest save returns to login and keeps draft for another session", async ({page}) => {
  const mock = await api(page);
  const categoryId = sample("categories.list").data[0].id as string;
  let interestReads = 0;
  let writes = 0;
  mock.handlers.set("me.get", r => r.fulfill({status: 401, json: failure("UNAUTHENTICATED")}));
  mock.handlers.set("interests.get", r => {
    interestReads++;
    return r.fulfill(interestReads === 1
      ? {status: 401, json: failure("UNAUTHENTICATED")}
      : {json: {data: {categoryIds: []}}});
  });
  mock.handlers.set("interests.put", async r => {
    writes++;
    await r.fulfill({json: {data: {categoryIds: [categoryId]}}});
  });
  await page.addInitScript(({categoryId}) => {
    // Run this fixture only on the first document: auth redirects may reload the page.
    // Re-seeding on every navigation would resurrect a draft cleared after a successful save.
    if (sessionStorage.getItem("kv-test-welcome-seeded") === "1") return;
    sessionStorage.setItem("kv-test-welcome-seeded", "1");
    localStorage.setItem("kv-welcome-v1", "1");
    localStorage.setItem("kv-welcome-draft-v1", JSON.stringify({
      version: 1, categoryIds: [categoryId], demoChoice: "wait", returnTo: "/",
    }));
  }, {categoryId});
  await page.goto("/giris?onboarding=1&returnTo=%2F");
  await page.getByLabel("E-posta", {exact: true}).fill("expired@example.test");
  await page.getByLabel("Şifre", {exact: true}).fill("test-password");
  await page.getByRole("button", {name: "Giriş yap", exact: true}).click();

  await expect(page.getByText("Oturumun sona erdi. İlgi alanı seçimlerin korundu; yeniden giriş yap.")).toBeVisible();
  await expect(page.getByRole("button", {name: "İlgi alanlarını yeniden kaydet"})).toHaveCount(0);
  await expect(page.getByRole("button", {name: "Giriş yap", exact: true})).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("kv-welcome-draft-v1"))).not.toBeNull();

  await page.getByLabel("Şifre", {exact: true}).fill("test-password");
  await page.getByRole("button", {name: "Giriş yap", exact: true}).click();
  await expect(page).toHaveURL(/\/$/);
  expect(interestReads).toBe(2);
  expect(writes).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem("kv-welcome-draft-v1"))).toBeNull();
  expect(mock.unexpected).toEqual([]);
});


test("registration confirms login and retains post-signup interests retry after session changes", async ({page}) => {
  const mock = await api(page);
  const categoryId = sample("categories.list").data[0].id as string;
  let writes = 0; let logins = 0; let registrations = 0;
  mock.handlers.set("me.get", r => r.fulfill({status:401,json:failure("UNAUTHENTICATED")}));
  mock.handlers.set("auth.register", r => { registrations++; return r.fulfill({status:202,json:sample("auth.register")}); });
  mock.handlers.set("auth.login", r => { logins++; return r.fulfill({json:sample("auth.login")}); });
  mock.handlers.set("interests.get", r => r.fulfill({json:{data:{categoryIds:[]}}}));
  mock.handlers.set("interests.put", r => {
    writes++;
    return writes === 1 ? r.fulfill({status:503,json:failure()}) : r.fulfill({json:{data:{categoryIds:[categoryId]}}});
  });
  await page.addInitScript(({categoryId}) => {
    // Run this fixture only on the first document: auth redirects may reload the page.
    // Re-seeding on every navigation would resurrect a draft cleared after a successful save.
    if (sessionStorage.getItem("kv-test-welcome-seeded") === "1") return;
    sessionStorage.setItem("kv-test-welcome-seeded", "1");
    localStorage.setItem("kv-welcome-v1","1");
    localStorage.setItem("kv-welcome-draft-v1",JSON.stringify({version:1,categoryIds:[categoryId],demoChoice:"wait",returnTo:"/"}));
  },{categoryId});
  await page.goto("/kayit?onboarding=1&returnTo=%2F");
  await page.getByLabel("Görünen ad",{exact:true}).fill("Signup retry");
  await page.getByLabel("Kullanıcı adı",{exact:true}).fill("signup_retry");
  await page.getByLabel("E-posta",{exact:true}).fill("signup_retry@example.test");
  await page.getByLabel("Şifre",{exact:true}).fill("Signup-password-123");
  await page.getByRole("checkbox",{name:/18 yaşımı doldurduğumu beyan ediyorum/}).check();
  await page.getByRole("button",{name:"Hesap oluştur",exact:true}).click();
  await expect(page.getByRole("button",{name:"İlgi alanlarını yeniden kaydet"})).toBeVisible();
  await page.getByRole("button",{name:"İlgi alanlarını yeniden kaydet"}).click();
  await expect(page).toHaveURL(/\/$/);
  expect(registrations).toBe(1); expect(logins).toBe(1); expect(writes).toBe(2);
  expect(await page.evaluate(()=>localStorage.getItem("kv-welcome-draft-v1"))).toBeNull();
});

test("unverified sign-in redirects to email verification without consuming onboarding draft", async ({page}) => {
  const mock = await api(page);
  const categoryId = sample("categories.list").data[0].id as string;
  let writes = 0;
  mock.handlers.set("me.get", r => r.fulfill({status: 401, json: failure("UNAUTHENTICATED")}));
  mock.handlers.set("auth.login", r => {
    const response = sample("auth.login");
    response.data.emailVerified = false;
    return r.fulfill({json: response});
  });
  mock.handlers.set("interests.put", r => {
    writes++;
    return r.fulfill({json: {data: {categoryIds: [categoryId]}}});
  });
  await page.addInitScript(({categoryId}) => {
    // Run this fixture only on the first document: auth redirects may reload the page.
    // Re-seeding on every navigation would resurrect a draft cleared after a successful save.
    if (sessionStorage.getItem("kv-test-welcome-seeded") === "1") return;
    sessionStorage.setItem("kv-test-welcome-seeded", "1");
    localStorage.setItem("kv-welcome-v1", "1");
    localStorage.setItem("kv-welcome-draft-v1", JSON.stringify({
      version: 1, categoryIds: [categoryId], demoChoice: "wait", returnTo: "/",
    }));
  }, {categoryId});
  await page.goto("/giris?onboarding=1&returnTo=%2F");
  await page.getByLabel("E-posta", {exact: true}).fill("unverified@example.test");
  await page.getByLabel("Şifre", {exact: true}).fill("test-password");
  await page.getByRole("button", {name: "Giriş yap", exact: true}).click();

  await expect(page).toHaveURL(/dogrula[?]returnTo=%2F&onboarding=1/);
  await expect(page.getByRole("status").filter({hasText: "E-posta adresin henüz doğrulanmadı."})).toBeVisible();
  await expect(page.getByRole("button", {name: "Doğrulama bağlantısını yeniden gönder"})).toBeVisible();
  expect(writes).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem("kv-welcome-draft-v1"))).not.toBeNull();
  expect(mock.unexpected).toEqual([]);
});
