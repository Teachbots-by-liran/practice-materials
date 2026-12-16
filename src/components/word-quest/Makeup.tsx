"use client";

// Make-up: a light, step-by-step track for students who fell behind (the teacher switches it on).
// The aim is confidence and the English ↔ Hebrew link: small chunks, two choices to start with,
// mistakes fixed on the spot, a long (25 s) clock. A round starts and ends with the same quick
// check, so the student sees how far they came. The words are checked once more in the next
// lesson's warm-up, and only then count as caught up.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { dayKey } from "@/lib/vocab/dates";
import { emptyStats, type LessonStats, type Score } from "@/lib/vocab/lesson";
import { listOf } from "@/lib/vocab/lists";
import { applyCheck, markPractised, MAKEUP_CHUNK, MAKEUP_ROUND, MAKEUP_SECONDS } from "@/lib/vocab/makeup";
import { applyAnswer, FORMAT_WEIGHT, newWordState, shuffle } from "@/lib/vocab/scheduler";
import type { StudentProgress, WordEntry } from "@/lib/vocab/types";
import { canSpeak, confetti, playSound, speak } from "./fx";
import { useT } from "./lang";
import { FixChoice, LockedButton } from "./Locked";
import { heText } from "./Marked";
import { MatchScreen } from "./Questions";

type Step = "meet" | "he" | "en" | "listen";
type Item = { kind: "step"; step: Step; word: string; retry?: number } | { kind: "match"; words: string[] };

// ── Shared bits ────────────────────────────────────────────────────

function useSaveAnswer(opts: { progress: StudentProgress; day: string; lessonId: string; onProgress: (p: StudentProgress) => void }) {
  const ref = useRef(opts.progress);
  ref.current = opts.progress;
  const today = useMemo(() => dayKey(), []);
  const withStats = (p: StudentProgress, change: (s: LessonStats) => Partial<LessonStats>): StudentProgress => {
    const now = new Date().toISOString();
    const cur = p.lesson?.id === opts.lessonId ? p.lesson : emptyStats(opts.lessonId, now);
    return { ...p, lesson: { ...cur, ...change(cur), lastAt: now } };
  };
  const save = (p: StudentProgress) => {
    ref.current = p;
    opts.onProgress(p);
  };
  /** Logs one answer. toWord: also update the word's schedule (checks, and right answers while practising). */
  const answer = (word: string, qid: string, correct: boolean, ms: number, toWord: boolean) => {
    const p = ref.current;
    let words = p.words;
    if (toWord) {
      const s = p.words[word] ?? newWordState(word, listOf(word) ?? p.listId, opts.day);
      words = { ...p.words, [word]: applyAnswer(s, { questionId: qid, correct, hinted: false, tooFast: false, production: false, weight: FORMAT_WEIGHT.meaning }, opts.day) };
    }
    save(
      withStats({ ...p, words, answers: [...p.answers, { date: today, word, questionId: qid, correct, hinted: false, tooFast: false, ms: Math.round(ms) }] }, (l) => ({
        answers: l.answers + 1,
        correct: l.correct + (correct ? 1 : 0),
      })),
    );
  };
  return { ref, save, withStats, answer };
}

/** The 25-second clock. Runs out → onTimeout (not counted as a mistake). */
function Clock({ seconds = MAKEUP_SECONDS, running, onTimeout }: { seconds?: number; running: boolean; onTimeout: () => void }) {
  const cb = useRef(onTimeout);
  cb.current = onTimeout;
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => cb.current(), seconds * 1000);
    return () => clearTimeout(t);
  }, [running, seconds]);
  return (
    <div className="wq-timer wq-mu-clock" aria-hidden="true">
      <i style={{ animationDuration: `${seconds}s`, animationPlayState: running ? "running" : "paused" } as CSSProperties} />
    </div>
  );
}

function Frame({ top, children, dock, center }: { top?: ReactNode; children: ReactNode; dock?: ReactNode; center?: boolean }) {
  return (
    <div className="wq-app">
      {top && <header className="wq-top wq-top-plain">{top}</header>}
      <main className={`wq-stage wq-centered ${center ? "wq-waiting" : ""}`}>{children}</main>
      <footer className="wq-dock">{dock}</footer>
    </div>
  );
}

