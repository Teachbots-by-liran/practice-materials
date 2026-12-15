"use client";

// The projector view of a lesson in parts: big, readable from the back of the room, and with
// the teacher's controls along the bottom. Shows class totals only, never a student's score.

import { useCallback, useEffect, useState } from "react";
import { canSpeak, speak } from "@/components/word-quest/fx";
import type { Live } from "../live/LiveBoard";
import { checkResults, partLabel, PartsBar, present, useLessonControl, WordsControl } from "../live/PartsControl";

const POLL_MS = 1500;

/** "1. לצאת 2. לצאת לבלות" → "לצאת; לצאת לבלות" */
const heText = (he: string) => he.replace(/^\s*1\.\s*/, "").replace(/\s+\d\.\s*/g, "; ").trim();

/** The example sentence with its {marked} word in bold. */
function Sentence({ text }: { text: string }) {
  const parts = text.split(/\{([^}]+)\}/);
  return (
    <p className="text-3xl md:text-4xl text-gray-700 leading-snug max-w-5xl text-center">
      {parts.map((p, i) => (i % 2 ? <b key={i} className="text-indigo-700">{p}</b> : <span key={i}>{p}</span>))}
    </p>
  );
}

function Bar({ value, total, label }: { value: number; total: number; label: string }) {
  const pct = total ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
    <div className="w-full max-w-4xl">
      <div className="h-10 rounded-full bg-gray-200 overflow-hidden">
        <div className="h-full rounded-full bg-indigo-600 transition-all duration-700" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 text-center text-2xl text-gray-700">{label}</div>
    </div>
  );
}

