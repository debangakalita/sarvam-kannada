import { useCallback, useEffect, useState } from "react";
import { createId } from "./createId";

const STORAGE_KEY = "translationHistory";
const MAX_HISTORY = 100;

function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(history) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
  } catch {
    // quota exceeded or private browsing — silently ignore
  }
}

export function useHistory() {
  const [history, setHistory] = useState(loadHistory);

  useEffect(() => {
    saveHistory(history);
  }, [history]);

  const addHistory = useCallback(({ englishText, translation, breakdown }) => {
    const entry = {
      id: createId(),
      englishText: englishText.trim(),
      translation,
      breakdown: breakdown || [],
      savedAt: new Date().toISOString(),
    };
    setHistory((prev) => [entry, ...prev].slice(0, MAX_HISTORY));
    return entry;
  }, []);

  const updateHistory = useCallback((id, patch) => {
    if (!id) return;
    setHistory((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  }, []);

  const removeHistory = useCallback((id) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  }, []);

  return { history, addHistory, updateHistory, removeHistory };
}
