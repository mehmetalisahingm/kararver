import { test,expect } from "@playwright/test";
import { api, sample, failure } from "./api";
test("appeal queue shows server-confirmed urgency before opening a case",async({page})=>{
  const mock=await api(page);
  mock.handlers.set("admin.moderation.appeals.list",r=>{
    const body=sample("admin.moderation.appeals.list");
    body.data[0].urgency="OVERDUE";
    return r.fulfill({json:body});
  });
  await page.goto("/admin/appeals");
  await expect(page.getByRole("heading",{name:"Moderasyon itirazları"})).toBeVisible();
  const queue=page.getByRole("region",{name:"Bekleyen itirazlar"});
  await expect(queue.getByText("Hedef aşıldı",{exact:true})).toBeVisible();
  await expect(queue.getByRole("button",{name:/reddet|kabul et/i})).toHaveCount(0);
  expect(mock.unexpected).toEqual([]);
});
test("community moderator cannot open global appeal queue",async({page})=>{
  const mock=await api(page); let reads=0;
  mock.handlers.set("me.get",r=>{const body=sample("me.get");body.data.roles=["MODERATOR"];return r.fulfill({json:body});});
  mock.handlers.set("admin.moderation.appeals.list",r=>{reads++;return r.fulfill({status:403,json:failure("FORBIDDEN")});});
  await page.goto("/admin/appeals");
  await expect(page.getByRole("heading",{name:"Bu bölüm için yetkin yok"})).toBeVisible();
  expect(reads).toBe(0);
});

test("appeal reason is fetched only on demand and cleared on close",async({page})=>{
  const mock=await api(page);let reads=0;
  mock.handlers.set("admin.moderation.appeals.detail",r=>{reads++;return r.fulfill({json:sample("admin.moderation.appeals.detail")});});
  await page.goto("/admin/appeals");
  const open=page.getByRole("button",{name:/itiraz gerekçesini aç/i});
  await expect(open).toBeVisible();
  expect(reads).toBe(0);
  await open.click();
  const detail=page.getByRole("region",{name:"Özel itiraz gerekçesi"});
  await expect(detail.getByText("Sentetik inceleme gerekçesi.",{exact:true})).toBeVisible();
  expect(reads).toBe(1);
  await detail.getByRole("button",{name:"Gerekçeyi kapat"}).click();
  await expect(detail).toHaveCount(0);
  expect(mock.unexpected).toEqual([]);
});

test("appeal resolution requires matching preview and deliberate human confirmation",async({page})=>{
  const mock=await api(page);let posts=0;
  const row=sample("admin.moderation.appeals.list").data[0];
  const pv=sample("admin.moderation.actions.undoPreview");
  Object.assign(pv.data,{actionId:row.rejectionActionId,targetId:row.pollId,kind:"polls",originalAction:"REMOVE",undoAction:"RESTORE",currentStatus:"REMOVED",outcome:"WILL_UNDO",blocked:null,label:"Sentetik anket"});
  mock.handlers.set("admin.moderation.actions.undoPreview",r=>r.fulfill({json:pv}));
  mock.handlers.set("admin.moderation.appeals.reject",r=>{
    posts++;
    expect(r.request().postDataJSON()).toEqual({reason:"SENSITIVE_DATA_REQUEST"});
    return r.fulfill({json:sample("admin.moderation.appeals.reject")});
  });
  await page.goto("/admin/appeals");
  await page.getByRole("button",{name:/itiraz gerekçesini aç/i}).click();
  await page.getByRole("button",{name:"Karar önizlemesini yükle"}).click();
  const reject=page.getByRole("button",{name:"İtirazı reddet",exact:true});
  await expect(reject).toBeDisabled();
  await page.getByLabel("Ret gerekçesi").selectOption("SENSITIVE_DATA_REQUEST");
  await expect(reject).toBeDisabled();
  await page.getByRole("checkbox",{name:/başvuru gerekçesini ve içerik/i}).check();
  await expect(reject).toBeEnabled();
  expect(posts).toBe(0);
  await reject.click();
  await expect(page.getByText("İtiraz gerekçeli olarak reddedildi.",{exact:true})).toBeVisible();
  expect(posts).toBe(1);
  expect(mock.unexpected).toEqual([]);
});
test("blocked preview never enables appeal mutations",async({page})=>{
  const mock=await api(page);
  const row=sample("admin.moderation.appeals.list").data[0];
  const pv=sample("admin.moderation.actions.undoPreview","superseded");
  Object.assign(pv.data,{actionId:row.rejectionActionId,targetId:row.pollId});
  mock.handlers.set("admin.moderation.actions.undoPreview",r=>r.fulfill({json:pv}));
  await page.goto("/admin/appeals");
  await page.getByRole("button",{name:/itiraz gerekçesini aç/i}).click();
  await page.getByRole("button",{name:"Karar önizlemesini yükle"}).click();
  await expect(page.getByText(/geri alma engelli/)).toBeVisible();
  await expect(page.getByRole("button",{name:/itirazı reddet|itirazı kabul et/i})).toHaveCount(0);
  expect(mock.unexpected).toEqual([]);
});

