import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  CaretDown,
  ClockCounterClockwise,
  Heart,
  Lightning,
  SpeakerHigh,
} from "@phosphor-icons/react";
import { canStartQuiz, getQuizWordCount, MIN_WORDS } from "./quiz";

const spring = { type: "spring", stiffness: 120, damping: 14 };

const listContainer = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      ...spring,
      staggerChildren: 0.1,
      delayChildren: 0.12,
    },
  },
};

const listItem = {
  hidden: { opacity: 0, y: 28, scale: 0.94 },
  show: { opacity: 1, y: 0, scale: 1, transition: spring },
};

const pillOffsets = [-1.4, 1.1, -0.7, 1.6, -1.0, 0.5];

function TileButton({
  children,
  className = "",
  tone = "orange",
  disabled = false,
  type = "button",
  onClick,
  ariaLabel,
}) {
  const tones = {
    orange:
      "border-orange-700 bg-orange-500 text-white hover:bg-orange-400 disabled:border-orange-300 disabled:bg-orange-200",
    white:
      "border-stone-800 bg-white text-stone-900 hover:bg-orange-50 disabled:border-stone-300 disabled:bg-stone-100",
    mint: "border-emerald-800 bg-emerald-100 text-emerald-950 hover:bg-emerald-50",
    rose: "border-rose-700 bg-rose-100 text-rose-700 hover:bg-rose-50",
    ink: "border-stone-900 bg-stone-900 text-white hover:bg-stone-800 disabled:border-stone-400 disabled:bg-stone-300",
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-b-4 px-5 py-3 font-extrabold transition-[transform,border-width,margin] duration-100 ease-out active:translate-y-1 active:border-b-2 disabled:cursor-not-allowed disabled:opacity-70 disabled:active:translate-y-0 disabled:active:border-b-4 ${tones[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

function SavedCard({
  favorite,
  index,
  expanded,
  onToggleExpand,
  onRemove,
  onSpeak,
  speakingId,
}) {
  const phraseSpeakId = `${favorite.id}-phrase`;
  const isSpeakingPhrase = speakingId === phraseSpeakId;
  const hasBreakdown = favorite.breakdown?.length > 0;
  const tilt = index % 2 === 0 ? -0.6 : 0.6;

  return (
    <motion.article
      variants={listItem}
      layout
      style={{ rotate: tilt }}
      whileHover={{ rotate: 0, scale: 1.01 }}
      transition={spring}
      className="rounded-[1.75rem] border-2 border-b-8 border-stone-900 bg-white p-5 sm:p-6"
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 text-left">
          <p className="text-sm font-bold text-stone-500">
            {favorite.englishText}
          </p>
          <p className="mt-1 text-xs font-extrabold uppercase tracking-wide text-orange-600">
            Collectible #{index + 1}
            {favorite.savedAt && (
              <span className="ml-2 font-bold normal-case tracking-normal text-stone-400">
                · saved{" "}
                {new Date(favorite.savedAt).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                })}
              </span>
            )}
          </p>
        </div>

        <TileButton
          tone="rose"
          onClick={() => onRemove(favorite.id)}
          className="!rounded-xl !px-3 !py-2 self-start"
          ariaLabel="Remove from saved"
        >
          <Heart weight="fill" className="h-5 w-5" />
        </TileButton>
      </div>

      <p className="rounded-2xl border-2 border-stone-900 bg-emerald-50 px-4 py-5 text-left text-xl font-black leading-relaxed text-stone-900 sm:text-2xl">
        {favorite.translation}
      </p>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <TileButton
          tone="mint"
          onClick={() => onSpeak(favorite.translation, phraseSpeakId)}
          className="w-full sm:w-auto !rounded-xl"
          ariaLabel={
            isSpeakingPhrase ? "Stop pronunciation" : "Play audio pronunciation"
          }
        >
          <SpeakerHigh
            weight="fill"
            className={`h-5 w-5 ${isSpeakingPhrase ? "animate-pulse" : ""}`}
          />
          {isSpeakingPhrase ? "Playing…" : "Play Audio"}
        </TileButton>

        {hasBreakdown && (
          <TileButton
            tone="white"
            onClick={() => onToggleExpand(favorite.id)}
            className="w-full sm:w-auto !rounded-xl text-sm"
            ariaLabel={expanded ? "Hide word pills" : "Show word pills"}
          >
            Word pills
            <motion.span
              animate={{ rotate: expanded ? 180 : 0 }}
              transition={spring}
              className="inline-flex"
            >
              <CaretDown weight="bold" className="h-4 w-4" />
            </motion.span>
          </TileButton>
        )}
      </div>

      <AnimatePresence initial={false}>
        {expanded && hasBreakdown && (
          <motion.div
            key="pills"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={spring}
            className="overflow-hidden"
          >
            <motion.div
              initial="hidden"
              animate="show"
              variants={{
                hidden: {},
                show: { transition: { staggerChildren: 0.08 } },
              }}
              className="mt-5 flex flex-wrap gap-3 border-t-2 border-dashed border-stone-300 pt-5"
            >
              {favorite.breakdown.map((item, pillIndex) => {
                const wordSpeakId = `${favorite.id}-word-${pillIndex}`;
                const isSpeaking = speakingId === wordSpeakId;
                const pillTilt = pillOffsets[pillIndex % pillOffsets.length];

                return (
                  <motion.button
                    key={`${item.word}-${item.meaning}-${pillIndex}`}
                    type="button"
                    variants={listItem}
                    style={{ rotate: pillTilt }}
                    whileHover={{ rotate: 0, scale: 1.04 }}
                    whileTap={{ scale: 0.96, y: 2 }}
                    transition={spring}
                    onClick={() => onSpeak(item.word, wordSpeakId)}
                    className="inline-flex max-w-full flex-col items-start gap-1 rounded-2xl border-2 border-b-4 border-stone-900 bg-amber-50 px-3.5 py-3 text-left active:translate-y-1 active:border-b-2"
                    aria-label={`Play ${item.word}: ${item.meaning}`}
                  >
                    <span className="flex items-center gap-2">
                      <SpeakerHigh
                        weight="fill"
                        className={`h-4 w-4 text-orange-600 ${isSpeaking ? "animate-pulse" : ""}`}
                      />
                      <span className="text-base font-black text-stone-900">
                        {item.word}
                      </span>
                    </span>
                    <span className="text-sm font-bold text-stone-600">
                      {item.meaning}
                    </span>
                    {item.pronunciation && (
                      <span className="text-xs font-extrabold tracking-wide text-orange-700">
                        {item.pronunciation}
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}

export default function StudyListScreen({
  favorites,
  onBack,
  onOpenHistory,
  onStartQuiz,
  onRemove,
  onSpeak,
  speakingId,
}) {
  const [expandedIds, setExpandedIds] = useState(() => new Set());

  const sortedFavorites = [...favorites].sort(
    (a, b) => new Date(b.savedAt) - new Date(a.savedAt)
  );
  const quizCounts = getQuizWordCount(favorites);
  const quizReady = canStartQuiz(favorites);

  function toggleExpand(id) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-orange-50 px-4 py-8 sm:px-6 lg:px-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 top-20 h-36 w-36 -rotate-12 rounded-[2rem] border-4 border-amber-200/80 bg-amber-100/50"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-10 bottom-32 h-24 w-24 rotate-6 rounded-full border-4 border-orange-200/70 bg-orange-100/60"
      />

      <TileButton
        tone="white"
        onClick={onBack}
        className="fixed top-4 left-4 z-20 !h-12 !w-12 !rounded-2xl !px-0"
        ariaLabel="Back to translator"
      >
        <ArrowLeft weight="bold" className="h-6 w-6" />
      </TileButton>

      {onOpenHistory && (
        <TileButton
          tone="white"
          onClick={onOpenHistory}
          className="fixed top-4 right-4 z-20 !h-12 !w-12 !rounded-2xl !px-0"
          ariaLabel="View translation history"
        >
          <ClockCounterClockwise weight="bold" className="h-6 w-6" />
        </TileButton>
      )}

      <div className="relative mx-auto max-w-2xl">
        <motion.header
          initial={{ opacity: 0, y: -18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring}
          className="mb-8 text-center"
        >
          <motion.p
            initial={{ opacity: 0, rotate: 2, scale: 0.9 }}
            animate={{ opacity: 1, rotate: 1.5, scale: 1 }}
            transition={{ ...spring, delay: 0.06 }}
            className="mb-4 inline-flex rotate-[1.5deg] items-center gap-2 rounded-2xl border-2 border-b-4 border-stone-800 bg-white px-4 py-2 text-sm font-extrabold text-stone-800"
          >
            Your learning stash
          </motion.p>
          <h1 className="text-4xl font-black tracking-tight text-stone-900 sm:text-5xl">
            Saved for learning
          </h1>
          <p className="mx-auto mt-3 max-w-md text-base font-semibold text-stone-600 sm:text-lg">
            Review your collectibles, hear them again, then test yourself in a
            quick quiz.
          </p>
        </motion.header>

        {sortedFavorites.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 24, rotate: -1 }}
            animate={{ opacity: 1, y: 0, rotate: -0.8 }}
            transition={{ ...spring, delay: 0.1 }}
            className="mb-8 rotate-[-0.8deg] rounded-[1.75rem] border-2 border-b-8 border-stone-900 bg-orange-500 p-5 text-white sm:p-6"
          >
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-left">
                <div className="mb-2 inline-flex items-center gap-2 rounded-xl border-2 border-b-4 border-stone-900 bg-white px-3 py-1 text-xs font-black uppercase tracking-wide text-orange-700">
                  <Lightning weight="fill" className="h-3.5 w-3.5" />
                  Game mode
                </div>
                <h2 className="text-2xl font-black tracking-tight sm:text-3xl">
                  Word Quiz
                </h2>
                <p className="mt-2 max-w-sm text-sm font-bold text-orange-50">
                  {quizReady
                    ? `Practice ${quizCounts.kannadaWords} saved Kannada words — no API needed.`
                    : `Save ${MIN_WORDS - quizCounts.kannadaWords} more Kannada word${MIN_WORDS - quizCounts.kannadaWords === 1 ? "" : "s"} with meanings to unlock (${quizCounts.kannadaWords}/${MIN_WORDS}).`}
                </p>
              </div>

              <TileButton
                tone="ink"
                onClick={onStartQuiz}
                disabled={!quizReady}
                className="w-full shrink-0 sm:w-auto"
              >
                <Lightning weight="fill" className="h-5 w-5 text-orange-400" />
                Start Quiz
              </TileButton>
            </div>
          </motion.section>
        )}

        {sortedFavorites.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={spring}
            className="rounded-[1.75rem] border-2 border-b-8 border-dashed border-stone-800 bg-white px-5 py-14 text-center"
          >
            <p className="text-lg font-black text-stone-900">
              No collectibles yet
            </p>
            <p className="mx-auto mt-2 max-w-sm text-sm font-semibold text-stone-500">
              Tap the heart on a translation to save it here as a vocabulary
              card.
            </p>
            <TileButton onClick={onBack} className="mt-6">
              <ArrowLeft weight="bold" className="h-5 w-5" />
              Back to translator
            </TileButton>
          </motion.div>
        ) : (
          <motion.div
            variants={listContainer}
            initial="hidden"
            animate="show"
            className="space-y-5"
          >
            {sortedFavorites.map((favorite, index) => (
              <SavedCard
                key={favorite.id}
                favorite={favorite}
                index={index}
                expanded={expandedIds.has(favorite.id)}
                onToggleExpand={toggleExpand}
                onRemove={onRemove}
                onSpeak={onSpeak}
                speakingId={speakingId}
              />
            ))}
          </motion.div>
        )}

        {sortedFavorites.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ ...spring, delay: 0.25 }}
            className="mt-10 text-center"
          >
            <TileButton tone="white" onClick={onBack}>
              <ArrowLeft weight="bold" className="h-5 w-5" />
              Back to translator
            </TileButton>
          </motion.div>
        )}
      </div>
    </div>
  );
}
