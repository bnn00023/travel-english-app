const VERSION = "te-1f908bb97a";
const OWN_PREFIX = "te-";
const ASSETS = [
  "./",
  "./content/index.json",
  "./content/units/airport-baggage.json",
  "./content/units/survival.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./index.html",
  "./js/app.js",
  "./js/content.js",
  "./js/dom.js",
  "./js/exercises/answers.js",
  "./js/exercises/dialogue.js",
  "./js/exercises/frames.js",
  "./js/exercises/listen.js",
  "./js/exercises/reading.js",
  "./js/exercises/words.js",
  "./js/match.js",
  "./js/speech.js",
  "./js/stages.js",
  "./js/store.js",
  "./js/ui.js",
  "./js/views/home.js",
  "./js/views/settings.js",
  "./js/views/unit.js",
  "./manifest.webmanifest",
  "./styles.css"
];

self.addEventListener("install", event => {
  const fresh = ASSETS.map(url => new Request(url, { cache: "reload" }));
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith(OWN_PREFIX) && key !== VERSION).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function respond(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    if (request.mode === "navigate") return cache.match("./index.html");
    throw error;
  }
}

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  event.respondWith(respond(event.request));
});
