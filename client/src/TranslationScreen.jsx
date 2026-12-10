import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ClockCounterClockwise,
  CopySimple,
  Heart,
  HeartStraight,
  SpeakerHigh,
  SpinnerGap,
  Translate,
} from "@phosphor-icons/react";

const spring = { type: "spring", stiffness: 120, damping: 14 };

// How long the header and corner buttons take to fade when the keyboard opens.
const FADE_MS = 200;
// How long the input card takes to glide up or down.
const CARD_GLIDE_MS = 280;

const resultContainer = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      ...spring,
      staggerChildren: 0.1,
      delayChildren: 0.05,
    },
  },
  exit: { opacity: 0, y: 12, transition: { duration: 0.2 } },
};

const resultItem = {
  hidden: { opacity: 0, y: 28, scale: 0.94 },
  show: { opacity: 1, y: 0, scale: 1, transition: spring },
};

const pillOffsets = [-1.5, 1.2, -0.8, 1.8, -1.1, 0.6];

function NamaskaraPill() {
  const [showMeaning, setShowMeaning] = useState(false);

  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, rotate: -2, scale: 0.9 }}
      animate={{ opacity: 1, rotate: -2, scale: 1 }}
      whileHover={{ rotate: 0, scale: 1.04 }}
      transition={{ ...spring, delay: 0.08 }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setShowMeaning(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setShowMeaning(false);
      }}
      onBlur={() => setShowMeaning(false)}
      onClick={() => setShowMeaning((value) => !value)}
      aria-label="Namaskara, which means hello"
      className="mb-5 inline-flex min-h-11 items-center rounded-full bg-[#c2560c] px-5 py-2 text-white shadow-[0_4px_0_#7c3306]"
    >
      <span aria-hidden="true">
        {showMeaning ? (
          <span className="text-base font-extrabold">Namaskara 🙏</span>
        ) : (
          <span className="font-kannada text-[17px] font-bold">ನಮಸ್ಕಾರ</span>
        )}
      </span>
    </motion.button>
  );
}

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
      "border-[#9a3412] bg-[#ea580c] text-white hover:bg-[#f06a1d] disabled:border-orange-300 disabled:bg-orange-300",
    white:
      "border-stone-800 bg-white text-stone-900 hover:bg-orange-50 disabled:border-stone-300 disabled:bg-stone-100",
    mint: "border-emerald-800 bg-emerald-100 text-emerald-950 hover:bg-emerald-50",
    rose: "border-rose-700 bg-rose-100 text-rose-700 hover:bg-rose-50",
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

function sourceLabel(source) {
  switch (source) {
    case "gemini":
      return "AI polished";
    case "gemini+rules":
      return "AI + street rules";
    case "rules":
      return "Street-polished";
    default:
      return null;
  }
}

