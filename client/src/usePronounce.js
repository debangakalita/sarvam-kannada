import { useCallback, useRef, useState } from "react";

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

      let serverMessage = "";

      try {
        const response = await fetch("/api/speak", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: text.trim() }),
        });

        const data = await response.json();

        if (!response.ok) {
          serverMessage = data.error;
          throw new Error(data.error || "Could not play pronunciation.");
        }

        const bytes = Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: "audio/wav" });
        const url = URL.createObjectURL(blob);
        urlRef.current = url;

        const audio = new Audio(url);
        audioRef.current = audio;

        audio.onended = () => stop();
        audio.onerror = () => stop();

        await audio.play();
      } catch {
        stop();
        throw new Error(serverMessage || "Could not play pronunciation.");
      }
    },
    [speakingId, stop]
  );

  return { speak, stop, speakingId, isSpeaking: (id) => speakingId === id };
}
