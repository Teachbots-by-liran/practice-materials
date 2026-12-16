// Lessons: the app is used in class, during a lesson the teacher starts and ends.
//
// Spacing counts in lessons, not calendar days. Each lesson has a "lesson day": the
// scheduler's date, one day later than the previous lesson's. A word due "in 2 days"
// comes back two lessons later, and holidays don't pile up reviews.

import { addDays } from "./dates";
import type { Pace } from "./types";

/**
 * Beginner classes: the lesson runs in parts the teacher moves through, the same part for everyone.
 *  warmup   – each student reviews words from earlier lessons
 *  words    – the teacher presents today's words on the projector; screens follow along
 *  practice – each student practises today's words at their own pace
 *  test     – a short mini-test; each student is compared only with their own past scores
 */
export type LessonPart = "warmup" | "words" | "practice" | "test";
export const LESSON_PARTS: LessonPart[] = ["warmup", "words", "practice", "test"];

/** The new-words part: which word is on the board, and whether the class is answering its check question. */
export interface TeachState {
  index: number;
  check: boolean;
}

/** A running lesson, stored on the class. */
export interface Lesson {
  id: string;
  startedAt: string; // ISO time
  /** The scheduler's date for this lesson. */
  day: string;
  /** New words per student, set by the teacher. null = automatic per student. */
  newWords: number | null;
  /** Per-student overrides of the number of new words. */
  goals: Record<string, number>;
  /** Lessons in parts (beginner classes). Missing: everyone works on their own the whole lesson. */
  part?: LessonPart;
  partAt?: string;
  /** Today's new words, the same for the whole class (lessons in parts). */
  words?: string[];
  teach?: TeachState;
  /** A review lesson: the words are ones the teacher chose to recap, not new ones. */
  mode?: "review";
  /** Students the teacher put on make-up, with their make-up words (lessons in parts). */
  makeup?: Record<string, string[]>;
}

/** The last lesson that ended, so the next one continues the lesson count. */
export interface PastLesson {
  id: string;
  day: string;
  startedAt: string;
  endedAt: string;
}

/** A lesson that ended, with the report the teacher sees. */
export interface LessonRecord {
  id: string;
  classId: string;
  day: string;
  startedAt: string;
  endedAt: string;
  /** Saved a few minutes after the lesson, once every student's last answers have synced. */
  snapshot: LessonReport | null;
}

export interface LessonReport {
  students: { id: string; nickname: string; stats: LessonStats | null }[];
  /** Words the class got wrong most often in this lesson. */
  hardest: WordTrouble[];
}

export interface WordTrouble {
  word: string;
  he: string;
  /** Wrong answers, and how many different students made them. */
  wrong: number;
  students: number;
  tries: number;
}

/** The lesson's date in Israel (answers are saved with the student's local date). */
export function lessonDate(startedAt: string): string {
  return new Date(startedAt).toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
}

/** What a student's app knows about the running lesson. */
export interface LessonInfo {
  id: string;
  day: string;
  startedAt: string;
  /** New words for this student, set by the teacher. null = the app decides. */
  goalNew: number | null;
  /** Lessons in parts: the part the class is in, today's words and the board. */
  part?: LessonPart;
  words?: string[];
  teach?: TeachState;
  /** A review lesson: today's words are a recap the teacher chose. */
  mode?: "review";
  /** This student is on make-up: their words, instead of the class practice. */
  makeup?: string[];
}

/** A mini-test result, kept so the next one can be compared with it. */
export interface TestScore {
  lessonId: string;
  date: string;
  score: number;
  total: number;
  /** Words answered wrong, to look at again. */
  missed?: string[];
}

/** One student's work in the current lesson, saved with their progress for the live dashboard. */
export interface LessonStats {
  id: string;
  /** Items in the lesson-goal round, and how many are done. */
  goalTotal: number;
  done: number;
  goalReached: boolean;
  answers: number;
  correct: number;
  hints: number;
  tooFast: number;
  newWords: string[];
  /** Last answer or step, ISO time. */
  lastAt: string;
  /** Lessons in parts: answers to the check question after each word on the board (word → right?). */
  checks?: Record<string, boolean>;
  /** Lessons in parts: the mini-test, once finished. */
  test?: { score: number; total: number };
  /** Make-up in this lesson: words practised, and the checks at the start and end of the last round. */
  makeup?: { practised: string[]; before?: Score; after?: Score; rounds: number };
  /** A review lesson's practice: the check at the start and end of the last round. */
  review?: { before?: Score; after?: Score };
  /** The warm-up check of last lesson's make-up words. */
  makeupCheck?: Score;
}

export interface Score {
  score: number;
  total: number;
}

