import { h } from "./dom.js";
import { stopListening, stopSpeaking } from "./speech.js";
import { render as renderChat } from "./views/chat.js";
import { render as renderFrames } from "./views/frames.js";
import { render as renderHome } from "./views/home.js";
import { renderLesson, renderList as renderPhonics } from "./views/phonics.js";
import { render as renderReview } from "./views/review.js";
import { render as renderSettings } from "./views/settings.js";
import { renderStage, renderUnit } from "./views/unit.js";

const view = document.getElementById("view");
const tabs = [...document.querySelectorAll("nav.tabs a")];

const routes = [
  { pattern: /^#\/$/, tab: "#/", render: frame => renderHome(frame) },
  { pattern: /^#\/unit\/([\w-]+)$/, tab: "#/", render: (frame, match) => renderUnit(frame, match[1]) },
  { pattern: /^#\/unit\/([\w-]+)\/ai$/, tab: "#/", render: (frame, match) => renderChat(frame, match[1]) },
  { pattern: /^#\/unit\/([\w-]+)\/(\w+)$/, tab: "#/", render: (frame, match) => renderStage(frame, match[1], match[2]) },
  { pattern: /^#\/frames$/, tab: "#/", render: frame => renderFrames(frame) },
  { pattern: /^#\/phonics$/, tab: "#/phonics", render: frame => renderPhonics(frame) },
  { pattern: /^#\/phonics\/([\w-]+)$/, tab: "#/phonics", render: (frame, match) => renderLesson(frame, match[1]) },
  { pattern: /^#\/review$/, tab: "#/review", render: frame => renderReview(frame) },
  { pattern: /^#\/settings$/, tab: "#/settings", render: frame => renderSettings(frame) },
];

let latestVisit = 0;

function failureCard(error) {
  return h(
    "article",
    { class: "card" },
    h("h2", {}, "這一頁開不起來"),
    h("p", { class: "muted" }, error.message),
    h("a", { class: "btn primary", href: "#/" }, "回首頁"),
  );
}

async function route() {
  latestVisit += 1;
  const visit = latestVisit;
  stopSpeaking();
  stopListening();
  const hash = location.hash || "#/";
  const found = routes.find(candidate => candidate.pattern.test(hash)) ?? routes[0];
  tabs.forEach(tab => tab.classList.toggle("active", tab.getAttribute("href") === found.tab));
  const frame = h("div", { class: "page", dataset: { route: hash } });
  try {
    await found.render(frame, hash.match(found.pattern) ?? []);
  } catch (error) {
    console.error(error);
    frame.replaceChildren(failureCard(error));
  }
  if (visit !== latestVisit) return;
  view.replaceChildren(frame);
  window.scrollTo(0, 0);
}

function announceUpdate() {
  const reload = h("button", { class: "btn primary", type: "button", onclick: () => location.reload() }, "更新");
  document.body.append(h("div", { class: "toast", role: "status" }, "有新版本", reload));
}

if ("serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register("./sw.js");
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) announceUpdate();
  });
}

tabs.forEach(tab =>
  tab.addEventListener("click", () => {
    if (tab.getAttribute("href") === (location.hash || "#/")) route();
  }),
);
window.addEventListener("hashchange", route);
route();
