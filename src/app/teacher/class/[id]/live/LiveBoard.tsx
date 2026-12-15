"use client";

import { useCallback, useEffect, useState } from "react";
import type { BoardWord, LiveStudent } from "@/lib/server/repo";
import { testTrend, type Lesson, type WordTrouble } from "@/lib/vocab/lesson";
import { partLabel, PartsBar, useLessonControl, WordsControl, type ControlBody } from "./PartsControl";
import { ReviewPicker } from "./ReviewPicker";

export interface Live {
  className: string;
  beginner: boolean;
  lesson: Lesson | null;
  students: LiveStudent[];
  board: WordTrouble[];
  words: BoardWord[];
  now: string;
}

const TREND = { first: "first", better: "↑ better", same: "= same", worse: "↓ lower" } as const;

/** A student's catch-up: how far behind, and the make-up switch. */
function MakeupCell({ student: s, busy, send }: { student: LiveStudent; busy: boolean; send: (b: ControlBody) => void }) {
  const mu = s.stats?.makeup;
  const check = s.stats?.makeupCheck;
  const toggle = (on: boolean) => send({ makeup: { studentId: s.id, on } });
  return (
    <div className="space-y-1">
      {s.makeup ? (
        <>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-amber-100 text-amber-900 text-xs font-semibold px-2 py-0.5">On make-up</span>
            <button disabled={busy} onClick={() => toggle(false)} className="text-xs text-indigo-700 underline disabled:opacity-50">
              Back to class
            </button>
          </div>
          <div className="text-xs text-gray-600">
            {mu?.practised.length ?? 0}/{s.makeup.words} words done
            {mu?.before && mu.after ? ` · check ${mu.before.score}/${mu.before.total} → ${mu.after.score}/${mu.after.total}` : mu?.before ? ` · started at ${mu.before.score}/${mu.before.total}` : ""}
          </div>
        </>
      ) : s.behind > 0 ? (
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-gray-700">{s.behind === 1 ? "1 word" : `${s.behind} words`}</span>
          <button
            disabled={busy}
            onClick={() => toggle(true)}
            className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold px-2 py-1 hover:bg-amber-100 disabled:opacity-50"
          >
            Make-up
          </button>
        </div>
      ) : (
        <span className="text-gray-500">on track</span>
      )}
      {s.stats?.review?.before && (
        <div className="text-xs text-gray-600" title="Review practice: the check at the start and at the end of the round">
          Review {s.stats.review.before.score}/{s.stats.review.before.total}
          {s.stats.review.after ? ` → ${s.stats.review.after.score}/${s.stats.review.after.total}` : " …"}
        </div>
      )}
      {check && (
        <div className="text-xs text-green-800" title="Last lesson's make-up words, checked in today's warm-up">
          ✓ {check.score}/{check.total} caught up today
        </div>
      )}
    </div>
  );
}

type Action = (f: FormData) => Promise<void>;

const POLL_MS = 5000;

const STATUS = {
  working: { label: "Working", dot: "bg-green-500", row: "" },
  "goal-reached": { label: "Goal reached ✓", dot: "bg-indigo-500", row: "" },
  idle: { label: "Idle", dot: "bg-amber-400", row: "bg-amber-50" },
  "not-started": { label: "Not signed in", dot: "bg-gray-300", row: "text-gray-500" },
} as const;

const GOAL_OPTIONS = [0, 3, 4, 5, 6, 8, 10];

function minutesAgo(iso: string, now: string): string {
  const m = Math.floor((Date.parse(now) - Date.parse(iso)) / 60_000);
  return m < 1 ? "just now" : `${m} min ago`;
}

/** Submits its form as soon as the select changes. */
function GoalSelect({ name, value, auto }: { name: string; value: number | null; auto: string }) {
  return (
    <select
      name={name}
      defaultValue={value === null ? "auto" : String(value)}
      key={String(value)}
      className="form-input !py-1 !text-sm"
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
    >
      <option value="auto">{auto}</option>
      {GOAL_OPTIONS.map((n) => (
        <option key={n} value={n}>
          {n === 0 ? "0 (review only)" : n}
        </option>
      ))}
    </select>
  );
}

