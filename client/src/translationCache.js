// Remembers finished translations (with word breakdown) in localStorage, so a
// phrase the user has already translated shows up instantly with no API calls.

const STORAGE_KEY = "translationCache:v1";
const MAX_ENTRIES = 200;
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

function normalize(text) {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function load() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function save(cache) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // quota exceeded or private browsing: caching is optional
  }
}

export function getCachedTranslation(englishText) {
  const entry = load()[normalize(englishText)];
  if (!entry || Date.now() - entry.savedAt > TTL_MS) return null;
  return entry.result;
}

export function setCachedTranslation(englishText, result) {
  if (!result?.translation || !result.breakdown?.length) return;

  const cache = load();
  cache[normalize(englishText)] = { result, savedAt: Date.now() };

  const keys = Object.keys(cache);
  if (keys.length > MAX_ENTRIES) {
    keys
      .sort((a, b) => cache[a].savedAt - cache[b].savedAt)
      .slice(0, keys.length - MAX_ENTRIES)
      .forEach((key) => delete cache[key]);
  }

  save(cache);
}
