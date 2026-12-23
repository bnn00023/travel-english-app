import { h } from "../dom.js";
import { finishCard, mcq, recordStage, say, session } from "../ui.js";

const blockRenderers = {
  heading: block => h("h3", {}, block.text),
  text: block => h("p", {}, block.text),
  note: block => h("p", { class: "small" }, block.text),
  rows: block => h("dl", { class: "kv" }, block.rows.map(([label, value]) => [h("dt", {}, label), h("dd", {}, value)])),
  list: block => h("ul", {}, block.items.map(item => h("li", {}, item))),
  table: block =>
    h(
      "table",
      {},
      block.head && h("thead", {}, h("tr", {}, block.head.map(cell => h("th", {}, cell)))),
      h("tbody", {}, block.rows.map(row => h("tr", {}, row.map(cell => h("td", {}, cell))))),
    ),
};

function glossaryChip(entry) {
  return h(
    "button",
    { class: "chip", type: "button", onclick: () => say(entry.en) },
    h("span", { class: "chip-en" }, entry.en),
    h("span", { class: "chip-zh" }, entry.zh),
  );
}

export function run(container, unit, back) {
  const reading = unit.reading;
  const shell = session({ title: "閱讀", back, total: reading.questions.length });
  container.replaceChildren(shell.root);
  let answered = 0;
  let score = 0;
  const footer = h("div", { class: "stage-foot" });

  const showResult = () => {
    recordStage(unit.id, "reading", score, reading.questions.length);
    footer.replaceChildren(
      finishCard({ score, total: reading.questions.length, back, onRetry: () => run(container, unit, back) }),
    );
    footer.scrollIntoView({ block: "end" });
  };

  const questions = reading.questions.map((question, index) =>
    h(
      "div",
      { class: "question" },
      h("p", { class: "cue" }, `${index + 1}. ${question.q}`),
      mcq({
        options: question.options.map((label, optionIndex) => ({ label, correct: optionIndex === question.answer })),
        onAnswer(correct) {
          answered += 1;
          if (correct) score += 1;
          shell.progress(answered);
          if (answered === reading.questions.length) showResult();
        },
      }),
    ),
  );

  shell.progress(0);
  shell.body.replaceChildren(
    h("p", { class: "prompt" }, reading.intro),
    h(
      "div",
      { class: `material ${reading.style}` },
      h("p", { class: "material-title" }, reading.title),
      reading.blocks.map(block => blockRenderers[block.t](block)),
    ),
    h("p", { class: "label" }, "生字（點一下聽發音）"),
    h("div", { class: "chips" }, reading.glossary.map(glossaryChip)),
    ...questions,
    footer,
  );
}