export function ProjectorBoard({ classId }: { classId: string }) {
  const [live, setLive] = useState<Live | null>(null);
  const [reveal, setReveal] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/teacher/live?classId=${encodeURIComponent(classId)}`, { cache: "no-store" });
      if (r.ok) setLive((await r.json()) as Live);
    } catch {}
  }, [classId]);
  const control = useLessonControl(classId, load);

  useEffect(() => {
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  const lesson = live?.lesson;
  const index = lesson?.teach?.index ?? 0;
  const check = !!lesson?.teach?.check;
  // A new word or a new check question starts with the results hidden.
  useEffect(() => setReveal(false), [index, check]);

  let body: React.ReactNode;
  if (!live) body = <p className="text-3xl text-gray-500">Loading…</p>;
  else if (!lesson) body = <p className="text-4xl text-gray-500">No lesson is running.</p>;
  else if (!lesson.part) body = <p className="text-3xl text-gray-500">This lesson isn&apos;t in parts (only beginner classes are).</p>;
  else {
    const here = present(live.students);
    const label = partLabel(lesson.part, lesson);
    const review = lesson.mode === "review";
    const title = (
      <h1 className="text-5xl md:text-6xl font-extrabold text-gray-900 text-center">
        <span dir="rtl" lang="he">
          {label.he}
        </span>
      </h1>
    );

    if (lesson.part === "words") {
      const w = live.words[index];
      const { answered, right } = checkResults(live.students, w?.word);
      body = !w ? (
        <p className="text-4xl text-gray-500">{review ? "No review words." : "No new words today."}</p>
      ) : !check ? (
        <div className="flex flex-col items-center gap-6">
          <div className="text-2xl text-gray-500 tabular-nums">
            {index + 1} / {live.words.length}
          </div>
          {w.emoji && <div className="text-[9rem] leading-none">{w.emoji}</div>}
          <div className="flex items-baseline gap-5">
            <h1 className="text-8xl md:text-9xl font-extrabold text-gray-900 tracking-tight">{w.word}</h1>
            <span className="text-3xl text-gray-500 italic">{w.pos}</span>
          </div>
          <div className="text-5xl md:text-6xl font-bold text-indigo-800" dir="rtl" lang="he">
            {heText(w.he)}
          </div>
          <Sentence text={w.sentence} />
          {canSpeak() && (
            <button onClick={() => speak(w.word)} className="rounded-2xl bg-indigo-100 text-indigo-900 text-2xl font-semibold px-6 py-3 hover:bg-indigo-200">
              🔊 Hear it
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-8 w-full">
          <div className="text-4xl text-gray-700" dir="rtl" lang="he">
            ענו במחשב: מה הפירוש של
          </div>
          <h1 className="text-8xl font-extrabold text-gray-900">{w.word}?</h1>
          <Bar value={answered} total={here.length} label={`${answered} / ${here.length} answered · ענו`} />
          {reveal ? (
            <div className="text-center">
              <div className="text-7xl font-extrabold text-green-700">{answered ? Math.round((right / answered) * 100) : 0}% ✓</div>
              <div className="mt-3 text-5xl font-bold text-indigo-800" dir="rtl" lang="he">
                {w.word} = {heText(w.he)}
              </div>
            </div>
          ) : (
            <button onClick={() => setReveal(true)} className="rounded-2xl bg-gray-900 text-white text-2xl font-semibold px-8 py-4 hover:bg-gray-700">
              Show results
            </button>
          )}
        </div>
      );
    } else if (lesson.part === "practice" && review) {
      // Review practice: each student's own step-by-step round. The words aren't shown, so the checks stay honest.
      const finished = here.filter((s) => s.stats?.review?.after).length;
      body = (
        <div className="flex flex-col items-center gap-10 w-full">
          {title}
          <p className="text-3xl text-gray-600 text-center" dir="rtl" lang="he">
            חוזרים על {live.words.length} מילים, צעד אחרי צעד. בסוף נראה כמה התקדמתם!
          </p>
          {here.length > 0 && <Bar value={finished} total={here.length} label={`${finished} / ${here.length} finished the review · סיימו`} />}
        </div>
      );
    } else if (lesson.part === "practice") {
      const goal = here.reduce((n, s) => n + (s.stats?.goalTotal ?? 0), 0);
      const done = here.reduce((n, s) => n + (s.stats?.goalReached ? s.stats.goalTotal : (s.stats?.done ?? 0)), 0);
      const reached = here.filter((s) => s.stats?.goalReached).length;
      body = (
        <div className="flex flex-col items-center gap-10 w-full">
          {title}
          <p className="text-3xl text-gray-600 text-center" dir="rtl" lang="he">
            תרגלו את המילים של היום. כל הכיתה ביחד, עד המטרה!
          </p>
          <Bar value={done} total={goal} label={`The class: ${goal ? Math.round((done / goal) * 100) : 0}% · ${reached} of ${here.length} reached the goal 🎯`} />
          <div className="flex flex-wrap justify-center gap-4">
            {live.words.map((w) => (
              <span key={w.word} className="rounded-2xl border-2 border-gray-200 bg-white px-5 py-3 text-3xl">
                {w.emoji} <b>{w.word}</b>{" "}
                <span className="text-indigo-800" dir="rtl" lang="he">
                  {heText(w.he)}
                </span>
              </span>
            ))}
          </div>
        </div>
      );
    } else if (lesson.part === "test") {
      const finished = here.filter((s) => s.stats?.test).length;
      body = (
        <div className="flex flex-col items-center gap-10 w-full">
          {title}
          <p className="text-3xl text-gray-600 text-center" dir="rtl" lang="he">
            בלי רמזים. נסו לשפר את התוצאה שלכם מהפעם הקודמת!
          </p>
          <Bar value={finished} total={here.length} label={`${finished} / ${here.length} finished · סיימו`} />
        </div>
      );
    } else {
      const answers = here.reduce((n, s) => n + (s.stats?.answers ?? 0), 0);
      body = (
        <div className="flex flex-col items-center gap-10">
          {title}
          <p className="text-3xl text-gray-600 text-center" dir="rtl" lang="he">
            חוזרים על מילים משיעורים קודמים.
          </p>
          <div className="text-4xl font-bold text-gray-800 tabular-nums">{answers} answers so far · תשובות</div>
          {live.words.length > 0 && (
            <div className="text-center">
              <div className="text-2xl text-gray-500" dir="rtl" lang="he">
                {review ? `היום נחזור על ${live.words.length} מילים:` : `היום נלמד ${live.words.length} מילים חדשות:`}
              </div>
              <div className="mt-2 text-7xl">{live.words.map((w) => w.emoji ?? "❔").join(" ")}</div>
            </div>
          )}
        </div>
      );
    }
  }

  const partMinutes = lesson?.partAt && live ? Math.floor((Date.parse(live.now) - Date.parse(lesson.partAt)) / 60_000) : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white">
      <main className="flex-1 overflow-auto flex items-center justify-center p-8">{body}</main>
      {lesson?.part && live && (
        <footer className="bg-gray-900 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <PartsBar lesson={lesson} busy={control.busy} send={control.send} />
            {partMinutes !== null && <span className="text-sm text-gray-400">{partMinutes} min in this part</span>}
          </div>
          {lesson.part === "words" && (
            <WordsControl lesson={lesson} words={live.words} students={live.students} busy={control.busy} send={control.send} dark />
          )}
          <a href={`/teacher/class/${classId}/live`} className="text-sm text-gray-400 hover:text-white">
            Dashboard
          </a>
        </footer>
      )}
    </div>
  );
}
