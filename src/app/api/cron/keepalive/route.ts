import { NextRequest, NextResponse } from "next/server";
import { getStore } from "@/lib/server/store";

// Called once a day by Vercel Cron (vercel.json). One tiny read keeps a free Supabase
// project from being paused after a week without activity.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  const store = getStore();
  if (!store) return NextResponse.json({ ok: true, store: "none" });
  try {
    await store.get("classes", "__keepalive__");
    return NextResponse.json({ ok: true, store: store.kind, at: new Date().toISOString() });
  } catch (err) {
    console.error("keepalive failed", err);
    return NextResponse.json({ ok: false, error: "Database unreachable (paused?)" }, { status: 503 });
  }
}
