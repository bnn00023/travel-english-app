import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compare, tokenize } from "../js/match.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const unitsDir = join(root, "content", "units");
const BLOCK_TYPES = new Set(["heading", "text", "note", "rows", "list", "table"]);
const READING_STYLES = new Set(["form", "board", "receipt", "sign"]);
const MIN_LESSONS = 10;
const MIN_WORDS = 6;
const MIN_ITEMS = 4;
const MIN_OPTIONS = 3;
const COMPARE_EXAMPLES = 2;
const SHARED_STEM = 4;
const CJK = /[\u4e00-\u9fff]/;
const problems = [];

const readJson = path => JSON.parse(readFileSync(path, "utf8"));
const isText = value => typeof value === "string" && value.trim().length > 0;

function check(condition, where, message) {
  if (!condition) problems.push(`${where}: ${message}`);
}

function checkTexts(entry, fields, where) {
  for (const field of fields) check(isText(entry[field]), where, `缺少 ${field}`);
}

function checkSpeakable(text, where) {
  if (!isText(text)) return;
  check(tokenize(text).length > 0 && compare(text, text).passed, where, `「${text}」照著唸也不會通過比對`);
}

function sameSound(first, second) {
  return tokenize(first).join(" ") === tokenize(second).join(" ");
}

const plainWords = text => text.toLowerCase().match(/[a-z]+/g) ?? [];

const startsLike = (token, part, length) => (part.length < SHARED_STEM ? token === part : token.startsWith(part.slice(0, length)));

function usesWord(sentence, headword) {
  const spoken = plainWords(sentence);
  return plainWords(headword).some(part => spoken.some(token => startsLike(token, part, SHARED_STEM)));
}

function repeatsHeadword(definition, headword) {
  const spoken = plainWords(definition);
  const parts = plainWords(headword);
  return spoken.some((_, start) =>
    parts.every((part, offset) => spoken[start + offset] !== undefined && startsLike(spoken[start + offset], part, part.length)),
  );
}

function checkLore(word, where) {
  checkTexts(word, ["def", "origin"], where);
  if (isText(word.def)) {
    check(!CJK.test(word.def), where, "def 要用英文寫");
    check(!repeatsHeadword(word.def, word.en), where, "def 不可以用這個字解釋它自己");
    checkSpeakable(word.def, where);
  }
  check(!isText(word.origin) || CJK.test(word.origin), where, "origin 要用中文寫");
  const comparison = word.compare ?? {};
  checkTexts(comparison, ["with", "note"], `${where} compare`);
  check(!isText(comparison.note) || CJK.test(comparison.note), where, "compare.note 要用中文寫");
  const examples = comparison.examples ?? [];
  check(examples.length === COMPARE_EXAMPLES, where, `compare.examples 要剛好 ${COMPARE_EXAMPLES} 句`);
  examples.forEach((example, index) => {
    const spot = `${where} compare.examples[${index}]`;
    checkTexts(example, ["en", "zh"], spot);
    checkSpeakable(example.en, spot);
    check(!isText(example.zh) || CJK.test(example.zh), spot, "zh 要用中文寫");
  });
  if (examples.length === COMPARE_EXAMPLES && examples.every(example => isText(example.en))) {
    check(usesWord(examples[0].en, word.en), where, "compare.examples 第一句要用到這個字");
    check(!sameSound(examples[0].en, examples[1].en), where, "compare.examples 兩句不可以一樣");
  }
}

function checkWords(unit) {
  check(unit.words?.length >= MIN_WORDS, unit.id, `words 至少 ${MIN_WORDS} 個`);
  (unit.words ?? []).forEach((word, index) => {
    const where = `${unit.id} words[${index}] ${word.en}`;
    checkTexts(word, ["en", "zh", "tip"], where);
    check(Array.isArray(word.syl) && word.syl.join("") === word.en, where, "syl 拼起來要等於 en");
    check(Number.isInteger(word.stress) && word.syl?.[word.stress]?.trim(), where, "stress 要指到一個音節");
    checkSpeakable(word.en, where);
    checkLore(word, where);
  });
}

