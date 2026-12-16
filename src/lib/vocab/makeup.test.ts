import { describe, expect, it } from "vitest";
import { GuessMonitor } from "./guessing";
import { emptyStats, extraWork, lessonInfo, type Lesson } from "./lesson";
import { getList } from "./lists";
import { applyCheck, makeupWords, markPractised, pendingCheck } from "./makeup";
import { mergeProgress } from "./merge";
import { emptyProgress } from "./progress";
import { newWordState } from "./scheduler";
import type { StudentProgress, WordList } from "./types";

const unit1 = getList("easy-going-1")!;
const unit2 = getList("easy-going-2")!;
const w1 = unit1.words.map((w) => w.word);
const w2 = unit2.words.map((w) => w.word);

function student(words: string[], change: (p: StudentProgress) => void = () => {}): StudentProgress {
  const p = emptyProgress("Noa", unit2.id);
  for (const w of words) p.words[w] = { ...newWordState(w, unit2.id, "2026-12-10"), lastCorrect: true };
  change(p);
  return p;
}

const lists: WordList[] = [unit1, unit2];

describe("make-up", () => {
  it("lists covered words the student never started, then words they keep getting wrong, in course order", () => {
    // The class has covered the first 5 words of unit 2.
    const classmates = [student(w2.slice(0, 5)), student(w2.slice(0, 6)), student(w2.slice(0, 4))];
    // Dana missed words 3–5 and keeps getting a unit 1 word wrong.
    const dana = student([...w2.slice(0, 2), w1[3]], (p) => {
      p.words[w1[3]].lastCorrect = false;
    });
    const out = makeupWords({ main: unit2, lists, student: dana, classProgress: [...classmates, dana], day: "2026-12-15" });
    expect(out).toEqual([w1[3], w2[2], w2[3], w2[4]]);
  });

  it("leaves out words already practised in make-up today, and words caught up since", () => {
    const classmates = [student(w2.slice(0, 3)), student(w2.slice(0, 3))];
    let dana = student([]);
    dana = markPractised(dana, [w2[0]], "2026-12-15");
    const all = [...classmates, dana];
    expect(makeupWords({ main: unit2, lists, student: dana, classProgress: all, day: "2026-12-15" })).toEqual([w2[1], w2[2]]);
    // It waits for the check in the next lesson's warm-up.
    expect(pendingCheck(dana, "2026-12-15")).toEqual([]);
    expect(pendingCheck(dana, "2026-12-16")).toEqual([w2[0]]);
  });

  it("counts a word as caught up only when the next lesson's check gets it right", () => {
    let p = student([w2[0], w2[1]]);
    p = markPractised(p, [w2[0], w2[1]], "2026-12-15", "2026-12-15T09:00:00Z");
    p = applyCheck(
      p,
      [
        { word: w2[0], correct: true },
        { word: w2[1], correct: false },
      ],
      "2026-12-16",
      "2026-12-16T09:00:00Z",
    );
    expect(p.makeup?.[w2[0]].status).toBe("caught-up");
    expect(p.makeup?.[w2[1]].status).toBe("again");
    expect(pendingCheck(p, "2026-12-17")).toEqual([]);
  });

  it("keeps the newest make-up state when merging two devices", () => {
    const a = markPractised(emptyProgress("Noa", "x"), ["cat"], "2026-12-15", "2026-12-15T09:00:00Z");
    const b = applyCheck(emptyProgress("Noa", "x"), [{ word: "cat", correct: true }], "2026-12-16", "2026-12-16T09:00:00Z");
    expect(mergeProgress(a, b).makeup?.cat.status).toBe("caught-up");
    expect(mergeProgress(b, a).makeup?.cat.status).toBe("caught-up");
  });

  it("tells only the students on make-up which words to do", () => {
    const lesson: Lesson = { id: "L", startedAt: "", day: "d", newWords: null, goals: {}, part: "practice", words: [], makeup: { s1: ["cat"] } };
    expect(lessonInfo(lesson, "s1")?.makeup).toEqual(["cat"]);
    expect(lessonInfo(lesson, "s2")?.makeup).toBeUndefined();
  });

  it("asks a student who keeps guessing fast to stop for a moment", () => {
    const m = new GuessMonitor();
    const fast = { ms: 100, chars: 60, correct: false };
    expect(m.record(fast).pause).toBe(false);
    expect(m.record(fast).pause).toBe(false);
    expect(m.record(fast).pause).toBe(true);
    expect(m.record(fast).pause).toBe(false);
  });

  it("describes make-up and review work for the lesson report", () => {
    expect(extraWork(null)).toEqual([]);
    expect(extraWork(emptyStats("L", ""))).toEqual([]);
    const s = {
      ...emptyStats("L", ""),
      makeupCheck: { score: 4, total: 5 },
      makeup: { practised: ["hair", "cook"], rounds: 1, before: { score: 0, total: 2 }, after: { score: 2, total: 2 } },
      review: { before: { score: 1, total: 6 } },
    };
    expect(extraWork(s)).toEqual(["Caught-up check: 4/5 remembered", "Make-up: 2 words · check 0/2 → 2/2", "Review: check 1/6 → –"]);
  });
});
