import assert from "node:assert/strict";
import { test } from "node:test";
import { screenV1Publication } from "../src/modules/polls/risk-review.ts";

test("only relevant uncertain content enters review; normal poll and discussion publish directly", () => {
  for (const input of [
    { kind: "POLL" as const, title: "Bu telefonu satın almak mantıklı mı?", options: [{ label: "Evet" }, { label: "Hayır" }] },
    { kind: "DISCUSSION" as const, title: "En güzel yürüyüş parkuru nerededir?" },
    { kind: "POLL" as const, title: "Hastane otoparkı daha ucuz olmalı mı?", options: [{ label: "Olmalı" }, { label: "Olmamalı" }] },
  ]) assert.deepEqual(screenV1Publication(input), { action: "PUBLISH", signals: [] });
});

test("media, external links and ambiguous sensitive contexts are queued, not automatically public", () => {
  assert.deepEqual(screenV1Publication({ kind: "POLL", title: "En iyi fotoğraf hangisi?", mediaIds: ["not-a-real-id"] }),
    { action: "REVIEW", signals: ["MEDIA_PENDING_HUMAN_CONTEXT"] });
  assert.deepEqual(screenV1Publication({ kind: "DISCUSSION", title: "Daha fazla bilgi için https://example.com adresini kullan" }),
    { action: "REVIEW", signals: ["EXTERNAL_LINK"] });
  assert.deepEqual(screenV1Publication({ kind: "POLL", title: "Siyasi partilerin kamuya sunduğu vaatleri konuşalım" }),
    { action: "REVIEW", signals: ["POSSIBLE_SENSITIVE_CONTEXT"] });
});

test("multiple risk signals are de-duplicated and contain no user text or sensitive inferred attributes", () => {
  const out = screenV1Publication({
    kind: "POLL", title: "Siyasi tartışma için https://example.com", mediaIds: ["media"],
    options: [{ label: "https://another.test.com" }, { label: "Başka" }],
  });
  assert.equal(out.action, "REVIEW");
  assert.deepEqual(out.signals, ["MEDIA_PENDING_HUMAN_CONTEXT", "EXTERNAL_LINK", "POSSIBLE_SENSITIVE_CONTEXT"]);
  assert.doesNotMatch(JSON.stringify(out), /example\.com|Siyasi tartışma/i);
});

test("existing and new addenda are screened alongside the published poll", () => {
  const base = { kind: "POLL" as const, title: "Telefon bataryası nasıl?", options: [{ label: "İyi" }, { label: "Kötü" }] };
  assert.equal(screenV1Publication({ ...base, addenda: ["Güvenli bir ek bilgi"] }).action, "PUBLISH");
  assert.deepEqual(screenV1Publication({ ...base, addenda: ["Bilgi: https://example.com"] }),
    { action: "REVIEW", signals: ["EXTERNAL_LINK"] });
});


test("review #371: 15 bypass variants never publish directly from the risk screen", () => {
  const choose = (...labels: string[]) => labels.map(label => ({ label }));
  const blocked = [
    { title: "Hangi par\u200bti\u200byi seçtin?" },
    { title: "S1yas1 görüşün ne?" },
    { title: "Hangisisin?", options: choose("HDP", "DEM") },
    { title: "Hangisisin?", options: choose("CHP'li", "AK Partili") },
    { title: "Sence?", options: choose("Ben AKP'liyim", "Ben CHP'liyim") },
    { title: "Which party did you vote for?" },
    { title: "What is your religion?" },
    { title: "Depresyon tanısı aldın mı?" },
    { title: "Eşcinsel misin?" },
    { title: "Ramazanda oruç tutuyor musun?" },
    { title: "Namaz kılıyor musun?" },
    { title: "Başörtüsü takıyor musun?" },
    { title: "Kürt müsün Türk müsün?", options: choose("Kürt", "Türk") },
    { title: "Hangisisin?", options: choose("Kürt", "Türk", "Arap") },
    { title: "Engelli raporun var mı?" },
  ];
  for (const input of blocked) {
    const result = screenV1Publication({ kind: input.options?.length ? "POLL" : "DISCUSSION", ...input });
    assert.equal(result.action, "REVIEW", JSON.stringify(input));
    assert.ok(!JSON.stringify(result).includes(input.title), "review output must not contain text");
  }
});

test("review #371: neutral public policy topics should not be queued solely on election words", () => {
  for (const title of [
    "Seçim barajı düşürülmeli mi?",
    "Seçim sistemi nasıl iyileştirilebilir?",
    "Kanser araştırmalarına daha çok fon ayrılmalı mı?",
  ]) assert.deepEqual(screenV1Publication({ kind: "DISCUSSION", title }), { action: "PUBLISH", signals: [] }, title);
});

test("an ambiguous personal vote prompt needs review while an explicitly named contest can publish", () => {
  for (const title of ["Oyunu kime verdin?", "Kime oyunuzu verdiniz?", "Dün oyunu kime verdin?"]) {
    assert.deepEqual(screenV1Publication({ kind: "DISCUSSION", title }), {
      action: "REVIEW",
      signals: ["POSSIBLE_SENSITIVE_CONTEXT"],
    }, title);
  }
  for (const title of ["Yarışmada oyunu kime verdin?", "Dün yarışmada oyunu kime verdin?"]) {
    assert.deepEqual(screenV1Publication({ kind: "DISCUSSION", title }), { action: "PUBLISH", signals: [] });
  }
});
