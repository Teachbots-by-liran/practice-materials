"use client";

// Lessons in parts (beginner classes): the screens that follow the class rather than the
// student's own pace. The new-words part mirrors the projector; the mini-test compares each
// student only with their own last mini-test.

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { dayKey } from "@/lib/vocab/dates";
import { listOf } from "@/lib/vocab/lists";
import { emptyStats, testTrend, type LessonStats, type TestScore } from "@/lib/vocab/lesson";
import { applyAnswer, FORMAT_WEIGHT, newWordState, shuffle } from "@/lib/vocab/scheduler";
import type { ClozeQuestion, MeaningQuestion, StudentProgress, WordEntry } from "@/lib/vocab/types";
import type { AnswerResult } from "./answer";
import { canSpeak, playSound, speak, confetti } from "./fx";
import { heText, Marked } from "./Marked";
import { ChoiceScreen } from "./Questions";
import { useT } from "./lang";

/** The word's Hebrew meaning plus two other words' meanings. Stable per word. */
export function hebrewOptions(entry: WordEntry, words: WordEntry[]): string[] {
  const others = words.filter((w) => w.word !== entry.word && w.he && heText(w.he) !== heText(entry.he));
  let seed = [...entry.word].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const picked: string[] = [];
  for (let tries = 0; picked.length < 2 && tries < 50 && others.length; tries++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    const he = heText(others[seed % others.length].he);
    if (!picked.includes(he)) picked.push(he);
  }
  return [heText(entry.he), ...picked];
}

/** Stable shuffle of a few options, so they don't move when the screen re-renders. */
function stableOrder<T>(items: T[], key: string): { item: T; original: number }[] {
  let seed = [...key].reduce((n, c) => (n * 33 + c.charCodeAt(0)) >>> 0, 11);
  const rng = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  return shuffle(
    items.map((item, original) => ({ item, original })),
    rng,
  );
}

function Shell({ eyebrow, children, dock, center }: { eyebrow: string; children: React.ReactNode; dock?: React.ReactNode; center?: boolean }) {
  return (
    <div className="wq-app">
      <main className={`wq-stage wq-centered ${center ? "wq-waiting" : ""}`}>
        <div className="wq-eyebrow">{eyebrow}</div>
        {children}
      </main>
      <footer className="wq-dock">{dock}</footer>
    </div>
  );
}

// ── New words: follow the board ────────────────────────────────────

export function TeachScreen({
  entry,
  index,
  total,
  check,
  pool,
  answered,
  onAnswer,
  review = false,
}: {
  /** A review lesson: the words on the board are a recap, not new. */
  review?: boolean;
  entry: WordEntry | undefined;
  index: number;
  total: number;
  /** The teacher asked the class to answer the check question. */
  check: boolean;
  /** Words to take the wrong Hebrew options from. */
  pool: WordEntry[];
  /** This student's answer to this word's check, if given. */
  answered: boolean | undefined;
  onAnswer: (correct: boolean) => void;
}) {
  const t = useT();
  const [picked, setPicked] = useState<number | null>(null);
  const word = entry?.word ?? "";
  // The word is said when it comes up on the board.
  useEffect(() => {
    setPicked(null);
    if (!word || !canSpeak()) return;
    const timer = setTimeout(() => speak(word), 400);
    return () => clearTimeout(timer);
  }, [word]);

  if (!entry) {
    return (
      <Shell center eyebrow={review ? t("Review", "חזרה") : t("New words", "מילים חדשות")}>
        <div className="wq-pulse" aria-hidden="true" />
        <h1 className="wq-prompt">{t("Look at the board", "הסתכלו על הלוח")}</h1>
      </Shell>
    );
  }

  const options = stableOrder(hebrewOptions(entry, pool), entry.word);
  const done = answered !== undefined || picked !== null;
  const right = picked !== null ? picked === 0 : answered;

  return (
    <Shell
      eyebrow={
        review
          ? t(`Review word ${index + 1} of ${total} · look at the board`, `מילה ${index + 1} מתוך ${total} בחזרה · הסתכלו על הלוח`)
          : t(`New word ${index + 1} of ${total} · look at the board`, `מילה חדשה ${index + 1} מתוך ${total} · הסתכלו על הלוח`)
      }
    >
      <div className="wq-word-row">
        {entry.emoji && (
          <span className="wq-emoji" aria-hidden="true">
            {entry.emoji}
          </span>
        )}
        <h1 className="wq-big-word">{entry.word}</h1>
        <span className="wq-pos">{entry.pos}</span>
        {canSpeak() && (
          <button className="wq-speak" onClick={() => speak(entry.word)} aria-label={`Hear "${entry.word}"`}>
            🔊 {t("Hear it", "הקשיבו")}
          </button>
        )}
      </div>
      {!check ? (
        <>
          <div className="wq-he wq-teach-he" dir="rtl" lang="he">
            {heText(entry.he)}
          </div>
          <p className="wq-sentence">
            <Marked text={entry.meet.sentence} />
          </p>
        </>
      ) : (
        <>
          <h2 className="wq-prompt">{t(`What does “${entry.word}” mean?`, `מה הפירוש של “${entry.word}”?`)}</h2>
          <div className="wq-opts wq-teach-opts">
            {options.map(({ item, original }) => {
              const state = !done ? "" : original === 0 ? "right" : picked === original ? "wrong" : "";
              return (
                <button
                  key={original}
                  className={`wq-opt wq-opt-he ${state}`}
                  dir="rtl"
                  lang="he"
                  disabled={done}
                  onClick={() => {
                    setPicked(original);
                    onAnswer(original === 0);
                  }}
                >
                  {item}
                </button>
              );
            })}
          </div>
          {done && (
            <p className={`wq-teach-result ${right ? "ok" : "no"}`} dir={t("ltr", "rtl")}>
              {right ? t("✓ Right! Wait for the next word.", "✓ נכון! חכו למילה הבאה.") : t(`✗ It means: ${heText(entry.he)}`, `✗ הפירוש: ${heText(entry.he)}`)}
            </p>
          )}
        </>
      )}
    </Shell>
  );
}

