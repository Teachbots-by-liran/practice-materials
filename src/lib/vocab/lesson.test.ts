import { describe, expect, it } from "vitest";
import { autoNewWords, emptyStats, liveStatus, nextLessonDay, strugglingReasons } from "./lesson";
import { getList } from "./lists";
import { emptyProgress } from "./progress";
import { buildSession, newWordState, reviewGamePlan, seededRng } from "./scheduler";

describe("lessons", () => {
  it("counts spacing in lessons: each new lesson is one scheduler day after the last", () => {
    const now = new Date("2026-12-14T08:00:00Z");
    expect(nextLessonDay(null, "2026-12-14", now)).toBe("2026-12-14");
    const prev = { id: "a", day: "2026-12-20", startedAt: "2026-12-10T08:00:00Z", endedAt: "2026-12-10T08:40:00Z" };
    expect(nextLessonDay(prev, "2026-12-14", now)).toBe("2026-12-21");
    // Restarted within the same lesson time: same lesson day.
    expect(nextLessonDay({ ...prev, startedAt: "2026-12-14T07:30:00Z" }, "2026-12-14", now)).toBe("2026-12-20");
  });

  it("sizes the automatic goal for the student", () => {
    expect(autoNewWords({ beginner: true, pace: "normal", accuracy: null, unseen: 100 })).toBe(5);
    expect(autoNewWords({ beginner: false, pace: "boost", accuracy: 0.9, unseen: 100 })).toBe(8);
    expect(autoNewWords({ beginner: false, pace: "normal", accuracy: 0.4, unseen: 100 })).toBe(3);
    expect(autoNewWords({ beginner: false, pace: "normal", accuracy: null, unseen: 2 })).toBe(2);
  });

  it("builds a goal round with exactly the lesson's new words, and a review game from started words", () => {
    const list = getList("easy-going-1")!;
    const p = emptyProgress("Noa", list.id);
    const plan = buildSession(list, p, "2026-12-14", seededRng(1), { newCount: 4, simple: true });
    expect(plan.newWords).toHaveLength(4);
    expect(buildSession(list, p, "2026-12-14", seededRng(1), { newCount: 0 }).newWords).toHaveLength(0);

    expect(reviewGamePlan(list, p, seededRng(1))).toBeNull();
    for (const w of list.words.slice(0, 10)) p.words[w.word] = newWordState(w.word, list.id, "2026-12-10");
    const game = reviewGamePlan(list, p, seededRng(1))!;
    expect(game.items[0].kind).toBe("boss");
  });

  it("gives beginners about 8 spread-out encounters with each new word", () => {
    const list = getList("easy-going-1")!;
    const p = emptyProgress("Noa", list.id);
    const plan = buildSession(list, p, "2026-12-14", seededRng(3), { newCount: 5, simple: true });
    const positions = (word: string) =>
      plan.items.flatMap((it, i) => {
        if (it.kind === "meet" || it.kind === "spell" || it.kind === "q") return it.word === word ? [i] : [];
        if (it.kind === "match") return it.words.includes(word) ? [i] : [];
        if (it.kind === "boss") return it.items.some((x) => x.word === word) ? [i] : [];
        return [];
      });
    expect(plan.items.filter((i) => i.kind === "match")).toHaveLength(1);
    expect(plan.items.filter((i) => i.kind === "spell")).toHaveLength(5);
    for (const w of plan.newWords) {
      const at = positions(w);
      expect(at.length).toBeGreaterThanOrEqual(7);
      // Never twice in a row: other words come in between. (The matching game and boss
      // round practise several words at once, so they're left out of this check.)
      const single = at.filter((pos) => plan.items[pos].kind !== "match" && plan.items[pos].kind !== "boss");
      const before = single;
      before.slice(1).forEach((pos, k) => expect(pos - before[k]).toBeGreaterThan(1));
    }
  });

  it("tells the teacher who is idle, done or struggling", () => {
    const now = new Date("2026-12-14T08:10:00Z");
    const s = { ...emptyStats("L", "2026-12-14T08:09:00Z"), answers: 10, correct: 4, tooFast: 3 };
    expect(liveStatus(null, now)).toBe("not-started");
    expect(liveStatus(s, now)).toBe("working");
    expect(liveStatus({ ...s, lastAt: "2026-12-14T08:00:00Z" }, now)).toBe("idle");
    expect(liveStatus({ ...s, goalReached: true }, now)).toBe("goal-reached");
    expect(strugglingReasons(s)).toHaveLength(2);
  });
});
