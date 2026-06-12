import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import axios from "axios";

dotenv.config();

const app = express();
const PORT = 5001;

const ROAD_SURVIVAL_DICTIONARY = {
  saar: "sir",
  boss: "boss",
  swalpa: "little/slightly",
  munde: "ahead/forward",
  stop: "stop",
  maadi: "do/please do",
  eradu: "two",
  nimsha: "minutes",
  nimshadalli: "in minutes",
  wait: "wait",
  left: "left",
  right: "right",
  thili: "turn/take",
  payment: "payment",
  aaythu: "done/finished",
  scan: "scan",
  file: "file",
  send: "send",
  bartini: "coming/will come",
  barta: "coming",
  idini: "I am",
  ond: "one",
  mooru: "three",
  kade: "side/direction",
  inda: "from",
  hogi: "go",
  hogona: "let's go",
  dosa: "dosa",
  kodi: "give/please give",
  dayavittu: "please",
  nanage: "to me/for me",
  tumba: "very/a lot",
  hasivaagtide: "feeling hungry",
  bro: "bro/buddy",
  idaadmele: "after this",
  tinnoke: "to eat",
  aagutta: "can/is possible",
  alli: "there",
  illi: "here",
  yenu: "what",
  hege: "how",
  yaake: "why",
  illa: "no",
  houdu: "yes",
  sari: "okay/fine",
  banni: "come (please)",
  neenu: "you",
  nanna: "my/mine",
  namma: "our/ours",
  jaldi: "quickly/fast",
  bidi: "leave it/let it be",
  beda: "don't want",
  beku: "need/want",
  helu: "tell/say",
  kelu: "ask/listen",
  nodu: "look/see",
  madam: "madam",
  anna: "bro (address)",
  akka: "sis (address)",
};

function buildWordBreakdown(translatedText) {
  const words = translatedText
    .replace(/[^\w\s']/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());

  return words
    .filter((word) => ROAD_SURVIVAL_DICTIONARY[word])
    .map((word) => ({
      word,
      meaning: ROAD_SURVIVAL_DICTIONARY[word],
    }));
}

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
    const sarvamResponse = await axios.post(
      "https://api.sarvam.ai/translate",
      {
        input: englishText.trim(),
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

    const translation = sarvamResponse.data.translated_text;
    const breakdown = buildWordBreakdown(translation);

    return res.json({ translation, breakdown });
  } catch (error) {
    const status = error.response?.status || 500;
    const message =
      error.response?.data?.error?.message ||
      error.response?.data?.message ||
      error.message ||
      "Translation failed.";

    return res.status(status).json({ error: message });
  }
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.listen(PORT, () => {
  console.log(`Survival Bangalore Kannada server running on http://localhost:${PORT}`);
});
