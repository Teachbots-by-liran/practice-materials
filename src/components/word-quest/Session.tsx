"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { dayKey } from "@/lib/vocab/dates";
import { GuessMonitor } from "@/lib/vocab/guessing";
import { emptyStats, type LessonStats } from "@/lib/vocab/lesson";
import { markActive } from "@/lib/vocab/progress";
import {
  applyAnswer,
  FORMAT_WEIGHT,
  newWordState,
  retryItem,
  type SessionItem,
  type SessionPlan,
} from "@/lib/vocab/scheduler";
import type { FlagReason, Question, StudentProgress, WordEntry, WordList } from "@/lib/vocab/types";
import type { AnswerResult } from "./answer";
import { Boss, type BossQ } from "./Boss";
import { heText } from "./Marked";
import { buzz, confetti, playSound } from "./fx";
import { useHebrewUI } from "./lang";
import { FixChoice, LockedButton, MISTAKE_LOCK_MS } from "./Locked";
import { BankScreen, ChoiceScreen, MatchScreen, MeetScreen, PickScreen, ProduceScreen, SpellScreen, SwipeScreen, WriteScreen } from "./Questions";

export interface SessionSummary {
  xp: number;
  bestCombo: number;
  correct: number;
  total: number;
  newWords: string[];
  newlyMastered: string[];
  again: string[];
  bossWon: boolean | null;
  wroteSentence: boolean;
}

interface Props {
  list: WordList;
  /** Which list each word belongs to (main, add-on, challenge or earlier). */
  sourceOf: Map<string, string>;
  progress: StudentProgress;
  plan: SessionPlan;
  onProgress: (p: StudentProgress) => void;
  onExit: () => void;
  onFinish: (s: SessionSummary) => void;
  /** The scheduler's date. In lessons it's the lesson day, so spacing counts in lessons. */
  day?: string;
  /** In a lesson: which round this is. The "goal" round is the lesson goal. */
  lesson?: { id: string; round: "goal" | "more" | "game" | "warmup" };
}

type Feedback =
  | { kind: "quick"; text: string; sub?: string }
  | {
      kind: "sheet";
      tone: "ok" | "no";
      title: string;
      lines: string[];
      /** After a mistake: the right answer first, then the student's. They tap the right one to go on. */
      fix?: string[];
    };

const NICE = ["Nice!", "Spot on!", "You got it!", "Great recall!", "Yes!"];
const NICE_HE = ["יפה!", "בדיוק!", "צדקתם!", "כל הכבוד!", "נכון!"];
const MAX_RETRIES_PER_WORD = 2;

