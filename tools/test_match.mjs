import assert from "node:assert/strict";
import { best, compare, tokenize } from "../js/match.js";

const cases = [
  ["My bag is missing.", "my bag is missing", 1, true],
  ["I'd like to check in.", "I would like to check in", 1, true],
  ["I'd like to check in.", "i'd like to checkin", 1, true],
  ["It's a big black suitcase.", "it is a big black suit case", 1, true],
  ["The boat leaves at 3:45.", "the boat leaves at three forty five", 1, true],
  ["It is 1,500 pesos.", "it is fifteen hundred pesos", 1, true],
  ["It is 1,500 pesos.", "it is one thousand five hundred pesos", 1, true],
  ["It is twenty dollars.", "it is $20", 1, true],
  ["How much is this one?", "how much is this 1", 1, true],
  ["Two tickets, please.", "to tickets please", 1, true],
  ["Around six p.m.", "around 6 pm", 1, true],
  ["Do you have Wi-Fi?", "do you have wi fi", 1, true],
  ["Where is the transfer desk?", "where is the desk", 0.75, true],
  ["Where is the transfer desk?", "where is it", 0.5, false],
  ["Thank you.", "thank", 0.5, false],
  ["Thank you.", "thank you very much", 1, true],
  ["My bag is missing.", "", 0, false],
  ["My room number is 305.", "my room number is three oh five", 1, true],
  ["My room number is 305.", "my room number is 3 0 5", 1, true],
  ["My room number is 305.", "my room number is three hundred five", 1, true],
  ["Hi, I have a booking with KKday.", "hi I have a booking with KK day", 1, true],
  ["How much is this T-shirt?", "how much is this tshirt", 1, true],
  ["Can you change the pickup time?", "can you change the pick up time", 1, true],
  ["It is two hundred fifty pesos.", "it is 250 pesos", 1, true],
  ["One three, or three zero?", "13 or 30", 1, true],
  ["It's four thirty.", "it's 4:30", 1, true],
  ["It's at six p.m.", "it's at 6:00 p.m.", 1, true],
  ["Is it a charge?", "is it charge", 1, true],
  ["Two mango juices, please.", "two mango juice please", 1, true],
  ["About seventy kilos.", "about 70 kg", 1, true],
  ["Yes. I have a booking with KKday.", "yes I have a booking with K K day", 1, true],
  ["Station 2, please.", "station to please", 1, true],
  ["Two for four hundred?", "2 for 400", 1, true],
  ["It costs a hundred pesos.", "it costs 100 pesos", 1, true],
  ["Thanks.", "thank you", 1, true],
  ["I can't swim well.", "I can swim well", 0.8, true],
  ["I can't swim.", "I can swim", 0.75, true],
  ["Is it safe?", "is it save", 0.67, false],
];

for (const [target, heard, score, passed] of cases) {
  const outcome = compare(target, heard);
  assert.equal(Number(outcome.score.toFixed(2)), score, `score: ${target} <- ${heard}`);
  assert.equal(outcome.passed, passed, `passed: ${target} <- ${heard}`);
}

assert.deepEqual(tokenize("twenty-five"), ["25"]);
assert.deepEqual(tokenize("three forty five"), ["345"]);
assert.deepEqual(tokenize("oh no"), ["oh", "no"]);
assert.deepEqual(tokenize("Room 305, please."), ["room", "305", "please"]);

const missed = compare("Where is the transfer desk?", "where is the desk");
assert.deepEqual(missed.words.map(word => word.ok), [true, true, true, false, true]);

const grouped = compare("It costs twenty five pesos.", "it costs 25 pesos");
assert.deepEqual(grouped.words.map(word => word.text), ["It", "costs", "twenty five", "pesos."]);
assert.ok(grouped.words.every(word => word.ok));

const choice = best(["One more time, please.", "Sorry, could you say that again?"], ["hello", "one more time please"]);
assert.equal(choice.target, "One more time, please.");
assert.equal(choice.heard, "one more time please");
assert.equal(choice.passed, true);

const nothing = best(["My bag is missing."], ["good morning"]);
assert.equal(nothing.passed, false);
assert.equal(nothing.heard, "good morning");

console.log(`match: ${cases.length * 2 + 12} assertions passed`);
