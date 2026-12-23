import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const playwrightDir = process.env.PLAYWRIGHT_CORE_DIR;
const executablePath = process.env.CHROMIUM_PATH;
const negativeControl = process.argv.includes("--negative-control");
const aiOnly = process.argv.includes("--ai-only");
const SCOPED_DELETE = "key.startsWith(OWN_PREFIX) && ";
const FOREIGN_CACHE = "gym3-v1";
const STALE_OWN_CACHE = "te-stale";
const FOREIGN_STORAGE_KEY = "gym.token";
const STAGE_IDS = ["words", "frames", "listen", "answers", "dialogue", "reading"];
const TAB_COUNT = 4;
const LONG_AGO = "2000-01-01";
const SEEDED_DUE_CARDS = ["airport-baggage:words:0", "survival:listen:1", "hotel-dining:answers:2", "shop-price:frames:0"];
const SEEDED_STALE_CARDS = ["airport-baggage:words:999", "removed-unit:words:0", "survival:unknown:0"];
const NOT_YET_DUE_CARD = { id: "tour-sunset:words:1", due: "2999-01-01" };
const VIEWPORT = { width: 400, height: 800 };
const API_PATTERN = "https://api.anthropic.com/**";
const FAKE_KEY = "sk-ant-smoke-0000";
const AI_UNIT_ID = "hotel-checkin";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const SDK_ATTEMPTS = 3;
const ABORT = "abort";
const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-expose-headers": "*",
};
const USAGE_PER_REPLY = { input_tokens: 100, output_tokens: 40, cache_creation_input_tokens: 20, cache_read_input_tokens: 5 };
const INPUT_PER_REPLY = 125;
const OUTPUT_PER_REPLY = 40;
const FEEDBACK = [
  { better: "I would like to check in.", better_zh: "我想辦理入住。", note_zh: "加上 I would like 更有禮貌。" },
  { better: "Here is my passport.", better_zh: "這是我的護照。", note_zh: "遞東西給對方時說 Here is。" },
  { better: "What time is breakfast?", better_zh: "早餐是幾點？", note_zh: "問時間用 What time is。" },
];
const MAX_STEPS = 200;
const STUCK_TIMEOUT_MS = 5000;
const LEAKED_VALUE = /\[object |\bundefined\b|\bnull\b|\bNaN\b/;
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
};

if (!playwrightDir || !executablePath) {
  console.error("需要環境變數 PLAYWRIGHT_CORE_DIR（裝了 playwright-core 的資料夾）與 CHROMIUM_PATH（Chromium 執行檔）");
  process.exit(2);
}

const { chromium } = createRequire(join(playwrightDir, "package.json"))("playwright-core");

async function serviceWorkerSource() {
  const source = await readFile(join(root, "sw.js"), "utf8");
  if (!negativeControl) return source;
  assert.ok(source.includes(SCOPED_DELETE), "負向控制要改的那段程式不存在");
  return source.replace(SCOPED_DELETE, "");
}

