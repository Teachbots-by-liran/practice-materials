"use client";

// Shown instead of a crash when a teacher page can't load, usually because the
// database can't be reached (a free Supabase project pauses after a week unused).
export default function TeacherError({ unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  return (
    <div className="max-w-lg mx-auto mt-10 section-card space-y-4">
      <h1 className="text-xl font-bold text-gray-900">The class data couldn&apos;t load</h1>
      <p className="text-sm text-gray-700">
        The most likely reason is that the database is asleep. The free Supabase plan pauses a project after about a week without
        use.
      </p>
      <ol className="text-sm text-gray-700 list-decimal pl-5 space-y-1">
        <li>
          Open{" "}
          <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer" className="text-indigo-700 underline">
            supabase.com/dashboard
          </a>{" "}
          and choose your project.
        </li>
        <li>
          Click <b>Restore project</b> and wait about 2 minutes.
        </li>
        <li>Come back here and press Try again.</li>
      </ol>
      <p className="text-sm text-gray-500">Students can keep practising meanwhile: their progress saves on their phones and syncs later.</p>
      <button onClick={() => unstable_retry()} className="rounded-xl bg-indigo-600 text-white font-semibold px-4 py-2 hover:bg-indigo-700">
        Try again
      </button>
    </div>
  );
}
