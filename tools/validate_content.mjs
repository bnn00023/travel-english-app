import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const unitsDir = join(root, "content", "units");
const BLOCK_TYPES = new Set(["heading", "text", "note", "rows", "list", "table"]);
const MIN_WORDS = 6;
const MIN_ITEMS = 4;
const MIN_OPTIONS = 3;
const problems = [];

const readJson = path => JSON.parse(readFileSync(path, "utf8"));
const isText = value => typeof value === "string" && value.trim().length > 0;

function check(condition, where, message) {
  if (!condition) problems.push(`${where}: ${message}`);
}

function checkTexts(entry, fields, where) {
  for (const field of fields) check(isText(entry[field]), where, `缺少 ${field}`);
}

function checkWords(unit) {
  check(unit.words?.length >= MIN_WORDS, unit.id, `words 至少 ${MIN_WORDS} 個`);
  (unit.words ?? []).forEach((word, index) => {
    const where = `${unit.id} words[${index}] ${word.en}`;
    checkTexts(word, ["en", "zh", "tip"], where);
    check(Array.isArray(word.syl) && word.syl.join("") === word.en, where, "syl 拼起來要等於 en");
    check(Number.isInteger(word.stress) && word.syl?.[word.stress]?.trim(), where, "stress 要指到一個音節");
  });
}

function checkFrames(unit) {
  check(unit.frames?.length >= MIN_ITEMS, unit.id, `frames 至少 ${MIN_ITEMS} 句`);
  (unit.frames ?? []).forEach((item, index) => {
    const where = `${unit.id} frames[${index}]`;
    checkTexts(item, ["frame", "frameZh", "en", "zh"], where);
    check(item.frame?.includes("___"), where, "frame 要有 ___ 空格");
  });
}

function checkListen(unit) {
  check(unit.listen?.length >= MIN_ITEMS, unit.id, `listen 至少 ${MIN_ITEMS} 句`);
  (unit.listen ?? []).forEach((item, index) => {
    const where = `${unit.id} listen[${index}]`;
    checkTexts(item, ["en", "zh"], where);
    check(item.wrong?.length === 2 && item.wrong.every(isText), where, "wrong 要有 2 個選項");
    check(!item.wrong?.includes(item.zh), where, "wrong 不可以跟正解相同");
    if (item.gap === undefined) return;
    const occurrences = item.en.match(new RegExp(`\\b${item.gap}\\b`, "gi"))?.length ?? 0;
    check(occurrences === 1, where, `gap「${item.gap}」要在句子裡剛好出現一次`);
    check(item.gapOptions?.length === MIN_OPTIONS, where, `gapOptions 要有 ${MIN_OPTIONS} 個`);
    check(item.gapOptions?.filter(option => option === item.gap).length === 1, where, "gapOptions 要剛好包含一次 gap");
  });
}

function checkAnswers(unit) {
  check(unit.answers?.length >= MIN_ITEMS, unit.id, `answers 至少 ${MIN_ITEMS} 題`);
  (unit.answers ?? []).forEach((item, index) => checkTexts(item, ["cue", "short", "full"], `${unit.id} answers[${index}]`));
}

function checkDialogue(unit) {
  check(unit.dialogue?.length >= MIN_ITEMS, unit.id, `dialogue 至少 ${MIN_ITEMS} 句`);
  check(unit.dialogue?.some(line => line.who === "you"), unit.id, "dialogue 要有你的台詞");
  (unit.dialogue ?? []).forEach((line, index) => {
    const where = `${unit.id} dialogue[${index}]`;
    check(line.who === "staff" || line.who === "you", where, "who 只能是 staff 或 you");
    checkTexts(line, line.who === "you" ? ["en", "zh", "short"] : ["en", "zh"], where);
  });
}

function checkBlock(block, where) {
  check(BLOCK_TYPES.has(block.t), where, `不認得的 block 類型 ${block.t}`);
  if (block.t === "rows") check(block.rows?.every(row => row.length === 2 && row.every(isText)), where, "rows 每列要兩欄");
  if (block.t === "table") check(block.rows?.every(row => row.every(isText)), where, "table 每格要有字");
  if (block.t === "list") check(block.items?.every(isText), where, "list 每項要有字");
  if (["heading", "text", "note"].includes(block.t)) check(isText(block.text), where, "缺少 text");
}

function checkReading(unit) {
  const reading = unit.reading ?? {};
  const where = `${unit.id} reading`;
  checkTexts(reading, ["style", "intro", "title"], where);
  check(reading.blocks?.length > 0, where, "至少一個 block");
  (reading.blocks ?? []).forEach((block, index) => checkBlock(block, `${where} blocks[${index}]`));
  check(reading.glossary?.length >= MIN_ITEMS, where, `glossary 至少 ${MIN_ITEMS} 個`);
  (reading.glossary ?? []).forEach((entry, index) => checkTexts(entry, ["en", "zh"], `${where} glossary[${index}]`));
  check(reading.questions?.length >= MIN_OPTIONS, where, `questions 至少 ${MIN_OPTIONS} 題`);
  (reading.questions ?? []).forEach((question, index) => {
    const at = `${where} questions[${index}]`;
    check(isText(question.q), at, "缺少 q");
    check(question.options?.length >= MIN_OPTIONS && question.options.every(isText), at, `options 至少 ${MIN_OPTIONS} 個`);
    check(Number.isInteger(question.answer) && question.answer >= 0 && question.answer < (question.options?.length ?? 0), at, "answer 超出範圍");
  });
}

function checkAi(unit) {
  const ai = unit.ai ?? {};
  const where = `${unit.id} ai`;
  checkTexts(ai, ["role", "setting"], where);
  check(ai.goals?.length >= 2, where, "goals 至少 2 個");
  const goalIds = (ai.goals ?? []).map(goal => goal.id);
  check(new Set(goalIds).size === goalIds.length, where, "goal id 重複");
  (ai.goals ?? []).forEach((goal, index) => checkTexts(goal, ["id", "zh"], `${where} goals[${index}]`));
}

const index = readJson(join(root, "content", "index.json"));
const listed = index.scenes.flatMap(scene => scene.units);
const listedIds = listed.map(unit => unit.id);
const fileIds = readdirSync(unitsDir).filter(name => name.endsWith(".json")).map(name => name.replace(/\.json$/, ""));

check(new Set(listedIds).size === listedIds.length, "index", "單元 id 重複");
for (const unitId of listedIds) check(fileIds.includes(unitId), "index", `找不到 content/units/${unitId}.json`);
for (const fileId of fileIds) check(listedIds.includes(fileId), "index", `${fileId}.json 沒有列在 index.json`);

for (const entry of listed.filter(unit => fileIds.includes(unit.id))) {
  const unit = readJson(join(unitsDir, `${entry.id}.json`));
  check(unit.id === entry.id, entry.id, "檔名和 id 不一致");
  check(unit.title === entry.title && unit.titleEn === entry.titleEn, entry.id, "標題和 index.json 不一致");
  checkTexts(unit, ["title", "titleEn", "intro"], entry.id);
  checkWords(unit);
  checkFrames(unit);
  checkListen(unit);
  checkAnswers(unit);
  checkDialogue(unit);
  checkReading(unit);
  checkAi(unit);
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`content: ${problems.length} 個問題`);
  process.exit(1);
}
console.log(`content: ${listed.length} 個單元通過檢查`);