// ── Waiting for the next part ──────────────────────────────────────

/** A part's start screen, or "wait for the teacher" once this student is done with it. */
export function PartWait({ title, text, onGame, start }: { title: string; text: string; onGame?: () => void; start?: { label: string; onClick: () => void } }) {
  const t = useT();
  return (
    <Shell
      center
      eyebrow={start ? t("Lesson part 1", "חלק 1 בשיעור") : t("Well done", "כל הכבוד")}
      dock={
        start ? (
          <button className="wq-btn wq-btn-primary" onClick={start.onClick} autoFocus>
            {start.label}
          </button>
        ) : (
          onGame && (
            <button className="wq-btn wq-btn-ghost" onClick={onGame}>
              {t("🎮 Review game while you wait", "🎮 משחק חזרה בזמן שמחכים")}
            </button>
          )
        )
      }
    >
      {!start && <div className="wq-pulse" aria-hidden="true" />}
      <h1 className="wq-prompt">{title}</h1>
      <p className="wq-sub">{text}</p>
    </Shell>
  );
}

// ── Mini-test ──────────────────────────────────────────────────────

type TestItem = { entry: WordEntry; q: MeaningQuestion | ClozeQuestion };

/** Today's words twice (Hebrew → English, then a sentence gap), plus two earlier words. */
function buildTest(words: WordEntry[], earlier: WordEntry[], pool: WordEntry[]): TestItem[] {
  const rng = Math.random;
  const heToEn = (e: WordEntry): TestItem => {
    const decoys = shuffle(
      pool.filter((w) => w.word !== e.word && heText(w.he) !== heText(e.he)).map((w) => w.word),
      rng,
    ).slice(0, 3);
    return { entry: e, q: { id: `test-he:${e.word}`, type: "meaning", level: "core", prompt: heText(e.he), options: [e.word, ...decoys], answer: 0 } as MeaningQuestion };
  };
  const cloze = (e: WordEntry): TestItem | null => {
    const qs = e.questions.filter((q): q is ClozeQuestion => q.type === "cloze" && q.level !== "advanced");
    return qs.length ? { entry: e, q: qs[Math.floor(rng() * qs.length)] } : null;
  };
  const first = shuffle(words, rng).map(heToEn);
  const second = shuffle(words, rng)
    .map(cloze)
    .filter((x): x is TestItem => !!x);
  const old = shuffle(earlier, rng).slice(0, 2).map(heToEn);
  return [...first, ...old, ...second];
}

