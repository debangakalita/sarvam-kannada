import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import axios from "axios";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.join(__dirname, "../client/dist");

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-flash-latest",
];

const GEMINI_SYSTEM_INSTRUCTION = `You are the Bangalore street-speech editor for "Kannada Gothu". Sarvam AI gives a first draft in Romanized Kannada.

STRICT RULES:
1. REMOVE textbook politeness and formal words: Dayavittu, Dayavitti, Nimma, kripaya, kripayisi, parishilisalu, nillisuviri, mudrisabeku, sahaya — these are NOT street speech.
2. KEEP natural Bangalore casual phrasing: hogona, check maadona, stop maadi, idiya, maadtini, tagondu, helidru, beku.
3. KEEP English nouns/verbs in English: print, cost, stop, check, racket, strings, stamp paper, test drive, wait, change.
4. Prefer short spoken sentences over textbook grammar.
5. If Sarvam is already natural Bangalore street speech, keep streetTranslation EXACTLY as Sarvam wrote it.
6. streetTranslation must use only words from the final phrase in the words array.
7. FIX WORD ORDER for commands. English "stop the auto a little ahead" => "Swalpa munde auto stop maadi". NEVER add hogi/hogu unless English explicitly says go.
8. For auto/rickshaw stop requests: use swalpa munde + auto + stop maadi. Do not insert go verbs.
9. Remove hogi when English is a stop/wait request without go.

Return streetTranslation and words with meaning and hyphenated pronunciation for every word in the final phrase.`;

const TEXTBOOK_WORDS_TO_STRIP = new Set([
  "dayavittu",
  "dayavitti",
  "nimma",
  "kripaya",
  "kripayisi",
  "kripayisiri",
  "dhanyavaada",
  "dhanyavaadagalu",
]);

const STREET_REPLACEMENTS = [
  [/\bnillis(?:uviri|uviri|uve|alu)\b/gi, "stop maadi"],
  [/\bnillisi\b/gi, "stop maadi"],
  [/\bparishilis\w*\b/gi, "check maadi"],
  [/\bmudris\w*\b/gi, "print maadi"],
  [/\bsahaya\s+maad\w*\b/gi, "help maadi"],
  [/\bhoguvanu\b/gi, "hogona"],
  [/\bhogabahudu\b/gi, "hogona"],
  [/\bmaadabahudu\b/gi, "maadona"],
  [/\bmaadutteera\b/gi, "maadtira"],
  [/\bestu\b/gi, "eshtu"],
];

