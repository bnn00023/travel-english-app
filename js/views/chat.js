import { createConversation } from "../ai.js";
import { loadUnit } from "../content.js";
import { h } from "../dom.js";
import { tokenize } from "../match.js";
import { listenOnce, recognitionSupported } from "../speech.js";
import { addPhrases, getApiKey, getSettings } from "../store.js";
import { finishCard, recognitionMessage, recordStage, say } from "../ui.js";

export const AI_STAGE_ID = "ai";

const ERROR_MESSAGES = {
  "no-key": "還沒設定 API key。",
  auth: "API key 無效或已被撤銷，請到設定頁重新貼上。",
  permission: "這把 API key 沒有權限使用這個模型。",
  rate: "請求太頻繁，或額度用完了。等一下再試。",
  network: "連不上 Anthropic API，請確認網路後再試。",
  "bad-request": "請求被 API 拒絕。可以到設定頁換一個模型再試。",
  server: "Anthropic API 暫時有狀況，稍後再試。",
  refusal: "AI 沒有回應這一句，換個說法再試。",
  truncated: "回覆太長被截斷了，再試一次。",
  schema: "AI 的回覆格式不對，已經自動重試過一次。再送一次看看。",
};
const UNEXPECTED_ERROR = "發生沒預期到的錯誤。";
const SETTINGS_ERRORS = new Set(["no-key", "auth", "permission", "bad-request"]);
const MIC_IDLE = "用說的";
const MIC_LIVE = "正在聽…";

function errorBox(error) {
  return h(
    "div",
    { class: "error-box", role: "alert", dataset: { aiError: error.kind ?? "unknown" } },
    h("p", {}, ERROR_MESSAGES[error.kind] ?? UNEXPECTED_ERROR),
    error.detail && h("p", { class: "small" }, error.detail),
    SETTINGS_ERRORS.has(error.kind) && h("a", { class: "btn ghost", href: "#/settings" }, "到設定頁"),
  );
}

function head(unit, back) {
  return h("header", { class: "stage-head" }, h("a", { class: "back", href: back }, "‹ 返回"), h("h1", {}, "AI 自由對話"), h("span", { class: "muted" }, unit.title));
}

function missingKey(unit, back) {
  return [
    head(unit, back),
    h(
      "article",
      { class: "card", dataset: { ai: "no-key" } },
      h("p", {}, "AI 對話要用你自己的 Anthropic API key。到設定頁貼上之後，再回來這裡。"),
      h("a", { class: "btn primary", href: "#/settings" }, "到設定頁"),
    ),
  ];
}

function staffBubble(reply) {
  return h(
    "div",
    { class: "bubble staff" },
    h("p", { class: "en" }, reply.replyEn),
    getSettings().showZh && reply.replyZh && h("p", { class: "zh" }, reply.replyZh),
    h(
      "div",
      { class: "row" },
      h("button", { class: "btn ghost compact", type: "button", onclick: () => say(reply.replyEn) }, "再聽一次"),
      h("button", { class: "btn ghost compact", type: "button", onclick: () => say(reply.replyEn, true) }, "慢速"),
    ),
  );
}

function feedbackBox(feedback) {
  return h(
    "div",
    { class: "feedback" },
    h("p", { class: "label" }, "更自然的說法"),
    h("p", { class: "en" }, feedback.better),
    feedback.betterZh && h("p", { class: "zh" }, feedback.betterZh),
    feedback.noteZh && h("p", { class: "muted" }, feedback.noteZh),
    h("button", { class: "btn ghost compact", type: "button", onclick: () => say(feedback.better) }, "聽這一句"),
  );
}