export function MiniTest({
  words,
  earlier,
  pool,
  progress,
  lessonId,
  day,
  onProgress,
  onSaved,
}: {
  words: WordEntry[];
  earlier: WordEntry[];
  pool: WordEntry[];
  progress: StudentProgress;
  lessonId: string;
  day: string;
  onProgress: (p: StudentProgress) => void;
  /** Called once the result is saved (to sync right away). */
  onSaved: () => void;
}) {
  const t = useT();
  const [items] = useState(() => buildTest(words, earlier, pool));
  const [phase, setPhase] = useState<"intro" | "test">("intro");
  const [idx, setIdx] = useState(0);
  const [mark, setMark] = useState<boolean | null>(null);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const score = useRef(0);
  const missed = useRef<string[]>([]);
  const today = useMemo(() => dayKey(), []);

  const answer = (item: TestItem) => (r: AnswerResult) => {
    const p = progressRef.current;
    const word = item.entry.word;
    const s = p.words[word] ?? newWordState(word, listOf(word) ?? p.listId, day);
    const next = applyAnswer(s, { questionId: item.q.id, correct: r.correct, hinted: false, tooFast: false, production: false, weight: FORMAT_WEIGHT[r.format] }, day);
    if (r.correct) score.current++;
    else if (!missed.current.includes(word)) missed.current.push(word);
    const cur: LessonStats = p.lesson?.id === lessonId ? p.lesson : emptyStats(lessonId, new Date().toISOString());
    const last = idx + 1 >= items.length;
    let updated: StudentProgress = {
      ...p,
      words: { ...p.words, [word]: next },
      answers: [...p.answers, { date: today, word, questionId: item.q.id, correct: r.correct, hinted: false, tooFast: false, ms: Math.round(r.ms) }],
      lesson: { ...cur, answers: cur.answers + 1, correct: cur.correct + (r.correct ? 1 : 0), lastAt: new Date().toISOString() },
    };
    if (last) {
      const result: TestScore = { lessonId, date: today, score: score.current, total: items.length, missed: missed.current };
      updated = {
        ...updated,
        tests: [...(updated.tests ?? []).filter((x) => x.lessonId !== lessonId), result],
        lesson: { ...updated.lesson!, test: { score: score.current, total: items.length } },
      };
    }
    playSound(r.correct ? "good" : "bad", p.settings.sound);
    setMark(r.correct);
    onProgress(updated);
    setTimeout(() => {
      setMark(null);
      if (last) onSaved();
      else setIdx(idx + 1);
    }, 900);
  };

  if (phase === "intro") {
    return (
      <Shell
        eyebrow={t("Mini-test", "מבחן קצר")}
        dock={
          <button className="wq-btn wq-btn-primary" onClick={() => setPhase("test")} autoFocus disabled={!items.length}>
            {t("Start", "מתחילים")}
          </button>
        }
      >
        <h1 className="wq-prompt">{t(`${items.length} quick questions`, `${items.length} שאלות קצרות`)}</h1>
        <p className="wq-sub">
          {t(
            "On today's words. No hints this time. You're only compared with yourself: let's see if you beat your last mini-test!",
            "על המילים של היום. בלי רמזים הפעם. משווים רק אתכם לעצמכם: בואו נראה אם תשתפרו מהמבחן הקודם!",
          )}
        </p>
      </Shell>
    );
  }

  const item = items[idx];
  return (
    <div className="wq-app">
      <header className="wq-top wq-top-plain">
        <div className="wq-track" role="progressbar" aria-label="Mini-test progress" aria-valuenow={idx} aria-valuemax={items.length}>
          <div className="wq-fill" style={{ width: `${(idx / items.length) * 100}%` }} />
        </div>
        <div className="wq-combo">
          {idx + 1}/{items.length}
        </div>
      </header>
      <main className="wq-stage" key={idx}>
        <TestQuestion item={item} onAnswer={answer(item)} />
        {mark !== null && (
          <div className="wq-quick">
            <div className={`wq-check-badge ${mark ? "" : "no"}`} aria-hidden="true">
              {mark ? "✓" : "✗"}
            </div>
            {mark ? t("Right", "נכון") : t(`It's “${item.entry.word}”`, `התשובה: ${item.entry.word}`)}
          </div>
        )}
      </main>
      <footer className="wq-dock" id="wq-test-dock" />
    </div>
  );
}

