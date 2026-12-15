"use client";

// Planning a review lesson: the teacher picks the words the whole class recaps.
// Words most students are shaky on come pre-selected; the teacher can change any of them.

import { useEffect, useState } from "react";
import { REVIEW_MAX, type ReviewWord } from "@/lib/vocab/makeup";

type Options = { lists: { id: string; title: string; words: ReviewWord[] }[]; suggested: string[] };

const heText = (he: string) => he.replace(/^\s*1\.\s*/, "").replace(/\s+\d\.\s*/g, "; ").trim();

export function ReviewPicker({ classId, startAction, onCancel }: { classId: string; startAction: (f: FormData) => Promise<void>; onCancel: () => void }) {
  const [options, setOptions] = useState<Options | null>(null);
  const [error, setError] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    fetch(`/api/teacher/review-words?classId=${encodeURIComponent(classId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((o: Options) => {
        setOptions(o);
        setPicked(o.suggested);
        // Open the units that have suggested words (or the last unit, if none).
        const withSuggested = o.lists.filter((l) => l.words.some((w) => o.suggested.includes(w.word))).map((l) => l.id);
        const first = withSuggested.length ? withSuggested : o.lists.slice(-1).map((l) => l.id);
        setOpen(Object.fromEntries(first.map((id) => [id, true])));
      })
      .catch(() => setError(true));
  }, [classId]);

  if (error) return <p className="text-sm text-red-700">Can&apos;t load the class&apos;s words. Reload the page to try again.</p>;
  if (!options) return <p className="text-sm text-gray-500">Loading the class&apos;s words…</p>;
  if (!options.lists.length) return <p className="text-sm text-gray-600">The class hasn&apos;t started any words yet, so there&apos;s nothing to review.</p>;

  const toggle = (w: string) =>
    setPicked((cur) => (cur.includes(w) ? cur.filter((x) => x !== w) : cur.length >= REVIEW_MAX ? cur : [...cur, w]));
  const full = picked.length >= REVIEW_MAX;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="section-title !mb-1">Plan a review lesson</h2>
        <p className="text-sm text-gray-600">
          Pick the words the class will recap: on the board, in practice (the light, step-by-step style) and in the mini-test. No new words. Words
          marked <span className="rounded bg-red-50 px-1 text-red-800">⚠</span> are ones several students keep getting wrong; the ones most students
          are struggling with are already picked.
        </p>
      </div>
      {options.lists.map((l) => {
        const inList = l.words.filter((w) => picked.includes(w.word)).length;
        const isOpen = !!open[l.id];
        return (
          <div key={l.id} className="rounded-xl border border-gray-200">
            <button
              type="button"
              onClick={() => setOpen((o) => ({ ...o, [l.id]: !isOpen }))}
              className="w-full flex items-center justify-between px-4 py-2.5 text-left text-sm font-semibold text-gray-900"
            >
              <span>
                {isOpen ? "▾" : "▸"} {l.title}
              </span>
              <span className="text-xs font-normal text-gray-500">
                {inList > 0 && <b className="text-indigo-700">{inList} picked · </b>}
                {l.words.length} words started
              </span>
            </button>
            {isOpen && (
              <div className="flex flex-wrap gap-2 px-4 pb-3">
                {l.words.map((w) => {
                  const on = picked.includes(w.word);
                  return (
                    <button
                      type="button"
                      key={w.word}
                      onClick={() => toggle(w.word)}
                      disabled={!on && full}
                      title={`${heText(w.he)} · started by ${w.started}${w.trouble ? ` · ${w.trouble} struggling` : ""}`}
                      className={`rounded-full border px-3 py-1 text-sm transition disabled:opacity-40 ${
                        on ? "border-indigo-600 bg-indigo-600 text-white" : "border-gray-300 bg-white text-gray-800 hover:border-indigo-400"
                      }`}
                    >
                      {w.emoji} {w.word}
                      {w.trouble > 0 && <span className={`ml-1 text-xs ${on ? "text-indigo-100" : "text-red-700"}`}>⚠{w.trouble}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      <form action={startAction} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="classId" value={classId} />
        <input type="hidden" name="review" value={picked.join(",")} />
        <button disabled={!picked.length} className="rounded-xl bg-indigo-600 text-white text-sm font-semibold px-5 py-2.5 hover:bg-indigo-700 disabled:opacity-40">
          Start review lesson ({picked.length} {picked.length === 1 ? "word" : "words"})
        </button>
        <button type="button" onClick={() => setPicked([])} className="text-sm text-gray-600 underline">
          Clear
        </button>
        <button type="button" onClick={onCancel} className="text-sm text-gray-600 underline">
          Cancel
        </button>
        {full && <span className="text-xs text-gray-500">Up to {REVIEW_MAX} words in one lesson.</span>}
      </form>
    </div>
  );
}
