import { loadIndex, loadUnit } from "../content.js";
import { h } from "../dom.js";
import { say } from "../ui.js";

function collect(units) {
  const groups = new Map();
  for (const unit of units) {
    for (const item of unit.frames) {
      const group = groups.get(item.frame) ?? { frame: item.frame, frameZh: item.frameZh, examples: [] };
      group.examples.push({ en: item.en, zh: item.zh });
      groups.set(item.frame, group);
    }
  }
  return [...groups.values()].sort((first, second) => second.examples.length - first.examples.length);
}

function exampleChip(example) {
  return h(
    "button",
    { class: "chip", type: "button", onclick: () => say(example.en) },
    h("span", { class: "chip-en" }, example.en),
    h("span", { class: "chip-zh" }, example.zh),
  );
}

export async function render(container) {
  const index = await loadIndex();
  const units = await Promise.all(index.scenes.flatMap(scene => scene.units).map(entry => loadUnit(entry.id)));
  container.replaceChildren(
    h("header", { class: "stage-head" }, h("a", { class: "back", href: "#/" }, "‹ 首頁"), h("h1", {}, "萬用句型表"), h("span", { class: "muted" }, "Sentence frames")),
    h("p", { class: "intro" }, "同一個句型換一個字，就能用在不同場合。越上面的句型出現越多次，先把前幾個練熟。點例句可以聽發音。"),
    ...collect(units).map(group =>
      h(
        "article",
        { class: "card frame-card" },
        h("p", { class: "frame" }, group.frame),
        h("p", { class: "zh" }, group.frameZh),
        h("div", { class: "chips" }, group.examples.map(exampleChip)),
      ),
    ),
  );
}