function checkFrames(unit) {
  check(unit.frames?.length >= MIN_ITEMS, unit.id, `frames 至少 ${MIN_ITEMS} 句`);
  (unit.frames ?? []).forEach((item, index) => {
    const where = `${unit.id} frames[${index}]`;
    checkTexts(item, ["frame", "frameZh", "en", "zh"], where);
    check(item.frame?.includes("___"), where, "frame 要有 ___ 空格");
    checkSpeakable(item.en, where);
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
    const soundAlikes = (item.gapOptions ?? []).filter(option => option !== item.gap && sameSound(option, item.gap));
    check(soundAlikes.length === 0, where, `gapOptions 裡的「${soundAlikes.join("、")}」跟答案同音，用聽的分不出來`);
  });
}

function checkAnswers(unit) {
  check(unit.answers?.length >= MIN_ITEMS, unit.id, `answers 至少 ${MIN_ITEMS} 題`);
  (unit.answers ?? []).forEach((item, index) => {
    const where = `${unit.id} answers[${index}]`;
    checkTexts(item, ["cue", "short", "full"], where);
    check(item.short !== item.full, where, "short 和 full 不可以一樣");
    checkSpeakable(item.short, where);
    checkSpeakable(item.full, where);
  });
}

function checkDialogue(unit) {
  check(unit.dialogue?.length >= MIN_ITEMS, unit.id, `dialogue 至少 ${MIN_ITEMS} 句`);
  check(unit.dialogue?.some(line => line.who === "you"), unit.id, "dialogue 要有你的台詞");
  (unit.dialogue ?? []).forEach((line, index) => {
    const where = `${unit.id} dialogue[${index}]`;
    check(line.who === "staff" || line.who === "you", where, "who 只能是 staff 或 you");
    checkTexts(line, line.who === "you" ? ["en", "zh", "short"] : ["en", "zh"], where);
    if (line.who !== "you") return;
    checkSpeakable(line.en, where);
    checkSpeakable(line.short, where);
  });
}

function checkBlock(block, where) {
  check(BLOCK_TYPES.has(block.t), where, `不認得的 block 類型 ${block.t}`);
  if (block.t === "rows") check(block.rows?.every(row => row.length === 2 && row.every(isText)), where, "rows 每列要兩欄");
  if (block.t === "table") {
    check(block.head?.length > 0 && block.head.every(isText), where, "table 要有 head");
    check(block.rows?.every(row => row.length === block.head?.length && row.every(isText)), where, "table 每列的欄數要跟 head 一樣，而且每格要有字");
  }
  if (block.t === "list") check(block.items?.every(isText), where, "list 每項要有字");
  if (["heading", "text", "note"].includes(block.t)) check(isText(block.text), where, "缺少 text");
}

function checkReading(unit) {
  const reading = unit.reading ?? {};
  const where = `${unit.id} reading`;
  checkTexts(reading, ["style", "intro", "title"], where);
  check(READING_STYLES.has(reading.style), where, `不認得的 style ${reading.style}`);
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

function checkPhonics() {
  const { lessons } = readJson(join(root, "content", "phonics.json"));
  const lessonIds = lessons.map(lesson => lesson.id);
  check(lessons.length >= MIN_LESSONS, "phonics", `至少 ${MIN_LESSONS} 課`);
  check(new Set(lessonIds).size === lessonIds.length, "phonics", "lesson id 重複");
  for (const lesson of lessons) {
    const where = `phonics ${lesson.id}`;
    checkTexts(lesson, ["id", "title", "titleEn"], where);
    check(lesson.rule?.length > 0 && lesson.rule.every(isText), where, "rule 至少一段");
    check(lesson.examples?.length >= MIN_ITEMS, where, `examples 至少 ${MIN_ITEMS} 個`);
    (lesson.examples ?? []).forEach((example, index) => checkTexts(example, ["en", "zh"], `${where} examples[${index}]`));
    check(lesson.pairs?.length >= MIN_OPTIONS, where, `pairs 至少 ${MIN_OPTIONS} 組`);
    (lesson.pairs ?? []).forEach((pair, index) => {
      const at = `${where} pairs[${index}]`;
      checkTexts(pair, ["a", "b"], at);
      check(!sameSound(pair.a ?? "", pair.b ?? ""), at, `「${pair.a}」和「${pair.b}」同音，用聽的分不出來`);
    });
    check(lesson.say?.length >= 2, where, "say 至少 2 句");
    (lesson.say ?? []).forEach((sentence, index) => checkSpeakable(sentence, `${where} say[${index}]`));
  }
  return lessons.length;
}

const lessonCount = checkPhonics();

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`content: ${problems.length} 個問題`);
  process.exit(1);
}
console.log(`content: ${listed.length} 個單元、${lessonCount} 課發音通過檢查`);
