import { h } from "../dom.js";
import { listenOnce, loadVoices, recognitionSupported, recorderSupported, ttsSupported } from "../speech.js";
import { clearLearningData, getSettings, saveSettings } from "../store.js";
import { say } from "../ui.js";

const RATES = [
  { value: 0.6, label: "慢" },
  { value: 0.8, label: "稍慢" },
  { value: 1, label: "正常" },
];
const SAMPLE = "Excuse me, where is the baggage claim?";

function rateControl() {
  const current = getSettings().rate;
  return h(
    "div",
    { class: "row" },
    RATES.map(rate =>
      h(
        "label",
        { class: "radio" },
        h("input", {
          type: "radio",
          name: "rate",
          value: rate.value,
          checked: rate.value === current,
          onchange: () => saveSettings({ rate: rate.value }),
        }),
        rate.label,
      ),
    ),
  );
}

function voiceControl(voices) {
  const current = getSettings().voiceURI;
  const select = h(
    "select",
    { onchange: event => saveSettings({ voiceURI: event.target.value }) },
    h("option", { value: "" }, "自動（美式英文）"),
    voices.map(voice => h("option", { value: voice.voiceURI, selected: voice.voiceURI === current }, `${voice.name}（${voice.lang}）`)),
  );
  return h("div", { class: "row" }, select, h("button", { class: "btn", type: "button", onclick: () => say(SAMPLE) }, "試聽"));
}

function translationControl() {
  return h(
    "label",
    { class: "radio" },
    h("input", {
      type: "checkbox",
      checked: getSettings().showZh,
      onchange: event => saveSettings({ showZh: event.target.checked }),
    }),
    "對話中顯示中文翻譯",
  );
}

function supportLine(label, supported) {
  return h("li", { class: supported ? "ok" : "miss" }, `${label}：${supported ? "可用" : "這個瀏覽器不支援"}`);
}

function deviceCheck() {
  const heard = h("p", { class: "muted" });
  const tryRecognition = async () => {
    heard.textContent = "請說一句英文…";
    try {
      const alternatives = await listenOnce();
      heard.textContent = `聽到：${alternatives[0]}`;
    } catch (error) {
      heard.textContent = `辨識失敗（${error.code}）`;
    }
  };
  return h(
    "div",
    {},
    h(
      "ul",
      { class: "support" },
      supportLine("語音朗讀", ttsSupported()),
      supportLine("語音辨識", recognitionSupported()),
      supportLine("錄音", recorderSupported()),
    ),
    recognitionSupported() && h("button", { class: "btn", type: "button", onclick: tryRecognition }, "測試語音辨識"),
    heard,
  );
}

function resetControl() {
  const status = h("span", { class: "muted" });
  const button = h("button", { class: "btn ghost danger", type: "button" }, "清除學習紀錄");
  let armed = false;
  button.addEventListener("click", () => {
    if (!armed) {
      armed = true;
      button.textContent = "再按一次確認清除";
      return;
    }
    clearLearningData();
    armed = false;
    button.textContent = "清除學習紀錄";
    status.textContent = "已清除。";
  });
  return h("div", { class: "row" }, button, status);
}

export async function render(container) {
  const voices = await loadVoices();
  container.replaceChildren(
    h("header", { class: "stage-head" }, h("h1", {}, "設定")),
    h("section", { class: "card" }, h("h2", {}, "語速"), rateControl()),
    h("section", { class: "card" }, h("h2", {}, "聲音"), voiceControl(voices)),
    h("section", { class: "card" }, h("h2", {}, "翻譯"), translationControl()),
    h("section", { class: "card" }, h("h2", {}, "這台裝置的支援狀況"), deviceCheck()),
    h("section", { class: "card" }, h("h2", {}, "資料"), resetControl()),
  );
}
