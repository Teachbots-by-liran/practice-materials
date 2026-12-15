import { describe, expect, it } from "vitest";
import { emptyProgress } from "@/lib/vocab/progress";
import { newWordState } from "@/lib/vocab/scheduler";
import type { Student } from "@/lib/vocab/classroom";
import { verifyToken } from "./auth";
import {
  reviewOptions,
  setMakeup,
  classOverview,
  createClass,
  exportSentences,
  flaggedQuestions,
  endLesson,
  getMe,
  joinClass,
  lessonForStudent,
  lessonReport,
  liveLesson,
  pastLessons,
  setLessonGoal,
  setLessonPart,
  setTeach,
  startLesson,
  JoinError,
  saveAssignment,
  saveStudentProgress,
  updateStudent,
} from "./repo";
import { memoryStore } from "./store";

const TODAY = "2026-10-20";

describe("lessons", () => {
  it("starts a lesson, gives students their goal and live status, and ends it", async () => {
    const store = memoryStore();
    const c = await createClass(store, "11-3");
    const noa = await joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "1234" });
    expect((await lessonForStudent(store, noa.student.id, c.id))?.lesson).toBeNull();

    await startLesson(store, c.id, 5, new Date("2026-12-14T08:00:00Z"));
    const info = (await lessonForStudent(store, noa.student.id, c.id))!.lesson!;
    expect(info.goalNew).toBe(5);
    expect(info.day).toBe("2026-12-14");
    await setLessonGoal(store, c.id, noa.student.id, 3);
    expect((await lessonForStudent(store, noa.student.id, c.id))!.lesson!.goalNew).toBe(3);
    expect((await getMe(store, noa.student.id, c.id, TODAY))?.config.lesson?.id).toBe(info.id);

    const p = { ...emptyProgress("Noa", "band3-starter"), lesson: { id: info.id, goalTotal: 10, done: 4, goalReached: false, answers: 6, correct: 5, hints: 0, tooFast: 0, newWords: ["afraid"], lastAt: "2026-12-14T08:05:00Z" } };
    await saveStudentProgress(store, noa.student.id, c.id, p);
    const live = (await liveLesson(store, c.id, new Date("2026-12-14T08:06:00Z")))!;
    expect(live.students[0]).toMatchObject({ nickname: "Noa", status: "working", goalOverride: 3 });
    expect(live.students[0].stats?.done).toBe(4);

    // Two students miss "afraid": it shows up on the board.
    const dan = await joinClass(store, { code: c.joinCode, nickname: "Dan", pin: "1234" });
    const miss = (word: string) => ({ date: "2026-12-14", word, questionId: `${word}-e1`, correct: false, hinted: false, tooFast: false, ms: 3000 });
    await saveStudentProgress(store, noa.student.id, c.id, { ...p, answers: [miss("afraid")] });
    await saveStudentProgress(store, dan.student.id, c.id, { ...emptyProgress("Dan", "band3-starter"), lesson: { ...p.lesson, lastAt: "2026-12-14T08:05:30Z" }, answers: [miss("afraid")] });
    const board = (await liveLesson(store, c.id, new Date("2026-12-14T08:06:00Z")))!.board;
    expect(board[0]).toMatchObject({ word: "afraid", students: 2 });

    const lid = await endLesson(store, c.id, new Date("2026-12-14T08:40:00Z"));
    expect(lid).toBe(info.id);
    expect((await lessonForStudent(store, noa.student.id, c.id))?.lesson).toBeNull();
    // The report: present students and hardest words; saved for good a few minutes later.
    const r1 = (await lessonReport(store, lid!, new Date("2026-12-14T08:41:00Z")))!;
    expect(r1.report.students.filter((s) => s.stats)).toHaveLength(2);
    expect(r1.report.hardest[0].word).toBe("afraid");
    expect(r1.record.snapshot).toBeNull();
    await lessonReport(store, lid!, new Date("2026-12-14T08:50:00Z"));
    expect((await pastLessons(store, c.id))[0].snapshot?.students).toHaveLength(2);
    // The next lesson continues the lesson count.
    await startLesson(store, c.id, null, new Date("2026-12-17T08:00:00Z"));
    expect((await lessonForStudent(store, noa.student.id, c.id))!.lesson!.day).toBe("2026-12-15");
  });

  it("runs a beginner class's lesson in parts, with the same words for everyone", async () => {
    const store = memoryStore();
    const c = await createClass(store, "9th");
    await store.put("classes", { ...c, beginner: true });
    await saveAssignment(store, { classId: c.id, listId: "easy-going-2", target: { type: "class" }, mode: "main", challengeListId: null, startsOn: "2026-12-01", endsOn: null, weeklyGoal: 15, pace: "normal" });
    const noa = await joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "1234" });

    await startLesson(store, c.id, null, new Date("2026-12-15T08:00:00Z"));
    let info = (await lessonForStudent(store, noa.student.id, c.id))!.lesson!;
    expect(info.part).toBe("warmup");
    // Unit 2, easiest words first.
    expect(info.words).toEqual(["people", "person", "twins", "clothes", "smile"]);

    await setLessonPart(store, c.id, "words");
    await setTeach(store, c.id, { index: 2, check: true });
    info = (await lessonForStudent(store, noa.student.id, c.id))!.lesson!;
    expect(info).toMatchObject({ part: "words", teach: { index: 2, check: true } });
    // Past the last word stays on the last word.
    await setTeach(store, c.id, { index: 99, check: false });
    expect((await lessonForStudent(store, noa.student.id, c.id))!.lesson!.teach!.index).toBe(4);

    // Fewer words: picked again, back to the first word.
    await setLessonGoal(store, c.id, null, 3);
    info = (await lessonForStudent(store, noa.student.id, c.id))!.lesson!;
    expect(info.words).toHaveLength(3);
    expect(info.teach!.index).toBe(0);

    // The dashboard has the words for the board, and the student's last mini-test to compare with.
    const lessonId = info.id;
    await saveStudentProgress(store, noa.student.id, c.id, {
      ...emptyProgress("Noa", "easy-going-2"),
      tests: [{ lessonId: "earlier", date: "2026-12-11", score: 6, total: 12 }],
      lesson: { id: lessonId, goalTotal: 0, done: 0, goalReached: false, answers: 1, correct: 1, hints: 0, tooFast: 0, newWords: [], lastAt: "2026-12-15T08:10:00Z", checks: { people: true } },
    });
    const live = (await liveLesson(store, c.id, new Date("2026-12-15T08:11:00Z")))!;
    expect(live.words.map((w) => w.word)).toEqual(info.words);
    expect(live.words[0].he).toBeTruthy();
    expect(live.students[0].prevTest?.score).toBe(6);
    expect(live.students[0].stats?.checks).toEqual({ people: true });

    // Other classes keep the lesson as it was.
    const other = await createClass(store, "11th");
    const dan = await joinClass(store, { code: other.joinCode, nickname: "Dan", pin: "1234" });
    await startLesson(store, other.id, null, new Date("2026-12-15T08:00:00Z"));
    expect((await lessonForStudent(store, dan.student.id, other.id))!.lesson!.part).toBeUndefined();
  });

  it("runs a review lesson on the words the teacher picked, and puts students on make-up", async () => {
    const store = memoryStore();
    const c = await createClass(store, "9th");
    await store.put("classes", { ...c, beginner: true });
    await saveAssignment(store, { classId: c.id, listId: "easy-going-2", target: { type: "class" }, mode: "main", challengeListId: null, startsOn: "2026-12-01", endsOn: null, weeklyGoal: 15, pace: "normal" });
    const noa = await joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "1234" });
    const dan = await joinClass(store, { code: c.joinCode, nickname: "Dan", pin: "1234" });
    const started = (words: string[], wrong: string[] = []) => {
      const p = emptyProgress("x", "easy-going-2");
      for (const w of words) p.words[w] = { ...newWordState(w, "easy-going-2", "2026-12-10"), lastCorrect: !wrong.includes(w) };
      return p;
    };
    await saveStudentProgress(store, noa.student.id, c.id, started(["people", "person", "twins"], ["twins"]));
    await saveStudentProgress(store, dan.student.id, c.id, started(["people"]));

    // The suggestion: words students are shaky on.
    const options = (await reviewOptions(store, c.id))!;
    expect(options.suggested).toEqual(["twins"]);
    expect(options.lists.map((l) => l.id)).toEqual(["easy-going-2"]);

    // Unknown words are dropped; no new words are picked.
    await startLesson(store, c.id, null, new Date("2026-12-15T08:00:00Z"), ["twins", "people", "not-a-word"]);
    let info = (await lessonForStudent(store, noa.student.id, c.id))!.lesson!;
    expect(info).toMatchObject({ mode: "review", part: "warmup", words: ["twins", "people"] });
    // Changing the class's number of new words doesn't replace the review words.
    await setLessonGoal(store, c.id, null, 3);
    expect((await lessonForStudent(store, noa.student.id, c.id))!.lesson!.words).toEqual(["twins", "people"]);

    // Make-up: Dan never started "person", which most of the class has covered.
    await setLessonPart(store, c.id, "practice");
    const live = (await liveLesson(store, c.id, new Date("2026-12-15T08:20:00Z")))!;
    expect(live.students.find((s) => s.nickname === "Dan")!.behind).toBeGreaterThan(0);
    await setMakeup(store, c.id, dan.student.id, true);
    info = (await lessonForStudent(store, dan.student.id, c.id))!.lesson!;
    expect(info.makeup).toContain("person");
    expect((await lessonForStudent(store, noa.student.id, c.id))!.lesson!.makeup).toBeUndefined();
    await setMakeup(store, c.id, dan.student.id, false);
    expect((await lessonForStudent(store, dan.student.id, c.id))!.lesson!.makeup).toBeUndefined();
  });
});

