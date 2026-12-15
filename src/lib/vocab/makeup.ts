// Make-up: a lighter track for students who fell behind, switched on per student by the teacher.
//
// Which words: words the class has covered that this student never started, and words
// they keep getting wrong, in course order (oldest first).
// When a word counts as caught up: not in the same session. A word practised in make-up
// is "pending" until the next lesson's warm-up checks it once, with no help.

import type { StudentProgress, WordList } from "./types";

export interface MakeupWord {
  /** pending: practised, waiting for the check. again: got the check wrong, back on the list. */
  status: "pending" | "caught-up" | "again";
  /** Lesson day it was practised (pending) or checked. */
  day: string;
  /** When it was set (ISO time): the newest wins when two devices disagree. */
  at: string;
}

/** Words in one make-up round: two chunks of four. */
export const MAKEUP_ROUND = 8;
export const MAKEUP_CHUNK = 4;
/** At most this many words on a student's make-up list in one lesson. */
export const MAKEUP_MAX = 24;
/** Seconds per make-up question: long, but still a clock. */
export const MAKEUP_SECONDS = 25;

/** Words most of the class has started: the class has covered them. */
export function coveredWords(list: WordList, classProgress: { words: Record<string, unknown> }[]): Set<string> {
  const active = classProgress.filter((p) => Object.keys(p.words).length > 0);
  if (!active.length) return new Set();
  return new Set(list.words.map((w) => w.word).filter((w) => active.filter((p) => p.words[w]).length * 2 >= active.length));
}

/** Words the student is shaky on: wrong last time, wrong again and again, or missed in a recent mini-test. */
export function shakyWords(p: StudentProgress): Set<string> {
  const missed = new Set((p.tests ?? []).slice(-3).flatMap((t) => t.missed ?? []));
  const out = new Set<string>();
  for (const s of Object.values(p.words)) {
    const caughtUp = p.makeup?.[s.word]?.status === "caught-up";
    if (s.lastCorrect === false) out.add(s.word);
    else if (caughtUp) continue;
    else if ((s.lapses >= 2 && s.stage !== "mastered") || missed.has(s.word)) out.add(s.word);
  }
  return out;
}

/**
 * A student's make-up list: covered words of the main list they never started, plus words they're
 * shaky on in any list, in course order. Words already practised in make-up this lesson day are left out.
 */
export function makeupWords(opts: {
  main: WordList;
  /** Every list, in course order. */
  lists: WordList[];
  student: StudentProgress | null;
  classProgress: StudentProgress[];
  day: string;
  max?: number;
}): string[] {
  const p = opts.student;
  const covered = coveredWords(opts.main, opts.classProgress);
  const shaky = p ? shakyWords(p) : new Set<string>();
  const out: string[] = [];
  const seen = new Set<string>();
  for (const list of opts.lists) {
    for (const { word } of list.words) {
      if (seen.has(word)) continue;
      seen.add(word);
      if (p?.makeup?.[word]?.status === "pending" && p.makeup[word].day === opts.day) continue;
      const missed = list.id === opts.main.id && covered.has(word) && !p?.words[word];
      if (missed || shaky.has(word)) out.push(word);
    }
  }
  return out.slice(0, opts.max ?? MAKEUP_MAX);
}

/** Make-up words waiting for their check: practised on an earlier lesson day. */
export function pendingCheck(p: StudentProgress, day: string): string[] {
  return Object.entries(p.makeup ?? {})
    .filter(([, m]) => m.status === "pending" && m.day < day)
    .map(([w]) => w);
}

/** Marks words practised in make-up today: they wait for the next lesson's check. */
export function markPractised(p: StudentProgress, words: string[], day: string, at = new Date().toISOString()): StudentProgress {
  const makeup = { ...p.makeup };
  for (const w of words) makeup[w] = { status: "pending", day, at };
  return { ...p, makeup };
}

/** The check in the next lesson's warm-up: right → caught up; wrong → back on the make-up list. */
export function applyCheck(
  p: StudentProgress,
  results: { word: string; correct: boolean }[],
  day: string,
  at = new Date().toISOString(),
): StudentProgress {
  const makeup = { ...p.makeup };
  for (const r of results) makeup[r.word] = { status: r.correct ? "caught-up" : "again", day, at };
  return { ...p, makeup };
}

export function mergeMakeup(
  a: Record<string, MakeupWord> | undefined,
  b: Record<string, MakeupWord> | undefined,
): Record<string, MakeupWord> | undefined {
  if (!a) return b;
  if (!b) return a;
  const out = { ...a };
  for (const [w, m] of Object.entries(b)) {
    const cur = out[w];
    if (!cur || m.at > cur.at) out[w] = m;
  }
  return out;
}

// ── Review lessons: the teacher picks words for the whole class to recap ──

export interface ReviewWord {
  word: string;
  emoji?: string;
  he: string;
  /** Students who have started the word. */
  started: number;
  /** Students who are shaky on it. */
  trouble: number;
}

/** Words suggested for a review lesson when the teacher hasn't picked any yet. */
export const REVIEW_SUGGESTED = 8;
/** At most this many words in one review lesson. */
export const REVIEW_MAX = 16;

/**
 * Words the class could review, by list in course order: every word at least one student has started,
 * with how many students are shaky on it. The suggestion is the words most students are shaky on.
 */
export function reviewCandidates(
  lists: WordList[],
  classProgress: StudentProgress[],
): { lists: { id: string; title: string; words: ReviewWord[] }[]; suggested: string[] } {
  const shaky = classProgress.map(shakyWords);
  const seen = new Set<string>();
  const out: { id: string; title: string; words: ReviewWord[] }[] = [];
  for (const l of lists) {
    const words: ReviewWord[] = [];
    for (const w of l.words) {
      if (seen.has(w.word)) continue;
      seen.add(w.word);
      const started = classProgress.filter((p) => p.words[w.word]).length;
      if (!started) continue;
      words.push({ word: w.word, emoji: w.emoji, he: w.he, started, trouble: shaky.filter((s) => s.has(w.word)).length });
    }
    if (words.length) out.push({ id: l.id, title: l.title, words });
  }
  const all = out.flatMap((l) => l.words);
  const suggested = all
    .map((w, i) => ({ w, i }))
    .filter(({ w }) => w.trouble > 0)
    .sort((a, b) => b.w.trouble - a.w.trouble || a.i - b.i)
    .slice(0, REVIEW_SUGGESTED)
    .map(({ w }) => w.word);
  return { lists: out, suggested };
}
