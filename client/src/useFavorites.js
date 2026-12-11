import { useCallback, useEffect, useState } from "react";
import { createId } from "./createId";

const STORAGE_KEY = "sarvam-kannada-favorites";
const MAX_FAVORITES = 100;

function loadFavorites() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveFavorites(favorites) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites));
  } catch {
    // quota exceeded or private browsing — silently ignore
  }
}

function favoriteKey(englishText, translation) {
  return `${englishText.trim().toLowerCase()}::${translation.trim().toLowerCase()}`;
}

export function useFavorites() {
  const [favorites, setFavorites] = useState(loadFavorites);

  useEffect(() => {
    saveFavorites(favorites);
  }, [favorites]);

  const isFavorited = useCallback(
    (englishText, translation) =>
      favorites.some(
        (fav) => favoriteKey(fav.englishText, fav.translation) === favoriteKey(englishText, translation)
      ),
    [favorites]
  );

  const toggleFavorite = useCallback(({ englishText, translation, breakdown }) => {
    const key = favoriteKey(englishText, translation);
    setFavorites((prev) => {
      const existing = prev.find(
        (fav) => favoriteKey(fav.englishText, fav.translation) === key
      );
      if (existing) {
        return prev.filter((fav) => fav.id !== existing.id);
      }
      const entry = {
        id: createId(),
        englishText: englishText.trim(),
        translation,
        breakdown: breakdown || [],
        savedAt: new Date().toISOString(),
      };
      return [entry, ...prev].slice(0, MAX_FAVORITES);
    });
  }, []);

  const removeFavorite = useCallback((id) => {
    setFavorites((prev) => prev.filter((fav) => fav.id !== id));
  }, []);

  return { favorites, isFavorited, toggleFavorite, removeFavorite };
}
