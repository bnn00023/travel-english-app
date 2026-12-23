import { h } from "./dom.js";
import { best } from "./match.js";
import { listenOnce, recognitionSupported, recorderSupported, speak, startRecording, stopListening } from "./speech.js";
import { getSettings, saveStageResult, touchStreak } from "./store.js";

const SLOW_STEP = 0.2;
const SLOWEST_RATE = 0.5;

const RECOGNITION_ERRORS = {
  "no-speech": "沒有聽到聲音，靠近麥克風再試一次。",
  "not-allowed": "麥克風權限被拒絕，請到瀏覽器的網站設定允許麥克風。",
  "service-not-allowed": "這個瀏覽器不允許語音辨識，請改用 Chrome。",
  "audio-capture": "找不到麥克風。",
  network: "語音辨識需要網路，現在連不上。",
  aborted: "已取消。",
};

export function recognitionMessage(code) {
  return RECOGNITION_ERRORS[code] ?? "語音辨識失敗，再試一次。";
}

export function say(text, slow = false) {
  const settings = getSettings();
  const rate = slow ? Math.max(SLOWEST_RATE, settings.rate - SLOW_STEP) : settings.rate;
  return speak(text, { rate, voiceURI: settings.voiceURI });
}

export function sentenceChip(entry) {
  return h(
    "button",
    { class: "chip", type: "button", onclick: () => say(entry.en) },
    h("span", { class: "chip-en" }, entry.en),
    h("span", { class: "chip-zh" }, entry.zh),
  );
}

export function listenRow(text) {
  return h(
    "div",
    { class: "row" },
    h("button", { class: "btn", type: "button", dataset: { act: "listen" }, onclick: () => say(text) }, "聽"),
    h("button", { class: "btn ghost", type: "button", onclick: () => say(text, true) }, "慢速"),
  );
}

function recorderParts() {
  if (!recorderSupported()) return [];
  const player = h("audio", { controls: true, hidden: true });
  const status = h("span", { class: "muted" });
  const button = h("button", { class: "btn ghost", type: "button", dataset: { act: "record" } }, "錄下自己的聲音");
  let session = null;
  button.addEventListener("click", async () => {
    if (session) {
      const blob = await session.stop();
      session = null;
      if (player.src) URL.revokeObjectURL(player.src);
      player.src = URL.createObjectURL(blob);
      player.hidden = false;
      button.textContent = "重新錄音";
      status.textContent = "";
      return;
    }
    try {
      session = await startRecording();
      button.textContent = "停止錄音";
      status.textContent = "錄音中…";
    } catch {
      status.textContent = "無法使用麥克風。";
    }
  });
  return [h("div", { class: "recorder" }, h("div", { class: "row" }, button, status), player)];
}

export function sayPanel({ targets, onResult }) {
  const result = h("div", { class: "say-result", "aria-live": "polite" });
  const root = h("div", { class: "say-panel", dataset: { target: targets[0] } });

  const report = outcome => {
    root.dataset.passed = outcome.passed ? "1" : "0";
    onResult(outcome);
  };

  const showOutcome = outcome => {
    const percent = Math.round(outcome.score * 100);
    result.replaceChildren(
      h("p", { class: "say-words" }, outcome.words.map(word => h("span", { class: word.ok ? "ok" : "miss" }, `${word.text} `))),
      h("p", { class: "muted" }, `聽到的是：${outcome.heard || "（沒有內容）"}`),
      h(
        "p",
        { class: outcome.passed ? "verdict pass" : "verdict fail" },
        outcome.passed ? `機器聽懂了 ${percent}%` : `機器只聽懂 ${percent}%，再試一次`,
      ),
    );
    report(outcome);
  };

  if (!recognitionSupported()) {
    const selfReport = passed => () => {
      result.replaceChildren(h("p", { class: passed ? "verdict pass" : "verdict fail" }, passed ? "記為說對了" : "記為還要再練"));
      report({ passed, score: passed ? 1 : 0, heard: "", words: [], target: targets[0] });
    };
    root.append(
      h("p", { class: "muted" }, "這個瀏覽器不支援語音辨識，請對照示範後自己評分。"),
      h(
        "div",
        { class: "row" },
        h("button", { class: "btn primary", type: "button", dataset: { act: "say" }, onclick: selfReport(true) }, "我說對了"),
        h("button", { class: "btn ghost", type: "button", onclick: selfReport(false) }, "還要再練"),
      ),
      result,
      ...recorderParts(),
    );
    return root;
  }

  const idleLabel = "按一下，開始說";
  const micButton = h("button", { class: "btn primary mic", type: "button", dataset: { act: "say" } }, idleLabel);
  let listening = false;
  micButton.addEventListener("click", async () => {
    if (listening) {
      stopListening();
      return;
    }
    listening = true;
    micButton.textContent = "聽取中…（再按一下取消）";
    micButton.classList.add("live");
    result.replaceChildren();
    try {
      const alternatives = await listenOnce({
        onInterim: text => result.replaceChildren(h("p", { class: "muted" }, text)),
      });
      showOutcome(best(targets, alternatives));
    } catch (error) {
      result.replaceChildren(h("p", { class: "verdict fail" }, recognitionMessage(error.code)));
    }
    listening = false;
    micButton.textContent = idleLabel;
    micButton.classList.remove("live");
  });
  root.append(micButton, result, ...recorderParts());
  return root;
}

