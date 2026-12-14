// Checks a beginner word list against basic A1 vocabulary.
//   node scripts/level-check.mjs src/content/word-lists/easy-going.json
//   --also=<earlier list.json>  counts an earlier course's words as known (e.g. Part A for Part B)
// Reports every sentence that is longer than 10 words, or uses a word that is neither
// A1 nor one of the list's own words. Names (capitalized words) are allowed.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const file = process.argv[2];
const MAX_WORDS = Number(process.env.MAX_WORDS ?? 10);
const list = JSON.parse(fs.readFileSync(file, "utf8"));

const known = new Set(
  fs
    .readFileSync(path.join(root, "src/content/levels/a1-words.txt"), "utf8")
    .split("\n")
    .filter((l) => !l.startsWith("#"))
    .join(" ")
    .split(/\s+/)
    .filter(Boolean),
);
const earlier = process.argv.filter((a) => a.startsWith("--also=")).flatMap((a) => JSON.parse(fs.readFileSync(a.slice(7), "utf8")).words);
for (const w of [...list.words, ...earlier]) {
  for (const p of [w.word, ...(w.forms ?? []), ...w.family.map((f) => f.form), ...(w.confusables ?? [])]) {
    p.toLowerCase().split(/[\s-]+/).forEach((x) => known.add(x));
  }
}

const IRREGULAR = { went: "go", gone: "go", got: "get", ate: "eat", saw: "see", seen: "see", made: "make", took: "take", came: "come", gave: "give", told: "tell", said: "say", thought: "think", bought: "buy", brought: "bring", found: "find", felt: "feel", left: "leave", lost: "lose", met: "meet", ran: "run", sat: "sit", slept: "sleep", wrote: "write", knew: "know", heard: "hear", had: "have", did: "do", was: "be", were: "be", been: "be", children: "child", people: "person", men: "man", women: "woman", feet: "foot", teeth: "tooth", won: "win", sang: "sing", swam: "swim", drank: "drink", rode: "ride", broke: "break", fell: "fall", taught: "teach", sent: "send", spent: "spend", kept: "keep", understood: "understand", wore: "wear", began: "begin", became: "become", forgot: "forget", let: "let", put: "put", cut: "cut", hurt: "hurt", read: "read" };

function isKnown(raw) {
  const w = raw.toLowerCase().replace(/’/g, "'");
  if (known.has(w) || IRREGULAR[w] || names.has(w)) return true;
  const base = w.replace(/'s$|'re$|'m$|'ll$|'ve$|'d$|n't$/, "");
  if (base !== w && (known.has(base) || base === "ca" || base === "wo" || base === "do" || base === "does" || base === "did" || base === "is" || base === "are" || base === "was" || base === "were" || base === "have" || base === "has" || base === "could" || base === "should")) return true;
  const stems = [
    w.replace(/ies$/, "y"), w.replace(/ied$/, "y"), w.replace(/es$/, ""), w.replace(/s$/, ""),
    w.replace(/ed$/, ""), w.replace(/ed$/, "e"), w.replace(/ing$/, ""), w.replace(/ing$/, "e"),
    w.replace(/(.)\1ing$/, "$1"), w.replace(/(.)\1ed$/, "$1"), w.replace(/er$/, ""), w.replace(/est$/, ""),
    w.replace(/ier$/, "y"), w.replace(/iest$/, "y"), w.replace(/ly$/, ""), w.replace(/ily$/, "y"),
  ];
  return stems.some((s) => s.length > 1 && known.has(s));
}

// Names from the chats, so "Shira, look!" isn't flagged.
const names = new Set(list.words.flatMap((w) => w.questions.filter((q) => q.who).map((q) => q.who.toLowerCase())));
const sentencesOf = (w) => {
  const out = [{ id: `${w.word} (meet)`, text: w.meet.sentence }];
  out[0].path = "meet.sentence";
  out.push({ id: `${w.word} (definition)`, path: "definition", text: w.definition, explanation: true });
  w.meet.options.forEach((o, i) => out.push({ id: `${w.word} (guess option)`, path: `meet.options.${i}`, text: o }));
  w.questions.forEach((q, qi) => {
    const p = `questions.${qi}`;
    if (q.sentence) out.push({ id: q.id, path: `${p}.sentence`, text: q.sentence });
    if (q.type === "chat") out.push({ id: q.id, path: `${p}.them`, text: q.them }, { id: q.id, path: `${p}.me`, text: q.me });
    if (q.type === "pick") q.options.forEach((o, i) => out.push({ id: q.id, path: `${p}.options.${i}.text`, text: o.text }));
    if (q.prompt && !/[֐-׿]/.test(q.prompt)) out.push({ id: q.id, path: `${p}.prompt`, text: q.prompt, explanation: true });
    if (q.explain) out.push({ id: `${q.id} (explanation)`, path: `${p}.explain`, text: q.explain, explanation: true });
    if (q.hint) out.push({ id: `${q.id} (hint)`, path: `${p}.hint`, text: q.hint, explanation: true });
  });
  return out.map((s) => ({ word: w.word, ...s }));
};

let total = 0;
const flagged = [];
const unknownCount = new Map();
for (const w of list.words) {
  for (const s of sentencesOf(w)) {
    total++;
    const text = s.text.replace(/\{_\}/g, "___").replace(/[{}]/g, "");
    const tokens = (text.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’-]*/g) ?? []).map((t) => t.replace(/['’]+$/, ''));
    const unknown = tokens.filter((t, i) => {
      if (/^[A-Z]/.test(t) && i > 0 && !/[.!?:"]\s*$/.test(text.slice(0, text.indexOf(t)))) return false; // a name mid-sentence
      return t.split("-").some((part) => part && !isKnown(part));
    });
    const tooLong = !s.explanation && tokens.length > MAX_WORDS;
    if (unknown.length || tooLong) {
      flagged.push({ ...s, unknown, n: tokens.length, tooLong });
      unknown.forEach((u) => unknownCount.set(u.toLowerCase(), (unknownCount.get(u.toLowerCase()) ?? 0) + 1));
    }
  }
}

const json = process.argv.includes("--json");
if (json) {
  console.log(JSON.stringify(flagged, null, 1));
} else {
  console.log(`${list.title}: ${list.words.length} words, ${total} sentences checked`);
  console.log(`flagged: ${flagged.length} (${Math.round((flagged.length / total) * 100)}%) · longer than ${MAX_WORDS} words: ${flagged.filter((f) => f.tooLong).length}`);
  console.log(`non-A1 words (${unknownCount.size}):`, [...unknownCount.entries()].sort((a, b) => b[1] - a[1]).map(([w, n]) => (n > 1 ? `${w}(${n})` : w)).join(", "));
}