function startServer() {
  const server = createServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    if (pathname === "/__seed") {
      response.writeHead(200, { "content-type": MIME[".html"] }).end("<!DOCTYPE html><title>seed</title>");
      return;
    }
    const relative = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
    const file = normalize(join(root, relative));
    if (!file.startsWith(root + sep)) {
      response.writeHead(403).end();
      return;
    }
    try {
      const body = relative === "/sw.js" ? await serviceWorkerSource() : await readFile(file);
      response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function installFakes() {
  const voice = { name: "Fake English", lang: "en-US", voiceURI: "fake-en" };
  const synth = {
    speaking: false,
    pending: false,
    spoken: [],
    getVoices: () => [voice],
    cancel() {},
    addEventListener() {},
    speak(utterance) {
      this.spoken.push(utterance.text);
      setTimeout(() => utterance.onend?.(), 5);
    },
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  window.SpeechRecognition = class {
    start() {
      setTimeout(() => {
        const heard = window.__heard ?? "";
        if (heard) {
          const result = [{ transcript: heard }];
          result.isFinal = true;
          this.onresult?.({ results: [result] });
        } else this.onerror?.({ error: "no-speech" });
        this.onend?.();
      }, 5);
    }
    abort() {
      this.onend?.();
    }
  };
  window.webkitSpeechRecognition = window.SpeechRecognition;
}

function aiReply(fields = {}) {
  return {
    feedback: null,
    reply_en: "Good afternoon. Are you checking in?",
    reply_zh: "午安，要辦入住嗎？",
    goals_done: [],
    suggestions: [
      { en: "Check in, please.", zh: "我要辦入住。" },
      { en: "I have a reservation.", zh: "我有訂房。" },
    ],
    finished: false,
    ...fields,
  };
}

function apiContent(payload) {
  return [
    { type: "thinking", thinking: "", signature: "smoke-signature" },
    { type: "text", text: typeof payload === "string" ? payload : JSON.stringify(payload) },
  ];
}

function apiMessage(payload, overrides = {}) {
  return {
    status: 200,
    body: {
      id: "msg_smoke",
      type: "message",
      role: "assistant",
      model: "claude-opus-5-6",
      content: apiContent(payload),
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: USAGE_PER_REPLY,
      ...overrides,
    },
  };
}

function apiStop(stopReason) {
  return apiMessage(aiReply(), { stop_reason: stopReason, content: [] });
}

function apiError(status, type, headers = {}) {
  return { status, headers, body: { type: "error", error: { type, message: `smoke ${type}` } } };
}

async function mockApi(context) {
  const requests = [];
  const queue = [];
  await context.route(API_PATTERN, async route => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }
    requests.push({ headers: request.headers(), body: request.postDataJSON() });
    const next = queue.shift() ?? apiError(500, "unexpected_request", { "x-should-retry": "false" });
    if (next === ABORT) {
      await route.abort("internetdisconnected");
      return;
    }
    await route.fulfill({
      status: next.status,
      headers: { ...CORS_HEADERS, "content-type": "application/json", ...next.headers },
      body: JSON.stringify(next.body),
    });
  });
  return { requests, queue };
}

async function waitForController(page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller) return;
    await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
  });
}

async function checkCacheIsolation(page, base) {
  await page.goto(`${base}/__seed`);
  await page.evaluate(
    async names => {
      for (const name of names) await (await caches.open(name)).put("/marker", new Response("x"));
    },
    [FOREIGN_CACHE, STALE_OWN_CACHE],
  );
  await page.goto(`${base}/`);
  await waitForController(page);
  const keys = await page.evaluate(() => caches.keys());
  assert.ok(!keys.includes(STALE_OWN_CACHE), "啟用後應該刪掉自己的舊快取");
  assert.ok(keys.some(key => key.startsWith("te-")), "應該建立自己的快取");
  return keys.includes(FOREIGN_CACHE);
}

async function speakInto(page, panel, heard) {
  await page.evaluate(text => {
    window.__heard = text;
  }, heard);
  await panel.locator('[data-act="say"]').click();
  await panel.locator(".verdict").waitFor();
}

async function pickCorrect(page, correctLabels) {
  const options = page.locator(".mcq:not([data-answered])").first().locator('[data-act="option"]');
  const labels = await options.allInnerTexts();
  const position = labels.findIndex(label => correctLabels.includes(label));
  assert.ok(position >= 0, `找不到正解，選項是：${labels.join(" / ")}`);
  await options.nth(position).click();
  assert.equal(await page.locator(".option.wrong").count(), 0, "選正解不應該標紅");
}

async function listenAnswers(cardIds) {
  const labels = [];
  for (const cardId of cardIds) {
    const [unitId, kind, index] = cardId.split(":");
    if (kind !== "listen") continue;
    const unit = JSON.parse(await readFile(join(root, "content", "units", `${unitId}.json`), "utf8"));
    labels.push(unit.listen[index].zh, unit.listen[index].gap);
  }
  return labels;
}

async function assertCleanText(page) {
  const text = await page.locator("#view").innerText();
  const leak = LEAKED_VALUE.exec(text);
  assert.equal(leak, null, `畫面上出現沒轉成元素的值「${leak?.[0]}」：${page.url()}`);
}