test("accepted appeal sends the current digest once and refreshes the queue",async({page})=>{
  const mock=await api(page);let posts=0;
  const row=sample("admin.moderation.appeals.list").data[0];
  const pv=sample("admin.moderation.actions.undoPreview");
  Object.assign(pv.data,{actionId:row.rejectionActionId,targetId:row.pollId,kind:"polls",originalAction:"REMOVE",undoAction:"RESTORE",currentStatus:"REMOVED",outcome:"WILL_UNDO",blocked:null,label:"Sentetik anket"});
  mock.handlers.set("admin.moderation.appeals.list",r=>r.fulfill({json:posts ? {data:[],page:{hasMore:false,nextCursor:null}} : sample("admin.moderation.appeals.list")}));
  mock.handlers.set("admin.moderation.actions.undoPreview",r=>r.fulfill({json:pv}));
  mock.handlers.set("admin.moderation.actions.undo",r=>{
    posts++;
    expect(r.request().postDataJSON()).toEqual({reason:"Yanlış karar düzeltildi",digest:pv.data.digest});
    const body=sample("admin.moderation.actions.undo");
    body.data.undoOfId=row.rejectionActionId;
    body.data.outcome.id=row.pollId;
    return r.fulfill({json:body});
  });
  await page.goto("/admin/appeals");
  await page.getByRole("button",{name:/itiraz gerekçesini aç/i}).click();
  await page.getByRole("button",{name:"Karar önizlemesini yükle"}).click();
  const accept=page.getByRole("button",{name:/itirazı kabul et/i});
  await expect(accept).toBeDisabled();
  await page.getByLabel("Kabul gerekçesi").fill("Yanlış karar düzeltildi");
  await page.getByRole("checkbox",{name:/başvuru gerekçesini ve içerik/i}).check();
  await accept.click();
  await expect(page.getByText("İtiraz kabul edildi; içerik yeniden açıldı.",{exact:true})).toBeVisible();
  await expect(page.getByText("Bekleyen itiraz bulunmuyor.",{exact:true})).toBeVisible();
  expect(posts).toBe(1);
  expect(mock.unexpected).toEqual([]);
});
test("conflict response never reports appeal acceptance or retries automatically",async({page})=>{
  const mock=await api(page);let posts=0;
  const row=sample("admin.moderation.appeals.list").data[0];
  const pv=sample("admin.moderation.actions.undoPreview");
  Object.assign(pv.data,{actionId:row.rejectionActionId,targetId:row.pollId,kind:"polls",originalAction:"REMOVE",undoAction:"RESTORE",currentStatus:"REMOVED",outcome:"WILL_UNDO",blocked:null,label:"Sentetik anket"});
  mock.handlers.set("admin.moderation.actions.undoPreview",r=>r.fulfill({json:pv}));
  mock.handlers.set("admin.moderation.actions.undo",r=>{posts++;return r.fulfill({status:409,json:sample("admin.moderation.actions.undo","stale")});});
  await page.goto("/admin/appeals");
  await page.getByRole("button",{name:/itiraz gerekçesini aç/i}).click();
  await page.getByRole("button",{name:"Karar önizlemesini yükle"}).click();
  await page.getByLabel("Kabul gerekçesi").fill("Yanlış karar düzeltildi");
  await page.getByRole("checkbox",{name:/başvuru gerekçesini ve içerik/i}).check();
  await page.getByRole("button",{name:/itirazı kabul et/i}).click();
  await expect(page.getByText(/Karar sonucu doğrulanamadı/)).toBeVisible();
  await expect(page.getByRole("button",{name:/itirazı kabul et/i})).toHaveCount(0);
  await expect(page.getByText("İtiraz kabul edildi; içerik yeniden açıldı.",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Kuyruğu yenile"})).toBeEnabled();
  expect(posts).toBe(1);
  expect(mock.unexpected).toEqual([]);
});
