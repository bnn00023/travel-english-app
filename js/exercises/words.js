import { h } from "../dom.js";
import { gradeCard } from "../store.js";
import { listenRow, runSequence, sayPanel } from "../ui.js";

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

export function wordCard(unit, index, credit) {
  const word = unit.words[index];
  let graded = false;
  return h(
    "article",
    { class: "card" },
    h("p", { class: "headword" }, word.en),
    syllableLine(word),
    h("p", { class: "zh" }, word.zh),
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