describe("joining a class", () => {
  it("creates a student the first time and signs them back in with the same PIN", async () => {
    const store = memoryStore();
    const c = await createClass(store, "11-3");
    const first = await joinClass(store, { code: c.joinCode.toLowerCase(), nickname: " Noa ", pin: "1234" });
    expect(first.created).toBe(true);
    expect(verifyToken(first.token)).toMatchObject({ role: "student", sid: first.student.id, cid: c.id });

    const again = await joinClass(store, { code: c.joinCode, nickname: "noa", pin: "1234" });
    expect(again.created).toBe(false);
    expect(again.student.id).toBe(first.student.id);
  });

  it("keeps the PIN for the teacher: at joining, at the next sign-in of an older account, and after a reset", async () => {
    const store = memoryStore();
    const c = await createClass(store, "11-3");
    const first = await joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "1234" });
    expect((await store.get<Student>("students", first.student.id))?.pin).toBe("1234");

    // An account from before PINs were kept: filled in when the student signs in.
    const older = { ...(await store.get<Student>("students", first.student.id))! };
    delete older.pin;
    await store.put("students", older);
    await joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "1234" });
    expect((await store.get<Student>("students", first.student.id))?.pin).toBe("1234");

    await updateStudent(store, first.student.id, { pin: "5678" });
    const o = await classOverview(store, c.id, TODAY);
    expect(o?.students[0].pin).toBe("5678");
  });

  it("rejects a wrong PIN for a taken name and locks after 5 tries", async () => {
    const store = memoryStore();
    const c = await createClass(store, "11-3");
    await joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "1234" });
    for (let i = 0; i < 5; i++) {
      await expect(joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "9999" })).rejects.toMatchObject({ code: "wrong-pin" });
    }
    await expect(joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "1234" })).rejects.toMatchObject({ code: "locked" });
  });

  it("explains bad input and unknown codes", async () => {
    const store = memoryStore();
    await expect(joinClass(store, { code: "XYZ-0000", nickname: "Noa", pin: "1234" })).rejects.toBeInstanceOf(JoinError);
    const c = await createClass(store, "11-3");
    await expect(joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "12" })).rejects.toMatchObject({ code: "bad-input" });
  });

  it("lets the teacher reset a PIN", async () => {
    const store = memoryStore();
    const c = await createClass(store, "11-3");
    const { student } = await joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "1234" });
    await updateStudent(store, student.id, { pin: "5555" });
    await expect(joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "5555" })).resolves.toMatchObject({ created: false });
  });
});

