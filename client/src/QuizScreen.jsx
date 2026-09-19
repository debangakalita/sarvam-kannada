import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  CheckCircle,
  Lightning,
  Trophy,
  X,
  XCircle,
} from "@phosphor-icons/react";
import {
  canStartQuiz,
  generateQuizQuestions,
  getQuizWordCount,
  MIN_WORDS,
} from "./quiz";

const spring = { type: "spring", stiffness: 120, damping: 14 };
const optionLetters = ["A", "B", "C", "D"];

const questionVariants = {
  enter: { opacity: 0, y: 36, scale: 0.94, rotate: -1.2 },
  center: { opacity: 1, y: 0, scale: 1, rotate: 0, transition: spring },
  exit: { opacity: 0, y: -24, scale: 0.96, transition: { duration: 0.18 } },
};

const optionsContainer = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.08, delayChildren: 0.12 },
  },
};

const optionItem = {
  hidden: { opacity: 0, y: 22, scale: 0.94 },
  show: { opacity: 1, y: 0, scale: 1, transition: spring },
};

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
    ink: "border-stone-900 bg-stone-900 text-white hover:bg-stone-800",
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

function OptionTile({ option, letter, state, onClick, index }) {
  const tilt = index % 2 === 0 ? -0.5 : 0.5;

  let toneClass =
    "border-stone-900 bg-white text-stone-900 hover:bg-orange-50";
  if (state === "correct") {
    toneClass = "border-emerald-800 bg-emerald-200 text-emerald-950";
  } else if (state === "wrong") {
    toneClass = "border-rose-800 bg-rose-200 text-rose-950";
  } else if (state === "missed") {
    toneClass = "border-emerald-700 bg-emerald-100 text-emerald-900";
  }

  return (
    <motion.button
      type="button"
      variants={optionItem}
      style={{ rotate: tilt }}
      whileHover={state === "idle" ? { rotate: 0, scale: 1.02 } : undefined}
      whileTap={state === "idle" ? { scale: 0.97, y: 3 } : undefined}
      transition={spring}
      onClick={onClick}
      disabled={state !== "idle"}
      className={`flex w-full items-center gap-3 rounded-2xl border-2 border-b-4 px-4 py-4 text-left font-extrabold transition-[transform,border-width] duration-100 ease-out active:translate-y-1 active:border-b-2 disabled:cursor-default disabled:active:translate-y-0 disabled:active:border-b-4 ${toneClass}`}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-current bg-white/70 text-sm font-black">
        {letter}
      </span>
      <span className="flex-1 text-base sm:text-lg">{option}</span>
      {state === "correct" && <CheckCircle weight="fill" className="h-6 w-6" />}
      {state === "wrong" && <XCircle weight="fill" className="h-6 w-6" />}
    </motion.button>
  );
}

function QuizResults({
  score,
  total,
  onRetry,
  onBack,
  backLabel,
  resultsSubtitle,
}) {
  const percent = total > 0 ? Math.round((score / total) * 100) : 0;
  const headline =
    percent >= 80 ? "Street legend!" : percent >= 50 ? "Solid round!" : "Keep grinding!";

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9, y: 24 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={spring}
      className="mx-auto max-w-lg rounded-[1.75rem] border-2 border-b-8 border-stone-900 bg-white p-7 text-center sm:p-9"
    >
      <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[1.5rem] border-2 border-b-4 border-stone-900 bg-orange-100 text-orange-600">
        <Trophy weight="fill" className="h-10 w-10" />
      </div>
      <h2 className="text-3xl font-black text-stone-900">{headline}</h2>
      <p className="mt-3 text-5xl font-black text-orange-500">
        {score}/{total}
      </p>
      <p className="mt-2 text-sm font-bold text-stone-500">
        {percent}% correct {resultsSubtitle}
      </p>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <TileButton onClick={onRetry} className="w-full sm:w-auto">
          <Lightning weight="fill" className="h-5 w-5" />
          Play again
        </TileButton>
        <TileButton tone="white" onClick={onBack} className="w-full sm:w-auto">
          <ArrowLeft weight="bold" className="h-5 w-5" />
          {backLabel}
        </TileButton>
      </div>
    </motion.div>
  );
}

