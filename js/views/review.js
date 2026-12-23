import { loadIndex, loadUnit } from "../content.js";
import { h, shuffle } from "../dom.js";
import { answerCard } from "../exercises/answers.js";
import { frameCard } from "../exercises/frames.js";
import { listenCard } from "../exercises/listen.js";
import { phraseCard, phraseUnit } from "../exercises/phrases.js";
import { wordCard } from "../exercises/words.js";
import { PHRASE_KIND, cardSummary, dueCardIds, forgetCards } from "../store.js";
import { runSequence } from "../ui.js";

const SESSION_SIZE = 15;
const KINDS = {
  words: { label: "單字", build: wordCard },
  frames: { label: "句型", build: frameCard },
  listen: { label: "聽力", build: listenCard },
  answers: { label: "回答", build: answerCard },
  [PHRASE_KIND]: { label: "句子", build: phraseCard },
};

function parseCardId(cardId) {
  const [unitId, kind, index] = cardId.split(":");
  return { cardId, unitId, kind, index: Number(index) };
}

function emptyState(summary) {
  const message = summary.total
    ? `今天的複習做完了。下一次複習在 ${summary.next || "之後"}，目前共有 ${summary.total} 張卡片在排程裡。`
    : "還沒有要複習的內容。練過單元裡的單字、句型、聽力或回答之後，題目會自動排進這裡：答對的隔幾天再出現，答錯的當天就會再考一次。";
  return [
    h("header", { class: "stage-head" }, h("h1", {}, "今日複習"), h("span", { class: "muted" }, "Review")),
    h("article", { class: "card", dataset: { empty: "1" } }, h("p", {}, message), h("a", { class: "btn primary", href: "#/" }, "去練一個單元")),
  ];
}

export async function render(container) {
  const index = await loadIndex();
  const listedUnitIds = new Set(index.scenes.flatMap(scene => scene.units.map(unit => unit.id)));
  const own = phraseUnit();
  const knownUnitIds = new Set([...listedUnitIds, own.id]);
  const due = dueCardIds().map(parseCardId);
  const wanted = [...new Set(due.map(card => card.unitId).filter(unitId => listedUnitIds.has(unitId)))];
  const loaded = await Promise.all(wanted.map(unitId => loadUnit(unitId).catch(() => null)));
  const units = new Map([[own.id, own], ...wanted.map((unitId, position) => [unitId, loaded[position]])]);

  const usable = card => Boolean(KINDS[card.kind] && units.get(card.unitId)?.[card.kind]?.[card.index]);
  const gone = card => !knownUnitIds.has(card.unitId) || !KINDS[card.kind] || (units.get(card.unitId) && !usable(card));
  forgetCards(due.filter(gone).map(card => card.cardId));

  const items = shuffle(due.filter(usable)).slice(0, SESSION_SIZE);
  if (!items.length) {
    container.replaceChildren(...emptyState(cardSummary()));
    return;
  }
  runSequence({
    container,
    title: "今日複習",
    back: "#/",
    backLabel: "回首頁",
    items,
    renderItem(card, _, credit) {
      const unit = units.get(card.unitId);
      return h(
        "div",
        { class: "review-item" },
        h("p", { class: "label" }, `${unit.title}・${KINDS[card.kind].label}`),
        KINDS[card.kind].build(unit, card.index, credit),
      );
    },
  });
}