function applyStreetReplacements(translation) {
  let result = translation;
  for (const [pattern, replacement] of STREET_REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  return result.replace(/\s+/g, " ").trim();
}

function englishHasGoIntent(englishText) {
  const english = englishText.toLowerCase();
  return (
    /\bgo\b/.test(english) ||
    /\blet'?s\s+go\b/.test(english) ||
    /\bleave\b/.test(english) ||
    /\bmove\b/.test(english) ||
    /\bhog\b/.test(english)
  );
}

function englishHasStopIntent(englishText) {
  return /\bstop\b/i.test(englishText);
}

function englishMentionsVehicle(englishText) {
  return /\b(auto|rickshaw|cab|taxi)\b/i.test(englishText);
}

function englishMentionsAhead(englishText) {
  return /\b(ahead|little|further|front|before|up ahead)\b/i.test(englishText);
}

function applyStructuralFixes(translation, englishText) {
  if (!englishText?.trim()) return translation;

  let result = translation;

  if (englishHasStopIntent(englishText) && !englishHasGoIntent(englishText)) {
    result = result
      .replace(/\bhogi\b/gi, " ")
      .replace(/\bhogu\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  if (
    englishHasStopIntent(englishText) &&
    englishMentionsVehicle(englishText) &&
    englishMentionsAhead(englishText)
  ) {
    result = result.replace(/\bhogi\b/gi, " ").replace(/\s+/g, " ").trim();
  }

  return result;
}

function polishStreetTranslation(translation, englishText = "") {
  const tokens = translation.split(/(\s+|[.,!?;:'"()-])/g).filter((part) => part.length > 0);
  const filtered = tokens.filter((token) => {
    const key = token.replace(/[^\w']/g, "").toLowerCase();
    if (!key) return true;
    return !TEXTBOOK_WORDS_TO_STRIP.has(key);
  });

  let result = filtered.join("").replace(/\s+/g, " ").trim();
  result = result.replace(/^[,.\s-]+|[,.\s-]+$/g, "");
  result = applyStreetReplacements(result);
  result = applyStructuralFixes(result, englishText);

  if (result.length > 0) {
    result = result.charAt(0).toUpperCase() + result.slice(1);
  }

  return result;
}

function resolveSource(source, sarvamTranslation, polished, rawGeminiTranslation) {
  if (polished !== sarvamTranslation.trim()) {
    return source === "gemini" ? "gemini+rules" : "rules";
  }

  if (source === "gemini" && rawGeminiTranslation?.trim() !== sarvamTranslation.trim()) {
    return "gemini";
  }

  return source === "sarvam" ? "sarvam" : source;
}

function syncBreakdownToTranslation(breakdown, translation) {
  const translationLower = translation.toLowerCase();
  return (breakdown || []).filter((item) =>
    translationLower.includes(item.word.toLowerCase())
  );
}

const GEMINI_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    streetTranslation: { type: Type.STRING },
    words: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          word: { type: Type.STRING },
          meaning: { type: Type.STRING },
          pronunciation: { type: Type.STRING },
        },
        required: ["word", "meaning", "pronunciation"],
      },
    },
  },
  required: ["streetTranslation", "words"],
};

async function translateWithSarvam(englishText) {
  const sarvamResponse = await axios.post(
    "https://api.sarvam.ai/translate",
    {
      input: englishText,
      source_language_code: "en-IN",
      target_language_code: "kn-IN",
      model: "mayura:v1",
      mode: "modern-colloquial",
      output_script: "roman",
    },
    {
      headers: {
        "api-subscription-key": process.env.SARVAM_API_KEY,
        "Content-Type": "application/json",
      },
    }
  );

  return sarvamResponse.data.translated_text;
}

function tokenizeWords(translation) {
  const tokens = translation
    .split(/(\s+|[.,!?;:'"()-])/g)
    .filter((part) => part.length > 0);
  const seen = new Set();
  const words = [];

  for (const token of tokens) {
    const word = token.replace(/[^\w']/g, "");
    const key = word.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    words.push(word);
  }

  return words;
}

async function translateWordToEnglish(word) {
  const sarvamResponse = await axios.post(
    "https://api.sarvam.ai/translate",
    {
      input: word,
      source_language_code: "kn-IN",
      target_language_code: "en-IN",
      model: "mayura:v1",
      mode: "modern-colloquial",
      output_script: "roman",
    },
    {
      headers: {
        "api-subscription-key": process.env.SARVAM_API_KEY,
        "Content-Type": "application/json",
      },
    }
  );

  return sarvamResponse.data.translated_text
    .replace(/[.,!?;:'"]+$/g, "")
    .trim();
}

async function buildFallbackBreakdown(translation, englishText) {
  const words = tokenizeWords(translation);
  const englishWords = new Set(
    (englishText.toLowerCase().match(/[\w']+/g) || []).map((word) => word)
  );

  return Promise.all(
    words.map(async (word) => {
      if (englishWords.has(word.toLowerCase())) {
        return { word, meaning: word, pronunciation: word };
      }

      try {
        const meaning = await translateWordToEnglish(word);
        return { word, meaning, pronunciation: word };
      } catch {
        return { word, meaning: word, pronunciation: word };
      }
    })
  );
}

async function buildRefinement(englishText, sarvamTranslation) {
  const originalInput = sarvamTranslation.trim();
  let translation = originalInput;
  let breakdown = [];
  let source = "sarvam";
  let geminiTranslation = null;

  try {
    const breakdownData = await refineWithGemini(englishText, originalInput);
    const result = pickTranslation(breakdownData, originalInput);
    translation = result.translation;
    geminiTranslation = result.translation;
    breakdown = result.breakdown;
    source = "gemini";
  } catch (geminiError) {
    const geminiMessage =
      geminiError?.message ||
      geminiError?.error?.message ||
      String(geminiError);
    console.error("Gemini refinement failed:", geminiMessage);
  }

  const polished = polishStreetTranslation(translation, englishText);
  breakdown = syncBreakdownToTranslation(breakdown, polished);

  if (breakdown.length === 0) {
    breakdown = await buildFallbackBreakdown(polished, englishText);
  }

  source = resolveSource(source, originalInput, polished, geminiTranslation);

  return { translation: polished, breakdown, source };
}

async function refineWithGemini(englishText, sarvamTranslation) {
  const contents = `English: "${englishText}"\nSarvam: "${sarvamTranslation}"`;
  const config = {
    systemInstruction: GEMINI_SYSTEM_INSTRUCTION,
    responseMimeType: "application/json",
    responseSchema: GEMINI_RESPONSE_SCHEMA,
  };

  const request = (model) =>
    ai.models.generateContent({ model, contents, config }).then((response) => {
      return JSON.parse(response.text);
    });

  try {
    return await Promise.any(GEMINI_MODELS.map((model) => request(model)));
  } catch (parallelError) {
    let lastError = parallelError;

    for (const model of GEMINI_MODELS) {
      try {
        await new Promise((resolve) => setTimeout(resolve, 600));
        return await request(model);
      } catch (error) {
        lastError = error;
        console.warn(`Gemini model ${model} failed:`, error?.message || error);
      }
    }

    for (const model of GEMINI_MODELS) {
      try {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return await request(model);
      } catch (error) {
        lastError = error;
        console.warn(`Gemini retry ${model} failed:`, error?.message || error);
      }
    }

    throw lastError;
  }
}

function pickTranslation(breakdownData, sarvamTranslation) {
  const { streetTranslation, words } = breakdownData;

  return {
    translation: streetTranslation || sarvamTranslation,
    breakdown: words || [],
  };
}

const app = express();
const PORT = process.env.PORT || 5001;

app.use(cors());
app.use(express.json());

app.post("/api/translate", async (req, res) => {
  const { englishText } = req.body;

  if (!englishText || typeof englishText !== "string" || !englishText.trim()) {
    return res.status(400).json({ error: "englishText is required." });
  }

  if (!process.env.SARVAM_API_KEY) {
    return res.status(500).json({ error: "SARVAM_API_KEY is not configured." });
  }

  try {
    const rawTranslation = await translateWithSarvam(englishText.trim());
    const translation = polishStreetTranslation(rawTranslation, englishText.trim());
    const source = translation !== rawTranslation.trim() ? "rules" : "sarvam";
    return res.json({ translation, rawTranslation, source });
  } catch (error) {
    const status = error.response?.status || 500;
    const sarvamError = error.response?.data?.error;
    const message =
      (typeof sarvamError === "string" ? sarvamError : sarvamError?.message) ||
      error.response?.data?.message ||
      error.message ||
      "Translation failed.";

    if (status === 403) {
      console.error("Sarvam auth failed:", message, sarvamError?.code || "");
      return res.status(403).json({
        error:
          "Sarvam rejected the API key (403). Update SARVAM_API_KEY in server/.env from https://dashboard.sarvam.ai/ then restart the server.",
      });
    }

    return res.status(status).json({ error: message });
  }
});

app.post("/api/refine", async (req, res) => {
  const { englishText, sarvamTranslation } = req.body;

  if (
    !englishText ||
    typeof englishText !== "string" ||
    !englishText.trim() ||
    !sarvamTranslation ||
    typeof sarvamTranslation !== "string" ||
    !sarvamTranslation.trim()
  ) {
    return res
      .status(400)
      .json({ error: "englishText and sarvamTranslation are required." });
  }

  if (!process.env.GEMINI_API_KEY) {
    const polished = polishStreetTranslation(sarvamTranslation.trim(), englishText.trim());
    const breakdown = await buildFallbackBreakdown(polished, englishText.trim());
    const source = polished !== sarvamTranslation.trim() ? "rules" : "sarvam";
    return res.json({ translation: polished, breakdown, source });
  }

  try {
    const result = await buildRefinement(
      englishText.trim(),
      sarvamTranslation.trim()
    );

    return res.json(result);
  } catch (error) {
    const message = error.message || "Refinement failed.";
    console.error("Refinement failed:", message);
    const polished = polishStreetTranslation(sarvamTranslation.trim(), englishText.trim());
    const breakdown = await buildFallbackBreakdown(polished, englishText.trim());
    return res.json({ translation: polished, breakdown, source: "rules" });
  }
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/speak", async (req, res) => {
  const { text } = req.body;

  if (!text || typeof text !== "string" || !text.trim()) {
    return res.status(400).json({ error: "text is required." });
  }

  if (!process.env.SARVAM_API_KEY) {
    return res.status(500).json({ error: "SARVAM_API_KEY is not configured." });
  }

  try {
    const ttsResponse = await axios.post(
      "https://api.sarvam.ai/text-to-speech",
      {
        text: text.trim(),
        target_language_code: "kn-IN",
        model: "bulbul:v3",
        speaker: "shreya",
        pace: 0.92,
      },
      {
        headers: {
          "api-subscription-key": process.env.SARVAM_API_KEY,
          "Content-Type": "application/json",
        },
      }
    );

    const audio = ttsResponse.data.audios?.[0];

    if (!audio) {
      return res.status(500).json({ error: "No audio returned from TTS." });
    }

    return res.json({ audio });
  } catch (error) {
    const status = error.response?.status || 500;
    const message =
      error.response?.data?.error?.message ||
      error.response?.data?.message ||
      error.message ||
      "Pronunciation failed.";

    return res.status(status).json({ error: message });
  }
});

if (process.env.NODE_ENV === "production") {
  app.use(express.static(clientDist));
  app.get("*", (req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(`Survival Bangalore Kannada server running on http://localhost:${PORT}`);
});