function Progress({ value, max, label }: { value: number; max: number; label: string }) {
  return (
    <div className="wq-track" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemax={max}>
      <div className="wq-fill" style={{ width: `${(value / Math.max(1, max)) * 100}%` }} />
    </div>
  );
}

function Word({ entry, say = true }: { entry: WordEntry; say?: boolean }) {
  const t = useT();
  useEffect(() => {
    if (!say || !canSpeak()) return;
    const timer = setTimeout(() => speak(entry.word), 350);
    return () => clearTimeout(timer);
  }, [entry.word, say]);
  return (
    <div className="wq-word-row">
      {entry.emoji && (
        <span className="wq-emoji" aria-hidden="true">
          {entry.emoji}
        </span>
      )}
      <h1 className="wq-big-word">{entry.word}</h1>
      {canSpeak() && (
        <button className="wq-speak" onClick={() => speak(entry.word)} aria-label={`Hear "${entry.word}"`}>
          🔊 {t("Hear it", "הקשיבו")}
        </button>
      )}
    </div>
  );
}

/** Other words to choose from: different meanings, never the word itself. */
function decoys(entry: WordEntry, pool: WordEntry[], n: number, avoid: string[] = []): WordEntry[] {
  const he = heText(entry.he);
  const ok = pool.filter((w) => w.word !== entry.word && heText(w.he) !== he && !avoid.includes(w.word));
  return shuffle(ok, Math.random).slice(0, n);
}

// ── The quick check (start and end of a round, and next lesson's warm-up) ──

export function QuickCheck({
  words,
  pool,
  title,
  intro,
  onDone,
}: {
  words: WordEntry[];
  pool: WordEntry[];
  title: string;
  intro: string;
  /** Results in order; "not sure" and running out of time count as not known. */
  onDone: (results: { word: string; correct: boolean; ms: number }[]) => void;
}) {
  const t = useT();
  const [started, setStarted] = useState(false);
  const [idx, setIdx] = useState(0);
  const results = useRef<{ word: string; correct: boolean; ms: number }[]>([]);
  const [shownAt, setShownAt] = useState(0);
  const [locked, setLocked] = useState(false);
  const order = useMemo(() => shuffle(words, Math.random), [words]);
  const entry = order[idx];
  const options = useMemo(
    () => (entry ? shuffle([entry, ...decoys(entry, pool, 2)], Math.random).map((e) => e.word) : []),
    [entry, pool],
  );

  useEffect(() => setShownAt(performance.now()), [idx, started]);

  const next = (correct: boolean) => {
    if (locked || !entry) return;
    setLocked(true);
    results.current.push({ word: entry.word, correct, ms: performance.now() - shownAt });
    setTimeout(() => {
      setLocked(false);
      if (idx + 1 >= order.length) onDone(results.current);
      else setIdx(idx + 1);
    }, 250);
  };

  if (!started) {
    return (
      <Frame
        dock={
          <button className="wq-btn wq-btn-primary" onClick={() => setStarted(true)} autoFocus>
            {t("Start", "מתחילים")}
          </button>
        }
      >
        <div className="wq-eyebrow">{title}</div>
        <h1 className="wq-prompt">{t(`${order.length} words`, `${order.length} מילים`)}</h1>
        <p className="wq-sub">{intro}</p>
      </Frame>
    );
  }

  return (
    <Frame
      top={
        <>
          <Progress value={idx} max={order.length} label={title} />
          <div className="wq-combo">
            {idx + 1}/{order.length}
          </div>
        </>
      }
      dock={
        <div className="wq-opts" key={idx}>
          {options.map((o) => (
            <button key={o} className="wq-opt" disabled={locked} onClick={() => next(o === entry.word)}>
              {o}
            </button>
          ))}
          <button className="wq-btn wq-btn-link" disabled={locked} onClick={() => next(false)}>
            {t("🤷 Not sure yet", "🤷 עוד לא בטוח/ה")}
          </button>
        </div>
      }
    >
      <div className="wq-eyebrow">{title}</div>
      <Clock key={idx} running={!locked} onTimeout={() => next(false)} />
      <h2 className="wq-prompt">{t("Which word is it?", "איזו מילה זאת?")}</h2>
      <div className="wq-he wq-mu-he-big" dir="rtl" lang="he">
        {heText(entry.he)}
      </div>
    </Frame>
  );
}

