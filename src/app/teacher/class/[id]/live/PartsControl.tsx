"use client";

// Lessons in parts (beginner classes): the teacher's controls, on the live dashboard and on the
// projector board. Moving the class takes effect on students' screens within a few seconds.

import { useState } from "react";
import type { BoardWord, LiveStudent } from "@/lib/server/repo";
import { LESSON_PARTS, type Lesson, type LessonPart } from "@/lib/vocab/lesson";

export const PART_LABEL: Record<LessonPart, { title: string; he: string; hint: string }> = {
  warmup: { title: "1 · Warm-up", he: "חימום", hint: "Each student reviews words from earlier lessons." },
  words: { title: "2 · New words", he: "מילים חדשות", hint: "You present today's words on the board; screens follow along." },
  practice: { title: "3 · Practice", he: "תרגול", hint: "Each student practises today's words at their own pace." },
  test: { title: "4 · Mini-test", he: "מבחן קצר", hint: "A short test; each student is compared with their own last one." },
};

/** Labels for a part; a review lesson's second part recaps words instead of teaching new ones. */
export function partLabel(p: LessonPart, lesson?: Pick<Lesson, "mode"> | null) {
  if (p === "words" && lesson?.mode === "review")
    return { title: "2 · Review words", he: "חזרה על מילים", hint: "You go over the chosen words on the board; screens follow along." };
  if (p === "practice" && lesson?.mode === "review")
    return { ...PART_LABEL.practice, hint: "Each student practises the review words step by step, with a check at the start and end." };
  return PART_LABEL[p];
}

/** A change the teacher makes: move the class to a part, or a word / check on the board. */
export type ControlBody = { part?: LessonPart; index?: number; check?: boolean; makeup?: { studentId: string; on: boolean } };

export function useLessonControl(classId: string, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const send = async (body: ControlBody) => {
    setBusy(true);
    try {
      await fetch("/api/teacher/lesson-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId, ...body }),
      });
    } finally {
      setBusy(false);
      onDone();
    }
  };
  return { busy, send };
}

/** Students' answers to the check question for one word. */
export function checkResults(students: LiveStudent[], word: string | undefined) {
  const answers = word ? students.map((s) => s.stats?.checks?.[word]).filter((x): x is boolean => x !== undefined) : [];
  return { answered: answers.length, right: answers.filter(Boolean).length };
}

/** Students who are signed in to this lesson. */
export const present = (students: LiveStudent[]) => students.filter((s) => s.stats);

export function PartsBar({ lesson, busy, send }: { lesson: Lesson; busy: boolean; send: (b: ControlBody) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {LESSON_PARTS.map((p) => {
        const on = lesson.part === p;
        return (
          <button
            key={p}
            disabled={busy || on}
            onClick={() => send({ part: p })}
            title={partLabel(p, lesson).hint}
            className={`rounded-xl px-4 py-2 text-sm font-semibold border transition ${
              on ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-gray-300 text-gray-800 hover:border-indigo-400 hover:text-indigo-700"
            } disabled:cursor-default`}
          >
            {partLabel(p, lesson).title}
          </button>
        );
      })}
    </div>
  );
}

/** The new-words part: which word is on the board, and the check question after it. */
export function WordsControl({
  lesson,
  words,
  students,
  busy,
  send,
  dark = false,
}: {
  lesson: Lesson;
  words: BoardWord[];
  students: LiveStudent[];
  busy: boolean;
  send: (b: ControlBody) => void;
  dark?: boolean;
}) {
  const index = lesson.teach?.index ?? 0;
  const check = !!lesson.teach?.check;
  const word = words[index];
  const { answered, right } = checkResults(students, word?.word);
  const here = present(students).length;
  const btn = dark
    ? "rounded-xl px-4 py-2 text-sm font-semibold bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
    : "rounded-xl px-4 py-2 text-sm font-semibold border border-gray-300 bg-white text-gray-800 hover:border-indigo-400 disabled:opacity-40";
  const primary = "rounded-xl px-4 py-2 text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40";
  const last = index >= words.length - 1;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button className={btn} disabled={busy || index === 0} onClick={() => send({ index: index - 1, check: false })}>
        ‹ Back
      </button>
      <span className={`px-2 text-sm tabular-nums ${dark ? "text-indigo-100" : "text-gray-700"}`}>
        Word {Math.min(index + 1, words.length)} of {words.length}
        {word ? (
          <>
            : <b>{word.word}</b>
          </>
        ) : null}
      </span>
      {!check ? (
        <button className={primary} disabled={busy || !word} onClick={() => send({ index, check: true })}>
          Ask the class ✓?
        </button>
      ) : (
        <span className={`rounded-xl px-3 py-2 text-sm ${dark ? "bg-white/10 text-white" : "bg-indigo-50 text-indigo-900"}`}>
          {answered}/{here} answered{answered ? ` · ${Math.round((right / answered) * 100)}% right` : ""}
        </span>
      )}
      {!last ? (
        <button className={check ? primary : btn} disabled={busy} onClick={() => send({ index: index + 1, check: false })}>
          Next word ›
        </button>
      ) : (
        <button className={check ? primary : btn} disabled={busy} onClick={() => send({ part: "practice" })}>
          Done: start practice ›
        </button>
      )}
    </div>
  );
}