export function mcq({ options, onAnswer }) {
  const root = h("div", { class: "mcq" });
  const buttons = options.map(option =>
    h("button", { class: "btn option", type: "button", dataset: { act: "option" } }, option.label),
  );
  buttons.forEach((button, index) => {
    button.addEventListener("click", () => {
      if (root.dataset.answered) return;
      root.dataset.answered = "1";
      buttons.forEach((other, otherIndex) => {
        other.disabled = true;
        if (options[otherIndex].correct) other.classList.add("right");
      });
      if (!options[index].correct) button.classList.add("wrong");
      onAnswer(options[index].correct);
    });
  });
  root.append(...buttons);
  return root;
}

export function session({ title, back, total }) {
  const fill = h("div", { class: "bar-fill" });
  const count = h("span", { class: "muted count" });
  const body = h("div", { class: "stage-body" });
  const root = h(
    "section",
    { class: "stage" },
    h("header", { class: "stage-head" }, h("a", { class: "back", href: back }, "‹ 返回"), h("h1", {}, title), count),
    h("div", { class: "bar" }, fill),
    body,
  );
  return {
    root,
    body,
    progress(done) {
      fill.style.width = `${(done / total) * 100}%`;
      count.textContent = done < total ? `${done + 1} / ${total}` : "完成";
    },
  };
}

export function finishCard({ score, total, back, onRetry, extra, backLabel = "回到單元" }) {
  return h(
    "article",
    { class: "card finish", dataset: { finish: "1" } },
    h("h2", {}, "這一關完成了"),
    h("p", { class: "big" }, `${score} / ${total}`),
    extra,
    h(
      "div",
      { class: "row" },
      h("button", { class: "btn ghost", type: "button", onclick: onRetry }, "再練一次"),
      h("a", { class: "btn primary", href: back }, backLabel),
    ),
  );
}

export function recordStage(unitId, stageId, score, total) {
  saveStageResult(unitId, stageId, score, total);
  touchStreak();
}

export function runSequence({ container, unitId, stageId, title, back, backLabel, items, renderItem, countsFor = () => true }) {
  const shell = session({ title, back, total: items.length });
  const scoredTotal = items.filter(countsFor).length;
  container.replaceChildren(shell.root);
  let index = 0;
  let score = 0;

  const restart = () => runSequence({ container, unitId, stageId, title, back, backLabel, items, renderItem, countsFor });

  const step = () => {
    shell.progress(index);
    if (index >= items.length) {
      if (unitId) recordStage(unitId, stageId, score, scoredTotal);
      else touchStreak();
      shell.body.replaceChildren(finishCard({ score, total: scoredTotal, back, backLabel, onRetry: restart }));
      return;
    }
    let credited = false;
    const credit = ok => {
      if (credited || !ok) return;
      credited = true;
      score += 1;
    };
    const nextButton = h(
      "button",
      {
        class: "btn primary next",
        type: "button",
        dataset: { act: "next" },
        onclick: () => {
          index += 1;
          step();
        },
      },
      index === items.length - 1 ? "完成" : "下一題",
    );
    shell.body.replaceChildren(renderItem(items[index], index, credit), h("div", { class: "stage-foot" }, nextButton));
    window.scrollTo(0, 0);
  };
  step();
}
