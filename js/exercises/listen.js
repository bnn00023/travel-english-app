import { h, shuffle } from "../dom.js";
import { gradeCard } from "../store.js";
import { mcq, runSequence, say } from "../ui.js";

const BLANK = "____";

function escapeForPattern(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function blankOut(sentence, gap) {
  return sentence.replace(new RegExp(`\\b${escapeForPattern(gap)}\\b`, "i"), BLANK);
}

export function run(container, unit, back) {
  runSequence({
    container,
    unitId: unit.id,
    stageId: "listen",
    title: "聽對方說",
    back,
    items: unit.listen,
    renderItem(item, index, credit) {
      const reveal = h("div", { class: "reveal", hidden: true }, h("p", { class: "en" }, item.en), h("p", { class: "zh" }, item.zh));
      const gapArea = h("div", { class: "gap-area" });

      const conclude = correct => {
        reveal.hidden = false;
        credit(correct);
        gradeCard(`${unit.id}:listen:${index}`, correct);
      };

      const askGap = meaningCorrect => {
        gapArea.replaceChildren(
          h("p", { class: "prompt" }, "再聽一次，選出空格裡的字"),
          h("p", { class: "en" }, blankOut(item.en, item.gap)),
          mcq({
            options: shuffle(item.gapOptions.map(label => ({ label, correct: label === item.gap }))),
            onAnswer: gapCorrect => conclude(meaningCorrect && gapCorrect),
          }),
        );
      };

      const meaning = mcq({
        options: shuffle([{ label: item.zh, correct: true }, ...item.wrong.map(label => ({ label, correct: false }))]),
        onAnswer(correct) {
          if (item.gap) askGap(correct);
          else conclude(correct);
        },
      });

      say(item.en);
      return h(
        "article",
        { class: "card" },
        h("p", { class: "prompt" }, "先聽，再選出對方的意思"),
        h(
          "div",
          { class: "row" },
          h("button", { class: "btn", type: "button", dataset: { act: "listen" }, onclick: () => say(item.en) }, "播放"),
          h("button", { class: "btn ghost", type: "button", onclick: () => say(item.en, true) }, "慢速"),
        ),
        meaning,
        gapArea,
        reveal,
      );
    },
  });
}
