import { loadPhonics } from "../content.js";
import { h } from "../dom.js";
import { getProgress } from "../store.js";
import { listenRow, mcq, runSequence, say, sayPanel } from "../ui.js";

export const PHONICS_PROGRESS_KEY = "phonics";
const LIST_ROUTE = "#/phonics";

function lessonRow(lesson, number, result) {
  return h(
    "a",
    { class: "stage-row", href: `${LIST_ROUTE}/${lesson.id}` },
    h("span", { class: "stage-number" }, number),
    h("span", { class: "stage-text" }, h("span", { class: "stage-title" }, lesson.title), h("span", { class: "muted" }, lesson.titleEn)),
    h("span", { class: result ? "badge done" : "badge" }, result ? `最佳 ${result.best} / ${result.total}` : "未開始"),
  );
}

export async function renderList(container) {
  const { lessons } = await loadPhonics();
  const progress = getProgress()[PHONICS_PROGRESS_KEY] ?? {};
  container.replaceChildren(
    h("header", { class: "stage-head" }, h("h1", {}, "發音課"), h("span", { class: "muted" }, "Phonics")),
    h("p", { class: "intro" }, "看到字就唸得出來的規則。每一課先看規則、點例字聽，再做聽辨和跟唸。"),
    h("div", { class: "stage-list" }, lessons.map((lesson, index) => lessonRow(lesson, index + 1, progress[lesson.id]))),
  );
}

function exampleChip(example) {
  return h(
    "button",
    { class: "chip", type: "button", onclick: () => say(example.en) },
    h("span", { class: "chip-en" }, example.en),
    h("span", { class: "chip-zh" }, example.zh),
  );
}

function ruleCard(lesson) {
  return h(
    "article",
    { class: "card" },
    h("p", { class: "label" }, "規則"),
    lesson.rule.map(text => h("p", { class: "rule" }, text)),
    h("p", { class: "label" }, "例字（點一下聽發音）"),
    h("div", { class: "chips" }, lesson.examples.map(exampleChip)),
  );
}

function pairCard(pair, credit) {
  const choices = [pair.a, pair.b];
  const spoken = choices[Math.floor(Math.random() * choices.length)];
  const after = h(
    "div",
    { class: "reveal", hidden: true },
    h("p", { class: "muted" }, `剛才唸的是 ${spoken}。兩個都點來聽，比較差在哪裡。`),
    h("div", { class: "row" }, choices.map(choice => h("button", { class: "btn ghost", type: "button", onclick: () => say(choice) }, choice))),
  );
  say(spoken);
  return h(
    "article",
    { class: "card", dataset: { spoken } },
    h("p", { class: "prompt" }, "聽聽看，唸的是哪一個？"),
    h(
      "div",
      { class: "row" },
      h("button", { class: "btn", type: "button", dataset: { act: "listen" }, onclick: () => say(spoken) }, "播放"),
      h("button", { class: "btn ghost", type: "button", onclick: () => say(spoken, true) }, "慢速"),
    ),
    mcq({
      options: choices.map(label => ({ label, correct: label === spoken })),
      onAnswer(correct) {
        credit(correct);
        after.hidden = false;
      },
    }),
    after,
  );
}

function sayCard(sentence, credit) {
  return h(
    "article",
    { class: "card" },
    h("p", { class: "prompt" }, "跟著唸"),
    h("p", { class: "en" }, sentence),
    listenRow(sentence),
    sayPanel({ targets: [sentence], onResult: outcome => credit(outcome.passed) }),
  );
}

const ITEM_RENDERERS = {
  rule: item => ruleCard(item.lesson),
  pair: (item, credit) => pairCard(item.pair, credit),
  say: (item, credit) => sayCard(item.sentence, credit),
};

export async function renderLesson(container, lessonId) {
  const { lessons } = await loadPhonics();
  const lesson = lessons.find(candidate => candidate.id === lessonId);
  if (!lesson) throw new Error(`unknown lesson ${lessonId}`);
  runSequence({
    container,
    unitId: PHONICS_PROGRESS_KEY,
    stageId: lesson.id,
    title: lesson.title,
    back: LIST_ROUTE,
    backLabel: "回到發音課",
    items: [
      { kind: "rule", lesson },
      ...lesson.pairs.map(pair => ({ kind: "pair", pair })),
      ...lesson.say.map(sentence => ({ kind: "say", sentence })),
    ],
    countsFor: item => item.kind !== "rule",
    renderItem: (item, _, credit) => ITEM_RENDERERS[item.kind](item, credit),
  });
}
