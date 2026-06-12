import { useState } from "react";

function CopyIcon({ copied }) {
  if (copied) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5 text-emerald-500"
        aria-hidden="true"
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden="true"
    >
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function tokenizeTranslation(text) {
  return text.split(/(\s+|[.,!?;:'"()-])/g).filter((part) => part.length > 0);
}

function getWordKey(token) {
  return token.replace(/[^\w']/g, "").toLowerCase();
}

function InteractiveTranslation({ translation, breakdown }) {
  const meaningMap = Object.fromEntries(
    (breakdown || []).map(({ word, meaning }) => [word.toLowerCase(), meaning])
  );
  const tokens = tokenizeTranslation(translation);

  return (
    <p className="rounded-xl bg-gradient-to-r from-emerald-50 to-teal-50 px-5 py-6 text-2xl font-semibold leading-relaxed tracking-wide text-slate-900 sm:text-3xl">
      {tokens.map((token, index) => {
        const wordKey = getWordKey(token);
        const meaning = meaningMap[wordKey];

        if (!wordKey || !meaning) {
          return <span key={`${index}-${token}`}>{token}</span>;
        }

        return (
          <span
            key={`${index}-${token}`}
            className="group relative inline cursor-help rounded-sm border-b-2 border-dashed border-amber-400/70 transition hover:border-amber-500 hover:bg-amber-100/60"
            tabIndex={0}
            aria-label={`${token}: ${meaning}`}
          >
            {token}
            <span
              role="tooltip"
              className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-normal normal-case tracking-normal text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
            >
              {meaning}
              <span className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
            </span>
          </span>
        );
      })}
    </p>
  );
}

function Spinner() {
  return (
    <svg
      className="h-5 w-5 animate-spin text-amber-600"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  );
}

export default function App() {
  const [englishText, setEnglishText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);

  async function handleTranslate(event) {
    event.preventDefault();

    if (!englishText.trim()) {
      setError("Please enter an English phrase to translate.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);
    setCopied(false);

    try {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ englishText: englishText.trim() }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Translation failed.");
      }

      setResult(data);
    } catch (err) {
      setError(err.message || "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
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

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <header className="mb-10 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-white/80 px-4 py-1.5 text-sm font-medium text-amber-800 shadow-sm backdrop-blur">
            <span aria-hidden="true">🛺</span>
            Jayanagar Road Survival Mode
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Survival Bangalore Kannada Translator
          </h1>
          <p className="mt-3 text-base text-slate-600 sm:text-lg">
            Turn everyday English into colloquial Kanglish — the kind you actually
            need on Bangalore roads.
          </p>
        </header>

        <form
          onSubmit={handleTranslate}
          className="rounded-2xl border border-white/60 bg-white/90 p-6 shadow-xl shadow-amber-100/50 backdrop-blur sm:p-8"
        >
          <label
            htmlFor="english-input"
            className="mb-2 block text-left text-sm font-semibold text-slate-700"
          >
            English phrase
          </label>
          <textarea
            id="english-input"
            value={englishText}
            onChange={(event) => setEnglishText(event.target.value)}
            placeholder='e.g. "Sir, please stop a little ahead."'
            rows={4}
            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-amber-400 focus:bg-white focus:ring-2 focus:ring-amber-200"
          />

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-h-6 items-center gap-2 text-sm text-slate-500">
              {loading && (
                <>
                  <Spinner />
                  <span>Translating with Sarvam AI…</span>
                </>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-3 text-sm font-semibold text-white shadow-md shadow-amber-200 transition hover:from-amber-600 hover:to-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Translating…" : "Translate"}
            </button>
          </div>

          {error && (
            <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-left text-sm text-red-700">
              {error}
            </p>
          )}
        </form>

        {result && (
          <section className="mt-8 rounded-2xl border border-emerald-100 bg-white p-6 shadow-xl shadow-emerald-100/40 sm:p-8">
            <div className="mb-4 flex items-start justify-between gap-4">
              <h2 className="text-lg font-bold text-slate-900">
                Bangalore Road Version
              </h2>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800"
                aria-label="Copy translation to clipboard"
              >
                <CopyIcon copied={copied} />
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>

            {result.breakdown?.length > 0 && (
              <p className="mb-3 text-left text-xs text-slate-500">
                Hover highlighted words to see their meaning
              </p>
            )}

            <InteractiveTranslation
              translation={result.translation}
              breakdown={result.breakdown}
            />

            {result.breakdown?.length > 0 && (
              <div className="mt-8">
                <h3 className="mb-4 text-left text-sm font-bold uppercase tracking-wider text-slate-500">
                  Word Meanings
                </h3>
                <div className="flex flex-wrap gap-2">
                  {result.breakdown.map((item) => (
                    <span
                      key={`${item.word}-${item.meaning}`}
                      className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-sm shadow-sm"
                    >
                      <span className="font-semibold text-amber-900">
                        {item.word}
                      </span>
                      <span className="text-slate-400" aria-hidden="true">
                        →
                      </span>
                      <span className="text-slate-700">{item.meaning}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        <footer className="mt-10 text-center text-xs text-slate-400">
          Powered by Sarvam AI · mayura:v1 · modern-colloquial · roman script
        </footer>
      </div>
    </div>
  );
}
