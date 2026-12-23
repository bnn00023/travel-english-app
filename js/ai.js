import { getApiKey, getSettings } from "./store.js";

export const MODELS = [
  { id: "claude-opus-5-6", label: "Claude Opus 5.6", note: "預設。回饋最細，價格最高；帳號需要保留 30 天資料才能用。", serverFallback: true },
  { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", note: "價格約為 Opus 的一半。", serverFallback: true },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", note: "最便宜也最快，練習對話夠用。", serverFallback: false },
];

const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MAX_TOKENS = 8000;
const SCHEMA_ATTEMPTS = 2;
const OPENING_CUE = "(The traveler has just walked up to you. Begin the scene with your first line.)";
const DROPPED_BEFORE_FALLBACK = new Set(["thinking", "redacted_thinking", "tool_use"]);

const TEXT = { type: "string" };
const PHRASE = {
  type: "object",
  properties: { en: TEXT, zh: TEXT },
  required: ["en", "zh"],
  additionalProperties: false,
};
const REPLY_SCHEMA = {
  type: "object",
  properties: {
    feedback: {
      anyOf: [
        {
          type: "object",
          properties: { better: TEXT, better_zh: TEXT, note_zh: TEXT },
          required: ["better", "better_zh", "note_zh"],
          additionalProperties: false,
        },
        { type: "null" },
      ],
    },
    reply_en: TEXT,
    reply_zh: TEXT,
    goals_done: { type: "array", items: TEXT },
    suggestions: { type: "array", items: PHRASE },
    finished: { type: "boolean" },
  },
  required: ["feedback", "reply_en", "reply_zh", "goals_done", "suggestions", "finished"],
  additionalProperties: false,
};

export class AiError extends Error {
  constructor(kind, detail = "") {
    super(detail || kind);
    this.kind = kind;
    this.detail = detail;
  }
}

let sdkLoading = null;

function loadSdk() {
  sdkLoading ??= import("../vendor/anthropic-sdk.mjs").then(module => module.default);
  sdkLoading.catch(() => {
    sdkLoading = null;
  });
  return sdkLoading;
}

export function selectedModel() {
  const wanted = getSettings().model;
  return MODELS.find(model => model.id === wanted) ?? MODELS[0];
}

function systemPrompt(unit) {
  const goals = unit.ai.goals.map(goal => `- ${goal.id}: ${goal.zh}`).join("\n");
  return `You are the other person in a spoken English role-play. The learner is a traveler from Taiwan who recently visited Boracay in the Philippines and wants to rehearse the situations they actually ran into, so that next time they can handle them in English.

Your role: ${unit.ai.role}
The scene: ${unit.ai.setting}

About the learner: they are a beginner who currently gets by with single words and short phrases. What they say reaches you through speech recognition, so some words will arrive misheard. Read their line for what they most plausibly meant in this scene and respond to that; do not comment on odd words that look like recognition mistakes.

How to play the scene: speak the way a patient, friendly person in your role really would, in short simple sentences of about twelve words or fewer, and ask only one thing at a time. A single word or a broken phrase from the learner is a valid answer, so accept it and keep the scene moving. If they answer in Chinese or seem lost, stay in role and ask again in simpler words. Use realistic details (times, prices in pesos, room numbers) so they practice hearing them.

The learner's goals in this scene, as id and description:
${goals}
A goal counts as done once the learner has got the idea across, however roughly. Steer the scene gently so that every goal gets a natural chance to come up.

Each turn you return these fields:
- feedback: null on your opening line, because the learner has not spoken yet. After that, "better" is one natural, complete sentence of ten words or fewer that says what the learner was trying to say. They will practice saying it aloud later, so write a full sentence even when they said one word, and repeat their sentence unchanged if it was already natural. "better_zh" is its translation, and "note_zh" is one short, encouraging sentence explaining what changed or what they did well.
- reply_en: your next line in role. reply_zh: its translation.
- goals_done: the ids of every goal completed so far in the whole conversation.
- suggestions: two things the learner could say next. The first is very short (one to four words); the second is a full sentence. Each has "en" and "zh".
- finished: true once every goal is done and you have said a natural closing line; suggestions may then be empty.

Write every Chinese field in Traditional Chinese as used in Taiwan.`;
}

