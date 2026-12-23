const VERSION = "te-6ecd4bec42";
const OWN_PREFIX = "te-";
const ASSETS = [
  "./",
  "./content/index.json",
  "./content/phonics.json",
  "./content/units/airport-baggage.json",
  "./content/units/airport-delay.json",
  "./content/units/airport-transfer.json",
  "./content/units/hotel-checkin.json",
  "./content/units/hotel-checkout.json",
  "./content/units/hotel-deposit.json",
  "./content/units/hotel-dining.json",
  "./content/units/hotel-laundry.json",
  "./content/units/shop-card.json",
  "./content/units/shop-price.json",
  "./content/units/survival.json",
  "./content/units/tour-island.json",
  "./content/units/tour-sunset.json",
  "./content/units/tour-transfer.json",
  "./content/units/tour-water.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./index.html",
  "./js/ai.js",
  "./js/app.js",
  "./js/content.js",
  "./js/dom.js",
  "./js/exercises/answers.js",
  "./js/exercises/dialogue.js",
  "./js/exercises/frames.js",
  "./js/exercises/listen.js",
  "./js/exercises/phrases.js",
  "./js/exercises/reading.js",
  "./js/exercises/words.js",
  "./js/match.js",
  "./js/speech.js",
  "./js/stages.js",
  "./js/store.js",
  "./js/ui.js",
  "./js/views/chat.js",
  "./js/views/frames.js",
  "./js/views/home.js",
  "./js/views/phonics.js",
  "./js/views/review.js",
  "./js/views/settings.js",
  "./js/views/unit.js",
  "./manifest.webmanifest",
  "./styles.css",
  "./vendor/anthropic-sdk.LICENSE.txt",
  "./vendor/anthropic-sdk.mjs"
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
