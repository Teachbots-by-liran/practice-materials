import { NextRequest, NextResponse } from "next/server";
import { reviewOptions } from "@/lib/server/repo";
import { getStore } from "@/lib/server/store";

// Teacher-only (the proxy checks the teacher cookie for /api/teacher/*).
/** Planning a review lesson: the words the class could recap, with a suggestion. */
export async function GET(req: NextRequest) {
  const store = getStore();
  if (!store) return NextResponse.json({ error: "Classes aren't set up." }, { status: 503 });
  const options = await reviewOptions(store, req.nextUrl.searchParams.get("classId") ?? "");
  if (!options) return NextResponse.json({ error: "No such class." }, { status: 404 });
  return NextResponse.json(options, { headers: { "Cache-Control": "no-store" } });
}
