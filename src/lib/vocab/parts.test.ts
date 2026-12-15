import { describe, expect, it } from "vitest";
import { heText } from "@/components/word-quest/Marked";
import { classWords, testTrend } from "./lesson";
import { getList } from "./lists";
import { mergeProgress } from "./merge";
import { emptyProgress } from "./progress";
import { buildSession, newWordState, seededRng } from "./scheduler";

const LIST = { words: ["a", "b", "c", "d", "e", "f"].map((word) => ({ word })) };
const started = (...ws: string[]) => ({ words: Object.fromEntries(ws.map((w) => [w, {}])) });

describe("lessons in parts", () => {
  it("gives the class the next words most students haven't started", () => {
    expect(classWords(LIST, [], 3)).toEqual(["a", "b", "c"]);
    // Two of three students have started a and b; only one has c: c is still today's word.
    const class3 = [started("a", "b", "c"), started("a", "b"), started("z")];
    expect(classWords(LIST, class3, 3)).toEqual(["c", "d", "e"]);
    // Students who never practised don't count.
    expect(classWords(LIST, [started("a"), { words: {} }], 2)).toEqual(["b", "c"]);
  });

  it("compares a mini-test only with the student's own last one", () => {
    expect(testTrend({ score: 5, total: 12 }, null)).toBe("first");
    expect(testTrend({ score: 10, total: 12 }, { score: 7, total: 12 })).toBe("better");
    expect(testTrend({ score: 6, total: 12 }, { score: 9, total: 12 })).toBe("worse");
    expect(testTrend({ score: 9, total: 12 }, { score: 9, total: 12 })).toBe("same");
  });

  it("keeps mini-test results from both devices when merging", () => {
    const a = { ...emptyProgress("Noa", "x"), tests: [{ lessonId: "L1", date: "2026-12-14", score: 5, total: 12 }] };
    const b = { ...emptyProgress("Noa", "x"), tests: [{ lessonId: "L2", date: "2026-12-17", score: 8, total: 12 }] };
    expect(mergeProgress(a, b).tests?.map((t) => t.lessonId)).toEqual(["L1", "L2"]);
  });

  it("takes the practice round's new words only from the class's words", () => {
    const list = getList("easy-going-a")!;
    const words = [list.words[7].word, list.words[9].word];
    const plan = buildSession(list, emptyProgress("Noa", list.id), "2026-12-15", seededRng(1), { newCount: 2, newFrom: words, simple: true });
    expect(plan.newWords).toEqual(words);
    // A student who already met one of them gets only the other.
    const p = emptyProgress("Noa", list.id);
    p.words[words[0]] = newWordState(words[0], list.id, "2026-12-14");
    expect(buildSession(list, p, "2026-12-15", seededRng(1), { newCount: 1, newFrom: words, simple: true }).newWords).toEqual([words[1]]);
  });

  it("shows glossary meanings without their numbering", () => {
    expect(heText("1. לצאת 2. לצאת לבלות")).toBe("לצאת; לצאת לבלות");
    expect(heText("פחד")).toBe("פחד");
  });
});