describe("progress and the teacher view", () => {
  it("saves progress, turns reports into flags and shows up in the overview and export", async () => {
    const store = memoryStore();
    const c = await createClass(store, "11-3");
    await saveAssignment(store, {
      classId: c.id, listId: "band3-starter", target: { type: "class" }, mode: "main", challengeListId: null,
      startsOn: "2026-10-01", endsOn: null, weeklyGoal: 12, pace: "normal",
    });
    const { student } = await joinClass(store, { code: c.joinCode, nickname: "Noa", pin: "1234" });

    const p = emptyProgress("Noa", "band3-starter");
    p.words.achieve = { ...newWordState("achieve", "band3-starter", TODAY), lapses: 2 };
    p.activeDays = [TODAY];
    p.answers = Array.from({ length: 10 }, (_, i) => ({ date: TODAY, word: "achieve", questionId: "achieve-2", correct: i % 2 === 0, hinted: false, tooFast: i < 3, ms: 900 }));
    p.flags = [{ listId: "band3-starter", questionId: "achieve-2", reason: "two-answers", date: TODAY }];
    p.sentences = [{ word: "achieve", listId: "band3-starter", text: "I want to achieve good grades.", date: TODAY }];
    await saveStudentProgress(store, student.id, c.id, p);

    const me = await getMe(store, student.id, c.id, TODAY);
    expect(me?.config.mainListId).toBe("band3-starter");
    expect(me?.config.weeklyGoal).toBe(12);
    expect(me?.progress?.words.achieve).toBeDefined();

    const overview = await classOverview(store, c.id, TODAY);
    const row = overview!.students[0];
    expect(row.nickname).toBe("Noa");
    expect(row.rushing7).toBeCloseTo(0.3);
    expect(row.needsAttention).toContain("Rushing: many answers too fast to read");
    expect(overview!.openFlags).toBe(1);

    const flagged = await flaggedQuestions(store);
    expect(flagged[0]).toMatchObject({ questionId: "achieve-2", word: "achieve", reporters: 1 });

    const md = await exportSentences(store, c.id);
    expect(md).toContain("I want to achieve good grades.");
  });

  it("refuses a student token for another class", async () => {
    const store = memoryStore();
    const a = await createClass(store, "A");
    const b = await createClass(store, "B");
    const { student } = await joinClass(store, { code: a.joinCode, nickname: "Noa", pin: "1234" });
    expect(await getMe(store, student.id, b.id, TODAY)).toBeNull();
    expect((await store.get<Student>("students", student.id))?.classId).toBe(a.id);
  });
});
