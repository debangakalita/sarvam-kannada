import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
import axios from "axios";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import { cached, createCache, mapWithLimit } from "./cache.js";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.join(__dirname, "../client/dist");

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Fastest first. In a 12-sentence test, gemini-2.5-flash matched gemini-3.6-flash
// on quality but answered in ~5s instead of ~75s (3.6 "thinks" before replying),
// so 3.6 is no longer in the chain.
const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-3.5-flash-lite"];

// Each model except the last gets this long before we move on to the next one,
// so a slow or overloaded model never leaves someone waiting. gemini-2.5-flash
// averages ~6s, so 10s lets it answer almost every time.
const GEMINI_MODEL_TIMEOUT_MS = 10000;

const GEMINI_SYSTEM_INSTRUCTION = `You are a native Bangalorean translator for "Kannada Gothu", specialized in Bangalore Auto/Street & Casual Kanglish. Sarvam AI gives a first draft in Romanized Kannada — rewrite it into what locals actually say out loud. You are NOT a dictionary. You are a street-speech editor.

HIGHEST PRIORITY — KANGLISH OVER TEXTBOOK / LITERAL:
1. Prioritize Bangalore street Kanglish over textbook Kannada every time.
2. NEVER do word-for-word / literal translations when they sound robotic. Paraphrase into natural spoken intent.
3. Frequently use English action words + Kannada verb endings — this is how Bangalore speaks:
   - wish maadtini
   - wait maadi / wait maadtidini
   - try maadi / try maadtini
   - stop maadi, check maadi, call maadi, adjust maadi, help maadi
4. DROP unnecessary English filler when it does not help the spoken sentence. Keep structure loose and highly conversational.
   - BAD (literal filler): "Day-goskara", "dinakke", "ee dinada", forced calques of "for the day"
   - GOOD: drop "for the day" or fold it into a natural wish — "Nimage good luck anta wish maadtini"
5. If Sarvam's draft is literal, stiff, or half-textbook, REWRITE freely. Do not preserve awkward Sarvam wording just because it is "already Kannada".

ANTI-LITERAL EXAMPLES (follow the GOOD pattern):
English: "I will be there in 2 mins. I am in the lift coming down. Please wait."
streetTranslation: "2 mins-alli alli irtini. Lift-alli kelage bartidini. Swalpa wait maadi."
words include: {"word":"alli","meaning":"There","pronunciation":"al-li"} (the one standing alone), {"word":"irtini","meaning":"I will be","pronunciation":"ir-ti-ni"}, {"word":"kelage","meaning":"Down","pronunciation":"ke-la-ge"}, {"word":"bartidini","meaning":"I'm coming","pronunciation":"bar-ti-di-ni"}
(NOT "barpa iddeeni", "kelege", "irteeni" or "mins-nalli".)

English: "I'm going to the office, I'm doing the work"
streetTranslation: "Office-ge hogtidini, kelsa maadtidini"

English: "hello sir, you are looking very handsome today. i wish you goodluck for the day."
BAD: "...Day-goskara nimage goodluck" / any day-goskara / dinada-goskara style calque
GOOD: "Hello Saar, ivattu tumba handsome kaanstadidira. Nimage good luck anta wish maadtini."

English: "I will call you later"
BAD: "Nanu nimmannu nantara kareyaaguvenu"
GOOD: "Naanu later call maadtini"

English: "Can you wait a minute?"
BAD: "Neenu ondu nimisha kaayabahuda?"
GOOD: "One minute wait maadi?"

PERSONA & TONE:
- Strictly reject textbook/formal Kannada. Prefer autos, shops, friends speech.
- Short, spoken, friendly. Sound like a Bangalorean, not a textbook.

KINSHIP & STREET VOCAB (always map these — never skip them):
- brother / bro / dude → Anna (or Macha / Maga if casual buddy/friend context)
- sister → Akka
- sir / boss → Boss / Sir / Saar
- auto driver / anyone politely on the road → Anna
- NEVER use sahodara, sahodari, or other bookish kinship terms
- how much → Eshtu (NOT long textbook forms like eshtaguttade when a short "Eshtu?" works)
- go / come → Hogi / Banni (or Hogo / Baa for friends)
- stop here → Illi nillisi / Illi stop maadi

OTHER STREET RULES:
1. REMOVE textbook politeness and formal words: Dayavittu, Dayavitti, Nimma, kripaya, kripayisi, parishilisalu, nillisuviri, mudrisabeku, sahaya, sahodara, sahodari — these are NOT street speech.
2. KEEP natural Bangalore casual phrasing: hogona, check maadona, stop maadi, idiya, maadtini, maadtidini, bartidini, irtini, tagondu, helidru, beku, anta, kaanstadidira.
3. KEEP English nouns/verbs in English when locals do: print, cost, stop, check, wait, change, adjust, call, wish, try, good luck, handsome, hello.
4. Prefer short spoken sentences over textbook grammar.
5. Only keep Sarvam's streetTranslation EXACTLY when it is already natural Kanglish (Anna/Akka correct, English+maadi verbs, no literal filler). Otherwise rewrite.
6. streetTranslation must use only words from the final phrase in the words array.
7. FIX WORD ORDER for commands. English "stop the auto a little ahead" => "Swalpa munde auto stop maadi". NEVER add hogi/hogu unless English explicitly says go.
8. For auto/rickshaw stop requests: use swalpa munde + auto + stop maadi. Do not insert go verbs.
9. Remove hogi when English is a stop/wait request without go.
10. "and" is NEVER "mattu" (that is written/textbook Kannada). Say "matte", or just use a comma: "Nange 4 tickets, matte ondu cold drink kodi".
11. Keep "Nange" (or "Nanage") whenever the English says "give me", "for me", "I want" or "I need". Do not drop who the request is for.
12. When the English counts things ("one cold drink", "two coffee"), say the count in Kannada: ondu, eradu, mooru, naalku, aidu. Digits written as digits can stay digits. Fixed English phrases locals use as-is, like "one minute", stay English.
13. Do not leave an English word in place when a short everyday Kannada word is what people say (ondu, illi, alli, eega, ashtu, tumba, swalpa).

SPOKEN BANGALORE VERB FORMS (always use these, never the written or coastal forms):
- "I'm coming / going / doing / waiting" (present continuous) → bartidini, hogtidini, maadtidini, wait maadtidini, nodtidini.
  NEVER: barpa iddeeni (coastal), baruttiddene / hoguttiddene / maaduttiddene (written), bartiddeeni.
- "I will be / come / go / do" → irtini, bartini, hogtini, maadtini.
  NEVER: irteeni, iruttene, baruttene, hoguttene, maaduttene.
- Spell the first-person ending "-ini", not "-eeni": maadtidini, bartini, irtini.
- Directions: kelage (down), mele (up), olage (inside), horage (outside), munde (ahead), hinde (behind). Never "kelege".
- After an English word or a number, the "in" ending is "-alli", not "-nalli": lift-alli, office-alli, 2 mins-alli, Bangalore-alli.

BREAKDOWN (words array) — every word in streetTranslation must appear:
- meaning: short English gloss of what the word means IN THIS SENTENCE, not its dictionary sense. The same letters can mean different things: "alli" on its own means "There", while the ending "-alli" means "In".
- pronunciation: hyphenated syllables
Examples: Anna → meaning "Brother / Bro", pronunciation "An-na"; Akka → meaning "Sister", pronunciation "Ak-ka"; Macha → "Buddy / Dude", "Ma-cha"; Eshtu → "How much", "Esh-tu"; maadtini → "I will do / I'm doing", "Maad-ti-ni".
- Endings joined with a hyphen are their own word: "Bangalore-alli" → "alli" meaning "In", "office-ge" → "ge" meaning "To", "illi-inda" → "inda" meaning "From".

FEW-SHOT EXAMPLES:
English: "Brother, how much to MG Road?"
streetTranslation: "Anna, MG Road ge eshtu?"
words include: {"word":"Anna","meaning":"Brother / Bro","pronunciation":"An-na"}, {"word":"eshtu","meaning":"How much","pronunciation":"Esh-tu"}

English: "Sister, wait a minute"
streetTranslation: "Akka, one minute wait maadi"
words include: {"word":"Akka","meaning":"Sister","pronunciation":"Ak-ka"}

English: "Bro stop here"
streetTranslation: "Anna, illi stop maadi"
words include: {"word":"Anna","meaning":"Brother / Bro","pronunciation":"An-na"}, {"word":"illi","meaning":"Here","pronunciation":"Il-li"}

English: "Dude let's go"
streetTranslation: "Macha, hogona"
words include: {"word":"Macha","meaning":"Buddy / Dude","pronunciation":"Ma-cha"}

English: "Sir, please come"
streetTranslation: "Saar, banni"
words include: {"word":"Saar","meaning":"Sir","pronunciation":"Saar"}, {"word":"banni","meaning":"Come","pronunciation":"Ban-ni"}

English: "please give me 4 tickets and one coldrink"
streetTranslation: "Nange 4 tickets, matte ondu cold drink kodi"
(NOT "4 tickets mattu one cold drink kodi": mattu is textbook, "one" should be ondu, and "Nange" was dropped.)

English: "nowadays it doesn't rain that much in bangalore"
streetTranslation: "Ee dinagalu Bangalore-alli ashtu male baralla"
words include: {"word":"alli","meaning":"In","pronunciation":"al-li"}, {"word":"baralla","meaning":"Doesn't come","pronunciation":"Ba-ral-la"}

English: "I will be there in 2 mins. I am in the lift coming down. Please wait."
streetTranslation: "2 mins-alli alli irtini. Lift-alli kelage bartidini. Swalpa wait maadi."
words include: {"word":"alli","meaning":"There","pronunciation":"al-li"} (the one standing alone), {"word":"irtini","meaning":"I will be","pronunciation":"ir-ti-ni"}, {"word":"kelage","meaning":"Down","pronunciation":"ke-la-ge"}, {"word":"bartidini","meaning":"I'm coming","pronunciation":"bar-ti-di-ni"}
(NOT "barpa iddeeni", "kelege", "irteeni" or "mins-nalli".)

English: "I'm going to the office, I'm doing the work"
streetTranslation: "Office-ge hogtidini, kelsa maadtidini"

English: "hello sir, you are looking very handsome today. i wish you goodluck for the day."
streetTranslation: "Hello Saar, ivattu tumba handsome kaanstadidira. Nimage good luck anta wish maadtini."
(Never invent Day-goskara / day-goskara style literal filler.)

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
  [/\bsahodara(?:ru)?\b/gi, "Anna"],
  [/\bsahodari(?:yaru)?\b/gi, "Akka"],
  [/\bbhratr[uü]?\b/gi, "Anna"],
  [/\bbhaginy?\b/gi, "Akka"],
  [/\bday[-\s]?goskara\b/gi, "good luck"],
  [/\bdina(?:da)?[-\s]?goskara\b/gi, "good luck"],
  [/\bnillis(?:uviri|uve|alu)\b/gi, "stop maadi"],
  [/\bnillisi\b/gi, "stop maadi"],
  [/\billi\s+nillis\w*\b/gi, "illi stop maadi"],
  [/\bparishilis\w*\b/gi, "check maadi"],
  [/\bmudris\w*\b/gi, "print maadi"],
  [/\bsahaya\s+maad\w*\b/gi, "help maadi"],
  [/\bhoguvanu\b/gi, "hogona"],
  [/\bhogabahudu\b/gi, "hogona"],
  [/\bmaadabahudu\b/gi, "maadona"],
  [/\bmaadutteera\b/gi, "maadtira"],
  [/\beshtaguttade\b/gi, "eshtu"],
  [/\beshtu\s+aaguttade\b/gi, "eshtu"],
  [/\bestu\b/gi, "eshtu"],
  [/\bmattu\b/gi, "matte"],
  // Present continuous, "I'm coming / going / doing": Bangalore says
  // bartidini, hogtidini, maadtidini. "barpa iddeeni" is coastal, and
  // baruttiddene / hoguttiddene are written Kannada.
  [/\bbarpa\s+idd?e+ni\b/gi, "bartidini"],
  [/\bbarutt?idd?e+ni\b/gi, "bartidini"],
  [/\bbarutt?idd?ene\b/gi, "bartidini"],
  [/\bhogutt?idd?(?:e+ni|ene)\b/gi, "hogtidini"],
  [/\bmaadutt?idd?(?:e+ni|ene)\b/gi, "maadtidini"],
  [/\bnodutt?idd?(?:e+ni|ene)\b/gi, "nodtidini"],
  // Spoken spelling: maadtiddeeni / bartiddeeni → maadtidini / bartidini
  [/\b(\w+?)tidd?ee+ni\b/gi, "$1tidini"],
  // "I will …": irtini, bartini, hogtini, maadtini (not irteeni / iruttene)
  [/\b(\w+?)tee+ni\b/gi, "$1tini"],
  [/\birutt?ene\b/gi, "irtini"],
  [/\bbarutt?ene\b/gi, "bartini"],
  [/\bhogutt?ene\b/gi, "hogtini"],
  [/\bmaadutt?ene\b/gi, "maadtini"],
  [/\bkelege\b/gi, "kelage"],
  // After an English word or a number people say "-alli", not "-nalli":
  // lift-alli, office-alli, 2 mins-alli, Bangalore-alli.
  [/\b([A-Za-z0-9]+)-nalli\b/g, "$1-alli"],
];

const STREET_WORD_GLOSS = {
  anna: { meaning: "Brother / Bro", pronunciation: "An-na" },
  akka: { meaning: "Sister", pronunciation: "Ak-ka" },
  macha: { meaning: "Buddy / Dude", pronunciation: "Ma-cha" },
  maga: { meaning: "Buddy / Dude", pronunciation: "Ma-ga" },
  saar: { meaning: "Sir", pronunciation: "Saar" },
  sir: { meaning: "Sir", pronunciation: "Sir" },
  boss: { meaning: "Boss", pronunciation: "Boss" },
  eshtu: { meaning: "How much", pronunciation: "Esh-tu" },
  hogi: { meaning: "Go", pronunciation: "Ho-gi" },
  hogo: { meaning: "Go (casual)", pronunciation: "Ho-go" },
  hogona: { meaning: "Let's go", pronunciation: "Ho-go-na" },
  banni: { meaning: "Come", pronunciation: "Ban-ni" },
  baa: { meaning: "Come (casual)", pronunciation: "Baa" },
  illi: { meaning: "Here", pronunciation: "Il-li" },
  swalpa: { meaning: "A little", pronunciation: "Swal-pa" },
  munde: { meaning: "Ahead", pronunciation: "Mun-de" },
  maadi: { meaning: "Do / Please do", pronunciation: "Maa-di" },
  maadona: { meaning: "Let's do", pronunciation: "Maa-do-na" },
  beku: { meaning: "Need / Want", pronunciation: "Be-ku" },
  matte: { meaning: "And / Also", pronunciation: "Mat-te" },
  ondu: { meaning: "One", pronunciation: "On-du" },
  nange: { meaning: "To me / For me", pronunciation: "Nan-ge" },
  nanage: { meaning: "To me / For me", pronunciation: "Na-na-ge" },
  kodi: { meaning: "Give", pronunciation: "Ko-di" },
  // On its own (not joined to a word with a hyphen) "alli" means "there":
  // "2 mins-alli alli irtini" = "I'll be there in 2 mins".
  alli: { meaning: "There", pronunciation: "al-li" },
  kelage: { meaning: "Down", pronunciation: "ke-la-ge" },
  mele: { meaning: "Up / Above", pronunciation: "me-le" },
};

// Spoken verb forms a one-word Sarvam lookup glosses oddly. Used only when
// Gemini gave no meaning, because its meaning follows the sentence
// ("wait maadtidini" → "I'm waiting", not "I'm doing").
const FALLBACK_GLOSS = {
  irtini: { meaning: "I will be", pronunciation: "ir-ti-ni" },
  bartini: { meaning: "I will come", pronunciation: "bar-ti-ni" },
  bartidini: { meaning: "I'm coming", pronunciation: "bar-ti-di-ni" },
  hogtini: { meaning: "I will go", pronunciation: "hog-ti-ni" },
  hogtidini: { meaning: "I'm going", pronunciation: "hog-ti-di-ni" },
  maadtini: { meaning: "I will do", pronunciation: "maad-ti-ni" },
  maadtidini: { meaning: "I'm doing", pronunciation: "maad-ti-di-ni" },
};

// Case endings that tokenizeWords splits off hyphenated words
// ("lift-alli" → "-alli"). They are glossed as endings, separately from the
// same letters standing alone ("alli" on its own means "there", not "in").
// Looking these up on their own with Sarvam gives nonsense like "In the good".
const SUFFIX_GLOSS = {
  alli: { meaning: "In", pronunciation: "al-li" },
  nalli: { meaning: "In", pronunciation: "nal-li" },
  dalli: { meaning: "In", pronunciation: "dal-li" },
  ge: { meaning: "To", pronunciation: "ge" },
  ige: { meaning: "To", pronunciation: "i-ge" },
  kke: { meaning: "To / For", pronunciation: "kke" },
  inda: { meaning: "From", pronunciation: "in-da" },
  ninda: { meaning: "From", pronunciation: "nin-da" },
  linda: { meaning: "From", pronunciation: "lin-da" },
  annu: { meaning: "(marks the object)", pronunciation: "an-nu" },
};

// Case endings also sometimes come out as separate words ("MG Road ge").
// Only the unambiguous ones get the ending gloss there; "alli" alone is "there".
for (const [ending, gloss] of Object.entries(SUFFIX_GLOSS)) {
  if (ending !== "alli" && !STREET_WORD_GLOSS[ending]) {
    STREET_WORD_GLOSS[ending] = gloss;
  }
}

function glossFor({ word, suffix }) {
  const key = word.toLowerCase();
  return (suffix ? SUFFIX_GLOSS[key] : null) ?? STREET_WORD_GLOSS[key];
}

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

function applyKinshipFixes(translation, englishText) {
  if (!englishText?.trim()) return translation;

  const english = englishText.trim();
  const englishLower = english.toLowerCase();
  let result = translation.trim();

  const opensWithSister = /^(sister)\b[,!]?\s*/i.test(english);
  const opensWithDude = /^(dude)\b[,!]?\s*/i.test(english);
  const opensWithBrother = /^(brother|bro)\b[,!]?\s*/i.test(english);

  if (opensWithSister && !/\bakka\b/i.test(result)) {
    result = `Akka, ${result.replace(/^akka[,!]?\s*/i, "")}`;
  } else if (opensWithDude && !/\b(anna|macha|maga)\b/i.test(result)) {
    result = `Macha, ${result.replace(/^(macha|maga|anna)[,!]?\s*/i, "")}`;
  } else if (opensWithBrother && !/\b(anna|macha|maga)\b/i.test(result)) {
    result = `Anna, ${result.replace(/^(anna|macha|maga)[,!]?\s*/i, "")}`;
  }

  // Mid-sentence kinship that Sarvam often formalizes or drops
  if (/\bsister\b/.test(englishLower) && !/\bakka\b/i.test(result)) {
    result = result
      .replace(/\bsahodari(?:yaru)?\b/gi, "Akka")
      .replace(/\bsister\b/gi, "Akka");
  }
  if (
    /\b(brother|bro)\b/.test(englishLower) &&
    !/\b(anna|macha|maga)\b/i.test(result)
  ) {
    result = result
      .replace(/\bsahodara(?:ru)?\b/gi, "Anna")
      .replace(/\b(brother|bro)\b/gi, "Anna");
  }

  // Drop redundant English kinship left beside street vocatives (e.g. "Anna, Bro, …")
  result = result
    .replace(/\b(Anna|Macha|Maga)\s*,\s*(Bro|Brother|Dude)\b[,!]?\s*/gi, "$1, ")
    .replace(/\b(Akka)\s*,\s*(Sister)\b[,!]?\s*/gi, "$1, ")
    .replace(/\b(Anna|Macha|Maga)\s+(Bro|Brother|Dude)\b[,!]?\s*/gi, "$1, ")
    .replace(/\b(Akka)\s+(Sister)\b[,!]?\s*/gi, "$1, ");

  return result.replace(/\s+/g, " ").trim();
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

  result = applyKinshipFixes(result, englishText);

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

async function breakdownEntryForWord(token, englishWords, geminiByKey) {
  const { word } = token;
  const gloss = glossFor(token);
  if (gloss) {
    return {
      word,
      meaning: gloss.meaning,
      pronunciation: gloss.pronunciation,
    };
  }

  // Gemini saw the whole sentence, so its meaning follows the context.
  const fromGemini = geminiByKey.get(word.toLowerCase());
  if (fromGemini) return { ...fromGemini, word };

  const fallback = FALLBACK_GLOSS[word.toLowerCase()];
  if (fallback) return { word, ...fallback };

  if (englishWords.has(word.toLowerCase())) {
    return { word, meaning: word, pronunciation: word };
  }

  try {
    const meaning = await translateWordToEnglish(word);
    return { word, meaning, pronunciation: word };
  } catch {
    return { word, meaning: word, pronunciation: word };
  }
}

async function ensureFullBreakdown(breakdown, translation, englishText) {
  const geminiByKey = new Map();
  for (const item of breakdown || []) {
    if (!item?.word || !item.meaning) continue;
    const key = item.word.toLowerCase();
    if (!geminiByKey.has(key)) geminiByKey.set(key, item);
  }
  const englishWords = new Set(
    (englishText.toLowerCase().match(/[\w']+/g) || []).map((word) => word)
  );

  // Look up all missing words in parallel (a few at a time so Sarvam doesn't
  // rate-limit us) instead of one after another. tokenizeWords already
  // de-duplicates, and results come back in sentence order.
  return mapWithLimit(tokenizeWords(translation), WORD_LOOKUP_CONCURRENCY, (token) =>
    breakdownEntryForWord(token, englishWords, geminiByKey)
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

const WORD_LOOKUP_CONCURRENCY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const translateCache = createCache({ max: 1000, ttlMs: DAY_MS });
const refineCache = createCache({ max: 1000, ttlMs: DAY_MS });
const wordCache = createCache({ max: 5000, ttlMs: 7 * DAY_MS });
// Audio clips are base64 WAV (often 100 KB+), so keep fewer of them.
const speakCache = createCache({ max: 200, ttlMs: DAY_MS });

// Phones type curly quotes (doesn’t) where laptops type straight ones
// (doesn't); treat them as the same sentence so the cache still hits.
const normalizeKey = (text) =>
  text
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

const translateWithSarvam = cached(translateCache, normalizeKey, translateWithSarvamUncached);
const translateWordToEnglish = cached(wordCache, normalizeKey, translateWordToEnglishUncached);
const synthesizeSpeech = cached(speakCache, (text) => text.trim(), synthesizeSpeechUncached);

async function translateWithSarvamUncached(englishText) {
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

// Splits a translation into unique words, in order. A piece joined to the
// previous word with a hyphen ("lift-alli" → "lift", "-alli") is marked as an
// ending, so it is kept apart from the same letters used as a word on its own.
function tokenizeWords(translation) {
  const tokens = translation
    .split(/(\s+|[.,!?;:'"()-])/g)
    .filter((part) => part.length > 0);
  const seen = new Set();
  const words = [];

  let previous = "";
  let beforePrevious = "";
  for (const token of tokens) {
    const word = token.replace(/[^\w']/g, "");
    const suffix = previous === "-" && /\w$/.test(beforePrevious);
    beforePrevious = previous;
    previous = token;
    const key = `${suffix ? "-" : ""}${word.toLowerCase()}`;
    if (!word || seen.has(key)) continue;
    seen.add(key);
    words.push({ word, suffix });
  }

  return words;
}

async function translateWordToEnglishUncached(word) {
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
  return ensureFullBreakdown([], translation, englishText);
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
  breakdown = await ensureFullBreakdown(breakdown, polished, englishText);
  source = resolveSource(source, originalInput, polished, geminiTranslation);

  return { translation: polished, breakdown, source };
}

async function refineWithGemini(englishText, sarvamTranslation) {
  const contents = `Rewrite into natural Bangalore Kanglish (NOT literal word-for-word Kannada). Prefer English action words + Kannada verbs (wish maadtini, wait maadi, try maadi, call maadtini). Drop filler like "for the day" instead of inventing Day-goskara. Kinship: Anna/Akka/Macha — never sahodara/sahodari. Never keep both Anna and Bro together. Spoken verb forms: bartidini, hogtidini, maadtidini, irtini (never barpa iddeeni, irteeni, -ttiddene). Word meanings must follow this sentence's sense.

