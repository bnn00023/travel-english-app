import { h } from "../dom.js";
import { gradeCard } from "../store.js";
import { listenRow, runSequence, sayPanel } from "../ui.js";

const HINT_LABELS = ["給我提示", "看整句", "收起提示"];

export function firstLetters(sentence) {
  return sentence.replace(/[A-Za-z]+/g, word => word[0] + "_".repeat(word.length - 1));
}

export function hintLadder(sentence) {
  const text = h("p", { class: "hint", hidden: true });
  const button = h("button", { class: "btn ghost", type: "button" }, HINT_LABELS[0]);
  let level = 0;
  button.addEventListener("click", () => {
    level = (level + 1) % HINT_LABELS.length;
    text.hidden = level === 0;
    text.textContent = level === 1 ? firstLetters(sentence) : sentence;
    button.textContent = HINT_LABELS[level];
  });
  return h("div", { class: "hint-box" }, button, text);
}

export function run(container, unit, back) {
  runSequence({
    container,
    unitId: unit.id,
    stageId: "answers",
    title: "你來回答",
    back,
    items: unit.answers,
    renderItem(item, index, credit) {
      let graded = false;
      const models = h(
        "div",
        { class: "reveal", hidden: true },
        h("p", { class: "label" }, "短句版"),
        h("p", { class: "en" }, item.short),
        listenRow(item.short),
        h("p", { class: "label" }, "完整版（下一步挑戰）"),
        h("p", { class: "en" }, item.full),
        listenRow(item.full),
      );
      return h(
        "article",
        { class: "card" },
        h("p", { class: "prompt" }, "用英文說出來，短短的就好"),
        h("p", { class: "cue" }, item.cue),
        hintLadder(item.short),
        sayPanel({
          targets: [item.short, item.full],
          onResult(outcome) {
            models.hidden = false;
            credit(outcome.passed);
            if (graded) return;
            graded = true;
            gradeCard(`${unit.id}:answers:${index}`, outcome.passed);
          },
        }),
        models,
      );
    },
  });
}