async function driveStage(page) {
  for (let stepCount = 0; stepCount < MAX_STEPS; stepCount += 1) {
    await assertCleanText(page);
    if (await page.locator("[data-finish]").count()) return;
    const pending = page.locator('.say-panel:not([data-passed="1"])').first();
    if (await pending.count()) {
      await pending.evaluate(node => node.setAttribute("data-driving", "1"));
      const panel = page.locator(".say-panel[data-driving]");
      await speakInto(page, panel, await panel.getAttribute("data-target"));
      assert.equal(await panel.getAttribute("data-passed"), "1", "照標準句說應該通過");
      await panel.evaluate(node => node.removeAttribute("data-driving"));
      continue;
    }
    const openQuestion = page.locator(".mcq:not([data-answered])").first();
    if (await openQuestion.count()) {
      await openQuestion.locator('[data-act="option"]').first().click();
      continue;
    }
    try {
      await page.locator('[data-act="next"]').click({ timeout: STUCK_TIMEOUT_MS });
    } catch {
      throw new Error(`卡在 ${page.url()}，畫面內容：\n${await page.locator("#view").innerText()}`);
    }
  }
  throw new Error(`這一關走了 ${MAX_STEPS} 步還沒結束：${page.url()}`);
}

async function open(page, base, hash) {
  await page.goto(`${base}/${hash}`);
  await page.locator(`#view .page[data-route="${hash}"]`).waitFor();
}

async function checkSayFeedback(page, base, unitId) {
  await open(page, base, `#/unit/${unitId}/words`);
  const panel = page.locator(".say-panel").first();
  await speakInto(page, panel, "banana");
  assert.equal(await panel.locator(".verdict.fail").count(), 1, "說錯應該顯示未通過");
  await speakInto(page, panel, await panel.getAttribute("data-target"));
  assert.equal(await panel.locator(".verdict.pass").count(), 1, "說對應該顯示通過");
  assert.ok((await panel.locator(".say-words .ok").count()) > 0, "說對的字應該標成綠色");
  await panel.locator('[data-act="record"]').click();
  await page.getByText("停止錄音").waitFor();
  await page.waitForTimeout(300);
  await panel.locator('[data-act="record"]').click();
  await panel.locator('audio[src^="blob:"]').waitFor();
}

async function checkWordLore(page, base, unit) {
  const word = unit.words[0];
  const lastSpoken = () => page.evaluate(() => window.speechSynthesis.spoken.at(-1));
  await open(page, base, `#/unit/${unit.id}/words`);
  const card = page.locator(".card").first();
  assert.equal(await card.locator(".headword").innerText(), word.en);
  const definition = card.locator('[data-act="definition"]');
  assert.ok((await definition.innerText()).includes(word.def), "單字卡要顯示英文解釋");
  await definition.click();
  assert.equal(await lastSpoken(), word.def, "點英文解釋要唸出來");
  assert.ok((await card.locator('[data-lore="origin"]').innerText()).includes(word.origin), "單字卡要顯示字的故事");
  const comparison = card.locator('[data-lore="compare"]');
  const comparisonText = await comparison.innerText();
  assert.ok(comparisonText.includes(word.compare.with) && comparisonText.includes(word.compare.note), "單字卡要顯示相近字的比較");
  const examples = comparison.locator(".chip");
  assert.equal(await examples.count(), word.compare.examples.length, "比較要附例句");
  await examples.nth(1).click();
  assert.equal(await lastSpoken(), word.compare.examples[1].en, "點例句要唸出來");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(overflow, 0, "單字卡不可以水平溢出");
}

async function checkWrongChoice(page, base, unit) {
  await open(page, base, `#/unit/${unit.id}/listen`);
  const question = page.locator(".mcq").first();
  await question.locator('[data-act="option"]').filter({ hasText: unit.listen[0].wrong[0] }).click();
  assert.equal(await question.locator(".option.wrong").count(), 1, "選錯的選項應該標紅");
  assert.equal(await question.locator(".option.right").innerText(), unit.listen[0].zh, "正解應該標綠");
  await page.locator('.gap-area [data-act="option"]').first().click();
  await page.locator(".reveal").waitFor();
}

