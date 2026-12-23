const CONTRACTIONS = {
  "i'd": "i would", "i'm": "i am", "i'll": "i will", "i've": "i have",
  "it's": "it is", "that's": "that is", "what's": "what is", "where's": "where is",
  "there's": "there is", "here's": "here is", "how's": "how is", "let's": "let us",
  "you're": "you are", "we're": "we are", "they're": "they are",
  "we'd": "we would", "you'd": "you would", "we'll": "we will", "you'll": "you will", "it'll": "it will",
  "don't": "do not", "doesn't": "does not", "didn't": "did not",
  "can't": "can not", "cannot": "can not", "won't": "will not",
  "isn't": "is not", "aren't": "are not", "wasn't": "was not",
  "couldn't": "could not", "wouldn't": "would not", "shouldn't": "should not",
  "haven't": "have not", "hasn't": "has not",
};

const SPLITS = {
  checkout: "check out", checkin: "check in", suitcase: "suit case", lifejacket: "life jacket",
  seatbelt: "seat belt", minibar: "mini bar", alright: "all right", okay: "ok",
  passport: "pass port", airport: "air port", sunscreen: "sun screen", waterproof: "water proof",
  speedboat: "speed boat", sailboat: "sail boat", keycard: "key card", tonight: "to night",
  tshirt: "t shirt", pickup: "pick up", parasailing: "para sailing", seasick: "sea sick",
  barefoot: "bare foot", sunset: "sun set", dropoff: "drop off",
};

const HOMOPHONES = {
  too: "to", "2": "to", "4": "for", "8": "ate", won: "1",
  their: "there", buy: "by", bye: "by", hear: "here", write: "right", weight: "wait",
  fair: "fare", see: "sea", son: "sun", know: "no", our: "hour", whole: "hole",
  piece: "peace", week: "weak", meet: "meat", male: "mail", plane: "plain", sale: "sail",
  wear: "where", knew: "new", pair: "pear", cent: "sent", some: "sum", tale: "tail", waste: "waist",
};

const ALIASES = {
  kg: "kilos", kgs: "kilos", kilo: "kilos", kilogram: "kilos", kilograms: "kilos", tee: "t",
};

const ARTICLES = new Set(["a", "an", "the"]);
const PLURAL_MIN_LENGTH = 4;

const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const NUMBER_WORDS = new Set([...Object.keys(UNITS), ...Object.keys(TEENS), ...Object.keys(TENS), "hundred", "thousand"]);

const DIGITS = /^\d+$/;
const SPOKEN_ZERO = new Set(["oh", "o"]);
const SHORT_TARGET_TOKENS = 3;
const PASS_RATIO = 0.75;

function mergeNumbers(tokens) {
  const merged = [];
  let total = 0;
  let current = null;
  let last = "";
  const flush = () => {
    if (current != null || total) merged.push(String(total + (current ?? 0)));
    total = 0;
    current = null;
    last = "";
  };
  const place = (value, kind, joinsAfter) => {
    if (joinsAfter.includes(last)) current += value;
    else if (last === "thousand") current = value;
    else {
      flush();
      current = value;
    }
    last = kind;
  };
  for (const token of tokens) {
    if (token in UNITS) place(UNITS[token], "units", ["tens", "hundred"]);
    else if (token in TEENS) place(TEENS[token], "teens", ["hundred"]);
    else if (token in TENS) place(TENS[token], "tens", ["hundred"]);
    else if (token === "hundred") {
      current = (current ?? 1) * 100;
      last = "hundred";
    } else if (token === "thousand") {
      total += (current ?? 1) * 1000;
      current = null;
      last = "thousand";
    } else {
      flush();
      merged.push(token);
    }
  }
  flush();
  return merged;
}

