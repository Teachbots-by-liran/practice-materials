"use client";

import { useState } from "react";
import { addDays, weekStart } from "@/lib/vocab/dates";
import { listStats, streak } from "@/lib/vocab/progress";
import { CHALLENGE_UNLOCK, type StudyConfig } from "@/lib/vocab/classroom";
import { dueWords, listStates, MAX_REVIEWS, newWordBudget } from "@/lib/vocab/scheduler";
import { masteredShare, type StudyLists } from "@/lib/vocab/study";
import type { StudentProgress, WordList } from "@/lib/vocab/types";
import type { CloudSession } from "./cloud";
import { useT } from "./lang";

const C = 2 * Math.PI * 37;

export function Ring({ n, of }: { n: number; of: number }) {
  const frac = of > 0 ? Math.min(1, n / of) : 0;
  return (
    <div className="wq-ring" role="img" aria-label={`${n} of ${of}`}>
      <svg width="84" height="84" viewBox="0 0 84 84">
        <circle className="bg" cx="42" cy="42" r="37" />
        <circle className="fg" cx="42" cy="42" r="37" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
      </svg>
      <b>
        {n}/{of}
      </b>
    </div>
  );
}

export function WeekPanel({
  progress,
  list,
  today,
  lists,
}: {
  progress: StudentProgress;
  list: WordList;
  today: string;
  lists?: StudyLists;
}) {
  const st = listStats(progress, list, today);
  const pct = (n: number) => `${(n / Math.max(1, st.total)) * 100}%`;
  const left = Math.max(0, progress.weeklyGoal - st.newThisWeek);
  const t = useT();
  return (
    <div className="wq-panel">
      <div className="wq-pp">
        <Ring n={Math.min(st.newThisWeek, progress.weeklyGoal)} of={progress.weeklyGoal} />
        <div className="wq-pp-txt">
          <h2>{t("Your week", "השבוע שלכם")}</h2>
          <span>
            {t(`${st.newThisWeek} of ${progress.weeklyGoal} new words learned`, `למדתם ${st.newThisWeek} מתוך ${progress.weeklyGoal} מילים חדשות`)}
          </span>
          <span className="wq-sub" style={{ fontSize: 13 }}>
            {left > 0
              ? t(`${left} more to reach your weekly goal`, `עוד ${left} ותגיעו למטרה השבועית`)
              : t("Weekly goal reached 🎉", "הגעתם למטרה השבועית 🎉")}
          </span>
        </div>
      </div>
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
      {lists?.extras.map(({ list: l, role }) => (
        <div key={l.id} className="wq-goal-row">
          <b>
            ⭐ {role === "challenge" ? t("Challenge unlocked", "אתגר נפתח") : t("Extra", "רשימה נוספת")}: {l.title}
          </b>
          <span>
            {listStates(progress, l).length}/{l.words.length}
          </span>
        </div>
      ))}
      {lists?.lockedChallenge && (
        <div className="wq-goal-row">
          <span>🔒 {t("Challenge", "אתגר")}: {lists.lockedChallenge.title}</span>
          <span>
            {t(
              `unlocks at ${Math.round(CHALLENGE_UNLOCK * 100)}% · now ${Math.round(masteredShare(progress, list) * 100)}%`,
              `ייפתח ב־${Math.round(CHALLENGE_UNLOCK * 100)}% · עכשיו ${Math.round(masteredShare(progress, list) * 100)}%`,
            )}
          </span>
        </div>
      )}
    </div>
  );
}

