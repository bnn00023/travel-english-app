import { MODELS, selectedModel } from "../ai.js";
import { h } from "../dom.js";
import { listenOnce, loadVoices, recognitionSupported, recorderSupported, ttsSupported } from "../speech.js";
import { clearApiKey, clearLearningData, getApiKey, getSettings, saveSettings, setApiKey } from "../store.js";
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

function aiControl() {
  const status = h("p", { class: "muted", dataset: { keyStatus: "1" } });
  const input = h("input", { type: "password", name: "apiKey", placeholder: "sk-ant-…", autocomplete: "off", autocapitalize: "off" });
  const paint = () => {
    const key = getApiKey();
    status.textContent = key ? `已儲存（結尾 …${key.slice(-4)}）` : "尚未設定";
  };
  const save = () => {
    const value = input.value.trim();
    if (!value) return;
    setApiKey(value);
    input.value = "";
    paint();
  };
  const clear = () => {
    clearApiKey();
    paint();
  };
  const note = h("p", { class: "muted" });
  const describe = modelId => {
    note.textContent = MODELS.find(model => model.id === modelId).note;
  };
  const current = selectedModel().id;
  const select = h(
    "select",
    {
      name: "model",
      onchange(event) {
        saveSettings({ model: event.target.value });
        describe(event.target.value);
      },
    },
    MODELS.map(model => h("option", { value: model.id, selected: model.id === current }, model.label)),
  );
  paint();
  describe(current);
  return h(
    "div",
    { class: "stack" },
    h("p", { class: "muted" }, "每個單元最下面的「AI 自由對話」會用你自己的 Anthropic API key。到 Claude Console 建一把專用的 key，並設定花費上限。"),
    h("p", { class: "muted" }, "key 只存在這台裝置的瀏覽器裡，不會傳到別的地方；你說的話會直接送到 Anthropic API。"),
    status,
    h(
      "div",
      { class: "chat-entry" },
      input,
      h("button", { class: "btn", type: "button", dataset: { act: "save-key" }, onclick: save }, "儲存"),
    ),
    h("div", { class: "row" }, h("button", { class: "btn ghost", type: "button", dataset: { act: "clear-key" }, onclick: clear }, "清除這台裝置上的 key")),
    h("h3", {}, "模型"),
    select,
    note,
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
    h("section", { class: "card" }, h("h2", {}, "AI 對話"), aiControl()),
    h("section", { class: "card" }, h("h2", {}, "資料"), resetControl()),
  );
}