async function checkPhonics(page, base) {
  const { lessons } = JSON.parse(await readFile(join(root, "content", "phonics.json"), "utf8"));
  await open(page, base, "#/phonics");
  assert.equal(await page.locator(".stage-row").count(), lessons.length, "發音課清單應該列出每一課");
  for (const lesson of lessons) {
    await open(page, base, `#/phonics/${lesson.id}`);
    await driveStage(page);
    const saved = await page.evaluate(id => JSON.parse(localStorage.getItem("te.progress"))?.phonics?.[id], lesson.id);
    assert.equal(saved?.total, lesson.pairs.length + lesson.say.length, `${lesson.id} 的滿分應該是聽辨加跟唸的題數`);
  }
  await open(page, base, `#/phonics/${lessons[0].id}`);
  await page.locator('[data-act="next"]').click();
  const card = page.locator(".card[data-spoken]");
  const spoken = await card.getAttribute("data-spoken");
  const heardLast = await page.evaluate(() => window.speechSynthesis.spoken.at(-1));
  assert.equal(heardLast, spoken, "聽辨題播放的字應該就是要選的那個字");
  const other = [lessons[0].pairs[0].a, lessons[0].pairs[0].b].find(choice => choice !== spoken);
  await card.locator('[data-act="option"]').getByText(other, { exact: true }).click();
  assert.equal(await card.locator(".option.wrong").innerText(), other, "選到沒唸的那個字應該標紅");
  assert.equal(await card.locator(".option.right").innerText(), spoken, "唸的那個字應該標綠");
  return lessons.length;
}

async function checkReview(page, base, missedCardIds) {
  const today = await page.evaluate(() => {
    const now = new Date();
    const pad = number => String(number).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  });
  const real = await page.evaluate(() => JSON.parse(localStorage.getItem("te.cards")));
  for (const cardId of missedCardIds) {
    assert.equal(real[cardId].box, 1, `${cardId} 第一次答錯應該留在第一盒`);
    assert.equal(real[cardId].due, today, `${cardId} 第一次答錯應該當天就到期`);
  }
  const waiting = Object.values(real).filter(card => card.due > today);
  assert.ok(waiting.length > 0 && waiting.every(card => card.box === 1), "第一次答對的卡片應該進第一盒、隔天才到期");

  await page.evaluate(
    ([dueIds, staleIds, due, later]) => {
      const cards = { [later.id]: { box: 1, due: later.due } };
      for (const cardId of [...dueIds, ...staleIds]) cards[cardId] = { box: 2, due };
      localStorage.setItem("te.cards", JSON.stringify(cards));
    },
    [SEEDED_DUE_CARDS, SEEDED_STALE_CARDS, LONG_AGO, NOT_YET_DUE_CARD],
  );
  await open(page, base, "#/");
  assert.equal(await page.locator(".quick-card").count(), 3, "首頁應該有複習、發音、句型表三個入口");
  assert.equal(await page.locator(".quick-card.due").count(), 1, "有到期的卡片時首頁要標出來");
  await open(page, base, "#/review");
  assert.equal(await page.locator(".count").innerText(), `1 / ${SEEDED_DUE_CARDS.length}`, "只出還存在、而且已到期的卡片");
  const correctLabels = await listenAnswers(SEEDED_DUE_CARDS);
  while (!(await page.locator("[data-finish]").count())) {
    const panel = page.locator(".say-panel");
    if (await panel.count()) await speakInto(page, panel, await panel.getAttribute("data-target"));
    while (await page.locator(".mcq:not([data-answered])").count()) await pickCorrect(page, correctLabels);
    await page.locator('[data-act="next"]').click();
  }
  const cards = await page.evaluate(() => JSON.parse(localStorage.getItem("te.cards")));
  for (const cardId of SEEDED_DUE_CARDS) {
    assert.equal(cards[cardId].box, 3, `${cardId} 答對後應該往後一盒`);
    assert.ok(cards[cardId].due > today, `${cardId} 答對後應該排到之後`);
  }
  for (const cardId of SEEDED_STALE_CARDS) assert.equal(cards[cardId], undefined, `${cardId} 對不到內容，應該被清掉`);
  assert.deepEqual(cards[NOT_YET_DUE_CARD.id], { box: 1, due: NOT_YET_DUE_CARD.due }, "還沒到期的卡片不應該被動到");
  await page.locator('nav.tabs a[href="#/review"]').click();
  await page.locator("[data-empty]").waitFor();
  await open(page, base, "#/");
  assert.equal(await page.locator(".quick-card.due").count(), 0, "複習完首頁不應該再標到期");
}