function requestFor(model, system, messages) {
  const request = {
    model: model.id,
    max_tokens: MAX_TOKENS,
    cache_control: { type: "ephemeral" },
    system,
    output_config: { effort: "low", format: { type: "json_schema", schema: REPLY_SCHEMA } },
    messages,
  };
  return model.serverFallback ? { ...request, betas: [FALLBACK_BETA], fallbacks: "default" } : request;
}

function echoable(content) {
  const boundary = content.findLastIndex(block => block.type === "fallback");
  return content.filter((block, index) => index > boundary || !DROPPED_BEFORE_FALLBACK.has(block.type));
}

function isPhrase(value) {
  return typeof value?.en === "string" && typeof value?.zh === "string" && value.en.trim() !== "";
}

function parseReply(content) {
  const text = content.findLast(block => block.type === "text")?.text;
  if (!text) return null;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data?.reply_en !== "string" || !data.reply_en.trim()) return null;
  const feedback = data.feedback;
  return {
    replyEn: data.reply_en,
    replyZh: typeof data.reply_zh === "string" ? data.reply_zh : "",
    feedback:
      typeof feedback?.better === "string" && feedback.better.trim()
        ? { better: feedback.better, betterZh: String(feedback.better_zh ?? ""), noteZh: String(feedback.note_zh ?? "") }
        : null,
    goalsDone: Array.isArray(data.goals_done) ? data.goals_done : [],
    suggestions: Array.isArray(data.suggestions) ? data.suggestions.filter(isPhrase) : [],
    finished: data.finished === true,
  };
}

function classify(error, Anthropic) {
  if (error instanceof AiError) return error;
  if (error instanceof Anthropic.AuthenticationError) return new AiError("auth");
  if (error instanceof Anthropic.PermissionDeniedError) return new AiError("permission", error.message);
  if (error instanceof Anthropic.RateLimitError) return new AiError("rate");
  if (error instanceof Anthropic.BadRequestError) return new AiError("bad-request", error.message);
  if (error instanceof Anthropic.APIConnectionError) return new AiError("network");
  if (error instanceof Anthropic.InternalServerError) return new AiError("server");
  if (error instanceof Anthropic.APIError) return new AiError("api", error.message);
  return new AiError("unknown", String(error?.message ?? error));
}

export function createConversation(unit) {
  const model = selectedModel();
  const system = systemPrompt(unit);
  const goalIds = new Set(unit.ai.goals.map(goal => goal.id));
  const history = [];
  const usage = { input: 0, output: 0 };

  function addUsage(reported) {
    usage.input += (reported?.input_tokens ?? 0) + (reported?.cache_creation_input_tokens ?? 0) + (reported?.cache_read_input_tokens ?? 0);
    usage.output += reported?.output_tokens ?? 0;
  }

  async function exchange(text) {
    const apiKey = getApiKey();
    if (!apiKey) throw new AiError("no-key");
    let Anthropic;
    try {
      Anthropic = await loadSdk();
    } catch {
      throw new AiError("network");
    }
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    const turn = { role: "user", content: text };
    const messages = [...history, turn];
    try {
      for (let attempt = 1; attempt <= SCHEMA_ATTEMPTS; attempt += 1) {
        const response = await client.beta.messages.create(requestFor(model, system, messages));
        addUsage(response.usage);
        if (response.stop_reason === "refusal") throw new AiError("refusal");
        if (response.stop_reason === "max_tokens") throw new AiError("truncated");
        if (response.stop_reason === "schema_enforcement_failed") continue;
        if (response.stop_reason !== "end_turn") throw new AiError("stopped", String(response.stop_reason));
        const reply = parseReply(response.content);
        if (!reply) continue;
        history.push(turn, { role: "assistant", content: echoable(response.content) });
        return { ...reply, goalsDone: reply.goalsDone.filter(goalId => goalIds.has(goalId)) };
      }
      throw new AiError("schema");
    } catch (error) {
      throw classify(error, Anthropic);
    }
  }

  return {
    model,
    usage: () => ({ ...usage }),
    open: () => exchange(OPENING_CUE),
    reply: text => exchange(text),
  };
}