const score = (s: Score | undefined) => (s ? `${s.score}/${s.total}` : "–");

/** Make-up and review work in a lesson, in words for the teacher's report. Empty if there was none. */
export function extraWork(stats: LessonStats | null | undefined): string[] {
  if (!stats) return [];
  const out: string[] = [];
  if (stats.makeupCheck) out.push(`Caught-up check: ${score(stats.makeupCheck)} remembered`);
  const m = stats.makeup;
  if (m && (m.practised.length || m.before))
    out.push(`Make-up: ${m.practised.length} ${m.practised.length === 1 ? "word" : "words"} · check ${score(m.before)} → ${score(m.after)}`);
  if (stats.review?.before) out.push(`Review: check ${score(stats.review.before)} → ${score(stats.review.after)}`);
  return out;
}

/** A lesson started within this many hours of the previous one counts as the same lesson day. */
const SAME_LESSON_HOURS = 3;

export function nextLessonDay(prev: PastLesson | null | undefined, today: string, now: Date): string {
  if (!prev) return today;
  const hoursSince = (now.getTime() - new Date(prev.startedAt).getTime()) / 3_600_000;
  return hoursSince < SAME_LESSON_HOURS ? prev.day : addDays(prev.day, 1);
}

export function lessonInfo(lesson: Lesson | null | undefined, studentId: string): LessonInfo | null {
  if (!lesson) return null;
  const info: LessonInfo = { id: lesson.id, day: lesson.day, startedAt: lesson.startedAt, goalNew: lesson.goals[studentId] ?? lesson.newWords };
  if (lesson.part) Object.assign(info, { part: lesson.part, words: lesson.words ?? [], teach: lesson.teach ?? { index: 0, check: false } });
  if (lesson.part && lesson.mode) info.mode = lesson.mode;
  const makeup = lesson.makeup?.[studentId];
  if (makeup) info.makeup = makeup;
  return info;
}

/**
 * Today's words for a class in a lesson in parts: the next words in the list that most of the
 * class hasn't started yet, so students who missed a lesson don't pull everyone back.
 */
export function classWords(list: { words: { word: string }[] }, progress: { words: Record<string, unknown> }[], count: number): string[] {
  const active = progress.filter((p) => Object.keys(p.words).length > 0);
  const startedBy = (w: string) => active.filter((p) => p.words[w]).length;
  return list.words
    .map((w) => w.word)
    .filter((w) => active.length === 0 || startedBy(w) * 2 < active.length)
    .slice(0, Math.max(0, count));
}

/** How a mini-test went compared with the student's last one. */
export type TestTrend = "first" | "better" | "same" | "worse";

export function testTrend(now: { score: number; total: number }, prev: { score: number; total: number } | null | undefined): TestTrend {
  if (!prev || !prev.total) return "first";
  const a = now.score / Math.max(1, now.total);
  const b = prev.score / prev.total;
  if (Math.abs(a - b) < 0.05) return "same";
  return a > b ? "better" : "worse";
}

/** New words for a lesson when the teacher hasn't set a number: fewer for beginners and when it's hard going. */
export function autoNewWords(opts: { beginner: boolean; pace: Pace; accuracy: number | null; unseen: number }): number {
  let n = opts.beginner ? 5 : 6;
  if (opts.pace === "steady") n -= 2;
  if (opts.pace === "boost") n += 2;
  if (opts.accuracy !== null && opts.accuracy < 0.6) n = Math.min(n, 3);
  return Math.max(0, Math.min(n, opts.unseen));
}

export function emptyStats(id: string, now: string): LessonStats {
  return { id, goalTotal: 0, done: 0, goalReached: false, answers: 0, correct: 0, hints: 0, tooFast: 0, newWords: [], lastAt: now };
}

export type LiveStatus = "not-started" | "working" | "idle" | "goal-reached";

/** No answer for this long counts as idle. */
export const IDLE_MS = 3 * 60_000;

export function liveStatus(stats: LessonStats | null, now: Date): LiveStatus {
  if (!stats) return "not-started";
  if (now.getTime() - new Date(stats.lastAt).getTime() > IDLE_MS) return "idle";
  return stats.goalReached ? "goal-reached" : "working";
}

/** Reasons to go and help a student, from this lesson's answers. */
export function strugglingReasons(stats: LessonStats | null): string[] {
  if (!stats) return [];
  const out: string[] = [];
  if (stats.answers >= 6 && stats.correct / stats.answers < 0.6) out.push(`low accuracy (${Math.round((stats.correct / stats.answers) * 100)}%)`);
  if (stats.tooFast >= 3) out.push(`guessing (${stats.tooFast} too-fast answers)`);
  if (stats.hints >= 4) out.push(`${stats.hints} hints`);
  return out;
}