async function checkFrames(page, base, unitCount) {
  await open(page, base, "#/frames");
  await assertCleanText(page);
  const groups = await page.locator(".frame-card").count();
  const examples = await page.locator(".frame-card .chip").count();
  assert.ok(groups > unitCount, "句型表應該整理出各單元的句型");
  assert.ok(examples > groups, "同一個句型應該收進多個例句");
}

async function reopen(page, base, hash) {
  await open(page, base, "#/");
  await open(page, base, hash);
}

async function sendLine(page, text) {
  await page.locator('input[name="say"]').fill(text);
  await page.locator('[data-act="send"]').click();
}

async function checkAiHappyPath(page, base, api) {
  const chatRoute = `#/unit/${AI_UNIT_ID}/ai`;
  const opening = apiMessage(aiReply());
  api.queue.push(opening);
  await reopen(page, base, chatRoute);
  assert.equal(api.requests.length, 0, "還沒按開始之前不應該呼叫 API");
  await page.locator('[data-act="start"]').click();
  await page.locator(".bubble.staff").waitFor();
  const first = api.requests[0];
  assert.equal(first.headers.authorization, `Bearer ${FAKE_KEY}`, "API key 要由 SDK 帶在驗證標頭");
  assert.equal(first.headers["anthropic-dangerous-direct-browser-access"], "true");
  assert.ok(first.headers["anthropic-beta"].includes(FALLBACK_BETA), "Opus 應該帶備援模型的 beta 標頭");
  assert.equal(first.body.model, "claude-opus-5-6");
  assert.equal(first.body.fallbacks, "default");
  assert.equal(first.body.output_config.effort, "low");
  assert.equal(first.body.output_config.format.type, "json_schema");
  assert.equal(first.body.output_config.format.schema.additionalProperties, false);
  assert.equal(first.body.thinking, undefined, "不應該送 thinking 設定");
  assert.equal(first.body.temperature, undefined, "不應該送 temperature");
  assert.equal(first.body.messages.length, 1);
  assert.ok(first.body.system.includes("hotel front desk receptionist"), "系統提示要帶這個單元的角色");
  assert.equal(await page.evaluate(() => window.speechSynthesis.spoken.at(-1)), "Good afternoon. Are you checking in?", "對方的話要唸出來");
  assert.equal(await page.locator(".dock .chip").count(), 2, "應該顯示兩個建議回答");
  await page.locator(".dock .chip").first().click();
  assert.equal(await page.locator('input[name="say"]').inputValue(), "Check in, please.", "點建議回答要填進輸入框");

  api.queue.push(apiMessage(aiReply({ feedback: FEEDBACK[0], reply_en: "May I see your passport?", reply_zh: "可以看一下護照嗎？", goals_done: ["checkin", "not-a-goal"] })));
  await page.locator('[data-act="send"]').click();
  await page.locator(".feedback").waitFor();
  const second = api.requests[1];
  assert.deepEqual(second.body.messages.map(message => message.role), ["user", "assistant", "user"]);
  assert.deepEqual(second.body.messages[0], first.body.messages[0], "前面的訊息要原樣帶回");
  assert.deepEqual(second.body.messages[1].content, opening.body.content, "AI 的回覆（含 thinking 區塊）要原樣帶回");
  assert.equal(second.body.messages[2].content, "Check in, please.");
  assert.equal(await page.locator(".goals li.done").count(), 1, "只有這個單元認得的目標會打勾");
  assert.equal(await page.locator(".feedback .en").innerText(), FEEDBACK[0].better);
  const usageText = await page.locator(".dock .usage").innerText();
  assert.ok(usageText.includes(String(INPUT_PER_REPLY * 2)) && usageText.includes(String(OUTPUT_PER_REPLY * 2)), `用量要累加：${usageText}`);

  await page.evaluate(() => {
    window.__heard = "passport here";
  });
  await page.locator('[data-act="mic"]').click();
  await page.waitForFunction(() => document.querySelector('input[name="say"]').value === "passport here");

  api.queue.push(apiStop("schema_enforcement_failed"), apiMessage(aiReply({ feedback: FEEDBACK[1], reply_en: "Thank you. Here is your key.", goals_done: ["checkin", "passport"] })));
  await page.locator('[data-act="send"]').click();
  await page.locator(".feedback").nth(1).waitFor();
  assert.equal(api.requests.length, 4, "格式不符時要自動重送一次");
  assert.deepEqual(api.requests[3].body.messages, api.requests[2].body.messages, "重送的內容要跟第一次一樣");

  api.queue.push(apiMessage("this is not json"), apiMessage(aiReply({ feedback: FEEDBACK[2], reply_en: "Breakfast is from six to ten. Enjoy your stay!", goals_done: ["checkin", "passport", "breakfast", "wifi"], suggestions: [], finished: true })));
  await sendLine(page, "breakfast time");
  await page.locator("[data-finish]").waitFor();
  assert.equal(api.requests.length, 6, "回覆不是 JSON 時也要重送一次");
  assert.equal(await page.locator(".finish .big").innerText(), "4 / 4");

  const saved = await page.evaluate(unitId => {
    const read = key => JSON.parse(localStorage.getItem(key));
    return { phrases: read("te.phrases"), cards: read("te.cards"), progress: read("te.progress")[unitId].ai };
  }, AI_UNIT_ID);
  assert.deepEqual(saved.phrases.map(phrase => phrase.en), FEEDBACK.map(item => item.better), "更自然的說法要存起來");
  assert.deepEqual(Object.keys(saved.cards).sort(), ["my:phrases:0", "my:phrases:1", "my:phrases:2"], "學到的句子要排進複習");
  assert.equal(saved.progress.best, 4);

  await open(page, base, `#/unit/${AI_UNIT_ID}`);
  assert.equal(await page.locator(".extra-list .badge.done").innerText(), "最佳 4 / 4");
  await open(page, base, "#/review");
  assert.equal(await page.locator(".count").innerText(), `1 / ${FEEDBACK.length}`, "學到的句子當天就會出現在今日複習");
  assert.ok((await page.locator(".review-item .label").first().innerText()).includes("AI 對話學到的句子"));
  await driveStage(page);
  const graded = await page.evaluate(() => JSON.parse(localStorage.getItem("te.cards")));
  assert.equal(graded["my:phrases:0"].box, 2, "複習答對要往後一盒");
}