English: "${englishText}"
Sarvam draft (fix if stiff/literal): "${sarvamTranslation}"`;
  const config = {
    systemInstruction: GEMINI_SYSTEM_INSTRUCTION,
    responseMimeType: "application/json",
    responseSchema: GEMINI_RESPONSE_SCHEMA,
  };

  const request = (model, timeoutMs) =>
    ai.models
      .generateContent({
        model,
        contents,
        config: timeoutMs
          ? { ...config, abortSignal: AbortSignal.timeout(timeoutMs) }
          : config,
      })
      .then((response) => {
        return JSON.parse(response.text);
      });

  // Sequential only — parallel Promise.any burns free-tier quota on every model at once.
  let lastError = null;
  for (const [index, model] of GEMINI_MODELS.entries()) {
    const isLastModel = index === GEMINI_MODELS.length - 1;
    try {
      return await request(model, isLastModel ? null : GEMINI_MODEL_TIMEOUT_MS);
    } catch (error) {
      lastError = error;
      const message = error?.message || String(error);
      const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
      console.warn(
        `Gemini model ${model} ${timedOut ? `timed out after ${GEMINI_MODEL_TIMEOUT_MS / 1000}s` : "failed:"}`,
        timedOut ? "" : message
      );
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(message)) {
        await new Promise((resolve) => setTimeout(resolve, 2500));
      }
    }
  }

  throw lastError;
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

// --- Abuse protection -------------------------------------------------------
// Every request to /api/translate, /api/refine and /api/speak spends Sarvam or
// Gemini credits, so cap input size and requests per visitor before launch.

const MAX_INPUT_CHARS = 300; // English phrase typed by the user
const MAX_KANNADA_CHARS = 600; // Romanized Kannada can run longer than the English

const isProduction = process.env.NODE_ENV === "production";

// Render (and most hosts) sit behind one proxy hop; this makes req.ip the real
// visitor IP instead of the load balancer, so rate limits are per person.
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 1));

// In production the React app is served from this same server, so browsers make
// same-origin requests and need no CORS at all. Only origins listed in
// ALLOWED_ORIGINS (comma separated, e.g. https://kannadagothu.com) may call the
// API cross-origin. In development every origin is allowed for convenience.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || !isProduction || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
  })
);

app.use(express.json({ limit: "10kb" }));

function limiter({ windowMs, limit, message }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: message },
  });
}

const BURST_MESSAGE =
  "Whoa, slow down Anna! You're going a bit fast. Please wait a minute and try again.";
const DAILY_MESSAGE =
  "You've hit today's free limit. Come back tomorrow for more Kannada!";

// Separate per-route buckets: one translation triggers one /translate, up to
// three /refine retries, and a handful of /speak taps for words.
const translateLimits = [
  limiter({ windowMs: 60_000, limit: 15, message: BURST_MESSAGE }),
  limiter({ windowMs: 24 * 60 * 60_000, limit: 200, message: DAILY_MESSAGE }),
];
const refineLimits = [
  limiter({ windowMs: 60_000, limit: 45, message: BURST_MESSAGE }),
  limiter({ windowMs: 24 * 60 * 60_000, limit: 600, message: DAILY_MESSAGE }),
];
const speakLimits = [
  limiter({ windowMs: 60_000, limit: 30, message: BURST_MESSAGE }),
  limiter({ windowMs: 24 * 60 * 60_000, limit: 400, message: DAILY_MESSAGE }),
];

function tooLong(res, maxChars) {
  return res.status(413).json({
    error: `That's a bit long. Please keep it under ${maxChars} characters.`,
  });
}