// ── Practice: small chunks, step by step ───────────────────────────

/** Per chunk: meet each word, then Hebrew → , English ←, listen, spaced out; a matching game at the end. */
function chunkItems(words: string[]): Item[] {
  const out: Item[] = [];
  words.forEach((w, i) => {
    out.push({ kind: "step", step: "meet", word: w }, { kind: "step", step: "he", word: w });
    if (i >= 1) out.push({ kind: "step", step: "en", word: words[i - 1] });
    if (i >= 2) out.push({ kind: "step", step: "listen", word: words[i - 2] });
  });
  const n = words.length;
  if (n >= 1) out.push({ kind: "step", step: "en", word: words[n - 1] });
  if (n >= 2) out.push({ kind: "step", step: "listen", word: words[n - 2] });
  if (n >= 1) out.push({ kind: "step", step: "listen", word: words[n - 1] });
  if (n >= 2) out.push({ kind: "match", words });
  // No speech on this device: listening becomes another Hebrew → English.
  return canSpeak() ? out : out.map((it) => (it.kind === "step" && it.step === "listen" ? { ...it, step: "en" as Step } : it));
}

const MAX_RETRIES = 2;

function Practice({
  words,
  entries,
  pool,
  save,
  onDone,
  onMeet,
  onStep,
}: {
  /** Steps done out of all steps, for the lesson goal on the teacher's dashboard. */
  onStep: (done: number, total: number) => void;
  words: string[];
  entries: Map<string, WordEntry>;
  pool: WordEntry[];
  save: ReturnType<typeof useSaveAnswer>;
  onDone: () => void;
  /** A word was shown for the first time in this round. */
  onMeet: (word: string) => void;
}) {
  const t = useT();
  const chunks = useMemo(() => {
    const out: string[][] = [];
    for (let i = 0; i < words.length; i += MAKEUP_CHUNK) out.push(words.slice(i, i + MAKEUP_CHUNK));
    return out;
  }, [words]);
  const [items, setItems] = useState<Item[]>(() => chunks.flatMap(chunkItems));
  const [idx, setIdx] = useState(0);
  /** Right answers in a row: three in a row → three choices instead of two. */
  const [streak, setStreak] = useState(0);
  const [result, setResult] = useState<{ ok: boolean; timeout?: boolean; picked?: string } | null>(null);
  const shownAt = useRef(performance.now());
  const fx = useRef<HTMLCanvasElement>(null);
  const sound = save.ref.current.settings.sound;

  const item = items[idx];
  const entry = item?.kind === "step" ? entries.get(item.word) : undefined;
  const choices = streak >= 3 ? 3 : 2;

  const options = useMemo(() => {
    if (!item || item.kind !== "step" || !entry || item.step === "meet") return [];
    const others = decoys(entry, pool, choices - 1);
    const right = item.step === "he" ? heText(entry.he) : entry.word;
    const wrong = others.map((o) => (item.step === "he" ? heText(o.he) : o.word));
    return shuffle([right, ...wrong], Math.random);
    // New options for each item only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, items]);

  useEffect(() => {
    shownAt.current = performance.now();
    // A word that's no longer in the lists: skip it.
    if (item?.kind === "step" && !entry) {
      next();
      return;
    }
    if (item?.kind === "step" && item.step === "listen" && entry) {
      const timer = setTimeout(() => speak(entry.word), 300);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  const next = () => {
    setResult(null);
    onStep(idx + 1, items.length);
    if (idx + 1 >= items.length) onDone();
    else setIdx(idx + 1);
  };

  /** Puts the same step again at the end of this chunk (before its matching game). */
  const again = () => {
    if (!item || item.kind !== "step") return;
    const n = item.retry ?? 0;
    if (n >= MAX_RETRIES) return;
    setItems((cur) => {
      const copy = [...cur];
      let end = copy.findIndex((it, i) => i > idx && it.kind === "match");
      if (end < 0) end = copy.length;
      copy.splice(end, 0, { ...item, retry: n + 1 });
      return copy;
    });
  };

  const answer = (picked: string) => {
    if (!item || item.kind !== "step" || !entry || result) return;
    const right = item.step === "he" ? heText(entry.he) : entry.word;
    const ok = picked === right;
    // Mistakes while practising are part of learning: logged, but only right answers move the word's schedule.
    save.answer(entry.word, `mu-${item.step}:${entry.word}`, ok, performance.now() - shownAt.current, ok);
    playSound(ok ? "good" : "bad", sound);
    setStreak(ok ? streak + 1 : 0);
    setResult({ ok, picked });
    if (ok) {
      if ((streak + 1) % 5 === 0) confetti(fx.current, 40);
      setTimeout(next, 1100);
    } else again();
  };

  const timeout = () => {
    if (!item || item.kind !== "step" || !entry || result) return;
    setResult({ ok: false, timeout: true });
    again();
  };

  if (!item) return null;

  const top = (
    <>
      <Progress value={idx} max={items.length} label={t("Make-up progress", "התקדמות בהשלמה")} />
      <div className={`wq-combo ${streak >= 3 ? "hot" : ""}`}>{streak >= 3 ? `🔥 ${streak}` : t(`${streak} in a row`, `${streak} ברצף`)}</div>
    </>
  );

  if (item.kind === "match") {
    const matchEntries = item.words.map((w) => entries.get(w)).filter((e): e is WordEntry => !!e);
    return (
      <Frame top={top}>
        <MatchScreen
          key={idx}
          entries={matchEntries}
          onDone={(results, ms) => {
            results.forEach((r) => save.answer(r.word, `match:${r.word}`, r.correct, ms / results.length, r.correct));
            playSound("good", sound);
            confetti(fx.current, 50);
            next();
          }}
        />
        <canvas ref={fx} className="wq-fx" />
      </Frame>
    );
  }

  if (!entry) return null;

  if (item.step === "meet") {
    return (
      <Frame
        top={top}
        dock={
          <LockedButton
            ms={2000}
            onClick={() => {
              onMeet(entry.word);
              next();
            }}
          >
            {t("Got it", "הבנתי")}
          </LockedButton>
        }
      >
        <div className="wq-eyebrow">{t("Word", "מילה")}</div>
        <Word key={idx} entry={entry} />
        <div className="wq-he wq-mu-he-big" dir="rtl" lang="he">
          {heText(entry.he)}
        </div>
        <p className="wq-sub">{t("Say it out loud, then tap “Got it”.", "אמרו את המילה בקול, ואז לחצו “הבנתי”.")}</p>
      </Frame>
    );
  }

  const right = item.step === "he" ? heText(entry.he) : entry.word;
  const heOpts = item.step === "he";
  const prompt =
    item.step === "he"
      ? t("What does it mean?", "מה הפירוש?")
      : item.step === "en"
        ? t("Which word is it?", "איזו מילה זאת?")
        : t("Which word did you hear?", "איזו מילה שמעתם?");

  return (
    <Frame
      top={top}
      dock={
        result && !result.ok ? (
          <div className="wq-mu-fix">
            <p className="wq-mu-answer" dir="auto">
              {result.timeout ? t("⏰ Time's up. ", "⏰ נגמר הזמן. ") : "✗ "}
              <b>{entry.word}</b> = <span dir="rtl" lang="he">{heText(entry.he)}</span>
            </p>
            <FixChoice
              hebrew={heOpts}
              options={[right, ...(result.picked && result.picked !== right ? [result.picked] : options.filter((o) => o !== right).slice(0, 1))]}
              onFixed={next}
            />
          </div>
        ) : (
          <div className="wq-opts" key={idx}>
            {options.map((o) => (
              <button
                key={o}
                className={`wq-opt ${heOpts ? "wq-opt-he" : ""} ${result && o === right ? "right" : ""}`}
                dir={heOpts ? "rtl" : undefined}
                lang={heOpts ? "he" : undefined}
                disabled={!!result}
                onClick={() => answer(o)}
              >
                {o}
              </button>
            ))}
          </div>
        )
      }
    >
      <div className="wq-eyebrow">{item.retry ? t("Once more", "עוד פעם") : t("Practice", "תרגול")}</div>
      <Clock key={idx} running={!result} onTimeout={timeout} />
      <h2 className="wq-prompt">{prompt}</h2>
      {item.step === "he" && <Word key={`w${idx}`} entry={entry} say={false} />}
      {item.step === "en" && (
        <div className="wq-he wq-mu-he-big" dir="rtl" lang="he">
          {heText(entry.he)}
        </div>
      )}
      {item.step === "listen" && (
        <button className="wq-mu-listen" onClick={() => speak(entry.word)} aria-label={t("Hear the word again", "לשמוע שוב")}>
          🔊
        </button>
      )}
      {result?.ok && (
        <div className="wq-quick">
          <div className="wq-check-badge" aria-hidden="true">
            ✓
          </div>
          <div className="wq-quick-he">
            {entry.word} = {heText(entry.he)}
          </div>
        </div>
      )}
      <canvas ref={fx} className="wq-fx" />
    </Frame>
  );
}

// ── A make-up round: check → practice → the same check → result ────

export function MakeupRound({
  words,
  pool,
  progress,
  day,
  lessonId,
  onProgress,
  onSaved,
  onGame,
  kind = "makeup",
}: {
  /** make-up: this student's catch-up (checked again next lesson). review: the class's review lesson. */
  kind?: "makeup" | "review";
  /** This student's make-up words still to do today, in order. */
  words: WordEntry[];
  /** Words to take wrong options from. */
  pool: WordEntry[];
  progress: StudentProgress;
  day: string;
  lessonId: string;
  onProgress: (p: StudentProgress) => void;
  /** Called after each saved step that the teacher should see soon. */
  onSaved: () => void;
  onGame?: () => void;
}) {
  const t = useT();
  const save = useSaveAnswer({ progress, day, lessonId, onProgress });
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<"before" | "practice" | "after" | "done">("before");
  const [batch, setBatch] = useState(() => words.slice(0, MAKEUP_ROUND));
  const [before, setBefore] = useState<Score | null>(null);
  const [after, setAfter] = useState<Score | null>(null);
  /** Words finished in this lesson's rounds so far. */
  const [doneWords, setDoneWords] = useState<string[]>([]);
  const review = kind === "review";
  const name = review ? t("Review", "חזרה") : t("Catch-up", "השלמה");
  const nextTime = review
    ? t("Wait for your teacher: the mini-test is coming up.", "חכו למורה: עוד מעט המבחן הקצר.")
    : t("Next lesson's warm-up will check these words once more.", "בחימום של השיעור הבא נבדוק את המילים האלה עוד פעם.");
  const fx = useRef<HTMLCanvasElement>(null);
  const entries = useMemo(() => new Map(pool.concat(words).map((w) => [w.word, w])), [pool, words]);

  const stats = save.ref.current.lesson?.id === lessonId ? save.ref.current.lesson.makeup : undefined;
  const setStats = (change: Partial<NonNullable<LessonStats["makeup"]>>) =>
    save.save(
      save.withStats(save.ref.current, (l) =>
        review
          ? { review: { ...l.review, before: change.before ?? l.review?.before, after: "after" in change ? change.after : l.review?.after } }
          : { makeup: { practised: [], rounds: 0, ...l.makeup, ...change } },
      ),
    );

  useEffect(() => {
    if (phase === "done" && after && before && after.score > before.score) confetti(fx.current, 90);
  }, [phase, after, before]);

  if (!batch.length) {
    return (
      <Frame
        center
        dock={
          onGame && (
            <button className="wq-btn wq-btn-ghost" onClick={onGame}>
              {t("🎮 Review game while you wait", "🎮 משחק חזרה בזמן שמחכים")}
            </button>
          )
        }
      >
        <div className="wq-pulse" aria-hidden="true" />
        <h1 className="wq-prompt">{review ? t("Review done!", "סיימתם את החזרה!") : t("All caught up for today!", "השלמתם הכול להיום!")}</h1>
        <p className="wq-sub">{nextTime}</p>
      </Frame>
    );
  }

  if (phase === "before") {
    return (
      <QuickCheck
        key={`before-${round}`}
        words={batch}
        pool={pool}
        title={review ? t("Review · what do you remember?", "חזרה · מה אתם זוכרים?") : t("Catch-up · what do you know?", "השלמה · מה אתם כבר יודעים?")}
        intro={t(
          "No pressure: tap what you think, or “Not sure yet”. It's fine not to know. That's what we're here for!",
          "בלי לחץ: לחצו מה שנראה לכם, או “עוד לא בטוח/ה”. זה בסדר לא לדעת. בשביל זה אנחנו כאן!",
        )}
        onDone={(r) => {
          const score = { score: r.filter((x) => x.correct).length, total: r.length };
          setBefore(score);
          setStats({ before: score, after: undefined });
          onSaved();
          setPhase("practice");
        }}
      />
    );
  }

  if (phase === "practice") {
    return (
      <Practice
        key={`practice-${round}`}
        words={batch.map((w) => w.word)}
        entries={entries}
        pool={pool}
        save={save}
        onMeet={(w) => {
          const p = save.ref.current;
          // A word met here for the first time counts as a new word learned in this lesson.
          if (!p.words[w])
            save.save(
              save.withStats({ ...p, words: { ...p.words, [w]: newWordState(w, listOf(w) ?? p.listId, day) } }, (l) => ({
                newWords: l.newWords.includes(w) ? l.newWords : [...l.newWords, w],
              })),
            );
        }}
        onStep={(done, total) => {
          // The round is this student's lesson goal: a check at each end, the steps in between.
          const p = save.ref.current;
          const cur = p.lesson?.id === lessonId ? p.lesson : null;
          if (cur?.goalReached) return;
          save.save(save.withStats(p, () => ({ goalTotal: total + 2, done: done + 1 })));
        }}
        onDone={() => {
          onSaved();
          setPhase("after");
        }}
      />
    );
  }

  if (phase === "after") {
    return (
      <QuickCheck
        key={`after-${round}`}
        words={batch}
        pool={pool}
        title={`${name} · ${t("now again", "ועכשיו שוב")}`}
        intro={t("The same words as at the start. Let's see the difference!", "אותן מילים כמו בהתחלה. בואו נראה את ההבדל!")}
        onDone={(r) => {
          r.forEach((x) => save.answer(x.word, `mu-check:${x.word}`, x.correct, x.ms, true));
          const score = { score: r.filter((x) => x.correct).length, total: r.length };
          setAfter(score);
          const done = batch.map((w) => w.word);
          setDoneWords((d) => [...d, ...done]);
          // Make-up: one finished round is the lesson goal. Review: every review word.
          const left = words.filter((w) => !doneWords.includes(w.word) && !done.includes(w.word)).length;
          if (!review || left === 0) save.save(save.withStats(save.ref.current, (l) => ({ goalReached: true, done: l.goalTotal })));
          if (!review) save.save(markPractised(save.ref.current, done, day));
          setStats({ after: score, practised: [...new Set([...(stats?.practised ?? []), ...done])], rounds: (stats?.rounds ?? 0) + 1 });
          onSaved();
          setPhase("done");
        }}
      />
    );
  }

  const rest = words.filter((w) => !doneWords.includes(w.word) && !batch.some((b) => b.word === w.word));
  const better = !!before && !!after && after.score > before.score;
  return (
    <Frame
      center
      dock={
        <>
          {rest.length > 0 && (
            <button
              className="wq-btn wq-btn-primary"
              onClick={() => {
                setBatch(rest.slice(0, MAKEUP_ROUND));
                setBefore(null);
                setAfter(null);
                setRound(round + 1);
                setPhase("before");
              }}
            >
              {t(`Next ${Math.min(MAKEUP_ROUND, rest.length)} words`, `עוד ${Math.min(MAKEUP_ROUND, rest.length)} מילים`)}
            </button>
          )}
          {!rest.length && onGame && (
            <button className="wq-btn wq-btn-ghost" onClick={onGame}>
              {t("🎮 Review game", "🎮 משחק חזרה")}
            </button>
          )}
        </>
      }
    >
      <div className="wq-eyebrow">{name}</div>
      {before && after && (
        <div className="wq-mu-compare">
          <div>
            <div className="wq-label">{t("At the start", "בהתחלה")}</div>
            <div className="wq-mu-num">
              {before.score}/{before.total}
            </div>
          </div>
          <div className="wq-mu-arrow" aria-hidden="true">
            →
          </div>
          <div>
            <div className="wq-label">{t("Now", "עכשיו")}</div>
            <div className="wq-mu-num now">
              {after.score}/{after.total}
            </div>
          </div>
        </div>
      )}
      <p className="wq-test-msg better">
        {better
          ? t("Look how much you learned! 🎉", "תראו כמה למדתם! 🎉")
          : t("Good work. These words take a few times, and you're on your way.", "עבודה טובה. מילים צריכות כמה פעמים, ואתם בדרך.")}
      </p>
      <p className="wq-sub">{nextTime}</p>
      <canvas ref={fx} className="wq-fx" />
    </Frame>
  );
}

// ── Next lesson's warm-up: are last time's make-up words caught up? ──

export function MakeupCheck({
  words,
  pool,
  progress,
  day,
  lessonId,
  onProgress,
  onSaved,
}: {
  words: WordEntry[];
  pool: WordEntry[];
  progress: StudentProgress;
  day: string;
  lessonId: string;
  onProgress: (p: StudentProgress) => void;
  onSaved: () => void;
}) {
  const t = useT();
  const save = useSaveAnswer({ progress, day, lessonId, onProgress });
  return (
    <QuickCheck
      words={words}
      pool={pool}
      title={t("Catch-up check", "בדיקת השלמה")}
      intro={t(
        "Words from your catch-up last lesson. Each one you remember now is caught up!",
        "מילים מההשלמה בשיעור הקודם. כל מילה שתזכרו עכשיו, השלמתם!",
      )}
      onDone={(r) => {
        r.forEach((x) => save.answer(x.word, `mu-check:${x.word}`, x.correct, x.ms, true));
        const score = { score: r.filter((x) => x.correct).length, total: r.length };
        save.save(save.withStats(applyCheck(save.ref.current, r, day), () => ({ makeupCheck: score })));
        playSound(score.score > 0 ? "good" : "bad", progress.settings.sound);
        onSaved();
      }}
    />
  );
}

/** The result of the warm-up check, before the usual warm-up. */
export function CheckResult({ score, onContinue }: { score: Score; onContinue: () => void }) {
  const t = useT();
  const fx = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (score.score > 0) confetti(fx.current, 70);
  }, [score.score]);
  const all = score.score === score.total;
  return (
    <Frame
      center
      dock={
        <button className="wq-btn wq-btn-primary" onClick={onContinue} autoFocus>
          {t("On to the warm-up", "ממשיכים לחימום")}
        </button>
      }
    >
      <div className="wq-eyebrow">{t("Catch-up check", "בדיקת השלמה")}</div>
      <h1 className="wq-big-word wq-test-score">
        {score.score}/{score.total}
      </h1>
      <p className="wq-test-msg better">
        {all
          ? t("You remembered all of them. Caught up! 🎉", "זכרתם את כולן. השלמתם! 🎉")
          : score.score > 0
            ? t(`${score.score} words caught up! The others get another go.`, `השלמתם ${score.score} מילים! האחרות יקבלו עוד הזדמנות.`)
            : t("These words need another go. That's normal, and we'll practise them again.", "המילים האלה צריכות עוד סיבוב. זה רגיל, ונתרגל אותן שוב.")}
      </p>
      <canvas ref={fx} className="wq-fx" />
    </Frame>
  );
}
