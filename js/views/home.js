import { loadIndex } from "../content.js";
import { h } from "../dom.js";
import { STAGES } from "../stages.js";
import { getProgress, getStreak } from "../store.js";

function unitCard(unit, progress) {
  const done = STAGES.filter(stage => progress[unit.id]?.[stage.id]).length;
  return h(
    "a",
    { class: "unit-card", href: `#/unit/${unit.id}` },
    h("span", { class: "unit-title" }, unit.title),
    h("span", { class: "unit-en" }, unit.titleEn),
    h("span", { class: done === STAGES.length ? "badge done" : "badge" }, `${done} / ${STAGES.length} 關`),
  );
}

export async function render(container) {
  const index = await loadIndex();
  const progress = getProgress();
  const streak = getStreak();
  container.replaceChildren(
    h(
      "header",
      { class: "hero" },
      h("h1", {}, "旅遊英文"),
      h("p", {}, "用長灘島遇到的真實情境，練聽、說、讀"),
      h("p", { class: "streak" }, streak ? `已連續練習 ${streak} 天` : "今天開始第一天"),
    ),
    ...index.scenes.map(scene =>
      h("section", { class: "scene" }, h("h2", {}, scene.title), h("div", { class: "unit-list" }, scene.units.map(unit => unitCard(unit, progress)))),
    ),
  );
}
