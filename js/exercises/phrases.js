import { h } from "../dom.js";
import { PHRASE_KIND, PHRASE_UNIT_ID, getPhrases, gradeCard } from "../store.js";
import { listenRow, sayPanel } from "../ui.js";
import { hintLadder } from "./answers.js";

export function phraseUnit() {
  return { id: PHRASE_UNIT_ID, title: "AI 對話學到的句子", [PHRASE_KIND]: getPhrases() };
}

export function phraseCard(unit, index, credit) {
  const phrase = unit[PHRASE_KIND][index];
  let graded = false;
  return h(
    "article",
    { class: "card" },
    h("p", { class: "prompt" }, `用英文說出來（來自「${phrase.from}」的 AI 對話）`),
    h("p", { class: "cue" }, phrase.zh),
    hintLadder(phrase.en),
    listenRow(phrase.en),
    sayPanel({
      targets: [phrase.en],
      onResult(outcome) {
        credit(outcome.passed);
        if (graded) return;
        graded = true;
        gradeCard(`${unit.id}:${PHRASE_KIND}:${index}`, outcome.passed);
      },
    }),
  );
}
