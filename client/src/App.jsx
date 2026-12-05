import { useEffect, useRef, useState } from "react";
import HistoryScreen from "./HistoryScreen";
import QuizScreen from "./QuizScreen";
import StudyListScreen from "./StudyListScreen";
import TranslationScreen from "./TranslationScreen";
import { useFavorites } from "./useFavorites";
import { useHistory } from "./useHistory";
import { usePronounce } from "./usePronounce";
import {
  getCachedTranslation,
  setCachedTranslation,
} from "./translationCache";

export default function App() {
  const [page, setPage] = useState("home");
  const [englishText, setEnglishText] = useState("");
  const [loading, setLoading] = useState(false);
  const [breakdownLoading, setBreakdownLoading] = useState(false);
  const [breakdownError, setBreakdownError] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const translateRequestId = useRef(0);
  const lastHistoryIdRef = useRef(null);
  const { favorites, isFavorited, toggleFavorite, removeFavorite } =
    useFavorites();
  const { history, addHistory, updateHistory, removeHistory } = useHistory();
  const { speak, speakingId } = usePronounce();

  // Wake the server as soon as the page opens, so it is warm by the time the
  // user finishes typing (matters most if the API is hosted separately).
  useEffect(() => {
    fetch("/api/health").catch(() => {});
  }, []);

  async function handleSpeak(text, speakId) {
    try {
      await speak(text, speakId);
    } catch (err) {
      setError(err.message || "Could not play pronunciation.");
    }
  }

  const favorited =
    result && isFavorited(englishText, result.translation);

  async function loadBreakdown(trimmedEnglish, rawTranslation, requestId) {
    const maxAttempts = 3;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }

      if (requestId !== translateRequestId.current) return;

      try {
        const refineResponse = await fetch("/api/refine", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            englishText: trimmedEnglish,
            sarvamTranslation: rawTranslation,
          }),
        });

        const refineData = await refineResponse.json();

        if (requestId !== translateRequestId.current) return;

        if (refineResponse.ok) {
          const hasBreakdown = refineData.breakdown?.length > 0;
          const translationChanged =
            refineData.translation?.trim() !== rawTranslation.trim();

          if (hasBreakdown || translationChanged || refineData.source) {
            const nextResult = {
              translation: refineData.translation || rawTranslation,
              breakdown: refineData.breakdown || [],
              source: refineData.source,
            };
            setResult(nextResult);
            setBreakdownError(false);
            // Rules-only results mean Gemini was busy; don't keep those so a
            // later attempt can get the better Gemini version.
            if (refineData.source?.startsWith("gemini")) {
              setCachedTranslation(trimmedEnglish, nextResult);
            }
            updateHistory(lastHistoryIdRef.current, {
              translation: nextResult.translation,
              breakdown: nextResult.breakdown,
            });
            return;
          }
        }
      } catch {
        // Retry once if the breakdown service is temporarily busy.
      }
    }

    if (requestId === translateRequestId.current) {
      setBreakdownError(true);
    }
  }

  async function handleTranslate(event) {
    event.preventDefault();

    if (!englishText.trim()) {
      setError("Please enter an English phrase to translate.");
      return;
    }

    setLoading(true);
    setBreakdownLoading(false);
    setBreakdownError(false);
    setError("");
    setResult(null);
    setCopied(false);

    const requestId = ++translateRequestId.current;
    const trimmedEnglish = englishText.trim();

    const cachedResult = getCachedTranslation(trimmedEnglish);
    if (cachedResult) {
      setResult(cachedResult);
      const historyEntry = addHistory({
        englishText: trimmedEnglish,
        translation: cachedResult.translation,
        breakdown: cachedResult.breakdown,
      });
      lastHistoryIdRef.current = historyEntry.id;
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ englishText: trimmedEnglish }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Translation failed.");
      }

      if (requestId !== translateRequestId.current) return;

      const initialResult = {
        translation: data.translation,
        breakdown: [],
        source: data.source || "sarvam",
      };
      setResult(initialResult);
      const historyEntry = addHistory({
        englishText: trimmedEnglish,
        translation: initialResult.translation,
        breakdown: [],
      });
      lastHistoryIdRef.current = historyEntry.id;
      setLoading(false);
      setBreakdownLoading(true);

      try {
        await loadBreakdown(
          trimmedEnglish,
          data.rawTranslation || data.translation,
          requestId
        );
      } finally {
        if (requestId === translateRequestId.current) {
          setBreakdownLoading(false);
        }
      }
    } catch (err) {
      if (requestId === translateRequestId.current) {
        setError(err.message || "Something went wrong. Please try again.");
        setLoading(false);
        setBreakdownLoading(false);
        setBreakdownError(false);
      }
    }
  }

  async function handleCopy() {
    if (!result?.translation) return;

    try {
      await navigator.clipboard.writeText(result.translation);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy to clipboard.");
    }
  }

  function handleToggleFavorite() {
    if (!result) return;
    toggleFavorite({
      englishText,
      translation: result.translation,
      breakdown: result.breakdown,
    });
  }

  return (
    <>
      {page === "home" ? (
        <TranslationScreen
          englishText={englishText}
          setEnglishText={setEnglishText}
          loading={loading}
          breakdownLoading={breakdownLoading}
          breakdownError={breakdownError}
          error={error}
          result={result}
          copied={copied}
          favorited={favorited}
          favoritesCount={favorites.length}
          historyCount={history.length}
          speakingId={speakingId}
          onTranslate={handleTranslate}
          onSpeak={handleSpeak}
          onCopy={handleCopy}
          onToggleFavorite={handleToggleFavorite}
          onOpenSaved={() => setPage("saved")}
          onOpenHistory={() => setPage("history")}
        />
      ) : page === "saved" ? (
        <StudyListScreen
          favorites={favorites}
          onBack={() => setPage("home")}
          onOpenHistory={() => setPage("history")}
          onStartQuiz={() => setPage("quiz")}
          onRemove={removeFavorite}
          onSpeak={handleSpeak}
          speakingId={speakingId}
        />
      ) : page === "history" ? (
        <HistoryScreen
          history={history}
          onBack={() => setPage("home")}
          onOpenSaved={() => setPage("saved")}
          onStartQuiz={() => setPage("history-quiz")}
          onRemove={removeHistory}
          onSpeak={handleSpeak}
          speakingId={speakingId}
        />
      ) : page === "history-quiz" ? (
        <QuizScreen
          favorites={history}
          onBack={() => setPage("history")}
          backLabel="Back to history"
          resultsSubtitle="from your translation history"
        />
      ) : (
        <QuizScreen
          favorites={favorites}
          onBack={() => setPage("saved")}
          backLabel="Back to saved"
          resultsSubtitle="from your saved Kannada words"
        />
      )}
    </>
  );
}
