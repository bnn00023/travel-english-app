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

async function checkWrongChoice(page, base, unit) {
  await open(page, base, `#/unit/${unit.id}/listen`);
  const question = page.locator(".mcq").first();
  await question.locator('[data-act="option"]').filter({ hasText: unit.listen[0].wrong[0] }).click();
  assert.equal(await question.locator(".option.wrong").count(), 1, "選錯的選項應該標紅");
  assert.equal(await question.locator(".option.right").innerText(), unit.listen[0].zh, "正解應該標綠");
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
    const context = await browser.newContext({ viewport: { width: 400, height: 800 }, permissions: ["microphone"] });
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
      assert.equal(await page.locator(".stage-row").count(), STAGE_IDS.length, `${unitId} 應該有六關`);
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
    await checkWrongChoice(page, base, firstUnit);
    const lessonCount = await checkPhonics(page, base);
    await checkReview(page, base, [`${firstUnit.id}:words:0`, `${firstUnit.id}:listen:0`]);
    await checkFrames(page, base, unitIds.length);
    await checkOffline(context, page, base, unitIds[unitIds.length - 1]);
    await checkSettings(page, base);

    assert.deepEqual(failures, [], "瀏覽器不應該有錯誤訊息");
    console.log(`smoke: ${unitIds.length} 個單元 × ${STAGE_IDS.length} 關、${lessonCount} 課發音全部走完；複習、句型表、離線、快取隔離、設定頁通過`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