export function Session({ list: listProp, sourceOf, progress, plan, onProgress, onExit, onFinish, day: dayProp, lesson }: Props) {
  // The session keeps the questions it started with. Reporting a question hides it from
  // future sessions, but items already planned for this one must still find it.
  const [list] = useState(listProp);
  const src = (word: string) => sourceOf.get(word) ?? list.id;
  const today = useMemo(() => dayKey(), []);
  /** Word scheduling uses the lesson day; answers and active days keep the real date. */
  const day = dayProp ?? today;
  const entries = useMemo(() => new Map(list.words.map((w) => [w.word, w])), [list]);
  const questions = useMemo(() => {
    const m = new Map<string, { entry: WordEntry; q: Question }>();
    list.words.forEach((entry) => entry.questions.forEach((q) => m.set(q.id, { entry, q })));
    return m;
  }, [list]);
  const realWords = useMemo(
    () => [...new Set(list.words.flatMap((w) => [w.word, ...w.family.map((f) => f.form), ...(w.confusables ?? [])]))],
    [list],
  );
  const masteredBefore = useMemo(
    () => new Set(Object.values(progress.words).filter((s) => s.stage === "mastered").map((s) => s.word)),
    // Only the state at the start of the session matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [items, setItems] = useState<SessionItem[]>(plan.items);
  const [idx, setIdx] = useState(0);
  const [combo, setCombo] = useState(0);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [toast, setToast] = useState<{ text: string; warn: boolean; key: number } | null>(null);
  const [xpFloat, setXpFloat] = useState<{ n: number; key: number } | null>(null);
  const [flagging, setFlagging] = useState<string | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [dockEl, setDockEl] = useState<HTMLElement | null>(null);
  const [lockMs, setLockMs] = useState(0);
  /** Several quick guesses in a row: a "slow down" screen before going on. */
  const [pause, setPause] = useState(false);

  const hebrew = useHebrewUI();
  const t = (en: string, he: string) => (hebrew ? he : en);
  const monitor = useRef(new GuessMonitor(hebrew));
  const fx = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const stats = useRef({ xp: 0, best: 0, correct: 0, total: 0, again: new Set<string>(), bossWon: null as boolean | null, wrote: false });
  const used = useRef(new Set(plan.items.flatMap((i) => (i.kind === "q" ? [i.qid] : i.kind === "boss" || i.kind === "bank" ? i.items.map((x) => x.qid) : []))));
  const retries = useRef(new Map<string, number>());
  const comboRef = useRef(0);

  const sound = progress.settings.sound;
  const showToast = (text: string, warn = false) => setToast({ text, warn, key: Date.now() });
  const dock = (node: ReactNode) => (dockEl ? createPortal(node, dockEl) : null);

  const update = (p: StudentProgress) => {
    progressRef.current = p;
    onProgress(p);
  };

  /** Updates this student's lesson stats (for the teacher's live dashboard). */
  const withLesson = (p: StudentProgress, change: (s: LessonStats) => Partial<LessonStats>): StudentProgress => {
    if (!lesson) return p;
    const now = new Date().toISOString();
    const cur = p.lesson?.id === lesson.id ? p.lesson : emptyStats(lesson.id, now);
    return { ...p, lesson: { ...cur, ...change(cur), lastAt: now } };
  };

  const finish = () => {
    const p = withLesson(markActive(progressRef.current, today), () => (lesson?.round === "goal" ? { goalReached: true, done: items.length, goalTotal: items.length } : {}));
    update(p);
    const s = stats.current;
    onFinish({
      xp: s.xp,
      bestCombo: s.best,
      correct: s.correct,
      total: s.total,
      newWords: plan.newWords,
      newlyMastered: Object.values(p.words)
        .filter((w) => w.stage === "mastered" && !masteredBefore.has(w.word))
        .map((w) => w.word),
      again: [...s.again],
      bossWon: s.bossWon,
      wroteSentence: s.wrote,
    });
  };

  const advance = () => {
    setFeedback(null);
    setLockMs(monitor.current.currentLockMs);
    if (lesson?.round === "goal" && idx + 1 < items.length) {
      update(withLesson(progressRef.current, () => ({ done: idx + 1, goalTotal: items.length })));
    }
    if (idx + 1 >= items.length) finish();
    else setIdx(idx + 1);
  };

  /** Records one answer: scheduling, XP, combo, guess check. Returns whether it counted. */
  const record = (word: string, qid: string, r: AnswerResult, inBoss = false): { ok: boolean; tooFast: boolean } => {
    // Only answers with measured reading text are checked for guessing. Typing,
    // tiles and the word bank can't be blind-tapped to a right answer.
    const timed = r.chars > 0 && r.format !== "typed" && r.format !== "tiles";
    const verdict = timed
      ? monitor.current.record({ ms: r.ms, chars: r.chars, correct: r.correct, choice: r.choice, inBoss })
      : { tooFast: false, message: null, lockMs: 0 };
    const ok = r.correct && !verdict.tooFast;

    const p = progressRef.current;
    const s = p.words[word] ?? newWordState(word, src(word), day);
    const next = applyAnswer(
      s,
      { questionId: qid, correct: r.correct, hinted: r.hinted, tooFast: verdict.tooFast, production: r.production, weight: FORMAT_WEIGHT[r.format] },
      day,
    );

    const st = stats.current;
    st.total++;
    let gain = 0;
    if (ok) {
      st.correct++;
      comboRef.current++;
      st.best = Math.max(st.best, comboRef.current);
      const mult = comboRef.current >= 5 ? 3 : comboRef.current >= 3 ? 2 : 1;
      gain = (r.hinted ? 5 : 10) * mult;
      st.xp += gain;
      setXpFloat({ n: gain, key: Date.now() });
      if (comboRef.current === 3 || comboRef.current === 5) {
        showToast(t(`Combo x${mult}!`, `רצף x${mult}!`));
        confetti(fx.current, 45);
      }
      playSound("good", sound);
      buzz(25);
    } else {
      comboRef.current = 0;
      st.again.add(word);
      playSound("bad", sound);
      buzz([50, 40, 50]);
    }
    if (r.hinted) st.again.add(word);
    setCombo(comboRef.current);
    if (verdict.message) showToast(verdict.message, true);
    if (verdict.pause) setPause(true);

    update(
      withLesson(
        {
          ...p,
          xp: p.xp + gain,
          words: { ...p.words, [word]: next },
          answers: [
            ...p.answers,
            { date: today, word, questionId: qid, correct: r.correct, hinted: r.hinted, tooFast: verdict.tooFast, ms: Math.round(r.ms) },
          ],
        },
        (l) => ({
          answers: l.answers + 1,
          correct: l.correct + (ok ? 1 : 0),
          hints: l.hints + (r.hinted ? 1 : 0),
          tooFast: l.tooFast + (verdict.tooFast ? 1 : 0),
        }),
      ),
    );
    return { ok, tooFast: verdict.tooFast };
  };

  const scheduleRetry = (word: string) => {
    const entry = entries.get(word);
    const n = retries.current.get(word) ?? 0;
    if (!entry || n >= MAX_RETRIES_PER_WORD) return;
    const item = retryItem(entry, progressRef.current.words[word], used.current, Math.random);
    if (!item) return;
    retries.current.set(word, n + 1);
    setItems((cur) => {
      const copy = [...cur];
      // A few items later, but before the boss round.
      const bossAt = copy.findIndex((i) => i.kind === "boss");
      const end = bossAt >= 0 ? bossAt : copy.length;
      copy.splice(Math.min(idx + 3, end), 0, item);
      return copy;
    });
  };

  const onQuestionAnswer = (word: string, qid: string) => (r: AnswerResult) => {
    const { ok, tooFast } = record(word, qid, r);
    if (!ok) scheduleRetry(word);
    // Beginner classes see the word's Hebrew meaning after every answer, right or wrong.
    const entry = entries.get(word);
    const heLine = hebrew && entry ? `${heText(entry.he)} = ${entry.word}` : null;
    if (ok && !r.typo && !r.hinted) {
      const nice = hebrew ? NICE_HE : NICE;
      setFeedback({ kind: "quick", text: nice[Math.floor(Math.random() * nice.length)], sub: heLine ?? undefined });
      setTimeout(advance, heLine ? 1500 : 750);
      return;
    }
    const lines: string[] = [];
    if (tooFast) lines.push(t("That was too fast to have read it, so it doesn't count. This word is coming back.", "זה היה מהר מדי כדי לקרוא, אז זה לא נחשב. המילה הזאת תחזור."));
    if (!r.correct && r.correctText) lines.push(t(`Answer: ${r.correctText}`, `התשובה: ${r.correctText}`));
    if (heLine) lines.push(heLine);
    const explain = hebrew && r.explainHe ? r.explainHe : r.explain;
    if (explain) lines.push(explain);
    if (r.hinted && ok) lines.push(t("You used a hint, so this word will come back a little sooner.", "השתמשתם ברמז, אז המילה תחזור קצת יותר מהר."));
    if (!ok && !tooFast) lines.push(t("You'll see this word again in a few minutes.", "המילה הזאת תחזור עוד כמה דקות."));
    const picked = r.picked?.trim();
    const fix = !r.correct && r.correctText && picked && picked.toLowerCase() !== r.correctText.trim().toLowerCase() ? [r.correctText, picked] : undefined;
    setFeedback({
      fix,
      kind: "sheet",
      tone: ok ? "ok" : "no",
      title: ok
        ? r.hinted
          ? t("Correct, with a hint", "נכון, עם רמז")
          : t("Correct!", "נכון!")
        : tooFast
          ? t("Slow down", "לאט יותר")
          : t("Not quite", "לא בדיוק"),
      lines,
    });
  };

  const flag = (reason: FlagReason) => {
    if (!flagging) return;
    const p = progressRef.current;
    update({ ...p, flags: [...p.flags, { listId: src(questions.get(flagging)?.entry.word ?? ""), questionId: flagging, reason, date: today }] });
    used.current.add(flagging);
    setFlagging(null);
    showToast(t("Thanks! Your teacher will check it.", "תודה! הדיווח נשלח למורה."));
    advance();
  };

  const item = items[idx];
  const head = (qid: string, retry?: boolean) => (label: string) => (
    <div className="wq-eyebrow-row">
      <div className="wq-eyebrow">
        {label}
        {retry ? t(" · another try", " · ניסיון נוסף") : ""}
      </div>
      <button className="wq-flag" onClick={() => setFlagging(qid)} aria-label="Report a problem with this question">
        {t("🚩 Report", "🚩 דיווח")}
      </button>
    </div>
  );

  let screen: ReactNode = null;
  if (item?.kind === "meet") {
    const entry = entries.get(item.word)!;
    screen = (
      <MeetScreen
        entry={entry}
        star={plan.starWords.includes(entry.word)}
        noGuess={hebrew}
        dock={dock}
        onDone={() => {
          const p = progressRef.current;
          const withWord = p.words[item.word] ? p : { ...p, words: { ...p.words, [item.word]: newWordState(item.word, src(item.word), day) } };
          update(withLesson(withWord, (l) => ({ newWords: l.newWords.includes(item.word) ? l.newWords : [...l.newWords, item.word] })));
          advance();
        }}
      />
    );
  } else if (item?.kind === "q") {
    const found = questions.get(item.qid);
    if (found) {
      const { entry, q } = found;
      const common = { entry, lockMs, dock, head: head(q.id, item.retry), onAnswer: onQuestionAnswer(entry.word, q.id) };
      const s = progress.words[entry.word];
      if (q.type === "meaning" || q.type === "cloze") screen = <ChoiceScreen {...common} q={q} />;
      else if (q.type === "swipe") screen = <SwipeScreen {...common} q={q} />;
      else if (q.type === "pick") screen = <PickScreen {...common} q={q} />;
      else
        screen = (
          <ProduceScreen
            {...common}
            q={q}
            mode={item.mode ?? "tiles"}
            showCue={!s || (s.introduced === day && !s.known)}
            realWords={realWords}
          />
        );
    }
  } else if (item?.kind === "bank") {
    const lines = item.items
      .map(({ qid }) => questions.get(qid))
      .filter((x): x is { entry: WordEntry; q: Question } => !!x && x.q.type === "chat")
      .map(({ entry, q }) => ({ entry, q: q as Extract<Question, { type: "chat" }> }));
    screen = (
      <BankScreen
        lines={lines}
        distractors={item.distractors}
        dock={dock}
        onDone={(results, ms) => {
          results.forEach((res) =>
            record(res.word, res.qid, { correct: res.correct, hinted: false, ms: ms / results.length, chars: 0, format: "cloze", production: false }),
          );
          const wrong = results.filter((x) => !x.correct);
          if (!wrong.length) {
            setFeedback({ kind: "quick", text: `${results.length}/${results.length}!` });
            setTimeout(advance, 900);
          } else {
            wrong.forEach((w) => scheduleRetry(w.word));
            setFeedback({
              kind: "sheet",
              tone: "no",
              title: `${results.length - wrong.length} of ${results.length} right`,
              lines: lines
                .filter((l) => wrong.some((w) => w.qid === l.q.id))
                .map((l) => `“${l.q.answer}”: ${l.q.me.replace("{_}", "___")}`),
            });
          }
        }}
      />
    );
  } else if (item?.kind === "match") {
    const matchEntries = item.words.map((w) => entries.get(w)).filter((e): e is WordEntry => !!e);
    screen = (
      <MatchScreen
        entries={matchEntries}
        onDone={(results, ms) => {
          // A word counts as right when it was matched without a mistake.
          results.forEach((res) =>
            record(res.word, `match:${res.word}`, { correct: res.correct, hinted: false, ms: ms / results.length, chars: 0, format: "meaning", production: false }),
          );
          results.filter((x) => !x.correct).forEach((x) => scheduleRetry(x.word));
          const right = results.filter((x) => x.correct).length;
          setFeedback({ kind: "quick", text: `${right}/${results.length}!` });
          setTimeout(advance, 900);
        }}
      />
    );
  } else if (item?.kind === "spell") {
    const entry = entries.get(item.word);
    if (entry) screen = <SpellScreen entry={entry} dock={dock} onAnswer={onQuestionAnswer(entry.word, `spell:${entry.word}`)} />;
  } else if (item?.kind === "write") {
    const entry = entries.get(item.word)!;
    screen = (
      <WriteScreen
        entry={entry}
        dock={dock}
        onDone={(text) => {
          if (text) {
            const p = progressRef.current;
            stats.current.xp += 20;
            stats.current.wrote = true;
            update({ ...p, xp: p.xp + 20, sentences: [...p.sentences, { word: item.word, listId: src(item.word), text, date: today }] });
            showToast("+20 XP · Saved for your teacher");
            playSound("good", sound);
          }
          advance();
        }}
      />
    );
  } else if (item?.kind === "boss") {
    const bossItems = item.items
      .map(({ qid }) => questions.get(qid))
      .filter((x): x is { entry: WordEntry; q: Question } => !!x && (x.q.type === "cloze" || x.q.type === "meaning"))
      .map(({ entry, q }) => ({ entry, q }) as BossQ);
    screen = (
      <Boss
        items={bossItems}
        dock={dock}
        onAnswer={(b, r) => record(b.entry.word, b.q.id, r, true).ok}
        onFinish={(won) => {
          stats.current.bossWon = won;
          if (won) {
            stats.current.xp += 50;
            const p = progressRef.current;
            update({ ...p, xp: p.xp + 50 });
            playSound("win", sound);
            confetti(fx.current, 90);
            buzz([30, 40, 30, 40, 80]);
          }
          advance();
        }}
      />
    );
  }

  // Safety net: an item that can't be shown (e.g. its question no longer exists) is skipped.
  const missing = !!item && screen === null;
  useEffect(() => {
    if (missing) advance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing, idx]);

  const mult = combo >= 5 ? 3 : combo >= 3 ? 2 : 1;

  return (
    <div className="wq-app">
      <header className="wq-top">
        <button className="wq-icon-btn" onClick={() => setConfirmQuit(true)} aria-label="Leave practice">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <div className="wq-track" role="progressbar" aria-label="Session progress" aria-valuenow={idx} aria-valuemax={items.length}>
          <div className="wq-fill" style={{ width: `${(idx / items.length) * 100}%` }} />
        </div>
        <div className={`wq-combo ${combo >= 3 ? "hot" : ""} ${combo > 0 ? "pop" : ""}`} key={combo}>
          {combo >= 3 ? (
            <>
              🔥 {combo} <span className="mult">x{mult}</span>
            </>
          ) : (
            t(`${combo} in a row`, `${combo} ברצף`)
          )}
        </div>
      </header>

      <main className="wq-stage" key={idx}>
        {screen}
        {feedback?.kind === "quick" && (
          <div className="wq-quick">
            <div className="wq-check-badge" aria-hidden="true">
              ✓
            </div>
            {feedback.text}
            {feedback.sub && <div className="wq-quick-he">{feedback.sub}</div>}
          </div>
        )}
      </main>
      <footer className="wq-dock" ref={setDockEl} />

      {feedback?.kind === "sheet" && (
        <div className={`wq-sheet ${feedback.tone}`} role="status" aria-live="polite">
          <h3>
            <span className={`wq-sheet-mark ${feedback.tone}`} aria-hidden="true">
              {feedback.tone === "ok" ? "✓" : "✗"}
            </span>
            {feedback.title}
          </h3>
          {feedback.lines.map((l, i) => (
            <p key={i} style={{ whiteSpace: "pre-line" }}>
              {l}
            </p>
          ))}
          {feedback.fix ? (
            <FixChoice options={feedback.fix} onFixed={advance} />
          ) : (
            <LockedButton ms={feedback.tone === "no" ? MISTAKE_LOCK_MS : 0} onClick={advance}>
              {t("Continue", "המשך")}
            </LockedButton>
          )}
        </div>
      )}

      {pause && (
        <div className="wq-pause" role="dialog" aria-label={t("Slow down", "לאט יותר")}>
          <div className="wq-pause-icon" aria-hidden="true">
            🐢
          </div>
          <h2>{t("Slow down", "רגע, לאט יותר")}</h2>
          <p>
            {t(
              "Quick guesses don't count, and the words come back. Read each question before you answer.",
              "ניחושים מהירים לא נחשבים, והמילים חוזרות. קראו כל שאלה לפני שעונים.",
            )}
          </p>
          <LockedButton ms={5000} onClick={() => setPause(false)}>
            {t("OK, I'll read first", "בסדר, אקרא קודם")}
          </LockedButton>
        </div>
      )}

      {flagging && (
        <div className="wq-sheet neutral" role="dialog" aria-label="Report a problem">
          <h3>{t("What's wrong with this question?", "מה הבעיה בשאלה?")}</h3>
          {(
            [
              ["wrong-answer", t("The answer is wrong", "התשובה לא נכונה")],
              ["two-answers", t("More than one answer fits", "יותר מתשובה אחת מתאימה")],
              ["translation", t("The translation is wrong", "התרגום לא נכון")],
              ["confusing", t("It's confusing", "השאלה מבלבלת")],
            ] as [FlagReason, string][]
          ).map(([reason, label]) => (
            <button key={reason} className="wq-btn wq-btn-ghost" onClick={() => flag(reason)}>
              {label}
            </button>
          ))}
          <button className="wq-btn wq-btn-link" onClick={() => setFlagging(null)}>
            {t("Cancel", "ביטול")}
          </button>
        </div>
      )}

      {confirmQuit && (
        <div className="wq-sheet neutral" role="dialog" aria-label="Leave practice">
          <h3>{t("Leave practice?", "לצאת מהתרגול?")}</h3>
          <p>{t("Everything you answered so far is saved.", "כל מה שעניתם עד עכשיו נשמר.")}</p>
          <div className="wq-row">
            <button className="wq-btn wq-btn-ghost" onClick={onExit}>
              {t("Leave", "יציאה")}
            </button>
            <button className="wq-btn wq-btn-primary" onClick={() => setConfirmQuit(false)} autoFocus>
              {t("Keep going", "ממשיכים")}
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div key={`toast-${toast.key}`} className={`wq-toast ${toast.warn ? "warn" : ""}`}>
          {toast.text}
        </div>
      )}
      {xpFloat && (
        <div key={`xp-${xpFloat.key}`} className="wq-xp">
          +{xpFloat.n} XP
        </div>
      )}
      <canvas ref={fx} className="wq-fx" />
    </div>
  );
}