async function checkAiErrors(page, base, api) {
  const chatRoute = `#/unit/${AI_UNIT_ID}/ai`;
  const cases = [
    { kind: "auth", responses: [apiError(401, "authentication_error")] },
    { kind: "rate", responses: Array(SDK_ATTEMPTS).fill(apiError(429, "rate_limit_error", { "retry-after-ms": "1" })) },
    { kind: "refusal", responses: [apiStop("refusal")] },
    { kind: "schema", responses: [apiStop("schema_enforcement_failed"), apiStop("schema_enforcement_failed")] },
    { kind: "truncated", responses: [apiStop("max_tokens")] },
    { kind: "bad-request", responses: [apiError(400, "invalid_request_error")] },
    { kind: "network", responses: Array(SDK_ATTEMPTS).fill(ABORT) },
  ];
  for (const { kind, responses } of cases) {
    const before = api.requests.length;
    api.queue.push(...responses);
    await reopen(page, base, chatRoute);
    await page.locator('[data-act="start"]').click();
    await page.locator(`[data-ai-error="${kind}"]`).waitFor({ timeout: 15000 });
    assert.equal(api.requests.length - before, responses.length, `${kind}：送出的請求數不對`);
    assert.equal(api.queue.length, 0, `${kind}：準備好的回應沒有用完`);
    assert.equal(await page.locator(".bubble").count(), 0, `${kind}：失敗時不應該出現對話`);
  }

  api.queue.push(apiMessage(aiReply()));
  await page.locator('[data-act="start"]').click();
  await page.locator(".bubble.staff").waitFor();
  assert.equal(await page.locator(".error-box").count(), 0, "重試成功後錯誤訊息要消失");

  api.queue.push(apiError(401, "authentication_error"));
  await sendLine(page, "hello");
  await page.locator('[data-ai-error="auth"]').waitFor();
  assert.equal(await page.locator(".bubble.you").count(), 0, "送出失敗時不留下自己那一句");
  assert.equal(await page.locator('input[name="say"]').inputValue(), "hello", "送出失敗時把字放回輸入框");
  assert.equal(await page.locator(".error-box a").getAttribute("href"), "#/settings", "金鑰有問題時要能直接去設定頁");
}

