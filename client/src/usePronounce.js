import { useCallback, useRef, useState } from "react";

// Audio is cached two ways:
// 1. In memory for this tab, so replaying a word is instant.
// 2. In the browser's Cache Storage, so it survives reloads and return visits.
const MEMORY_LIMIT = 50;
const AUDIO_CACHE_NAME = "pronounce-audio-v1";
const memoryCache = new Map();

function audioCacheUrl(text) {
  return `/__audio-cache__/${encodeURIComponent(text)}`;
}

function rememberInMemory(text, blob) {
  memoryCache.delete(text);
  memoryCache.set(text, blob);
  if (memoryCache.size > MEMORY_LIMIT) {
    memoryCache.delete(memoryCache.keys().next().value);
  }
}

async function readPersistentCache(text) {
  if (typeof caches === "undefined") return null;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const response = await cache.match(audioCacheUrl(text));
    return response ? await response.blob() : null;
  } catch {
    return null;
  }
}

async function writePersistentCache(text, blob) {
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    await cache.put(
      audioCacheUrl(text),
      new Response(blob, { headers: { "Content-Type": "audio/wav" } })
    );
  } catch {
    // storage full or unavailable: caching is optional
  }
}

async function fetchAudioBlob(text) {
  const memoryHit = memoryCache.get(text);
  if (memoryHit) {
    rememberInMemory(text, memoryHit);
    return memoryHit;
  }

  const storedHit = await readPersistentCache(text);
  if (storedHit) {
    rememberInMemory(text, storedHit);
    return storedHit;
  }

  const response = await fetch("/api/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });

  const data = await response.json();

  if (!response.ok) {
    const error = new Error(data.error || "Could not play pronunciation.");
    error.serverMessage = data.error;
    throw error;
  }

  const bytes = Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: "audio/wav" });
  rememberInMemory(text, blob);
  writePersistentCache(text, blob);
  return blob;
}

export function usePronounce() {
  const [speakingId, setSpeakingId] = useState(null);
  const audioRef = useRef(null);
  const urlRef = useRef(null);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setSpeakingId(null);
  }, []);

  const speak = useCallback(
    async (text, id = "default") => {
      if (!text?.trim()) return;

      if (speakingId === id) {
        stop();
        return;
      }

      stop();
      setSpeakingId(id);

      try {
        const blob = await fetchAudioBlob(text.trim());
        const url = URL.createObjectURL(blob);
        urlRef.current = url;

        const audio = new Audio(url);
        audioRef.current = audio;

        audio.onended = () => stop();
        audio.onerror = () => stop();

        await audio.play();
      } catch (err) {
        stop();
        throw new Error(err?.serverMessage || "Could not play pronunciation.", {
          cause: err,
        });
      }
    },
    [speakingId, stop]
  );

  return { speak, stop, speakingId, isSpeaking: (id) => speakingId === id };
}
