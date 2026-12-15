import { NextRequest, NextResponse } from "next/server";
import { setLessonPart, setMakeup, setTeach } from "@/lib/server/repo";
import { getStore } from "@/lib/server/store";
import { LESSON_PARTS, type LessonPart } from "@/lib/vocab/lesson";

// Teacher-only (the proxy checks the teacher cookie for /api/teacher/*).
/** Lessons in parts: the teacher moves the class between parts and through today's words. */
export async function POST(req: NextRequest) {
  const store = getStore();
  if (!store) return NextResponse.json({ error: "Classes aren't set up." }, { status: 503 });
  const body = (await req.json().catch(() => null)) as { classId?: string; part?: string; index?: number; check?: boolean; makeup?: { studentId?: string; on?: boolean } } | null;
  if (!body?.classId) return NextResponse.json({ error: "Missing class." }, { status: 400 });
  if (body.part !== undefined) {
    if (!LESSON_PARTS.includes(body.part as LessonPart)) return NextResponse.json({ error: "Unknown part." }, { status: 400 });
    await setLessonPart(store, body.classId, body.part as LessonPart);
  }
  if (typeof body.index === "number") await setTeach(store, body.classId, { index: body.index, check: !!body.check });
  if (body.makeup?.studentId) await setMakeup(store, body.classId, body.makeup.studentId, !!body.makeup.on);
  return NextResponse.json({ ok: true });
}