async function checkAiModelChoice(page, base, api) {
  await open(page, base, "#/settings");
  await page.locator('select[name="model"]').selectOption("claude-haiku-5-5");
  const before = api.requests.length;
  api.queue.push(apiMessage(aiReply()));
  await reopen(page, base, `#/unit/${AI_UNIT_ID}/ai`);
  await page.locator('[data-act="start"]').click();
  await page.locator(".bubble.staff").waitFor();
  const request = api.requests[before];
  assert.equal(request.body.model, "claude-haiku-5-5");
  assert.equal(request.body.fallbacks, undefined, "Haiku 沒有伺服器端備援，不應該送 fallbacks");
  assert.ok(!(request.headers["anthropic-beta"] ?? "").includes(FALLBACK_BETA));
}

async function checkAi(browser, base) {
  const context = await browser.newContext({ viewport: VIEWPORT, serviceWorkers: "block" });
  try {
    await context.addInitScript(installFakes);
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    const api = await mockApi(context);

    await open(page, base, `#/unit/${AI_UNIT_ID}/ai`);
    assert.equal(await page.locator('[data-ai="no-key"]').count(), 1, "沒有 API key 時要先請使用者去設定");
    assert.equal(await page.locator('[data-act="start"]').count(), 0);

    await open(page, base, "#/settings");
    await page.locator('input[name="apiKey"]').fill(`  ${FAKE_KEY}  `);
    await page.locator('[data-act="save-key"]').click();
    assert.equal(await page.evaluate(() => localStorage.getItem("te.apiKey")), FAKE_KEY);
    assert.equal(await page.locator('input[name="apiKey"]').inputValue(), "", "存好之後輸入框要清空");
    const status = await page.locator("[data-key-status]").innerText();
    assert.ok(status.includes(FAKE_KEY.slice(-4)) && !status.includes(FAKE_KEY), "只顯示 key 的最後四碼");

    await checkAiHappyPath(page, base, api);
    await checkAiErrors(page, base, api);
    await checkAiModelChoice(page, base, api);

    await open(page, base, "#/settings");
    await page.locator('[data-act="clear-key"]').click();
    assert.equal(await page.evaluate(() => localStorage.getItem("te.apiKey")), null, "清除後 key 不應該留在這台裝置上");
    assert.deepEqual(pageErrors, [], "AI 對話不應該有未處理的錯誤");
    return api.requests.length;
  } finally {
    await context.close();
  }
}

async function checkSettings(page, base) {
  await open(page, base, "#/settings");
  assert.equal(await page.locator(".support li").count(), 3);
  await page.locator('input[name="rate"][value="1"]').check();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("te.settings")).rate), 1);
  await page.evaluate(key => localStorage.setItem(key, "keep"), FOREIGN_STORAGE_KEY);
  const reset = page.locator("button.danger");
  await reset.click();
  await reset.click();
  assert.equal(await page.evaluate(() => localStorage.getItem("te.progress")), null, "學習紀錄應該被清掉");
  assert.equal(await page.evaluate(key => localStorage.getItem(key), FOREIGN_STORAGE_KEY), "keep", "不可以動到別的 app 的資料");
}