export default function TranslationScreen({
  englishText,
  setEnglishText,
  loading,
  breakdownLoading,
  breakdownError,
  error,
  result,
  copied,
  favorited,
  favoritesCount,
  historyCount,
  speakingId,
  onTranslate,
  onSpeak,
  onCopy,
  onToggleFavorite,
  onOpenSaved,
  onOpenHistory,
}) {
  const isSpeakingPhrase = speakingId === "live-result-phrase";

  // Focus mode: on phones, while the keyboard is up, fade out the header and
  // corner buttons so only the input card and keyboard are on screen.
  //  - `typing` drives the fade (opacity + transform only, so it stays smooth).
  //  - `collapsed` removes the header's space once it has faded, with no
  //    height animation (animating height is what made it lag on iPhone).
  const [typing, setTyping] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const inputRef = useRef(null);
  const timers = useRef([]);
  const keyboardSeen = useRef(false);
  // Visible height with no keyboard, measured when the text box gets focus.
  // (Some iPhone browsers shrink window.innerHeight along with the keyboard,
  // so we can't compare against that.)
  const baselineHeight = useRef(window.visualViewport?.height ?? 0);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));

  // The input card glides between its two positions instead of jumping
  // (a "FLIP" animation: transform only, so it stays smooth on phones).
  const cardRef = useRef(null);
  const flipFromTop = useRef(null);

  const rememberCardPosition = () => {
    const card = cardRef.current;
    flipFromTop.current = card
      ? card.getBoundingClientRect().top + window.scrollY
      : null;
  };

  useLayoutEffect(() => {
    const card = cardRef.current;
    const first = flipFromTop.current;
    flipFromTop.current = null;
    if (!card || first == null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const last = card.getBoundingClientRect().top + window.scrollY;
    const delta = first - last;
    if (Math.abs(delta) < 1) return;
    card.style.transition = "none";
    card.style.transform = `translateY(${delta}px)`;
    requestAnimationFrame(() => {
      card.style.transition = `transform ${CARD_GLIDE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      card.style.transform = "translateY(0)";
    });
    const cleanUp = () => {
      card.style.transition = "";
      card.style.transform = "";
    };
    card.addEventListener("transitionend", cleanUp, { once: true });
    const fallback = setTimeout(cleanUp, CARD_GLIDE_MS + 100);
    return () => clearTimeout(fallback);
  }, [collapsed]);

  // iPhone draws the text cursor itself and doesn't move it along with the
  // card's glide, so it would show at the old spot and then jump. Hide it
  // while the card is moving. Set directly on the element (not via React state)
  // so it takes effect in the very first frame, before React re-renders.
  const setCaretHidden = (hidden) => {
    if (inputRef.current) {
      inputRef.current.style.caretColor = hidden ? "transparent" : "";
    }
  };
  const isPhoneTouch = () =>
    window.matchMedia("(max-width: 639px)").matches &&
    window.matchMedia("(pointer: coarse)").matches;

  const enterFocusMode = () => {
    clearTimers();
    setTyping(true);
    setCaretHidden(true);
    later(() => setCaretHidden(false), FADE_MS + CARD_GLIDE_MS + 60);
    later(() => {
      rememberCardPosition();
      window.scrollTo(0, 0);
      setCollapsed(true);
    }, FADE_MS);
  };

  const exitFocusMode = () => {
    clearTimers();
    keyboardSeen.current = false;
    setCaretHidden(false);
    rememberCardPosition();
    // iOS can leave the page scrolled (blank space at the bottom) after the
    // keyboard closes.
    window.scrollTo(0, 0);
    setCollapsed(false);
    // Fade the header and buttons in while the card glides down.
    later(() => setTyping(false), 60);
  };

  useEffect(() => clearTimers, []);

  // iOS's "hide keyboard" button closes the keyboard without blurring the text
  // box, so also watch the visible viewport: once the keyboard has been open and
  // then goes away while the box is still focused, blur it to leave focus mode.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    let lastWidth = viewport.width;
    const onViewportChange = () => {
      // Rotation or a big width change: start measuring again.
      if (Math.abs(viewport.width - lastWidth) > 100) {
        baselineHeight.current = viewport.height;
        lastWidth = viewport.width;
      }
      baselineHeight.current = Math.max(baselineHeight.current, viewport.height);
      const keyboardOpen = baselineHeight.current - viewport.height > 150;
      if (document.activeElement !== inputRef.current) return;
      if (keyboardOpen) {
        keyboardSeen.current = true;
      } else if (keyboardSeen.current) {
        inputRef.current?.blur();
      }
    };
    viewport.addEventListener("resize", onViewportChange);
    viewport.addEventListener("scroll", onViewportChange);
    window.addEventListener("resize", onViewportChange);
    return () => {
      viewport.removeEventListener("resize", onViewportChange);
      viewport.removeEventListener("scroll", onViewportChange);
      window.removeEventListener("resize", onViewportChange);
    };
  }, []);

  const handleInputFocus = () => {
    if (!isPhoneTouch()) return;
    keyboardSeen.current = false;
    baselineHeight.current = Math.max(
      window.visualViewport?.height ?? 0,
      window.innerHeight
    );
    enterFocusMode();
  };

  const handleInputBlur = () => {
    // Small delay so a tap on Translate lands before the layout moves back.
    clearTimers();
    later(exitFocusMode, 120);
  };

  const handleSubmit = (event) => {
    // Close the keyboard so the result and the header are visible.
    inputRef.current?.blur();
    onTranslate(event);
  };

  const fadeClass = `transition-[opacity,transform] duration-200 ease-out will-change-[opacity,transform] motion-reduce:transition-none ${
    typing ? "pointer-events-none -translate-y-3 opacity-0" : "translate-y-0 opacity-100"
  }`;

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-orange-50 px-4 pt-8 pb-5 sm:px-6 lg:px-8">
      <div className={`fixed top-4 left-4 z-20 ${fadeClass}`} aria-hidden={typing || undefined}>
      <TileButton
        onClick={onOpenHistory}
        tone={historyCount > 0 ? "mint" : "white"}
        className="h-12 w-12 !rounded-2xl !px-0"
        ariaLabel="View translation history"
      >
        <span className="relative">
          <ClockCounterClockwise weight="bold" className="h-6 w-6" />
          {historyCount > 0 && (
            <span className="absolute -right-3 -top-3 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-stone-900 bg-orange-500 px-1 text-[10px] font-black text-white">
              {historyCount > 99 ? "99+" : historyCount}
            </span>
          )}
        </span>
      </TileButton>
      </div>

      <div className={`fixed top-4 right-4 z-20 ${fadeClass}`} aria-hidden={typing || undefined}>
      <TileButton
        onClick={onOpenSaved}
        tone={favorited || favoritesCount > 0 ? "rose" : "white"}
        className="h-12 w-12 !rounded-2xl !px-0"
        ariaLabel="View saved translations"
      >
        <span className="relative">
          {favoritesCount > 0 ? (
            <Heart weight="fill" className="h-6 w-6" />
          ) : (
            <HeartStraight weight="bold" className="h-6 w-6" />
          )}
          {favoritesCount > 0 && (
            <span className="absolute -right-3 -top-3 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-stone-900 bg-orange-500 px-1 text-[10px] font-black text-white">
              {favoritesCount}
            </span>
          )}
        </span>
      </TileButton>
      </div>

      <div className="relative mx-auto w-full max-w-2xl">
        <div
          className={`${fadeClass} ${collapsed ? "hidden" : ""}`}
          aria-hidden={typing || undefined}
        >
        <motion.header
          initial={{ opacity: 0, y: -18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring}
          className="mb-10 pt-12 text-center sm:pt-0"
        >
          <NamaskaraPill />
          <h1 className="font-display text-5xl font-semibold tracking-tight text-[#3b2a20] sm:text-7xl">
            Kannada Gothu
          </h1>
          <p className="mt-3 font-display text-xl font-medium text-[#7a6253] sm:text-[26px]">
            Type English.{" "}
            <span className="font-semibold text-[#c2560c]">
              Speak Bangalore.
            </span>
          </p>
        </motion.header>
        </div>

        <div ref={cardRef}>
        <motion.form
          onSubmit={handleSubmit}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...spring, delay: 0.12 }}
          className="rounded-[1.75rem] border-2 border-b-8 border-stone-900 bg-white p-5 sm:p-7"
        >
          <label
            htmlFor="english-input"
            className="mb-3 block text-left text-sm font-extrabold text-stone-800"
          >
            What do you want to say?
          </label>
          <textarea
            id="english-input"
            ref={inputRef}
            onPointerDown={() => {
              if (isPhoneTouch() && document.activeElement !== inputRef.current) {
                setCaretHidden(true);
              }
            }}
            onFocus={handleInputFocus}
            onBlur={handleInputBlur}
            value={englishText}
            onChange={(event) => setEnglishText(event.target.value)}
            onKeyDown={(event) => {
              // Enter (or the phone keyboard's Go key) translates; Shift+Enter adds a new line.
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            enterKeyHint="go"
            maxLength={300}
            placeholder="e.g. Stop the auto a little ahead"
            rows={3}
            className="w-full resize-none rounded-2xl border-2 border-stone-800 bg-orange-50/60 px-4 py-3 text-base font-semibold text-stone-900 outline-none placeholder:font-medium placeholder:text-[#8a7768] focus:bg-white focus:ring-4 focus:ring-orange-200"
          />

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {loading ? (
              <div className="flex min-h-6 items-center gap-2 text-sm font-bold text-stone-500">
                <SpinnerGap className="h-5 w-5 animate-spin text-orange-500" />
                <span>Cooking the street version…</span>
              </div>
            ) : (
              <span className="hidden sm:block" />
            )}

            <TileButton
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto"
            >
              {loading ? (
                <>
                  <SpinnerGap className="h-5 w-5 animate-spin" />
                  Translating…
                </>
              ) : (
                <>
                  <Translate weight="bold" className="h-5 w-5" />
                  Translate
                </>
              )}
            </TileButton>
          </div>

          {error && (
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={spring}
              className="mt-4 rounded-2xl border-2 border-b-4 border-rose-700 bg-rose-50 px-4 py-3 text-left text-sm font-bold text-rose-800"
            >
              {error}
            </motion.p>
          )}
        </motion.form>
        </div>

        <AnimatePresence mode="wait">
          {result && (
            <motion.section
              key={result.translation}
              variants={resultContainer}
              initial="hidden"
              animate="show"
              exit="exit"
              className="mt-8 space-y-4"
            >
              {breakdownError && (
                <motion.p
                  variants={resultItem}
                  className="rounded-2xl border-2 border-b-4 border-amber-700 bg-amber-50 px-4 py-3 text-left text-sm font-bold text-amber-900"
                >
                  Word meanings are taking longer than usual. The translation is
                  ready — try again in a moment.
                </motion.p>
              )}

              <motion.div
                variants={resultItem}
                className="rounded-[1.75rem] border-2 border-b-8 border-stone-900 bg-white p-5 sm:p-7"
              >
                <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="text-left">
                    <p className="text-sm font-extrabold text-orange-600">
                      Bangalore Road Version
                    </p>
                    {result.source && sourceLabel(result.source) && (
                      <p className="mt-1 text-xs font-bold text-stone-500">
                        {sourceLabel(result.source)}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <TileButton
                      tone={favorited ? "rose" : "white"}
                      onClick={onToggleFavorite}
                      className="!rounded-xl !px-3 !py-2"
                      ariaLabel={
                        favorited ? "Remove from saved" : "Save for learning"
                      }
                    >
                      {favorited ? (
                        <Heart weight="fill" className="h-5 w-5" />
                      ) : (
                        <HeartStraight weight="bold" className="h-5 w-5" />
                      )}
                    </TileButton>
                    <TileButton
                      tone="white"
                      onClick={onCopy}
                      className="!rounded-xl !px-3 !py-2 text-sm"
                      ariaLabel="Copy translation"
                    >
                      {copied ? (
                        <Check weight="bold" className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <CopySimple weight="bold" className="h-5 w-5" />
                      )}
                      {copied ? "Copied" : "Copy"}
                    </TileButton>
                  </div>
                </div>

                <motion.p
                  variants={resultItem}
                  className="rounded-2xl border-2 border-stone-900 bg-emerald-50 px-5 py-6 text-left text-2xl font-black leading-relaxed text-stone-900 sm:text-3xl"
                >
                  {result.translation}
                </motion.p>

                <motion.div
                  variants={resultItem}
                  className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center"
                >
                  <TileButton
                    tone="mint"
                    onClick={() =>
                      onSpeak(result.translation, "live-result-phrase")
                    }
                    className="w-full sm:w-auto"
                    ariaLabel={
                      isSpeakingPhrase
                        ? "Stop pronunciation"
                        : "Play audio pronunciation"
                    }
                  >
                    <SpeakerHigh
                      weight="fill"
                      className={`h-5 w-5 ${isSpeakingPhrase ? "animate-pulse" : ""}`}
                    />
                    {isSpeakingPhrase ? "Playing…" : "Play Audio"}
                  </TileButton>
                  <p className="text-left text-sm font-bold text-stone-500">
                    Hear it like you&apos;d say it on the road
                  </p>
                </motion.div>

                {breakdownLoading && (
                  <motion.p
                    variants={resultItem}
                    className="mt-5 flex items-center gap-2 text-sm font-bold text-stone-500"
                  >
                    <SpinnerGap className="h-4 w-4 animate-spin text-orange-500" />
                    Loading word meanings…
                  </motion.p>
                )}

                {!breakdownLoading && result.breakdown?.length > 0 && (
                  <motion.div variants={resultItem} className="mt-8">
                    <h3 className="mb-4 text-left text-sm font-extrabold text-stone-800">
                      Word pills
                    </h3>
                    <motion.div
                      variants={{
                        hidden: {},
                        show: {
                          transition: { staggerChildren: 0.1 },
                        },
                      }}
                      className="flex flex-wrap gap-3"
                    >
                      {result.breakdown.map((item, index) => {
                        const wordSpeakId = `live-result-word-${index}`;
                        const isSpeaking = speakingId === wordSpeakId;
                        const tilt = pillOffsets[index % pillOffsets.length];

                        return (
                          <motion.button
                            key={`${item.word}-${item.meaning}-${index}`}
                            type="button"
                            variants={resultItem}
                            style={{ rotate: tilt }}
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
              </motion.div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      {/* Pinned to the bottom of the screen; hidden while typing. */}
      <footer
        className={`mx-auto mt-auto w-full max-w-2xl pt-8 text-center text-[13px] font-bold text-[#806c5e] transition-opacity duration-200 ${typing ? "opacity-0" : "opacity-100"}`}
        aria-hidden={typing || undefined}
      >
        Street Kannada, not textbook Kannada.
      </footer>
    </div>
  );
}
