import { notFound } from "next/navigation";
import { getStore } from "@/lib/server/store";
import type { ClassRoom } from "@/lib/vocab/classroom";
import { ProjectorBoard } from "./ProjectorBoard";

export const dynamic = "force-dynamic";

/** The projector view of a lesson in parts. */
export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = getStore();
  if (!store) return <p>Classes aren&apos;t set up.</p>;
  const classRoom = await store.get<ClassRoom>("classes", id);
  if (!classRoom) notFound();
  return <ProjectorBoard classId={id} />;
}