async function checkOffline(context, page, base, unitId) {
  await open(page, base, "#/");
  await context.setOffline(true);
  await page.reload();
  await page.locator(".hero h1").waitFor();
  await open(page, base, `#/unit/${unitId}/reading`);
  await page.locator(".material").waitFor();
  await context.setOffline(false);
}

async function main() {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    executablePath,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  const failures = [];
  try {
    if (aiOnly) {
      console.log(`smoke: AI 對話用模擬的 API 走完 ${await checkAi(browser, base)} 次請求`);
      return;
    }
    const context = await browser.newContext({ viewport: VIEWPORT, permissions: ["microphone"] });
    await context.addInitScript(installFakes);
    const page = await context.newPage();
    page.on("pageerror", error => failures.push(`pageerror: ${error.message}`));
    page.on("console", message => {
      if (message.type() === "error") failures.push(`console: ${message.text()}`);
    });

    const foreignCacheSurvived = await checkCacheIsolation(page, base);
    if (negativeControl) {
      assert.equal(foreignCacheSurvived, false, "負向控制：把刪除範圍放寬後，別的 app 的快取應該會被刪掉");
      console.log("smoke 負向控制：放寬刪除範圍後 gym3-v1 確實被刪掉，隔離檢查有鑑別力");
      return;
    }
    assert.equal(foreignCacheSurvived, true, "不可以刪掉別的 app 的快取");

    const index = JSON.parse(await readFile(join(root, "content", "index.json"), "utf8"));
    const unitIds = index.scenes.flatMap(scene => scene.units.map(unit => unit.id));
    for (const unitId of unitIds) {
      await open(page, base, `#/unit/${unitId}`);
      assert.equal(await page.locator(".stage-list .stage-row").count(), STAGE_IDS.length, `${unitId} 應該有六關`);
      assert.equal(await page.locator(".extra-list .stage-row").count(), 1, `${unitId} 應該有 AI 對話入口`);
      for (const stageId of STAGE_IDS) {
        await open(page, base, `#/unit/${unitId}/${stageId}`);
        await driveStage(page);
        const saved = await page.evaluate(
          ([unit, stage]) => JSON.parse(localStorage.getItem("te.progress"))?.[unit]?.[stage],
          [unitId, stageId],
        );
        assert.ok(saved?.total > 0, `${unitId}/${stageId} 完成後應該存進度`);
      }
    }

    await open(page, base, "#/");
    await assertCleanText(page);
    assert.equal(await page.locator(".badge.done").count(), unitIds.length, "首頁應該顯示每個單元都完成");
    assert.equal(await page.locator("nav.tabs a").count(), TAB_COUNT);
    assert.ok((await page.evaluate(() => window.speechSynthesis.spoken.length)) > 0, "聽力與對話應該有播放語音");

    const firstUnit = JSON.parse(await readFile(join(root, "content", "units", `${unitIds[0]}.json`), "utf8"));
    await checkSayFeedback(page, base, firstUnit.id);
    await checkWordLore(page, base, firstUnit);
    await checkWrongChoice(page, base, firstUnit);
    const lessonCount = await checkPhonics(page, base);
    await checkReview(page, base, [`${firstUnit.id}:words:0`, `${firstUnit.id}:listen:0`]);
    await checkFrames(page, base, unitIds.length);
    await checkOffline(context, page, base, unitIds[unitIds.length - 1]);
    await checkSettings(page, base);

    assert.deepEqual(failures, [], "瀏覽器不應該有錯誤訊息");
    const apiCalls = await checkAi(browser, base);
    console.log(`smoke: ${unitIds.length} 個單元 × ${STAGE_IDS.length} 關、${lessonCount} 課發音全部走完；複習、句型表、離線、快取隔離、設定頁通過；AI 對話用模擬的 API 走完 ${apiCalls} 次請求`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