export async function render(container, unitId) {
  const unit = await loadUnit(unitId);
  const back = `#/unit/${unit.id}`;
  if (!getApiKey()) {
    container.replaceChildren(...missingKey(unit, back));
    return;
  }

  const conversation = createConversation(unit);
  const goals = unit.ai.goals;
  const goalsDone = new Set();
  const learned = [];
  let busy = false;
  let ended = false;

  const goalItems = new Map(goals.map(goal => [goal.id, h("li", { dataset: { goal: goal.id } }, goal.zh)]));
  const log = h("div", { class: "chat" });
  const notice = h("div", { class: "notice" });
  const chips = h("div", { class: "chips" });
  const usageLine = h("p", { class: "usage" });
  const input = h("input", {
    type: "text",
    name: "say",
    lang: "en",
    placeholder: "用英文說或打字，單字也可以",
    autocomplete: "off",
    autocapitalize: "off",
    enterkeyhint: "send",
  });
  const sendButton = h("button", { class: "btn primary", type: "button", dataset: { act: "send" } }, "送出");
  const micButton = recognitionSupported() && h("button", { class: "btn mic", type: "button", dataset: { act: "mic" } }, MIC_IDLE);
  const endButton = h("button", { class: "btn ghost", type: "button", hidden: true, dataset: { act: "end" } }, "結束對話");
  const entry = h("div", { class: "dock", hidden: true }, notice, chips, micButton, h("div", { class: "chat-entry" }, input, sendButton), h("div", { class: "row" }, endButton, usageLine));
  const startButton = h("button", { class: "btn primary", type: "button", dataset: { act: "start" } }, "開始對話");
  const opening = h(
    "article",
    { class: "card" },
    h("p", {}, `AI 會扮演對方：${unit.ai.role}。`),
    h("p", { class: "muted" }, `每一回合都會用到你的 API 額度（目前的模型：${conversation.model.label}）。說不出整句沒關係，先說單字，AI 會示範完整的說法。`),
    startButton,
  );

  function setBusy(value) {
    busy = value;
    for (const control of [input, sendButton, micButton, startButton, endButton, ...chips.children]) if (control) control.disabled = value;
    if (value) notice.replaceChildren(h("p", { class: "muted" }, "對方正在想…"));
    else if (!notice.querySelector(".error-box")) notice.replaceChildren();
  }

  function paintUsage() {
    const used = conversation.usage();
    usageLine.textContent = `本次用量：輸入 ${used.input.toLocaleString()}、輸出 ${used.output.toLocaleString()} tokens`;
  }

  function finish() {
    if (ended) return;
    ended = true;
    const added = addPhrases(learned.filter(phrase => tokenize(phrase.en).length > 0));
    recordStage(unit.id, AI_STAGE_ID, goalsDone.size, goals.length);
    const summary = h(
      "div",
      {},
      h("p", {}, added ? `學到 ${added} 句更自然的說法，已經排進今日複習。` : "這次沒有新的句子要複習。"),
      h("p", { class: "usage" }, usageLine.textContent),
    );
    entry.replaceWith(finishCard({ score: goalsDone.size, total: goals.length, back, onRetry: () => render(container, unitId), extra: summary }));
  }

  function take(reply, mine) {
    if (ended) return;
    if (reply.feedback && mine) {
      mine.append(feedbackBox(reply.feedback));
      if (reply.feedback.betterZh) learned.push({ en: reply.feedback.better, zh: reply.feedback.betterZh, from: unit.title });
    }
    log.append(staffBubble(reply));
    for (const goalId of reply.goalsDone) {
      goalsDone.add(goalId);
      goalItems.get(goalId).classList.add("done");
    }
    chips.replaceChildren(
      ...reply.suggestions.map(suggestion =>
        h(
          "button",
          {
            class: "chip",
            type: "button",
            onclick: () => {
              input.value = suggestion.en;
              say(suggestion.en);
            },
          },
          h("span", { class: "chip-en" }, suggestion.en),
          h("span", { class: "chip-zh" }, suggestion.zh),
        ),
      ),
    );
    paintUsage();
    if (container.isConnected) say(reply.replyEn);
    if (reply.finished) finish();
    else entry.scrollIntoView({ block: "end" });
  }

  async function turn(call, mine) {
    notice.replaceChildren();
    setBusy(true);
    try {
      take(await call(), mine);
      return true;
    } catch (error) {
      notice.replaceChildren(errorBox(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    opening.hidden = true;
    entry.hidden = false;
    if (!(await turn(() => conversation.open(), null))) {
      opening.hidden = false;
      opening.append(notice.firstChild);
      entry.hidden = true;
    }
  }

  async function send() {
    const said = input.value.trim();
    if (!said || busy) return;
    const mine = h("div", { class: "bubble you" }, h("p", { class: "en" }, said));
    log.append(mine);
    input.value = "";
    endButton.hidden = false;
    if (await turn(() => conversation.reply(said), mine)) return;
    mine.remove();
    input.value = said;
  }

  async function listen() {
    if (busy) return;
    micButton.classList.add("live");
    micButton.textContent = MIC_LIVE;
    notice.replaceChildren();
    try {
      const alternatives = await listenOnce({
        onInterim(text) {
          input.value = text;
        },
      });
      input.value = alternatives[0];
    } catch (error) {
      notice.replaceChildren(h("p", { class: "muted" }, recognitionMessage(error.code)));
    } finally {
      micButton.classList.remove("live");
      micButton.textContent = MIC_IDLE;
    }
  }

  startButton.addEventListener("click", () => {
    opening.querySelector(".error-box")?.remove();
    start();
  });
  sendButton.addEventListener("click", send);
  endButton.addEventListener("click", finish);
  input.addEventListener("keydown", event => {
    if (event.key === "Enter") send();
  });
  if (micButton) micButton.addEventListener("click", listen);

  container.replaceChildren(
    head(unit, back),
    h("section", { class: "card" }, h("p", { class: "label" }, "這次要完成的事"), h("ul", { class: "goals" }, [...goalItems.values()])),
    opening,
    log,
    entry,
  );
}
