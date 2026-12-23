import { h } from "../dom.js";
import { gradeCard } from "../store.js";
import { listenRow, runSequence, sayPanel } from "../ui.js";

export function frameCard(unit, index, credit) {
  const item = unit.frames[index];
  let graded = false;
  return h(
    "article",
    { class: "card" },
    h("p", { class: "label" }, "句型"),
    h("p", { class: "frame" }, item.frame),
    h("p", { class: "zh" }, item.frameZh),
    h("p", { class: "label" }, "放進單字，說說看"),
    h("p", { class: "en" }, item.en),
    h("p", { class: "zh" }, item.zh),
    listenRow(item.en),
    sayPanel({
      targets: [item.en],
      onResult(outcome) {
        credit(outcome.passed);
        if (graded) return;
        graded = true;
        gradeCard(`${unit.id}:frames:${index}`, outcome.passed);
      },
    }),
  );
}

export function run(container, unit, back) {
  runSequence({
    container,
    unitId: unit.id,
    stageId: "frames",
    title: "萬用句型",
    back,
    items: unit.frames,
    renderItem: (_, index, credit) => frameCard(unit, index, credit),
  });
}
