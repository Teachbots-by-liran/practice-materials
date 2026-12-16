import Link from "next/link";
import { notFound } from "next/navigation";
import { lessonReport } from "@/lib/server/repo";
import { getStore } from "@/lib/server/store";
import type { ClassRoom } from "@/lib/vocab/classroom";
import { extraWork } from "@/lib/vocab/lesson";

export const dynamic = "force-dynamic";

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });
const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jerusalem" });
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

export default async function LessonReportPage({ params }: { params: Promise<{ id: string; lid: string }> }) {
  const { id, lid } = await params;
  const store = getStore();
  if (!store) return <p>Classes aren&apos;t set up.</p>;
  const [classRoom, found] = await Promise.all([store.get<ClassRoom>("classes", id), lessonReport(store, lid)]);
  if (!classRoom || !found || found.record.classId !== id) notFound();
  const { record, report } = found;

  const present = report.students.filter((s) => s.stats);
  const absent = report.students.filter((s) => !s.stats);
  const answers = present.reduce((n, s) => n + s.stats!.answers, 0);
  const correct = present.reduce((n, s) => n + s.stats!.correct, 0);
  const newWords = present.reduce((n, s) => n + s.stats!.newWords.length, 0);
  const reached = present.filter((s) => s.stats!.goalReached).length;
  const extra = present.filter((s) => extraWork(s.stats).length).length;
  const minutes = Math.round((Date.parse(record.endedAt) - Date.parse(record.startedAt)) / 60_000);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href={`/teacher/class/${id}`} className="text-sm text-indigo-700 hover:underline">
            ← {classRoom.name}
          </Link>
          <h1 className="text-2xl font-bold text-gray-900 mt-1">Lesson report</h1>
          <p className="text-sm text-gray-600">
            {date(record.startedAt)} · {time(record.startedAt)}–{time(record.endedAt)} ({minutes} min)
          </p>
        </div>
        <a
          href={`/api/teacher/lesson-report?id=${encodeURIComponent(lid)}`}
          className="rounded-xl border border-gray-300 bg-white text-sm font-semibold px-4 py-2.5 hover:bg-gray-50"
        >
          Download (Excel / CSV)
        </a>
      </div>

      {!record.snapshot && (
        <p className="text-xs text-gray-500">Students&apos; last answers are still arriving. This report is final a few minutes after the lesson.</p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Students present" value={`${present.length} / ${report.students.length}`} />
        <Stat label="Reached their goal" value={`${reached} / ${present.length}`} />
        <Stat label="Answers · correct" value={`${answers} · ${pct(correct, answers)}`} />
        <Stat label="New words learned" value={String(newWords)} />
      </div>
      {extra > 0 && (
        <p className="text-sm text-gray-600">
          {extra} {extra === 1 ? "student" : "students"} did make-up or review work this lesson. It counts toward their goal, answers and new words below.
        </p>
      )}

      {report.hardest.length > 0 && (
        <section className="section-card">
          <h2 className="section-title">Hardest words this lesson</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {report.hardest.map((w) => (
              <li key={w.word} className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5">
                <b>{w.word}</b>{" "}
                <span dir="rtl" lang="he" className="text-gray-600">
                  {w.he}
                </span>{" "}
                <span className="text-gray-500">
                  · {w.wrong} wrong of {w.tries} ({w.students} {w.students === 1 ? "student" : "students"})
                </span>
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
                <th className="px-3 py-3 font-semibold">Goal</th>
                <th className="px-3 py-3 font-semibold">Answers</th>
                <th className="px-3 py-3 font-semibold">Correct</th>
                <th className="px-3 py-3 font-semibold">New words</th>
                <th className="px-3 py-3 font-semibold">Hints</th>
                <th className="px-3 py-3 font-semibold" title="Answers too fast to have been read">
                  Too fast
                </th>
                <th className="px-3 py-3 font-semibold">Mini-test</th>
                <th className="px-3 py-3 font-semibold">Make-up &amp; review</th>
              </tr>
            </thead>
            <tbody>
              {present.map(({ id: sid, nickname, stats }) => (
                <tr key={sid} className="border-b border-gray-50 align-top">
                  <td className="px-5 py-2.5 font-semibold text-gray-900">
                    <Link href={`/teacher/class/${id}/student/${sid}`} className="hover:text-indigo-700">
                      {nickname}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5">
                    {stats!.goalReached ? "✓ Reached" : `${pct(stats!.done, stats!.goalTotal)} of goal`}
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">{stats!.answers}</td>
                  <td className="px-3 py-2.5 tabular-nums">{pct(stats!.correct, stats!.answers)}</td>
                  <td className="px-3 py-2.5">
                    <span className="tabular-nums">{stats!.newWords.length}</span>
                    {stats!.newWords.length > 0 && <span className="text-gray-500"> · {stats!.newWords.join(", ")}</span>}
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">{stats!.hints}</td>
                  <td className={`px-3 py-2.5 tabular-nums ${stats!.tooFast >= 3 ? "text-red-700 font-semibold" : ""}`}>{stats!.tooFast}</td>
                  <td className="px-3 py-2.5 tabular-nums">{stats!.test ? `${stats!.test.score}/${stats!.test.total}` : "–"}</td>
                  <td className="px-3 py-2.5 text-xs text-gray-700">
                    {extraWork(stats).length ? extraWork(stats).map((l) => <div key={l}>{l}</div>) : "–"}
                  </td>
                </tr>
              ))}
              {absent.map((s) => (
                <tr key={s.id} className="border-b border-gray-50 text-gray-400">
                  <td className="px-5 py-2.5">{s.nickname}</td>
                  <td className="px-3 py-2.5" colSpan={8}>
                    Not in this lesson
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="section-card !p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</div>
      <div className="text-2xl font-bold text-gray-900 mt-1 tabular-nums">{value}</div>
    </div>
  );
}