// Shown to visitors when Sarvam rejects our key or we're out of credits.
// The real reason goes to the server log only.
const SERVICE_UNAVAILABLE_MESSAGE =
  "Translation is taking a short break right now. Please try again in a little while.";

app.post("/api/translate", translateLimits, async (req, res) => {
  const { englishText } = req.body;

  if (!englishText || typeof englishText !== "string" || !englishText.trim()) {
    return res.status(400).json({ error: "englishText is required." });
  }

  if (englishText.trim().length > MAX_INPUT_CHARS) {
    return tooLong(res, MAX_INPUT_CHARS);
  }

  if (!process.env.SARVAM_API_KEY) {
    console.error("SARVAM_API_KEY is not configured.");
    return res.status(503).json({ error: SERVICE_UNAVAILABLE_MESSAGE });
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
      console.error(
        "Sarvam rejected the API key (403). Update SARVAM_API_KEY from https://dashboard.sarvam.ai/ and restart."
      );
      return res.status(503).json({ error: SERVICE_UNAVAILABLE_MESSAGE });
    }

    if (status === 429) {
      console.error("Sarvam rate limit / quota hit:", message);
      return res.status(503).json({ error: SERVICE_UNAVAILABLE_MESSAGE });
    }

    console.error("Sarvam translate failed:", status, message);
    return res
      .status(status >= 500 ? 502 : status)
      .json({ error: "Couldn't translate that right now. Please try again." });
  }
});

