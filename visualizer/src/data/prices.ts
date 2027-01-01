/**
 * List prices of the cloud models in USD per hour of audio, keyed by model id like model-meta.ts. They come
 * from the providers' price pages, not from the costs the runner recorded: some APIs bill a session's open time
 * or a minimum per request, and a few recorded rates were out of date.
 *
 * Add a price when a cloud model lands; data.test.ts fails for a cloud result file without one. When a provider
 * publishes no price for a model, record that with `usdPerHour: null` and a note instead of guessing.
 */
import { isGerman, trData } from "../lib/i18n";

export interface ModelPrice {
  /** USD per hour of audio; 0 for a free variant, null when there is no list price. */
  usdPerHour: number | null;
  /** The price as the provider states it, when that is not dollars per audio hour. */
  stated?: string;
  /** Month the price was read. */
  asOf: string;
  /** The price page. */
  source: string;
  /** What the price assumes or leaves out: plan, minimum billing, promotions. */
  note?: string;
}

/** Reson8 bills in euros, converted at about the ECB reference rate of December 2026. */
export const USD_PER_EUR = 1.08;

const usd = (usdPerHour: number, source: string, asOf: string, note?: string): ModelPrice => ({ usdPerHour, source, asOf, note });

const eur = (eurPerHour: number, source: string, asOf: string, note?: string): ModelPrice => ({
  usdPerHour: eurPerHour * USD_PER_EUR,
  stated: `€${eurPerHour} per audio hour excl. VAT, converted at $${USD_PER_EUR} per euro`,
  source,
  asOf,
  note,
});

const ASSEMBLYAI = "https://www.assemblyai.com/pricing";
const COHERE = "https://cohere.com/pricing";
const ELEVENLABS = "https://elevenlabs.io/pricing/api";
const FISH_AUDIO = "https://docs.fish.audio/developer-guide/models-pricing/models/transcribe-2";
const GEMINI = "https://ai.google.dev/gemini-api/docs/pricing";
const GROQ = "https://groq.com/pricing";
const AZURE_SPEECH = "https://azure.microsoft.com/pricing/details/speech/";
const OPENAI = "https://developers.openai.com/api/docs/pricing";
const RESON8 = "https://www.reson8.dev/pricing";
const SONIOX = "https://soniox.com/pricing";
const SPEECHIFY = "https://speechify.ai/pricing";
const ZOOM = "https://www.zoom.com/en/products/ai-services/scribe-api/#pricing-container";

const SESSION_BILLING = "Billed for the time the streaming session is open, not only for the audio.";
const GEMINI_ESTIMATE = "Google bills tokens; this is its estimated cost per hour.";
const GROQ_MINIMUM = "Billed for at least 10 s per request, so a shorter dictation costs as much as 10 s.";
const OPENAI_ESTIMATE = "OpenAI bills audio tokens; this is its estimated cost per minute.";
const COHERE_VIA_OPENROUTER =
  "Cohere's own API names no price per audio hour, only a trial key or dedicated Model Vault instances. This is what OpenRouter charges for the model, served by Cohere.";
const RESON8_PLAN = "Launch plan rate, billed per second; the Scale plan is 12.5% cheaper.";
const RESONANT_1 = "Reson8's price list no longer names Resonant-1; this is the price of its successor, Rumble-2.";

