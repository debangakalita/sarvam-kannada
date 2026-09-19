const MIN_WORDS = 4;
const DEFAULT_QUESTION_COUNT = 10;

const COMMON_ENGLISH_LOANWORDS = new Set([
  "stop",
  "wait",
  "check",
  "print",
  "call",
  "adjust",
  "change",
  "cost",
  "road",
  "boss",
  "sir",
  "auto",
  "taxi",
  "cab",
  "rickshaw",
  "ok",
  "okay",
  "yes",
  "no",
  "hello",
  "hi",
  "bye",
  "thanks",
  "thank",
  "minute",
  "minutes",
  "second",
  "hour",
  "right",
  "left",
  "meter",
  "metre",
  "number",
  "phone",
  "message",
  "test",
  "drive",
  "paper",
  "stamp",
  "strings",
  "racket",
  "please",
  "help",
  "ready",
  "busy",
  "full",
  "free",
  "same",
  "next",
  "back",
  "side",
  "gate",
  "signal",
  "junction",
  "circle",
  "park",
  "mall",
  "hotel",
  "shop",
  "market",
]);

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function uniqueOptions(options) {
  const seen = new Set();
  return options.filter((option) => {
    const key = option.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function tokenizeEnglish(text) {
  return text.match(/[\w']+/g) || [];
}

function isEnglishWordInPhrase(word, englishText) {
  return tokenizeEnglish(englishText).some(
    (token) => token.toLowerCase() === word.toLowerCase()
  );
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeWord(value) {
  return value.trim().toLowerCase().replace(/[^\w']/g, "");
}

function isTrivialEnglishMeaning(word, meaning) {
  const wordKey = normalizeWord(word);
  const meaningKey = normalizeWord(meaning);
  if (!wordKey || !meaningKey) return true;
  if (wordKey === meaningKey) return true;

  const meaningTokens = meaning.toLowerCase().match(/[\w']+/g) || [];
  if (meaningTokens[0] === wordKey) return true;

  return meaning.toLowerCase().includes(word.toLowerCase());
}

function isTrivialEnglishStreetMapping(englishWord, streetWord) {
  return normalizeWord(englishWord) === normalizeWord(streetWord);
}

function isCommonEnglishLoanword(word) {
  return COMMON_ENGLISH_LOANWORDS.has(normalizeWord(word));
}

/** True for English / Kanglish loanwords — never quiz their "meaning". */
function isEnglishQuizWord(item, englishPool = []) {
  if (item.isEnglish) return true;
  if (isCommonEnglishLoanword(item.word)) return true;
  if (isTrivialEnglishMeaning(item.word, item.meaning)) return true;
  return englishPool.some(
    (entry) => normalizeWord(entry.englishWord) === normalizeWord(item.word)
  );
}

export function buildWordPool(favorites) {
  const seen = new Map();

  for (const favorite of favorites) {
    for (const item of favorite.breakdown || []) {
      if (!item.word?.trim() || !item.meaning?.trim()) continue;

      const key = item.word.toLowerCase();
      if (!seen.has(key)) {
        const isEnglish =
          isEnglishWordInPhrase(item.word, favorite.englishText) ||
          isCommonEnglishLoanword(item.word) ||
          isTrivialEnglishMeaning(item.word, item.meaning);

        seen.set(key, {
          word: item.word,
          meaning: item.meaning.trim(),
          translation: favorite.translation,
          englishText: favorite.englishText,
          isEnglish,
        });
      }
    }
  }

  return [...seen.values()];
}

export function buildEnglishWordPool(favorites) {
  const seen = new Map();

  for (const favorite of favorites) {
    for (const token of tokenizeEnglish(favorite.englishText)) {
      const key = token.toLowerCase();
      if (seen.has(key)) continue;

      const breakdownMatch = (favorite.breakdown || []).find(
        (item) => item.word.toLowerCase() === key
      );

      seen.set(key, {
        englishWord: token,
        streetWord: breakdownMatch?.word || token,
        meaning: breakdownMatch?.meaning?.trim() || token,
        englishText: favorite.englishText,
        translation: favorite.translation,
        favoriteId: favorite.id,
      });
    }
  }

  return [...seen.values()];
}

export function canStartQuiz(favorites) {
  const pool = buildWordPool(favorites);
  const kannadaWords = pool.filter((item) => !isEnglishQuizWord(item)).length;
  return kannadaWords >= MIN_WORDS;
}

export function getQuizWordCount(favorites) {
  const pool = buildWordPool(favorites);
  const kannadaWords = pool.filter((item) => !isEnglishQuizWord(item)).length;
  return { total: kannadaWords, kannadaWords, englishWords: 0 };
}

function pickDistractors(pool, correctValue, field, count) {
  return shuffle(
    pool.filter(
      (item) =>
        String(item[field]).trim().toLowerCase() !== correctValue.trim().toLowerCase()
    )
  )
    .slice(0, count)
    .map((item) => String(item[field]).trim());
}

function buildOptionsFromValues(correctValue, distractorValues, poolSize) {
  const options = uniqueOptions([correctValue.trim(), ...distractorValues]);

  for (const value of shuffle(distractorValues)) {
    if (options.length >= Math.min(4, poolSize)) break;
    if (!options.some((option) => option.toLowerCase() === value.toLowerCase())) {
      options.push(value);
    }
  }

  return shuffle(options);
}

function buildOptions(pool, correctValue, field) {
  const distractors = pickDistractors(pool, correctValue, field, 3);
  return buildOptionsFromValues(correctValue, distractors, pool.length);
}

function buildWordToMeaningQuestion(pool, item) {
  return {
    id: `word-${item.word}`,
    type: "word-to-meaning",
    prompt: "What does this Kannada word mean?",
    display: item.word,
    options: buildOptions(pool, item.meaning, "meaning"),
    correctAnswer: item.meaning.trim(),
  };
}

function buildMeaningToWordQuestion(pool, item) {
  return {
    id: `meaning-${item.word}`,
    type: "meaning-to-word",
    prompt: "Which Kannada word matches this meaning?",
    display: item.meaning,
    options: buildOptions(pool, item.word, "word"),
    correctAnswer: item.word.trim(),
  };
}

function buildFillBlankQuestion(kannadaPool, favorites) {
  const phraseCandidates = favorites.filter((favorite) =>
    (favorite.breakdown || []).some((item) => {
      const isKannada =
        !isEnglishWordInPhrase(item.word, favorite.englishText) &&
        !isCommonEnglishLoanword(item.word) &&
        !isTrivialEnglishMeaning(item.word, item.meaning || "");
      return (
        isKannada &&
        favorite.translation.toLowerCase().includes(item.word.toLowerCase())
      );
    })
  );

  if (phraseCandidates.length === 0) return null;

  const favorite =
    phraseCandidates[Math.floor(Math.random() * phraseCandidates.length)];
  const validWords = (favorite.breakdown || []).filter((item) => {
    const isKannada =
      !isEnglishWordInPhrase(item.word, favorite.englishText) &&
      !isCommonEnglishLoanword(item.word) &&
      !isTrivialEnglishMeaning(item.word, item.meaning || "");
    return (
      isKannada &&
      favorite.translation.toLowerCase().includes(item.word.toLowerCase())
    );
  });

  if (validWords.length === 0) return null;

  const item = validWords[Math.floor(Math.random() * validWords.length)];
  const pattern = new RegExp(`\\b${escapeRegExp(item.word)}\\b`, "i");
  const blankedTranslation = favorite.translation.replace(pattern, "____");

  if (blankedTranslation === favorite.translation) return null;

  return {
    id: `blank-${favorite.id}-${item.word}`,
    type: "fill-blank",
    prompt: "Fill in the blank in the Bangalore phrase",
    display: blankedTranslation,
    hint: favorite.englishText,
    options: buildOptions(kannadaPool, item.word, "word"),
    correctAnswer: item.word.trim(),
  };
}

function buildEnglishToStreetQuestion(englishPool, kannadaPool) {
  if (kannadaPool.length < 3) return null;

  const quizworthyPool = englishPool.filter(
    (item) => !isTrivialEnglishStreetMapping(item.englishWord, item.streetWord)
  );

  if (quizworthyPool.length === 0) return null;

  const item = quizworthyPool[Math.floor(Math.random() * quizworthyPool.length)];
  const optionPool = kannadaPool.map((entry) => ({ word: entry.word }));

  // Only ask when the street form is Kannada, never when options would be English.
  if (
    optionPool.every(
      (entry) =>
        normalizeWord(entry.word) !== normalizeWord(item.streetWord)
    )
  ) {
    return null;
  }

  return {
    id: `english-street-${item.englishWord}`,
    type: "english-to-street",
    prompt: "How does this English word appear in Bangalore street speech?",
    display: item.englishWord,
    hint: item.englishText,
    options: buildOptions(optionPool, item.streetWord, "word"),
    correctAnswer: item.streetWord.trim(),
  };
}

export function generateQuizQuestions(favorites, questionCount = DEFAULT_QUESTION_COUNT) {
  const pool = buildWordPool(favorites);
  const englishPool = buildEnglishWordPool(favorites);
  const kannadaItems = pool.filter((item) => !isEnglishQuizWord(item, englishPool));

  if (kannadaItems.length < MIN_WORDS) return [];

  const builders = [
    ...kannadaItems.map((item) => () => buildWordToMeaningQuestion(kannadaItems, item)),
    ...kannadaItems.map((item) => () => buildMeaningToWordQuestion(kannadaItems, item)),
    () => buildFillBlankQuestion(kannadaItems, favorites),
    () => buildEnglishToStreetQuestion(englishPool, kannadaItems),
  ];

  const questions = [];
  const seen = new Set();

  for (const builder of shuffle(builders)) {
    const question = builder();
    if (!question || seen.has(question.id)) continue;

    // Never quiz the meaning of an English / loanword prompt.
    if (
      (question.type === "word-to-meaning" || question.type === "meaning-to-word") &&
      (isCommonEnglishLoanword(question.display) ||
        englishPool.some(
          (item) =>
            normalizeWord(item.englishWord) === normalizeWord(question.display)
        ) ||
        isTrivialEnglishMeaning(
          question.type === "word-to-meaning"
            ? question.display
            : question.correctAnswer,
          question.type === "word-to-meaning"
            ? question.correctAnswer
            : question.display
        ))
    ) {
      continue;
    }

    // Never show English loanwords as multiple-choice word options.
    const hasEnglishOption = question.options.some(
      (option) =>
        isCommonEnglishLoanword(option) ||
        englishPool.some(
          (item) => normalizeWord(item.englishWord) === normalizeWord(option)
        )
    );
    if (
      hasEnglishOption &&
      (question.type === "meaning-to-word" ||
        question.type === "fill-blank" ||
        question.type === "english-to-street")
    ) {
      continue;
    }

    if (
      question.type === "word-to-meaning" &&
      (question.display.trim().toLowerCase() === question.correctAnswer.toLowerCase() ||
        isTrivialEnglishMeaning(question.display, question.correctAnswer))
    ) {
      continue;
    }

    if (
      question.type === "meaning-to-word" &&
      isTrivialEnglishMeaning(question.correctAnswer, question.display)
    ) {
      continue;
    }

    if (
      question.type === "english-to-street" &&
      isTrivialEnglishStreetMapping(question.display, question.correctAnswer)
    ) {
      continue;
    }

    seen.add(question.id);
    questions.push(question);
  }

  const maxQuestions = Math.min(questionCount, questions.length);
  return shuffle(questions).slice(0, maxQuestions);
}

export { MIN_WORDS, DEFAULT_QUESTION_COUNT };