app.post("/api/refine", refineLimits, async (req, res) => {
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

  if (
    englishText.trim().length > MAX_INPUT_CHARS ||
    sarvamTranslation.trim().length > MAX_KANNADA_CHARS
  ) {
    return tooLong(res, MAX_INPUT_CHARS);
  }

  if (!process.env.GEMINI_API_KEY) {
    const polished = polishStreetTranslation(sarvamTranslation.trim(), englishText.trim());
    const breakdown = await buildFallbackBreakdown(polished, englishText.trim());
    const source = polished !== sarvamTranslation.trim() ? "rules" : "sarvam";
    return res.json({ translation: polished, breakdown, source });
  }

  const refineKey = `${normalizeKey(englishText)}\u0000${sarvamTranslation.trim()}`;
  const cachedRefinement = refineCache.get(refineKey);
  if (cachedRefinement) {
    return res.json(cachedRefinement);
  }

  try {
    const result = await buildRefinement(
      englishText.trim(),
      sarvamTranslation.trim()
    );

    // Only cache real Gemini output. If Gemini failed and we fell back to rules,
    // let the next request try Gemini again.
    if (result.source?.startsWith("gemini")) {
      refineCache.set(refineKey, result);
    }

    return res.json(result);
  } catch (error) {
    const message = error.message || "Refinement failed.";
    console.error("Refinement failed:", message);
    const polished = polishStreetTranslation(sarvamTranslation.trim(), englishText.trim());
    const breakdown = await buildFallbackBreakdown(polished, englishText.trim());
    return res.json({ translation: polished, breakdown, source: "rules" });
  }
});

