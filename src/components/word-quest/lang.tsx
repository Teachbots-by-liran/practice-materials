"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Beginner classes see the app's instructions in Hebrew. The words, sentences and
 * explanations being practised stay in English.
 */
const HebrewUI = createContext(false);

export function LangProvider({ hebrew, children }: { hebrew: boolean; children: ReactNode }) {
  return (
    <HebrewUI.Provider value={hebrew}>
      <div className={hebrew ? "wq-lang wq-he-ui" : "wq-lang"}>{children}</div>
    </HebrewUI.Provider>
  );
}

export function useHebrewUI(): boolean {
  return useContext(HebrewUI);
}

/** t("Got it", "הבנתי") → the Hebrew text in a beginner class, English otherwise. */
export function useT() {
  const he = useContext(HebrewUI);
  return (en: string, hebrew: string) => (he ? hebrew : en);
}