export function StreakPanel({ progress, today, bump = false }: { progress: StudentProgress; today: string; bump?: boolean }) {
  const { count, frozen } = streak(progress.activeDays, today);
  const start = weekStart(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const t = useT();
  const letters = t("SMTWTFS", "אבגדהוש");
  return (
    <div className="wq-panel">
      <div className="wq-streak">
        <div className="n">{count}</div>
        <div>
          <b>
            {t("day streak", "ימים ברצף")}
            {bump ? "!" : ""}
          </b>
          <div className="wq-week" aria-hidden="true">
            {days.map((d) => (
              <i
                key={d}
                className={`${progress.activeDays.includes(d) ? "on" : frozen.includes(d) ? "freeze" : ""} ${d === today ? "today" : ""}`}
                title={frozen.includes(d) ? t("Streak freeze: one missed day a week is forgiven", "הקפאת רצף: יום אחד בשבוע שפספסתם נסלח") : undefined}
              >
                {frozen.includes(d) ? "❄" : letters[days.indexOf(d)]}
              </i>
            ))}
          </div>
        </div>
      </div>
      {bump && <span className="wq-sub">{t("Come back tomorrow to keep it going.", "חזרו מחר כדי לשמור על הרצף.")}</span>}
    </div>
  );
}

interface Props {
  progress: StudentProgress;
  lists: StudyLists;
  config: StudyConfig;
  session: CloudSession | null;
  offline: boolean;
  canJoin: boolean;
  today: string;
  onStart: (extraNew?: number) => void;
  onProgress: (p: StudentProgress) => void;
  onJoin: () => void;
  onSignOut: () => void;
}

export function Home({ progress, lists, session, offline, canJoin, today, onStart, onProgress, onJoin, onSignOut }: Props) {
  const [confirmReset, setConfirmReset] = useState(false);
  const t = useT();
  const list = lists.main;
  const due = dueWords(progress, lists.combined, today).length;
  const reviews = Math.min(due, MAX_REVIEWS);
  const budget = newWordBudget(progress, list, today, 0, lists.combined);
  const extraUnseen = lists.extras.reduce((n, e) => n + e.list.words.filter((w) => !progress.words[w.word]).length, 0);
  const unseen = list.words.filter((w) => !progress.words[w.word]).length + extraUnseen;
  const starNew =
    budget.reason === "catch-up" || budget.reason === "struggling" ? 0 : Math.min(extraUnseen, budget.reason === "list-done" ? 3 : 2);
  const newCount = budget.count + starNew;
  const hasWork = reviews > 0 || newCount > 0;
  const minutes = Math.max(2, Math.round(reviews * 0.4 + newCount * 1.2 + 1));
  const mastered = Object.values(progress.words).filter((s) => s.stage === "mastered");

  const reviewsLabel = (n: number) => t(`${n} ${n === 1 ? "review" : "reviews"}`, n === 1 ? "חזרה אחת" : `${n} חזרות`);
  let title = t("Today's practice", "התרגול של היום");
  let text: string;
  if (budget.reason === "catch-up") {
    title = t("Catch-up day", "יום חזרה");
    text = t("Let's lock in the words you've already learned. No new words today.", "היום מחזקים את המילים שכבר למדתם. בלי מילים חדשות.");
  } else if (!hasWork) {
    title = t("All done for today ✓", "סיימתם להיום ✓");
    text =
      unseen > 0
        ? t("Your reviews are done. Come back tomorrow, or learn a few extra words now.", "סיימתם את החזרות. חזרו מחר, או למדו עכשיו עוד כמה מילים.")
        : t("You've met every word in your lists. Your reviews will keep coming back.", "פגשתם את כל המילים ברשימה. המילים ימשיכו לחזור לחזרה.");
  } else if (budget.reason === "goal-met" && !starNew) {
    title = t("Weekly goal reached 🎉", "הגעתם למטרה השבועית 🎉");
    text = t(`Today: ${reviewsLabel(reviews)} to keep your words strong.`, `היום: ${reviewsLabel(reviews)} כדי לשמור על המילים.`);
  } else if (budget.reason === "struggling") {
    text = t("One new word today, and some practice on the words you've met.", "מילה חדשה אחת היום, ותרגול של המילים שכבר פגשתם.");
  } else {
    const waiting =
      newCount > 0
        ? t(`${newCount} new ${newCount === 1 ? "word is" : "words are"} waiting`, newCount === 1 ? "מילה חדשה אחת מחכה לכם" : `${newCount} מילים חדשות מחכות לכם`)
        : t("Your reviews are waiting", "החזרות שלכם מחכות");
    const plus = newCount > 0 && reviews > 0 ? t(", plus a few to review", ", וגם כמה מילים לחזרה") : "";
    text = t(`Hi ${progress.name}! ${waiting}${plus}.`, `היי ⁨${progress.name}⁩! ${waiting}${plus}.`);
  }

  return (
    <div className="wq-app">
      <main className="wq-stage">
        <div className="wq-home-head">
          <div className="wq-logo">
            Word<span>Quest</span>
          </div>
          <span className="wq-sub">
            {session ? `${session.className} · ` : ""}
            {progress.xp} XP
          </span>
        </div>
        {offline && session && (
          <div className="wq-note-box">
            {t("You're offline. Keep practising: your progress will sync when you're back online.", "אין חיבור לאינטרנט. אפשר להמשיך לתרגל: ההתקדמות תישמר כשתחזרו לרשת.")}
          </div>
        )}

        <WeekPanel progress={progress} list={list} today={today} lists={lists} />

        <div className="wq-panel wq-today">
          <h2>{title}</h2>
          <p>{text}</p>
          {hasWork && (
            <div className="wq-meta">
              {budget.count > 0 && <span>{t(`${budget.count} new`, `${budget.count} חדשות`)}</span>}
              {starNew > 0 && <span>⭐ {t(`${starNew} extra`, `${starNew} נוספות`)}</span>}
              {reviews > 0 && <span>{reviewsLabel(reviews)}</span>}
              <span>{t("Boss round", "סיבוב בוס")}</span>
              <span>{t(`~${minutes} min`, `~${minutes} דק׳`)}</span>
            </div>
          )}
        </div>

        <StreakPanel progress={progress} today={today} />

        <div className="wq-panel">
          <div className="wq-goal-row">
            <b>{t("Your collection", "האוסף שלכם")}</b>
            <span>
              {t(`${mastered.length} ${mastered.length === 1 ? "card" : "cards"}`, mastered.length === 1 ? "קלף אחד" : `${mastered.length} קלפים`)}
            </span>
          </div>
          {mastered.length ? (
            <div className="wq-mini-cards">
              {mastered.map((s) => (
                <div key={s.word} className="wq-mini">
                  {s.word}
                </div>
              ))}
            </div>
          ) : (
            <span className="wq-sub">
              {t("Master a word to collect its card: 3 correct days, with at least one typed.", "כשתדעו מילה היטב (3 ימים של תשובות נכונות), תקבלו את הקלף שלה.")}
            </span>
          )}
        </div>

        <div className="wq-panel">
          <label className="wq-switch" htmlFor="wq-sound">
            {t("Sound effects", "צלילים")}
            <input
              id="wq-sound"
              type="checkbox"
              checked={progress.settings.sound}
              onChange={(e) => onProgress({ ...progress, settings: { ...progress.settings, sound: e.target.checked } })}
            />
          </label>
          {session ? (
            <span className="wq-sub">
              {t("Signed in as", "מחוברים בתור")} <b>{session.nickname}</b> {t("in", "בכיתה")} {session.className}
            </span>
          ) : (
            canJoin && (
              <button className="wq-btn wq-btn-ghost" onClick={onJoin}>
                {t("Join a class", "הצטרפות לכיתה")}
              </button>
            )
          )}
          {confirmReset ? (
            <>
              <span className="wq-sub">
                {session
                  ? t("This removes your progress from this phone. It stays saved in your class: sign in again with your name and PIN.", "זה מוחק את ההתקדמות מהטלפון הזה. היא נשמרת בכיתה: אפשר להתחבר שוב עם השם והקוד.")
                  : t("This deletes all your progress on this phone.", "זה מוחק את כל ההתקדמות בטלפון הזה.")}
              </span>
              <div className="wq-row">
                <button className="wq-btn wq-btn-ghost" onClick={() => setConfirmReset(false)}>
                  {t("Cancel", "ביטול")}
                </button>
                <button className="wq-btn wq-btn-ghost" style={{ color: "var(--bad)" }} onClick={onSignOut}>
                  {session ? t("Sign out", "התנתקות") : t("Delete progress", "מחיקת ההתקדמות")}
                </button>
              </div>
            </>
          ) : (
            <button className="wq-btn-link" style={{ textAlign: "left" }} onClick={() => setConfirmReset(true)}>
              {session ? t("Sign out on this phone…", "התנתקות בטלפון הזה…") : t("Start over on this phone…", "התחלה מחדש בטלפון הזה…")}
            </button>
          )}
        </div>
      </main>
      <footer className="wq-dock">
        {hasWork && (
          <button className="wq-btn wq-btn-primary" onClick={() => onStart()}>
            {budget.reason === "catch-up" ? t("Start catch-up", "מתחילים חזרה") : t("Start practice", "מתחילים לתרגל")}
          </button>
        )}
        {/* Learning new words is always on offer while the course has words left. */}
        {unseen > 0 && (
          <button className={`wq-btn ${hasWork ? "wq-btn-ghost" : "wq-btn-primary"}`} onClick={() => onStart(budget.count + 3)}>
            {hasWork ? t("+ Learn 3 new words", "+ למדו 3 מילים חדשות") : t("Learn 3 extra words", "למדו עוד 3 מילים")}
          </button>
        )}
      </footer>
    </div>
  );
}