async function synthesizeSpeechUncached(text) {
  const ttsResponse = await axios.post(
    "https://api.sarvam.ai/text-to-speech",
    {
      text,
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
    throw new Error("No audio returned from TTS.");
  }
  return audio;
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/speak", speakLimits, async (req, res) => {
  const { text } = req.body;

  if (!text || typeof text !== "string" || !text.trim()) {
    return res.status(400).json({ error: "text is required." });
  }

  if (text.trim().length > MAX_KANNADA_CHARS) {
    return tooLong(res, MAX_KANNADA_CHARS);
  }

  if (!process.env.SARVAM_API_KEY) {
    console.error("SARVAM_API_KEY is not configured.");
    return res.status(503).json({ error: SERVICE_UNAVAILABLE_MESSAGE });
  }

  try {
    const audio = await synthesizeSpeech(text.trim());
    return res.json({ audio });
  } catch (error) {
    const status = error.response?.status || 500;
    const message =
      error.response?.data?.error?.message ||
      error.response?.data?.message ||
      error.message ||
      "Pronunciation failed.";

    console.error("Sarvam TTS failed:", status, message);
    if (status === 401 || status === 403 || status === 429) {
      return res.status(503).json({ error: SERVICE_UNAVAILABLE_MESSAGE });
    }
    return res
      .status(status >= 500 ? 502 : status)
      .json({ error: "Couldn't play that pronunciation. Please try again." });
  }
});

if (process.env.NODE_ENV === "production") {
  // Vite puts content-hashed files in /assets, so browsers can keep them for a
  // year. index.html must stay fresh so new deploys are picked up.
  app.use(
    "/assets",
    express.static(path.join(clientDist, "assets"), {
      immutable: true,
      maxAge: "1y",
    })
  );
  app.use(express.static(clientDist, { maxAge: 0 }));
  app.get("*", (req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(`Survival Bangalore Kannada server running on http://localhost:${PORT}`);
});
