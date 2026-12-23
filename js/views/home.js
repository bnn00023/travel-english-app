import { loadIndex, loadPhonics } from "../content.js";
import { h } from "../dom.js";
import { STAGES } from "../stages.js";
import { cardSummary, getProgress, getStreak } from "../store.js";
import { PHONICS_PROGRESS_KEY } from "./phonics.js";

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

function quickCard(href, title, detail, highlighted) {
  return h(
    "a",
    { class: highlighted ? "quick-card due" : "quick-card", href },
    h("span", { class: "quick-title" }, title),
    h("span", { class: "quick-detail" }, detail),
  );
}

export async function render(container) {
  const [index, phonics] = await Promise.all([loadIndex(), loadPhonics()]);
  const progress = getProgress();
  const streak = getStreak();
  const review = cardSummary();
  const lessonsDone = phonics.lessons.filter(lesson => progress[PHONICS_PROGRESS_KEY]?.[lesson.id]).length;
  container.replaceChildren(
    h(
      "header",
      { class: "hero" },
      h("h1", {}, "旅遊英文"),
      h("p", {}, "用長灘島遇到的真實情境，練聽、說、讀"),
      h("p", { class: "streak" }, streak ? `已連續練習 ${streak} 天` : "今天開始第一天"),
    ),
    h(
      "div",
      { class: "quick" },
      quickCard("#/review", "今日複習", review.due ? `${review.due} 題到期` : "今天沒有到期的題目", review.due > 0),
      quickCard("#/phonics", "發音課", `${lessonsDone} / ${phonics.lessons.length} 課`, false),
      quickCard("#/frames", "萬用句型表", "所有句型一次看", false),
    ),
    ...index.scenes.map(scene =>
      h("section", { class: "scene" }, h("h2", {}, scene.title), h("div", { class: "unit-list" }, scene.units.map(unit => unitCard(unit, progress)))),
    ),
  );
}