export default function QuizScreen({
  favorites,
  onBack,
  backLabel = "Back to saved",
  resultsSubtitle = "from your saved Kannada words",
}) {
  const [questions, setQuestions] = useState(() =>
    generateQuizQuestions(favorites)
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [finished, setFinished] = useState(false);

  const quizCounts = getQuizWordCount(favorites);
  const currentQuestion = questions[currentIndex];
  const answered = selectedAnswer !== null;
  const progress =
    questions.length > 0
      ? ((currentIndex + (answered ? 1 : 0)) / questions.length) * 100
      : 0;
  const isCorrect =
    answered &&
    selectedAnswer.trim().toLowerCase() ===
      currentQuestion?.correctAnswer.toLowerCase();

  function startRetry() {
    setQuestions(generateQuizQuestions(favorites));
    setCurrentIndex(0);
    setScore(0);
    setSelectedAnswer(null);
    setFinished(false);
  }

  function handleAnswer(option) {
    if (answered || !currentQuestion) return;

    setSelectedAnswer(option);
    if (
      option.trim().toLowerCase() === currentQuestion.correctAnswer.toLowerCase()
    ) {
      setScore((value) => value + 1);
    }

    window.setTimeout(() => {
      if (currentIndex + 1 >= questions.length) {
        setFinished(true);
        return;
      }
      setCurrentIndex((value) => value + 1);
      setSelectedAnswer(null);
    }, 950);
  }

  if (!canStartQuiz(favorites)) {
    return (
      <div className="relative min-h-screen overflow-hidden bg-orange-50 px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-lg pt-10 text-center">
          <h1 className="text-3xl font-black text-stone-900">Word Quiz</h1>
          <p className="mt-4 rounded-[1.5rem] border-2 border-b-8 border-dashed border-stone-800 bg-white px-5 py-10 text-sm font-bold text-stone-500">
            Save at least {MIN_WORDS} unique Kannada words with meanings to
            start. You currently have {quizCounts.kannadaWords}.
          </p>
          <TileButton tone="white" onClick={onBack} className="mt-8">
            <ArrowLeft weight="bold" className="h-5 w-5" />
            {backLabel}
          </TileButton>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-orange-50 px-4 py-5 sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-10 top-40 h-28 w-28 rotate-12 rounded-[2rem] border-4 border-orange-200/70 bg-orange-100/50"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 bottom-24 h-24 w-24 -rotate-6 rounded-full border-4 border-amber-200/80 bg-amber-100/60"
      />

      <div className="relative mx-auto max-w-lg">
        {!finished && (
          <motion.header
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={spring}
            className="mb-6"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <TileButton
                tone="white"
                onClick={onBack}
                className="!h-11 !w-11 !rounded-2xl !px-0"
                ariaLabel="Quit quiz"
              >
                <X weight="bold" className="h-5 w-5" />
              </TileButton>

              <div className="text-center">
                <p className="text-xs font-black uppercase tracking-wide text-orange-600">
                  Game mode
                </p>
                <p className="text-sm font-extrabold text-stone-800">
                  Question {currentIndex + 1} of {questions.length}
                </p>
              </div>

              <div className="flex h-11 min-w-11 items-center justify-center rounded-2xl border-2 border-b-4 border-stone-900 bg-white px-3 text-sm font-black text-stone-900">
                {score}
              </div>
            </div>

            <div className="h-4 overflow-hidden rounded-full border-2 border-stone-900 bg-white">
              <motion.div
                className="h-full rounded-full bg-orange-500"
                initial={false}
                animate={{ width: `${progress}%` }}
                transition={spring}
              />
            </div>
          </motion.header>
        )}

        {finished ? (
          <QuizResults
            score={score}
            total={questions.length}
            onRetry={startRetry}
            onBack={onBack}
            backLabel={backLabel}
            resultsSubtitle={resultsSubtitle}
          />
        ) : (
          <AnimatePresence mode="wait">
            <motion.section
              key={currentQuestion.id || currentIndex}
              variants={questionVariants}
              initial="enter"
              animate="center"
              exit="exit"
              className="rounded-[1.75rem] border-2 border-b-8 border-stone-900 bg-white p-5 sm:p-7"
            >
              <p className="text-left text-sm font-extrabold text-orange-600">
                {currentQuestion.prompt}
              </p>

              <div className="mt-4 rounded-2xl border-2 border-stone-900 bg-emerald-50 px-5 py-7 text-center">
                <p className="text-3xl font-black leading-tight tracking-tight text-stone-900 sm:text-4xl">
                  {currentQuestion.display}
                </p>
                {currentQuestion.hint && (
                  <p className="mt-3 text-sm font-bold text-stone-500">
                    From: &ldquo;{currentQuestion.hint}&rdquo;
                  </p>
                )}
              </div>

              <motion.div
                variants={optionsContainer}
                initial="hidden"
                animate="show"
                className="mt-6 space-y-3"
              >
                {currentQuestion.options.map((option, index) => {
                  let state = "idle";
                  if (answered) {
                    if (
                      option.trim().toLowerCase() ===
                      currentQuestion.correctAnswer.toLowerCase()
                    ) {
                      state = "correct";
                    } else if (option === selectedAnswer) {
                      state = "wrong";
                    }
                  }

                  return (
                    <OptionTile
                      key={`${currentQuestion.id}-${option}`}
                      option={option}
                      letter={optionLetters[index] || String(index + 1)}
                      state={state}
                      index={index}
                      onClick={() => handleAnswer(option)}
                    />
                  );
                })}
              </motion.div>

              <AnimatePresence>
                {answered && (
                  <motion.p
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={spring}
                    className={`mt-5 text-center text-base font-black ${
                      isCorrect ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {isCorrect
                      ? "Nice! That one sticks."
                      : `Nope — it's “${currentQuestion.correctAnswer}”`}
                  </motion.p>
                )}
              </AnimatePresence>
            </motion.section>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
