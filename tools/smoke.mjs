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
    assert.ok((await page.evaluate(() => window.speechSynthesis.spoken.length)) > 0, "聽力與對話應該有播放語音");

    const firstUnit = JSON.parse(await readFile(join(root, "content", "units", `${unitIds[0]}.json`), "utf8"));
    await checkSayFeedback(page, base, firstUnit.id);
    await checkWrongChoice(page, base, firstUnit);
    await checkOffline(context, page, base, unitIds[unitIds.length - 1]);
    await checkSettings(page, base);

    assert.deepEqual(failures, [], "瀏覽器不應該有錯誤訊息");
    console.log(`smoke: ${unitIds.length} 個單元 × ${STAGE_IDS.length} 關全部走完，離線、快取隔離、設定頁通過`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
