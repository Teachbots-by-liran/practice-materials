import { NextRequest, NextResponse } from "next/server";
import { liveLesson } from "@/lib/server/repo";
import { getStore } from "@/lib/server/store";

// Teacher-only (the proxy checks the teacher cookie for /api/teacher/*).
/** The live lesson dashboard's data, polled every few seconds. */
export async function GET(req: NextRequest) {
  const store = getStore();
  if (!store) return NextResponse.json({ error: "Classes aren't set up." }, { status: 503 });
  const classId = req.nextUrl.searchParams.get("classId") ?? "";
  const live = await liveLesson(store, classId);
  if (!live) return NextResponse.json({ error: "No such class." }, { status: 404 });
  return NextResponse.json(live, { headers: { "Cache-Control": "no-store" } });
}
