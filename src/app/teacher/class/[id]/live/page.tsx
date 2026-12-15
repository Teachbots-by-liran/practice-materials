import Link from "next/link";
import { notFound } from "next/navigation";
import { getStore } from "@/lib/server/store";
import type { ClassRoom } from "@/lib/vocab/classroom";
import { endLessonAction, setLessonGoalAction, startLessonAction } from "../../../actions";
import { LiveBoard } from "./LiveBoard";

export const dynamic = "force-dynamic";

export default async function LivePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ plan?: string }> }) {
  const { id } = await params;
  const { plan } = await searchParams;
  const store = getStore();
  if (!store) return <p>Classes aren&apos;t set up.</p>;
  const classRoom = await store.get<ClassRoom>("classes", id);
  if (!classRoom) notFound();

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/teacher/class/${id}`} className="text-sm text-indigo-700 hover:underline">
          ← {classRoom.name}
        </Link>
        <h1 className="text-2xl font-bold text-gray-900 mt-1">Live lesson · {classRoom.name}</h1>
      </div>
      <LiveBoard classId={id} endAction={endLessonAction} goalAction={setLessonGoalAction} startAction={startLessonAction} planReview={plan === "review"} />
    </div>
  );
}
