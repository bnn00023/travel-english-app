const loaded = new Map();

function loadJson(path) {
  if (!loaded.has(path)) {
    const request = fetch(path).then(response => {
      if (!response.ok) throw new Error(`${path} ${response.status}`);
      return response.json();
    });
    request.catch(() => loaded.delete(path));
    loaded.set(path, request);
  }
  return loaded.get(path);
}

export function loadIndex() {
  return loadJson("content/index.json");
}

export function loadUnit(unitId) {
  return loadJson(`content/units/${unitId}.json`);
}

export function loadPhonics() {
  return loadJson("content/phonics.json");
}
