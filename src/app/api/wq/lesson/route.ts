import { NextRequest, NextResponse } from "next/server";
import { studentFromRequest } from "@/lib/server/auth";
import { lessonForStudent } from "@/lib/server/repo";
import { getStore } from "@/lib/server/store";

/** Polled by the student's app: is a lesson running for their class right now? */
export async function GET(req: NextRequest) {
  const store = getStore();
  if (!store) return NextResponse.json({ error: "Classes aren't set up." }, { status: 503 });
  const who = studentFromRequest(req);
  if (!who) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const r = await lessonForStudent(store, who.sid, who.cid);
  if (!r) return NextResponse.json({ error: "This account no longer exists." }, { status: 401 });
  return NextResponse.json(r);
}
