"use client";

// Screens for lessons in class: waiting for the teacher, the lesson home with today's
// goal, and the summary when the teacher ends the lesson.

import { useEffect, useState } from "react";
import type { LessonStats } from "@/lib/vocab/lesson";
import { listStats } from "@/lib/vocab/progress";
import type { StudentProgress, WordList } from "@/lib/vocab/types";
import type { CloudSession } from "./cloud";
import { useT } from "./lang";

/** Progress through the whole course: what students keep from lesson to lesson. */
export function CoursePanel({ progress, list, day }: { progress: StudentProgress; list: WordList; day: string }) {
  const t = useT();
  const st = listStats(progress, list, day);
  const pct = (n: number) => `${(n / Math.max(1, st.total)) * 100}%`;
  const mastered = Object.values(progress.words).filter((s) => s.stage === "mastered");
  return (
    <div className="wq-panel">
      <div className="wq-goal-row">
        <b>{list.title}</b>
        <span>
          {Math.round((st.mastered / Math.max(1, st.total)) * 100)}% {t("mastered", "נלמדו היטב")}
        </span>
      </div>
      <div className="wq-stack">
        <div className="m" style={{ width: pct(st.mastered) }} />
        <div className="l" style={{ width: pct(st.learning) }} />
      </div>
      <div className="wq-legend">
        <span>
          <i style={{ background: "var(--good)" }} />
          {st.mastered} {t("mastered", "נלמדו היטב")}
        </span>
        <span>
          <i style={{ background: "var(--spark)" }} />
          {st.learning} {t("learning", "בלמידה")}
        </span>
        <span>
          <i style={{ background: "var(--sunk)" }} />
          {st.notStarted} {t("to go", "עוד לא התחלנו")}
        </span>
      </div>
      {mastered.length > 0 && (
        <>
          <div className="wq-goal-row">
            <b>{t("Your collection", "האוסף שלכם")}</b>
            <span>{t(`${mastered.length} cards`, `${mastered.length} קלפים`)}</span>
          </div>
          <div className="wq-mini-cards">
            {mastered.map((s) => (
              <div key={s.word} className="wq-mini">
                {s.word}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function WaitingScreen({ session, onSignOut }: { session: CloudSession; onSignOut: () => void }) {
  const t = useT();
  return (
    <div className="wq-app">
      <main className="wq-stage wq-waiting">
        <div className="wq-logo">
          Word<span>Quest</span>
        </div>
        <div className="wq-pulse" aria-hidden="true" />
        <h1 className="wq-prompt">{t(`Hi ${session.nickname}!`, `היי ⁨${session.nickname}⁩!`)}</h1>
        <p className="wq-sub">
          {t("Waiting for your teacher to start the lesson…", "מחכים לתחילת השיעור…")}
        </p>
        <p className="wq-sub" style={{ fontSize: 14 }}>
          {t("This page starts by itself. No need to refresh.", "הדף יתחיל לבד. אין צורך לרענן.")}
        </p>
      </main>
      <footer className="wq-dock">
        <button className="wq-btn wq-btn-link" onClick={onSignOut}>
          {t(`Not ${session.nickname}? Sign out`, `לא ⁨${session.nickname}⁩? התנתקות`)}
        </button>
      </footer>
    </div>
  );
}

interface LessonHomeProps {
  progress: StudentProgress;
  session: CloudSession;
  list: WordList;
  day: string;
  stats: LessonStats | null;
  goalNew: number;
  reviews: number;
  unseen: number;
  canPlayGame: boolean;
  onStartGoal: () => void;
  onMoreWords: () => void;
  onGame: () => void;
  onProgress: (p: StudentProgress) => void;
  onSignOut: () => void;
}

export function LessonHome(props: LessonHomeProps) {
  const { progress, session, list, day, stats, goalNew, reviews, unseen, canPlayGame } = props;
  const t = useT();
  const reached = !!stats?.goalReached;
  const started = !!stats && stats.done > 0 && !reached;
  const hasGoal = goalNew > 0 || reviews > 0;

  return (
    <div className="wq-app">
      <main className="wq-stage wq-centered">
        <div className="wq-home-head">
          <div className="wq-logo">
            Word<span>Quest</span>
          </div>
          <span className="wq-sub">
            {session.nickname} · {session.className}
          </span>
        </div>

        <div className="wq-lesson-grid">
        {reached ? (
          <div className="wq-panel wq-today">
            <h2>{t("Lesson goal reached! 🎉", "הגעתם למטרה של השיעור! 🎉")}</h2>
            <p>
              {t(
                `${stats.correct} correct answers${stats.newWords.length ? ` and ${stats.newWords.length} new words` : ""} this lesson. Keep going?`,
                `${stats.correct} תשובות נכונות${stats.newWords.length ? ` ו־${stats.newWords.length} מילים חדשות` : ""} בשיעור הזה. ממשיכים?`,
              )}
            </p>
          </div>
        ) : (
          <div className="wq-panel wq-today">
            <h2>{t("Today's lesson goal", "המטרה של השיעור")}</h2>
            <p>
              {hasGoal
                ? started
                  ? t("You've started. Let's finish it!", "כבר התחלתם. בואו נסיים!")
                  : t("Finish this round to reach your goal.", "סיימו את הסבב כדי להגיע למטרה.")
                : t("You've met every word in the course. Play a review game!", "פגשתם את כל המילים בקורס. שחקו משחק חזרה!")}
            </p>
            {hasGoal && (
              <div className="wq-meta">
                {goalNew > 0 && <span>{t(`${goalNew} new words`, `${goalNew} מילים חדשות`)}</span>}
                {reviews > 0 && <span>{t(`${reviews} to review`, `${reviews} לחזרה`)}</span>}
                <span>{t("Boss round", "סיבוב בוס")}</span>
              </div>
            )}
          </div>
        )}

        <div className="wq-lesson-side">
        <CoursePanel progress={progress} list={list} day={day} />

        <div className="wq-panel">
          <label className="wq-switch" htmlFor="wq-sound">
            {t("Sound effects", "צלילים")}
            <input
              id="wq-sound"
              type="checkbox"
              checked={progress.settings.sound}
              onChange={(e) => props.onProgress({ ...progress, settings: { ...progress.settings, sound: e.target.checked } })}
            />
          </label>
          <button className="wq-btn-link" style={{ textAlign: "start" }} onClick={props.onSignOut}>
            {t(`Not ${session.nickname}? Sign out`, `לא ⁨${session.nickname}⁩? התנתקות`)}
          </button>
        </div>
        </div>
        </div>
      </main>
      <footer className="wq-dock">
        {reached || !hasGoal ? (
          <>
            <button className="wq-btn wq-btn-primary" disabled={unseen === 0} onClick={props.onMoreWords}>
              {t("Learn 3 more words", "למדו עוד 3 מילים")}
            </button>
            <button className="wq-btn wq-btn-ghost" disabled={!canPlayGame} onClick={props.onGame}>
              {t("🎮 Review game", "🎮 משחק חזרה")}
            </button>
          </>
        ) : (
          <button className="wq-btn wq-btn-primary" onClick={props.onStartGoal}>
            {started ? t("Continue", "ממשיכים") : t("Start", "מתחילים")}
          </button>
        )}
      </footer>
    </div>
  );
}

const SIGN_OUT_SECONDS = 30;

export function LessonEnd({ stats, onDone }: { stats: LessonStats | null; onDone: () => void }) {
  const t = useT();
  const [left, setLeft] = useState(SIGN_OUT_SECONDS);

  useEffect(() => {
    if (left <= 0) {
      onDone();
      return;
    }
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  const acc = stats && stats.answers ? Math.round((stats.correct / stats.answers) * 100) : null;
  return (
    <div className="wq-app">
      <main className="wq-stage wq-centered">
        <div className="wq-eyebrow">{t("The lesson is over", "השיעור הסתיים")}</div>
        <h1 className="wq-big-word" style={{ fontSize: 40 }}>
          {t("Well done!", "כל הכבוד!")}
        </h1>
        {stats ? (
          <>
            <div className="wq-big-stats">
              <div className="wq-stat">
                <b>{stats.answers}</b>
                <span>{t("answers", "תשובות")}</span>
              </div>
              <div className="wq-stat">
                <b>{acc === null ? "–" : `${acc}%`}</b>
                <span>{t("correct", "נכונות")}</span>
              </div>
              <div className="wq-stat">
                <b>{stats.newWords.length}</b>
                <span>{t("new words", "מילים חדשות")}</span>
              </div>
            </div>
            {(stats.makeup?.after || stats.review?.after || stats.makeupCheck) && (
              <div className="wq-again">
                {stats.makeupCheck && <span>{t(`Caught up: ${stats.makeupCheck.score}/${stats.makeupCheck.total} words`, `השלמתם: ${stats.makeupCheck.score}/${stats.makeupCheck.total} מילים`)}</span>}
                {stats.makeup?.before && stats.makeup.after && (
                  <span>
                    {t(`Catch-up: ${stats.makeup.before.score} → ${stats.makeup.after.score} of ${stats.makeup.after.total}`, `השלמה: ${stats.makeup.before.score} ← ${stats.makeup.after.score} מתוך ${stats.makeup.after.total}`)}
                  </span>
                )}
                {stats.review?.before && stats.review.after && (
                  <span>
                    {t(`Review: ${stats.review.before.score} → ${stats.review.after.score} of ${stats.review.after.total}`, `חזרה: ${stats.review.before.score} ← ${stats.review.after.score} מתוך ${stats.review.after.total}`)}
                  </span>
                )}
              </div>
            )}
            {stats.newWords.length > 0 && (
              <div>
                <div className="wq-label">{t("New words this lesson", "מילים חדשות בשיעור")}</div>
                <div className="wq-again">
                  {stats.newWords.map((w) => (
                    <span key={w}>{w}</span>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="wq-sub">{t("Your work is saved.", "העבודה שלכם נשמרה.")}</p>
        )}
        <p className="wq-sub">
          {t(`Signing out in ${left} seconds, for the next student.`, `מתנתקים בעוד ${left} שניות, בשביל התלמיד הבא.`)}
        </p>
      </main>
      <footer className="wq-dock">
        <button className="wq-btn wq-btn-primary" onClick={onDone} autoFocus>
          {t("Sign out now", "התנתקות עכשיו")}
        </button>
      </footer>
    </div>
  );
}
