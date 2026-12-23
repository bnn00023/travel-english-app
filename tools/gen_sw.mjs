import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "sw.js");
const TOP_LEVEL_FILES = ["index.html", "styles.css", "manifest.webmanifest"];
const ASSET_DIRS = ["icons", "js", "content", "vendor"];
const VERSION_LENGTH = 10;

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function assetPaths() {
  const nested = ASSET_DIRS.map(name => join(root, name)).filter(existsSync).flatMap(walk);
  const top = TOP_LEVEL_FILES.map(name => join(root, name));
  return [...top, ...nested]
    .filter(path => !path.endsWith(".DS_Store"))
    .map(path => relative(root, path).split(sep).join("/"))
    .sort();
}

export function buildServiceWorker() {
  const paths = assetPaths();
  const hash = createHash("sha256");
  for (const path of paths) {
    hash.update(path);
    hash.update(readFileSync(join(root, path)));
  }
  const version = `te-${hash.digest("hex").slice(0, VERSION_LENGTH)}`;
  const assets = ["./", ...paths.map(path => `./${path}`)];
  return `const VERSION = ${JSON.stringify(version)};
const OWN_PREFIX = "te-";
const ASSETS = ${JSON.stringify(assets, null, 2)};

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
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const generated = buildServiceWorker();
  if (process.argv.includes("--check")) {
    const current = existsSync(target) ? readFileSync(target, "utf8") : "";
    if (current !== generated) {
      console.error("sw.js 不是最新的，請執行 node tools/gen_sw.mjs");
      process.exit(1);
    }
    console.log("sw.js: 是最新的");
  } else {
    writeFileSync(target, generated);
    console.log(`sw.js: 已產生（${generated.match(/"te-[0-9a-f]+"/)[0]}）`);
  }
}
