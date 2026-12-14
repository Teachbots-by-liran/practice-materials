"use client";

import { useEffect, useRef } from "react";
import type { StudentProgress, WordList } from "@/lib/vocab/types";
import { confetti, playSound } from "./fx";
import { StreakPanel, WeekPanel } from "./Home";
import { useT } from "./lang";
import { CoursePanel } from "./Lesson";
import type { SessionSummary } from "./Session";

export function Results({
  summary,
  progress,
  list,
  today,
  onHome,
  lessonMode = false,
}: {
  summary: SessionSummary;
  progress: StudentProgress;
  list: WordList;
  today: string;
  onHome: () => void;
  /** In a lesson: course progress instead of the weekly goal and streak. */
  lessonMode?: boolean;
}) {
  const fx = useRef<HTMLCanvasElement>(null);
  const acc = summary.total ? Math.round((summary.correct / summary.total) * 100) : 0;
  const t = useT();

  useEffect(() => {
    playSound("win", progress.settings.sound);
    confetti(fx.current, 110);
    // Celebrate once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="wq-app">
      <main className="wq-stage wq-centered">
        <div className="wq-eyebrow">{t("Session complete", "התרגול הסתיים")}</div>
        <h1 className="wq-big-word" style={{ fontSize: 40 }}>
          {acc >= 80 ? t("Brilliant work!", "עבודה מצוינת!") : acc >= 50 ? t("Solid session!", "תרגול טוב!") : t("Every session counts!", "כל תרגול עוזר!")}
        </h1>
        <div className="wq-big-stats">
          <div className="wq-stat">
            <b>{summary.xp}</b>
            <span>{t("XP earned", "XP שהרווחתם")}</span>
          </div>
          <div className="wq-stat">
            <b>{summary.bestCombo}</b>
            <span>{t("best combo", "הרצף הכי ארוך")}</span>
          </div>
          <div className="wq-stat">
            <b>{acc}%</b>
            <span>{t("accuracy", "תשובות נכונות")}</span>
          </div>
        </div>

        {lessonMode ? (
          <CoursePanel progress={progress} list={list} day={today} />
        ) : (
          <>
            <WeekPanel progress={progress} list={list} today={today} />
            <StreakPanel progress={progress} today={today} bump />
          </>
        )}

        {summary.newlyMastered.length > 0 && (
          <div>
            <div className="wq-label">{t("New cards collected", "קלפים חדשים באוסף")}</div>
            <div className="wq-collect">
              {summary.newlyMastered.map((w, i) => (
                <div key={w} className="wq-word-card" style={{ animationDelay: `${i * 0.2}s` }}>
                  <b>{w}</b>
                  <small>{t("Mastered", "נלמדה היטב")}</small>
                </div>
              ))}
            </div>
          </div>
        )}

        {summary.newWords.length > 0 && (
          <div>
            <div className="wq-label">{t("New words today", "מילים חדשות היום")}</div>
            <div className="wq-again">
              {summary.newWords.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="wq-label">{t("Coming back sooner", "יחזרו בקרוב")}</div>
          {summary.again.length ? (
            <div className="wq-again">
              {summary.again.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
          ) : (
            <p className="wq-sub">{t("Nothing missed. Your words get a longer break before they come back.", "לא פספסתם כלום. המילים יחזרו רק בעוד כמה ימים.")}</p>
          )}
        </div>
      </main>
      <footer className="wq-dock">
        <button className="wq-btn wq-btn-primary" onClick={onHome} autoFocus>
          {t("Done", "סיום")}
        </button>
      </footer>
      <canvas ref={fx} className="wq-fx" />
    </div>
  );
}
