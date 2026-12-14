// Temporary: validates Easy Going · Part B while it's being written (not registered yet).
import { expect, it } from "vitest";
import partB from "@/content/word-lists/easy-going-b.json";
import type { WordList } from "./types";
import { validateList } from "./validate";

it("Part B passes the content checks", () => {
  expect(validateList(partB as WordList).map((p) => `${p.word} (${p.id ?? "-"}): ${p.message}`)).toEqual([]);
});
