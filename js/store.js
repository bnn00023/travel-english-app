const PREFIX = "te.";
const DEFAULT_SETTINGS = { rate: 0.8, voiceURI: "", showZh: true, model: "claude-opus-5-6" };
const INTERVAL_DAYS = [0, 1, 2, 4, 7, 14];
const MAX_BOX = 5;
const LEARNING_KEYS = ["progress", "cards", "streak", "phrases"];

export const PHRASE_UNIT_ID = "my";
export const PHRASE_KIND = "phrases";

function read(key, fallback) {
  const raw = localStorage.getItem(PREFIX + key);
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  localStorage.setItem(PREFIX + key, JSON.stringify(value));
}

export function today(date = new Date()) {
  const pad = number => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(day, days) {
  const [year, month, dayOfMonth] = day.split("-").map(Number);
  return today(new Date(year, month - 1, dayOfMonth + days));
}

export function getSettings() {
  return { ...DEFAULT_SETTINGS, ...read("settings", {}) };
}

export function saveSettings(patch) {
  write("settings", { ...getSettings(), ...patch });
}

export function getProgress() {
  return read("progress", {});
}

export function saveStageResult(unitId, stageId, score, total) {
  const progress = getProgress();
  const unit = progress[unitId] ?? {};
  unit[stageId] = { score, total, best: Math.max(score, unit[stageId]?.best ?? 0), at: today() };
  progress[unitId] = unit;
  write("progress", progress);
}

export function gradeCard(cardId, correct) {
  const cards = read("cards", {});
  const box = correct ? Math.min((cards[cardId]?.box ?? 0) + 1, MAX_BOX) : 1;
  cards[cardId] = { box, due: addDays(today(), correct ? INTERVAL_DAYS[box] : 0) };
  write("cards", cards);
}

export function dueCardIds() {
  const day = today();
  return Object.entries(read("cards", {}))
    .filter(([, card]) => card.due <= day)
    .map(([cardId]) => cardId);
}

export function forgetCards(cardIds) {
  if (!cardIds.length) return;
  const cards = read("cards", {});
  cardIds.forEach(cardId => delete cards[cardId]);
  write("cards", cards);
}

export function cardSummary() {
  const day = today();
  const cards = Object.values(read("cards", {}));
  const waiting = cards.filter(card => card.due > day).map(card => card.due).sort();
  return { total: cards.length, due: cards.length - waiting.length, next: waiting[0] ?? "" };
}

export function getPhrases() {
  return read(PHRASE_KIND, []);
}

export function addPhrases(phrases) {
  const saved = getPhrases();
  const known = new Set(saved.map(phrase => phrase.en.toLowerCase()));
  const cards = read("cards", {});
  const before = saved.length;
  for (const phrase of phrases) {
    const en = phrase.en.trim();
    if (!en || known.has(en.toLowerCase())) continue;
    known.add(en.toLowerCase());
    cards[`${PHRASE_UNIT_ID}:${PHRASE_KIND}:${saved.length}`] = { box: 1, due: today() };
    saved.push({ en, zh: phrase.zh, from: phrase.from });
  }
  write(PHRASE_KIND, saved);
  write("cards", cards);
  return saved.length - before;
}

export function touchStreak() {
  const day = today();
  const streak = read("streak", { last: "", count: 0 });
  if (streak.last === day) return;
  write("streak", { last: day, count: streak.last === addDays(day, -1) ? streak.count + 1 : 1 });
}

export function getStreak() {
  const day = today();
  const streak = read("streak", { last: "", count: 0 });
  return streak.last === day || streak.last === addDays(day, -1) ? streak.count : 0;
}

export function clearLearningData() {
  LEARNING_KEYS.forEach(key => localStorage.removeItem(PREFIX + key));
}

export function getApiKey() {
  return localStorage.getItem(`${PREFIX}apiKey`) ?? "";
}

export function setApiKey(value) {
  localStorage.setItem(`${PREFIX}apiKey`, value);
}

export function clearApiKey() {
  localStorage.removeItem(`${PREFIX}apiKey`);
}
