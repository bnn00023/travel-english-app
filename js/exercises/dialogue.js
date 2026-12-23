import { h } from "../dom.js";
import { getSettings } from "../store.js";
import { finishCard, recordStage, say, sayPanel, session } from "../ui.js";
import { hintLadder } from "./answers.js";

function bubble(line, textVisible) {
  const showZh = getSettings().showZh;
  const text = h(
    "div",
    { class: "bubble-text", hidden: !textVisible },
    h("p", { class: "en" }, line.en),
    showZh && h("p", { class: "zh" }, line.zh),
  );
  const cover = h("p", { class: "muted", hidden: textVisible }, "對方正在說話…");
  return {
    node: h("div", { class: `bubble ${line.who}` }, cover, text),
    reveal() {
      text.hidden = false;
      cover.hidden = true;
    },
  };
}

export function run(container, unit, back) {
  const lines = unit.dialogue;
  const yourTurns = lines.filter(line => line.who === "you").length;
  const shell = session({ title: "對話扮演", back, total: lines.length });
  const log = h("div", { class: "chat" });
  const dock = h("div", { class: "dock" });
  shell.body.replaceChildren(log, dock);
  container.replaceChildren(shell.root);
  let index = 0;
  let score = 0;

  const advanceButton = onAdvance =>
    h(
      "button",
      {
        class: "btn primary next",
        type: "button",
        dataset: { act: "next" },
        onclick: () => {
          onAdvance();
          index += 1;
          step();
        },
      },
      index === lines.length - 1 ? "完成" : "下一句",
    );

  async function replayAll() {
    for (const line of lines) await say(line.en);
  }

  function complete() {
    recordStage(unit.id, "dialogue", score, yourTurns);
    dock.replaceChildren(
      finishCard({
        score,
        total: yourTurns,
        back,
        onRetry: () => run(container, unit, back),
        extra: h("button", { class: "btn", type: "button", onclick: replayAll }, "整段重播"),
      }),
    );
  }

  function staffTurn(line) {
    const entry = bubble(line, false);
    log.append(entry.node);
    say(line.en);
    dock.replaceChildren(
      h(
        "div",
        { class: "row" },
        h("button", { class: "btn", type: "button", dataset: { act: "listen" }, onclick: () => say(line.en) }, "再聽一次"),
        h("button", { class: "btn ghost", type: "button", onclick: () => say(line.en, true) }, "慢速"),
        h("button", { class: "btn ghost", type: "button", onclick: entry.reveal }, "顯示字幕"),
      ),
      h("div", { class: "stage-foot" }, advanceButton(entry.reveal)),
    );
  }

  function yourTurn(line) {
    let credited = false;
    dock.replaceChildren(
      h("p", { class: "prompt" }, "輪到你了"),
      h("p", { class: "cue" }, line.zh),
      hintLadder(line.short),
      sayPanel({
        targets: [line.short, line.en],
        onResult(outcome) {
          if (credited || !outcome.passed) return;
          credited = true;
          score += 1;
        },
      }),
      h("div", { class: "stage-foot" }, advanceButton(() => log.append(bubble(line, true).node))),
    );
  }

  function step() {
    shell.progress(index);
    if (index >= lines.length) {
      complete();
      return;
    }
    const line = lines[index];
    if (line.who === "staff") staffTurn(line);
    else yourTurn(line);
    dock.scrollIntoView({ block: "end" });
  }

  step();
}