export const PRICES: Record<string, ModelPrice> = {
  "assemblyai:universal-3-5-pro": usd(0.21, ASSEMBLYAI, "Nov 2026"),
  "assemblyai:universal-3-5-pro-sync": usd(0.3, ASSEMBLYAI, "Nov 2026"),
  "assemblyai:universal-3-5-pro-realtime": usd(0.45, ASSEMBLYAI, "Nov 2026", SESSION_BILLING),

  "cohere:cohere-transcribe-03-2026": {
    usdPerHour: null,
    source: COHERE,
    asOf: "Dec 2026",
    note: "Cohere names no price per audio hour, only a trial key or dedicated Model Vault instances, and OpenRouter does not offer this model.",
  },
  "cohere:cohere-transcribe-2.0": {
    usdPerHour: 0.09,
    stated: "$0.000025 per second on OpenRouter",
    source: "https://openrouter.ai/cohere/transcribe-2",
    asOf: "Dec 2026",
    note: COHERE_VIA_OPENROUTER,
  },
  "cohere:cohere-transcribe-2.0-nano": {
    usdPerHour: 0.0288,
    stated: "$0.000008 per second on OpenRouter",
    source: "https://openrouter.ai/cohere/transcribe-2-nano",
    asOf: "Dec 2026",
    note: COHERE_VIA_OPENROUTER,
  },

  "elevenlabs:scribe_v3": usd(0.2, ELEVENLABS, "Nov 2026"),
  "elevenlabs:scribe_v2": usd(0.2, ELEVENLABS, "Nov 2026"),
  "elevenlabs:scribe_v3_live": usd(0.22, ELEVENLABS, "Nov 2026"),
  "elevenlabs:scribe_v3_live-multilang": usd(0.22, ELEVENLABS, "Nov 2026"),
  "elevenlabs:scribe_v2_realtime": usd(0.22, ELEVENLABS, "Nov 2026"),

  "fish-audio:transcribe-2-pro": usd(0.16, FISH_AUDIO, "Jan 2027"),
  "fish-audio:transcribe-stream-2": usd(0.26, FISH_AUDIO, "Jan 2027", SESSION_BILLING),

  "gemini:gemini-transcribe-1": usd(0.19, GEMINI, "Dec 2026", GEMINI_ESTIMATE),
  "gemini:gemini-transcribe-live-1": usd(0.38, GEMINI, "Dec 2026", GEMINI_ESTIMATE),

  "groq:whisper-large-v3": usd(0.111, GROQ, "Dec 2026", GROQ_MINIMUM),
  "groq:whisper-large-v3-turbo": usd(0.04, GROQ, "Dec 2026", GROQ_MINIMUM),

  "microsoft-ai:mai-transcribe-2": usd(0.54, AZURE_SPEECH, "Dec 2026", "The MAI-Transcribe-2 audio meter in Azure's retail price list (prices.azure.com)."),
  "microsoft-ai:mai-transcribe-2.5": usd(
    0.1,
    AZURE_SPEECH,
    "Dec 2026",
    "Promotional price until 31 December 2026; Microsoft has not published the price after that."
  ),

  "openai:gpt-transcribe": { usdPerHour: 0.27, stated: "$0.0045 per minute", source: OPENAI, asOf: "Dec 2026" },
  "openai:gpt-4o-transcribe": { usdPerHour: 0.36, stated: "$0.006 per minute", source: OPENAI, asOf: "Dec 2026", note: OPENAI_ESTIMATE },
  "openai:gpt-4o-mini-transcribe": { usdPerHour: 0.18, stated: "$0.003 per minute", source: OPENAI, asOf: "Dec 2026", note: OPENAI_ESTIMATE },
  "openai:whisper-1": { usdPerHour: 0.36, stated: "$0.006 per minute", source: OPENAI, asOf: "Dec 2026" },

  "openrouter:nvidia-nemotron-3-nano-omni-30b-a3b-reasoning-free": usd(0, "https://openrouter.ai/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", "Dec 2026", "Free variant, with OpenRouter's rate limits for free models."),
  "openrouter:fish-audio-transcribe-2-pro-free": usd(0, "https://openrouter.ai/fish-audio/transcribe-2-pro:free", "Dec 2026", "Free variant, with OpenRouter's rate limits for free models."),
  "openrouter:fish-audio-transcribe-2-pro-free-untagged": usd(0, "https://openrouter.ai/fish-audio/transcribe-2-pro:free", "Dec 2026", "Free variant, with OpenRouter's rate limits for free models."),
  "openrouter:fish-audio-transcribe-1-pro": { usdPerHour: 0.36, stated: "$0.0001 per second", source: "https://openrouter.ai/fish-audio/transcribe-1-pro", asOf: "Dec 2026" },
  "openrouter:fish-audio-transcribe-1-pro-untagged": { usdPerHour: 0.36, stated: "$0.0001 per second", source: "https://openrouter.ai/fish-audio/transcribe-1-pro", asOf: "Dec 2026" },
  "openrouter:fish-audio-transcribe-1": { usdPerHour: 0.36, stated: "$0.0001 per second", source: "https://openrouter.ai/fish-audio/transcribe-1", asOf: "Dec 2026" },

  "reson8:rumble-2": eur(0.16, RESON8, "Dec 2026", RESON8_PLAN),
  "reson8:rumble-2-realtime": eur(0.24, RESON8, "Dec 2026", RESON8_PLAN),
  "reson8:rumble-2-flash": eur(0.0114, RESON8, "Dec 2026", RESON8_PLAN),
  "reson8:resonant-1": eur(0.16, RESON8, "Dec 2026", `${RESONANT_1} ${RESON8_PLAN}`),
  "reson8:resonant-1-realtime": eur(0.24, RESON8, "Dec 2026", `${RESONANT_1} ${RESON8_PLAN}`),

  "soniox:stt-async-v6": usd(0.1, SONIOX, "Nov 2026"),
  "soniox:stt-async-v5": usd(0.1, SONIOX, "Nov 2026"),
  "soniox:stt-rt-v6": usd(0.12, SONIOX, "Nov 2026"),
  "soniox:stt-rt-v5": usd(0.12, SONIOX, "Nov 2026"),

  "speechify:homer-1.0": usd(0.45, SPEECHIFY, "Dec 2026", "Price on the Free and Starter plans."),
  "speechify:homer-1.0-transcript": usd(0.45, SPEECHIFY, "Dec 2026", "Price on the Free and Starter plans."),

  "zoom:zoom-scribe": usd(0.2, ZOOM, "Dec 2026", "Scribe API Fast."),
  "zoom:zoom-scribe-multilingual": usd(0.2, ZOOM, "Dec 2026", "Scribe API Fast."),
  "zoom:zoom-scribe-multilingual-live": usd(0.25, ZOOM, "Dec 2026", "Scribe API Live."),
  "zoom:zoom-scribe-en-pro": usd(0.35, ZOOM, "Dec 2026", "Scribe API Pro (Fast)."),
  "zoom:zoom-scribe-en-pro-v2.1": usd(0.35, ZOOM, "Dec 2026", "Scribe API Pro (Fast)."),
};

export function modelPrice(id: string): ModelPrice | undefined {
  const price = PRICES[id];
  if (!price || !isGerman()) return price;
  return { ...price, stated: price.stated && trData(price.stated), note: price.note && trData(price.note), asOf: trData(price.asOf) };
}