export function LiveBoard({
  classId,
  endAction,
  goalAction,
  startAction,
  planReview = false,
}: {
  classId: string;
  endAction: Action;
  goalAction: Action;
  startAction: Action;
  /** Open the review-lesson planner straight away. */
  planReview?: boolean;
}) {
  const [live, setLive] = useState<Live | null>(null);
  const [planning, setPlanning] = useState(planReview);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/teacher/live?classId=${encodeURIComponent(classId)}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setLive((await r.json()) as Live);
      setError(false);
    } catch {
      setError(true);
    }
  }, [classId]);
  const control = useLessonControl(classId, load);

  useEffect(() => {
    load();
    // Lessons in parts move fast (words on the board): refresh more often.
    const t = setInterval(load, live?.lesson?.part ? 2500 : POLL_MS);
    return () => clearInterval(t);
  }, [load, live?.lesson?.part]);

  if (!live) return <p className="text-sm text-gray-500">{error ? "Can't load the lesson. Retrying…" : "Loading…"}</p>;

  if (!live.lesson) {
    if (planning && live.beginner) {
      return (
        <section className="section-card">
          <ReviewPicker classId={classId} startAction={startAction} onCancel={() => setPlanning(false)} />
        </section>
      );
    }
    return (
      <section className="section-card space-y-3">
        <p className="text-gray-700">No lesson is running for this class.</p>
        <div className="flex flex-wrap items-center gap-3">
          <form action={startAction}>
            <input type="hidden" name="classId" value={classId} />
            <input type="hidden" name="newWords" value="auto" />
            <button className="rounded-xl bg-indigo-600 text-white text-sm font-semibold px-5 py-2.5 hover:bg-indigo-700">
              {live.beginner ? "Start lesson (new words)" : "Start lesson"}
            </button>
          </form>
          {live.beginner && (
            <button
              onClick={() => setPlanning(true)}
              className="rounded-xl border border-indigo-300 bg-white text-indigo-800 text-sm font-semibold px-5 py-2.5 hover:bg-indigo-50"
            >
              Plan a review lesson…
            </button>
          )}
        </div>
      </section>
    );
  }

  const lesson = live.lesson;
  const counts = { working: 0, "goal-reached": 0, idle: 0, "not-started": 0 };
  live.students.forEach((s) => counts[s.status]++);
  const struggling = live.students.filter((s) => s.struggling.length);
  const minutes = Math.floor((Date.parse(live.now) - Date.parse(lesson.startedAt)) / 60_000);
  const parts = !!lesson.part;
  const partMinutes = lesson.partAt ? Math.floor((Date.parse(live.now) - Date.parse(lesson.partAt)) / 60_000) : 0;

  return (
    <div className="space-y-5">
      {parts && lesson.part && (
        <section className="section-card space-y-3 !border-indigo-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PartsBar lesson={lesson} busy={control.busy} send={control.send} />
            <a
              href={`/teacher/class/${classId}/board`}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl bg-gray-900 text-white text-sm font-semibold px-4 py-2 hover:bg-gray-700"
            >
              Open the projector board ↗
            </a>
          </div>
          <p className="text-sm text-gray-600">
            {lesson.mode === "review" && <span className="mr-2 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-800">Review lesson</span>}
            <b>{partLabel(lesson.part, lesson).title.replace(/^\d · /, "")}</b> for {partMinutes} min. {partLabel(lesson.part, lesson).hint}
          </p>
          {lesson.part === "words" && <WordsControl lesson={lesson} words={live.words} students={live.students} busy={control.busy} send={control.send} />}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-gray-600">{lesson.mode === "review" ? "Review words:" : "Today's words:"}</span>
            {live.words.length ? (
              live.words.map((w, i) => (
                <span
                  key={w.word}
                  className={`rounded-full px-3 py-1 border ${lesson.part === "words" && i === (lesson.teach?.index ?? 0) ? "border-indigo-500 bg-indigo-50 font-semibold" : "border-gray-200 bg-white"}`}
                >
                  {w.emoji} {w.word}
                </span>
              ))
            ) : (
              <span className="text-gray-500">none left in this list</span>
            )}
          </div>
        </section>
      )}
      <section className="section-card flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span>
            <b className="text-gray-900">{minutes} min</b> into the lesson
          </span>
          <span>
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-green-500 mr-1.5" />
            {counts.working} working
          </span>
          <span>
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-indigo-500 mr-1.5" />
            {counts["goal-reached"]} reached goal
          </span>
          <span>
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400 mr-1.5" />
            {counts.idle} idle
          </span>
          <span className="text-gray-500">{counts["not-started"]} not signed in</span>
          {error && <span className="text-red-700">Connection problem, retrying…</span>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {lesson.mode !== "review" && (
          <form action={goalAction} className="flex items-center gap-2 text-sm">
            <input type="hidden" name="classId" value={classId} />
            <label htmlFor="class-goal" className="text-gray-600" title={parts ? "Choosing a number picks today's words again and goes back to the first word" : undefined}>
              {parts ? "Today's words" : "New words per student"}
            </label>
            <GoalSelect name="newWords" value={lesson.newWords} auto="Automatic" />
          </form>
          )}
          <form
            action={endAction}
            onSubmit={(e) => {
              if (!confirm("End the lesson? Every student sees a summary and is signed out.")) e.preventDefault();
            }}
          >
            <input type="hidden" name="classId" value={classId} />
            <button className="rounded-xl bg-gray-900 text-white text-sm font-semibold px-4 py-2 hover:bg-gray-700">End lesson</button>
          </form>
        </div>
      </section>

      <section className="section-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="section-title !mb-2">Explain on the board</h2>
          <span className="text-xs text-gray-500">Words at least 2 students got wrong in this lesson</span>
        </div>
        {live.board.length ? (
          <ul className="flex flex-wrap gap-3">
            {live.board.map((w) => (
              <li key={w.word} className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5">
                <div className="text-lg font-bold text-gray-900">{w.word}</div>
                <div className="text-sm text-gray-700" dir="rtl" lang="he">
                  {w.he}
                </div>
                <div className="text-xs text-gray-500 mt-0.5">
                  {w.students} students · {w.wrong} wrong of {w.tries}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-gray-500">Nothing yet. Words show up here when several students miss them.</p>
        )}
      </section>

      {struggling.length > 0 && (
        <section className="section-card !border-red-200 !bg-red-50">
          <h2 className="section-title !mb-2 !text-red-900">Go and help</h2>
          <ul className="space-y-1 text-sm">
            {struggling.map((s) => (
              <li key={s.id}>
                <b>{s.nickname}</b>: {s.struggling.join(" · ")}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="section-card !p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-gray-500">
              <tr className="border-b border-gray-100">
                <th className="px-5 py-3 font-semibold">Student</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold w-1/4">Lesson goal</th>
                <th className="px-3 py-3 font-semibold">Answers</th>
                <th className="px-3 py-3 font-semibold">Correct</th>
                <th className="px-3 py-3 font-semibold">New words</th>
                <th className="px-3 py-3 font-semibold">Last answer</th>
                {parts ? (
                  <>
                    <th className="px-3 py-3 font-semibold" title="Check questions during the new-words part: right / answered">
                      Board checks
                    </th>
                    <th className="px-3 py-3 font-semibold" title="Compared with this student's own last mini-test">
                      Mini-test
                    </th>
                    <th
                      className="px-3 py-3 font-semibold"
                      title="Words the class has covered that this student never started, plus words they keep getting wrong. Make-up replaces their Practice part with a lighter, step-by-step track on those words."
                    >
                      Catch-up
                    </th>
                  </>
                ) : (
                  <th className="px-3 py-3 font-semibold" title="New words for this student; applies when they start their next round">
                    Their new words
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {live.students.map((s) => {
                const st = STATUS[s.status];
                const stats = s.stats;
                const frac = stats && stats.goalTotal ? Math.min(1, stats.done / stats.goalTotal) : 0;
                return (
                  <tr key={s.id} className={`border-b border-gray-50 ${st.row} ${s.struggling.length ? "!bg-red-50" : ""}`}>
                    <td className="px-5 py-2.5 font-semibold text-gray-900">{s.nickname}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className={`inline-block h-2.5 w-2.5 rounded-full mr-1.5 ${st.dot}`} />
                      {st.label}
                    </td>
                    <td className="px-3 py-2.5">
                      {stats ? (
                        <div className="flex items-center gap-2">
                          <div className="h-2.5 flex-1 rounded-full bg-gray-100 overflow-hidden">
                            <div className={`h-full rounded-full ${stats.goalReached ? "bg-indigo-500" : "bg-green-500"}`} style={{ width: `${(stats.goalReached ? 1 : frac) * 100}%` }} />
                          </div>
                          <span className="tabular-nums text-xs text-gray-500 w-10 text-right">{stats.goalReached ? "✓" : `${Math.round(frac * 100)}%`}</span>
                        </div>
                      ) : (
                        "–"
                      )}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{stats?.answers ?? "–"}</td>
                    <td className="px-3 py-2.5 tabular-nums">{stats && stats.answers ? `${Math.round((stats.correct / stats.answers) * 100)}%` : "–"}</td>
                    <td className="px-3 py-2.5 tabular-nums">{stats ? stats.newWords.length : "–"}</td>
                    <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{stats ? minutesAgo(stats.lastAt, live.now) : "–"}</td>
                    {parts ? (
                      <>
                        <td className="px-3 py-2.5 tabular-nums">
                          {(() => {
                            const c = Object.values(stats?.checks ?? {});
                            return c.length ? `${c.filter(Boolean).length}/${c.length}` : "–";
                          })()}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {stats?.test ? (
                            <>
                              <b className="tabular-nums">
                                {stats.test.score}/{stats.test.total}
                              </b>{" "}
                              <span className="text-xs text-gray-500">
                                {TREND[testTrend(stats.test, s.prevTest)]}
                                {s.prevTest ? ` (last ${s.prevTest.score}/${s.prevTest.total})` : ""}
                              </span>
                            </>
                          ) : (
                            "–"
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <MakeupCell student={s} busy={control.busy} send={control.send} />
                        </td>
                      </>
                    ) : (
                      <td className="px-3 py-2.5">
                        <form action={goalAction}>
                          <input type="hidden" name="classId" value={classId} />
                          <input type="hidden" name="studentId" value={s.id} />
                          <GoalSelect name="newWords" value={s.goalOverride} auto="Class setting" />
                        </form>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <p className="text-xs text-gray-500">
        Updates every 5 seconds. &quot;Idle&quot; = no answer for 3 minutes. Changing new words applies when a student starts their next round.
      </p>
    </div>
  );
}
