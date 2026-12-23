import { loadUnit } from "../content.js";
import { h } from "../dom.js";
import { STAGES } from "../stages.js";
import { getProgress } from "../store.js";
import { AI_STAGE_ID } from "./chat.js";

function stageRow(unit, stage, number, result) {
  return h(
    "a",
    { class: "stage-row", href: `#/unit/${unit.id}/${stage.id}` },
    h("span", { class: "stage-number" }, number),
    h("span", { class: "stage-text" }, h("span", { class: "stage-title" }, stage.title), h("span", { class: "muted" }, stage.hint)),
    h("span", { class: result ? "badge done" : "badge" }, result ? `最佳 ${result.best} / ${result.total}` : "未開始"),
  );
}

function aiRow(unit, result) {
  return h(
    "a",
    { class: "stage-row", href: `#/unit/${unit.id}/${AI_STAGE_ID}` },
    h("span", { class: "stage-number" }, "AI"),
    h(
      "span",
      { class: "stage-text" },
      h("span", { class: "stage-title" }, "AI 自由對話"),
      h("span", { class: "muted" }, "沒有劇本，跟 AI 扮演的對方即時對話（需要 API key）"),
    ),
    h("span", { class: result ? "badge done" : "badge" }, result ? `最佳 ${result.best} / ${result.total}` : "加碼"),
  );
}

export async function renderUnit(container, unitId) {
  const unit = await loadUnit(unitId);
  const progress = getProgress()[unit.id] ?? {};
  container.replaceChildren(
    h(
      "header",
      { class: "stage-head" },
      h("a", { class: "back", href: "#/" }, "‹ 首頁"),
      h("h1", {}, unit.title),
      h("span", { class: "muted" }, unit.titleEn),
    ),
    h("p", { class: "intro" }, unit.intro),
    h("div", { class: "stage-list" }, STAGES.map((stage, index) => stageRow(unit, stage, index + 1, progress[stage.id]))),
    h("div", { class: "extra-list" }, aiRow(unit, progress[AI_STAGE_ID])),
  );
}

export async function renderStage(container, unitId, stageId) {
  const unit = await loadUnit(unitId);
  const stage = STAGES.find(candidate => candidate.id === stageId);
  if (!stage) throw new Error(`unknown stage ${stageId}`);
  stage.run(container, unit, `#/unit/${unit.id}`);
}
