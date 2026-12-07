import { useEffect, useState } from "react";
import { resolveDeckLanguage, type DeckLanguagePreference } from "./language";

export function useResolvedLanguage(preference: DeckLanguagePreference) {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (preference !== "system") return;
    const update = () => refresh(value => value + 1);
    window.addEventListener("languagechange", update);
    window.addEventListener("focus", update);
    return () => {
      window.removeEventListener("languagechange", update);
      window.removeEventListener("focus", update);
    };
  }, [preference]);
  return resolveDeckLanguage(preference);
}
