import type { WordList } from "./types";
import band3Starter from "@/content/word-lists/band3-starter.json";
import band3Set2 from "@/content/word-lists/band3-set2.json";
import band2Core1Part1 from "@/content/word-lists/band2-core1-part1.json";
import easyGoingA from "@/content/word-lists/easy-going-a.json";
import easyGoingB from "@/content/word-lists/easy-going-b.json";

// Word lists bundled with the app. New lists are generated with the
// /new-word-list command and registered here.
export const WORD_LISTS: WordList[] = [band3Starter as WordList, band3Set2 as WordList, band2Core1Part1 as WordList, easyGoingA as WordList, easyGoingB as WordList];

export function getList(id: string): WordList | undefined {
  return WORD_LISTS.find((l) => l.id === id);
}

export const DEFAULT_LIST_ID = WORD_LISTS[0].id;
