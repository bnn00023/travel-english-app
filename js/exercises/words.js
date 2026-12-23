import { h } from "../dom.js";
import { gradeCard } from "../store.js";
import { listenRow, runSequence, say, sayPanel, sentenceChip } from "../ui.js";

export function syllableLine(word) {
  return h(
    "p",
    { class: "syllables" },
    word.syl.map((part, index) => {
      if (part === " ") return h("span", { class: "gap" }, " ");
      const joinsPrevious = index > 0 && word.syl[index - 1] !== " ";
      return [
        joinsPrevious && h("span", { class: "dot" }, "·"),
        h("span", { class: index === word.stress ? "syl stress" : "syl" }, part),
      ];
    }),
  );
}

function definitionChip(word) {
  return h(
    "button",
    { class: "chip definition", type: "button", dataset: { act: "definition" }, onclick: () => say(word.def) },
    h("span", { class: "chip-zh" }, "英文解釋（點一下聽）"),
    h("span", { class: "chip-en" }, word.def),
  );
}

function originSection(word) {
  return h("section", { class: "lore", dataset: { lore: "origin" } }, h("p", { class: "label" }, "字的故事"), h("p", {}, word.origin));
}

function compareSection(word) {
  return h(
    "section",
    { class: "lore", dataset: { lore: "compare" } },
    h("p", { class: "label" }, "比一比"),
    h("p", { class: "versus" }, h("span", {}, word.en), h("span", { class: "versus-mark" }, "和"), h("span", {}, word.compare.with)),
    h("p", {}, word.compare.note),
    h("div", { class: "chips" }, word.compare.examples.map(example => sentenceChip(example))),
  );
}

export function wordCard(unit, index, credit) {
  const word = unit.words[index];
  let graded = false;
  return h(
    "article",
    { class: "card" },
    h("p", { class: "headword" }, word.en),
    syllableLine(word),
    h("p", { class: "zh" }, word.zh),
    definitionChip(word),
    h("p", { class: "tip" }, word.tip),
    listenRow(word.en),
    sayPanel({
      targets: [word.en],
      onResult(outcome) {
        credit(outcome.passed);
        if (graded) return;
        graded = true;
        gradeCard(`${unit.id}:words:${index}`, outcome.passed);
      },
    }),
    originSection(word),
    compareSection(word),
  );
}

export function run(container, unit, back) {
  runSequence({
    container,
    unitId: unit.id,
    stageId: "words",
    title: "單字卡",
    back,
    items: unit.words,
    renderItem: (_, index, credit) => wordCard(unit, index, credit),
  });
}