/** One mini-test question: the usual multiple-choice screen, rendered into the page's dock. */
function TestQuestion({ item, onAnswer }: { item: TestItem; onAnswer: (r: AnswerResult) => void }) {
  const t = useT();
  const [dockEl, setDockEl] = useState<HTMLElement | null>(null);
  useEffect(() => setDockEl(document.getElementById("wq-test-dock")), []);
  return (
    <ChoiceScreen
      entry={item.entry}
      q={item.q}
      lockMs={0}
      onAnswer={onAnswer}
      head={() => <div className="wq-eyebrow">{t("Mini-test", "מבחן קצר")}</div>}
      dock={(node) => (dockEl ? createPortal(node, dockEl) : null)}
    />
  );
}

/** The mini-test result, compared only with the student's own last mini-test. */
export function TestResult({ progress, lessonId, pool, onGame }: { progress: StudentProgress; lessonId: string; pool: WordEntry[]; onGame?: () => void }) {
  const t = useT();
  const fx = useRef<HTMLCanvasElement>(null);
  const tests = progress.tests ?? [];
  const now = tests.find((x) => x.lessonId === lessonId);
  const prev = [...tests].reverse().find((x) => x.lessonId !== lessonId && x.date <= (now?.date ?? "9999"));
  const best = tests.filter((x) => x.lessonId !== lessonId).reduce((m, x) => Math.max(m, x.score / Math.max(1, x.total)), 0);
  const trend = now ? testTrend(now, prev) : "first";
  const isBest = !!now && trend !== "first" && now.score / now.total > best;

  useEffect(() => {
    if (trend === "better" || trend === "first") confetti(fx.current, 80);
  }, [trend]);

  const missed = now?.missed ?? [];
  const heOf = new Map(pool.map((w) => [w.word, heText(w.he)]));

  const pct = (s: { score: number; total: number }) => Math.round((s.score / Math.max(1, s.total)) * 100);
  const message = {
    first: t("Your first mini-test! Next time, try to beat this score.", "המבחן הקצר הראשון שלכם! בפעם הבאה, נסו לשפר את התוצאה."),
    better: t("Better than last time! Your hard work is paying off. 🎉", "יותר טוב מהפעם הקודמת! העבודה שלכם משתלמת. 🎉"),
    same: t("Same as last time. Steady work!", "כמו בפעם הקודמת. עבודה יציבה!"),
    worse: t(
      "This one was harder. That's normal with new words. They'll come back next lesson, and you'll get them.",
      "הפעם היה קשה יותר. זה רגיל עם מילים חדשות. הן יחזרו בשיעור הבא, ואתם תצליחו.",
    ),
  }[trend];

  return (
    <div className="wq-app">
      <main className="wq-stage wq-centered wq-waiting">
        <div className="wq-eyebrow">{t("Mini-test", "מבחן קצר")}</div>
        {now ? (
          <>
            <h1 className="wq-big-word wq-test-score">
              {now.score}/{now.total}
            </h1>
            {isBest && <div className="wq-best">{t("🏆 Your best so far!", "🏆 השיא שלכם!")}</div>}
            <p className={`wq-test-msg ${trend}`}>{message}</p>
            {prev && (
              <p className="wq-sub">
                {t(`Last time: ${prev.score}/${prev.total} (${pct(prev)}%) → today: ${pct(now)}%`, `בפעם הקודמת: ${prev.score}/${prev.total} (${pct(prev)}%) ← היום: ${pct(now)}%`)}
              </p>
            )}
            {missed.length > 0 && (
              <div>
                <div className="wq-label">{t("Words to look at again", "מילים לחזור עליהן")}</div>
                <div className="wq-again">
                  {missed.map((w) => (
                    <span key={w}>
                      {w}
                      {heOf.get(w) ? ` = ${heOf.get(w)}` : ""}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <p className="wq-sub">{t("Wait for your teacher.", "חכו למורה.")}</p>
          </>
        ) : (
          <p className="wq-sub">{t("Saving…", "שומרים…")}</p>
        )}
      </main>
      <footer className="wq-dock">
        {onGame && (
          <button className="wq-btn wq-btn-ghost" onClick={onGame}>
            {t("🎮 Review game while you wait", "🎮 משחק חזרה בזמן שמחכים")}
          </button>
        )}
      </footer>
      <canvas ref={fx} className="wq-fx" />
    </div>
  );
}