function joinDigits(tokens) {
  const isDigits = token => token !== undefined && DIGITS.test(token);
  const bridged = tokens.map((token, index) =>
    SPOKEN_ZERO.has(token) && isDigits(tokens[index - 1]) && isDigits(tokens[index + 1]) ? "0" : token,
  );
  const joined = [];
  let previousNumeric = false;
  for (const token of bridged) {
    const numeric = isDigits(token);
    if (numeric && previousNumeric) joined[joined.length - 1] += token;
    else joined.push(token);
    previousNumeric = numeric;
  }
  return joined;
}

function singular(token) {
  const plural = token.length >= PLURAL_MIN_LENGTH && token.endsWith("s") && !token.endsWith("ss");
  return plural ? token.slice(0, -1) : token;
}

export function tokenize(text) {
  const cleaned = text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\bwi-?\s?fi\b/g, "wifi")
    .replace(/\bk\s?k\s?day\b/g, "kkday")
    .replace(/\b([ap])\.m\.?/g, "$1m")
    .replace(/\$\s?(\d[\d,]*)/g, "$1 dollars")
    .replace(/\u20b1\s?(\d[\d,]*)/g, "$1 pesos")
    .replace(/(\d)%/g, "$1 percent")
    .replace(/(\d),(?=\d{3})/g, "$1")
    .replace(/(\d):00\b/g, "$1")
    .replace(/(\d):(\d)/g, "$1 $2")
    .replace(/[^a-z0-9'\s]/g, " ");
  const words = cleaned.split(/\s+/).filter(Boolean).flatMap(word => {
    const bare = word.replace(/^'+|'+$/g, "");
    const expanded = CONTRACTIONS[bare] ?? bare.replace(/'s$/, "").replace(/'/g, "");
    return expanded.split(" ").flatMap(part => (SPLITS[part] ?? part).split(" "));
  });
  const spoken = words.filter(word => word && !ARTICLES.has(word));
  return joinDigits(mergeNumbers(spoken)).map(token => singular(ALIASES[token] ?? HOMOPHONES[token] ?? token));
}

function isNumberWord(word) {
  const parts = word.toLowerCase().replace(/[^a-z-]/g, "").split("-").filter(Boolean);
  return parts.length > 0 && parts.every(part => NUMBER_WORDS.has(part));
}

function segment(target) {
  const segments = [];
  let numberRun = false;
  for (const word of target.split(/\s+/).filter(Boolean)) {
    const numeric = isNumberWord(word);
    if (numeric && numberRun) segments[segments.length - 1] += ` ${word}`;
    else segments.push(word);
    numberRun = numeric;
  }
  return segments.map(text => ({ text, tokens: tokenize(text) }));
}

function matchedTargetIndexes(target, heard) {
  const rows = target.length + 1;
  const cols = heard.length + 1;
  const table = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let i = target.length - 1; i >= 0; i -= 1) {
    for (let j = heard.length - 1; j >= 0; j -= 1) {
      table[i][j] = target[i] === heard[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const matched = new Set();
  let i = 0;
  let j = 0;
  while (i < target.length && j < heard.length) {
    if (target[i] === heard[j]) {
      matched.add(i);
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) i += 1;
    else j += 1;
  }
  return matched;
}

export function compare(target, heard) {
  const segments = segment(target);
  const targetTokens = segments.flatMap(part => part.tokens);
  const matched = matchedTargetIndexes(targetTokens, tokenize(heard));
  let cursor = 0;
  const words = segments.map(part => {
    const ok = part.tokens.every((_, offset) => matched.has(cursor + offset));
    cursor += part.tokens.length;
    return { text: part.text, ok };
  });
  const score = targetTokens.length ? matched.size / targetTokens.length : 0;
  const passed = targetTokens.length <= SHORT_TARGET_TOKENS ? score === 1 : score >= PASS_RATIO;
  return { target, heard, score, passed, words };
}

export function best(targets, alternatives) {
  let winner = compare(targets[0], "");
  for (const target of targets) {
    for (const heard of alternatives) {
      const outcome = compare(target, heard);
      if (outcome.score > winner.score || (outcome.passed && !winner.passed)) winner = outcome;
    }
  }
  if (!winner.heard) winner.heard = alternatives[0] ?? "";
  return winner;
}
