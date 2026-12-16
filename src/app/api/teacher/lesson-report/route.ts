import { NextRequest, NextResponse } from "next/server";
import { lessonReport } from "@/lib/server/repo";
import { getStore } from "@/lib/server/store";
import type { ClassRoom } from "@/lib/vocab/classroom";

// Teacher-only (the proxy checks the teacher cookie for /api/teacher/*).
/** A lesson report as CSV, which opens in Excel (with Hebrew) and Google Sheets. */
export async function GET(req: NextRequest) {
  const store = getStore();
  if (!store) return NextResponse.json({ error: "Classes aren't set up." }, { status: 503 });
  const found = await lessonReport(store, req.nextUrl.searchParams.get("id") ?? "");
  if (!found) return NextResponse.json({ error: "No such lesson." }, { status: 404 });
  const { record, report } = found;
  const classRoom = await store.get<ClassRoom>("classes", record.classId);
  const day = new Date(record.startedAt).toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });

  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows: (string | number)[][] = [
    ["Student", "Present", "Goal reached", "Goal progress %", "Answers", "Correct", "Correct %", "New words", "Hints", "Too fast", "Words learned", "Mini-test", "Make-up words", "Make-up check start", "Make-up check end", "Review check start", "Review check end", "Caught-up check"],
  ];
  for (const { nickname, stats: s } of report.students) {
    const sc = (x?: { score: number; total: number }) => (x ? `${x.score}/${x.total}` : "");
    if (!s) rows.push([nickname, "no", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""]);
    else
      rows.push([
        nickname,
        "yes",
        s.goalReached ? "yes" : "no",
        s.goalReached ? 100 : s.goalTotal ? Math.round((s.done / s.goalTotal) * 100) : 0,
        s.answers,
        s.correct,
        s.answers ? Math.round((s.correct / s.answers) * 100) : "",
        s.newWords.length,
        s.hints,
        s.tooFast,
        s.newWords.join(", "),
        s.test ? `${s.test.score}/${s.test.total}` : "",
        s.makeup?.practised.join(", ") ?? "",
        sc(s.makeup?.before),
        sc(s.makeup?.after),
        sc(s.review?.before),
        sc(s.review?.after),
        sc(s.makeupCheck),
      ]);
  }
  rows.push([], ["Hardest words", "Wrong", "Tries", "Students", "Hebrew"]);
  for (const w of report.hardest) rows.push([w.word, w.wrong, w.tries, w.students, w.he]);

  // A byte-order mark so Excel reads the Hebrew correctly.
  const csv = "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
  const name = `lesson-${(classRoom?.name ?? "class").replace(/[^\w-]+/g, "-")}-${day}.csv`;
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
