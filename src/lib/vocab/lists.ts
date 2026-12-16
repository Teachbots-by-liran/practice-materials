import type { WordList } from "./types";
import band3Starter from "@/content/word-lists/band3-starter.json";
import band3Set2 from "@/content/word-lists/band3-set2.json";
import band2Core1Part1 from "@/content/word-lists/band2-core1-part1.json";
import easyGoing1 from "@/content/word-lists/easy-going-1.json";
import easyGoing2 from "@/content/word-lists/easy-going-2.json";
import easyGoing3 from "@/content/word-lists/easy-going-3.json";
import easyGoing4 from "@/content/word-lists/easy-going-4.json";
import easyGoing5 from "@/content/word-lists/easy-going-5.json";
import easyGoing6 from "@/content/word-lists/easy-going-6.json";

// Word lists bundled with the app. New lists are generated with the
// /new-word-list command and registered here.
export const WORD_LISTS: WordList[] = [band3Starter as WordList, band3Set2 as WordList, band2Core1Part1 as WordList, ...[easyGoing1, easyGoing2, easyGoing3, easyGoing4, easyGoing5, easyGoing6].map((l) => l as WordList)];

export function getList(id: string): WordList | undefined {
  return WORD_LISTS.find((l) => l.id === id);
}

export const DEFAULT_LIST_ID = WORD_LISTS[0].id;

const LIST_OF = new Map<string, string>();
for (const l of WORD_LISTS) for (const w of l.words) if (!LIST_OF.has(w.word)) LIST_OF.set(w.word, l.id);

/** The list a word comes from (the first one it appears in), for saving a word the student starts outside their own lists. */
export function listOf(word: string): string | undefined {
  return LIST_OF.get(word);
}
