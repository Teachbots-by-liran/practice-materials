"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { gradeTyped, normalize } from "@/lib/vocab/grading";
import { formsOf } from "@/lib/vocab/validate";
import type {
  ChatQuestion,
  ClozeQuestion,
  FamilyQuestion,
  MeaningQuestion,
  PickQuestion,
  SwipeQuestion,
  WordEntry,
} from "@/lib/vocab/types";
import type { AnswerResult } from "./answer";
import { canSpeak, speak } from "./fx";
import { Boxes, heText, Marked, plain, Prompt } from "./Marked";
import { useHebrewUI, useT } from "./lang";
import { useLockAndTimer, useShuffled } from "./useOptions";

type Dock = (node: ReactNode) => ReactNode;

/** Every question screen renders its body plus whatever goes in the bottom dock. */
interface Base {
  entry: WordEntry;
  lockMs: number;
  onAnswer: (r: AnswerResult) => void;
  /** Header row (eyebrow + flag button), supplied by the session. */
  head: (label: string) => ReactNode;
  dock: Dock;
}

/** Says the word once when the screen opens (after a moment, so it doesn't clash with sounds). */
function useSayOnce(word: string) {
  useEffect(() => {
    if (!canSpeak()) return;
    const t = setTimeout(() => speak(word), 450);
    return () => clearTimeout(t);
  }, [word]);
}

/** "🔊 Hear it" — says the word again. */
function HearIt({ word }: { word: string }) {
  const t = useT();
  if (!canSpeak()) return null;
  return (
    <button className="wq-speak" onClick={() => speak(word)} aria-label={`Hear "${word}"`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14" />
      </svg>
      {t("Hear it", "הקשיבו")}
    </button>
  );
}

function LockNote({ locked }: { locked: boolean }) {
  const t = useT();
  return locked ? <p className="wq-lock-note">{t("Read it first… answers unlock in a moment", "קראו קודם… התשובות ייפתחו עוד רגע")}</p> : null;
}

// ── Meet ───────────────────────────────────────────────────────────

export function MeetScreen({
  entry,
  star,
  heGuess,
  noGuess,
  onDone,
  dock,
}: {
  entry: WordEntry;
  star?: boolean;
  /** Beginner classes guess from Hebrew meanings: the right one first, then other words' meanings. */
  heGuess?: string[];
  /** Beginner classes: no guessing; the word is shown with its meaning straight away. */
  noGuess?: boolean;
  onDone: (guessedRight: boolean) => void;
  dock: Dock;
}) {
  const [phase, setPhase] = useState<"guess" | "learn">(noGuess ? "learn" : "guess");
  const [picked, setPicked] = useState<number | null>(null);
  const guess = heGuess ? { options: heGuess, answer: 0 } : entry.meet;
  const options = useShuffled(guess.options, entry.word);
  const guessedRight = picked === guess.answer;
  useSayOnce(entry.word);
  const markedWord = entry.meet.sentence.match(/\{([^}]+)\}/)?.[1] ?? entry.word;
  const t = useT();
  const hebrew = useHebrewUI();

  if (phase === "guess") {
    return (
      <>
        <div className="wq-eyebrow">{star ? t("⭐ Extra word · guess first", "⭐ מילה נוספת · נחשו קודם") : t("New word · guess first", "מילה חדשה · נחשו קודם")}</div>
        <div className="wq-word-row">
          {entry.emoji && (
          <span className="wq-emoji" aria-hidden="true">
            {entry.emoji}
          </span>
        )}
        <h1 className="wq-big-word">{entry.word}</h1>
          <span className="wq-pos">{entry.pos}</span>
          <HearIt word={entry.word} />
        </div>
        <p className="wq-sentence">
          <Marked text={entry.meet.sentence} />
        </p>
        <h2 className="wq-prompt">{t(`What do you think “${markedWord}” means here?`, `מה לדעתכם פירוש “${markedWord}” כאן?`)}</h2>
        {dock(
          <div className="wq-opts">
            {options.map(({ item, original }) => (
              <button
                key={original}
                className={`wq-opt ${heGuess ? "wq-opt-he" : ""} ${picked !== null && original === guess.answer ? "right" : ""} ${picked === original && original !== guess.answer ? "picked" : ""}`}
                dir={heGuess ? "rtl" : undefined}
                lang={heGuess ? "he" : undefined}
                disabled={picked !== null}
                onClick={() => {
                  setPicked(original);
                  setTimeout(() => setPhase("learn"), 800);
                }}
              >
                {item}
              </button>
            ))}
          </div>,
        )}
      </>
    );
  }

  return (
    <>
      <div className="wq-eyebrow">
        {noGuess
          ? star
            ? t("⭐ Extra word", "⭐ מילה נוספת")
            : t("New word", "מילה חדשה")
          : guessedRight
            ? t("Good guess!", "ניחוש טוב!")
            : t("Nice try. Guessing still helps you remember.", "ניסיון יפה. גם ניחוש עוזר לזכור.")}
      </div>
      <div className="wq-word-row">
        {entry.emoji && (
          <span className="wq-emoji" aria-hidden="true">
            {entry.emoji}
          </span>
        )}
        <h1 className="wq-big-word">{entry.word}</h1>
        <span className="wq-pos">{entry.pos}</span>
        <HearIt word={entry.word} />
      </div>
      <div className="wq-learn">
        <div style={{ order: hebrew ? 1 : 0 }}>
          <div className="wq-label">{t("Meaning", "פירוש באנגלית")}</div>
          <p className="wq-def">{entry.definition}</p>
        </div>
        <div>
          <div className="wq-label">בעברית</div>
          <div className="wq-he" dir="rtl" lang="he">
            {entry.he}
          </div>
        </div>
        {entry.family.length > 0 && (
          <div style={{ order: 2 }}>
            <div className="wq-label">{t("Word family", "משפחת מילים")}</div>
            <div className="wq-family">
              {[{ form: entry.word, pos: entry.pos }, ...entry.family].map((f, k) => (
                <span key={f.form} className={`wq-chip ${k === 0 ? "here" : ""}`}>
                  {f.form}
                  <small>{f.pos}</small>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
      {dock(
        <button className="wq-btn wq-btn-primary" onClick={() => onDone(guessedRight)} autoFocus>
          {t("Got it", "הבנתי")}
        </button>,
      )}
    </>
  );
}

// ── Multiple choice: meaning and cloze ─────────────────────────────

export function ChoiceScreen({ q, lockMs, onAnswer, head, dock, boss }: Base & { q: MeaningQuestion | ClozeQuestion; boss?: boolean }) {
  const options = useShuffled(q.options, q.id);
  const [picked, setPicked] = useState<number | null>(null);
  const { locked, elapsed } = useLockAndTimer(lockMs);
  const text = q.type === "meaning" ? q.prompt : q.sentence;
  const chars = plain(text).length + q.options.join(" ").length;
  const t = useT();

  const choose = (original: number, shown: number) => {
    if (picked !== null) return;
    setPicked(original);
    onAnswer({
      correct: original === q.answer,
      hinted: false,
      ms: elapsed(),
      chars,
      choice: shown,
      format: q.type,
      production: false,
      correctText: q.options[q.answer],
      picked: q.options[original],
      explain: q.type === "cloze" ? q.explain : undefined,
      explainHe: q.type === "cloze" ? q.explainHe : undefined,
    });
  };

  return (
    <>
      {!boss && head(q.type === "meaning" ? t("Quick check", "בדיקה מהירה") : t("Fill the gap", "השלימו את החסר"))}
      {q.type === "meaning" ? (
        <>
          <h2 className="wq-prompt">{t("Which word means…", "איזו מילה פירושה…")}</h2>
          <Prompt text={q.prompt} />
        </>
      ) : (
        <>
          {!boss && <h2 className="wq-prompt">{t("Which word fits?", "איזו מילה מתאימה?")}</h2>}
          <p className="wq-sentence">
            <Marked text={q.sentence} />
          </p>
        </>
      )}
      {dock(
        <>
          <LockNote locked={locked} />
          <div className={`wq-opts ${locked ? "locked" : ""}`}>
            {options.map(({ item, original }, shown) => {
              const state =
                picked === null ? "" : original === q.answer ? "right" : picked === original ? "wrong" : "";
              return (
                <button key={original} className={`wq-opt ${state}`} disabled={locked || picked !== null} onClick={() => choose(original, shown)}>
                  {item}
                </button>
              );
            })}
          </div>
        </>,
      )}
    </>
  );
}

// ── Swipe ──────────────────────────────────────────────────────────

export function SwipeScreen({ q, lockMs, onAnswer, head, dock }: Base & { q: SwipeQuestion }) {
  const card = useRef<HTMLDivElement>(null);
  const yes = useRef<HTMLSpanElement>(null);
  const no = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ x0: number | null; dx: number }>({ x0: null, dx: 0 });
  const [done, setDone] = useState(false);
  const { locked, elapsed } = useLockAndTimer(lockMs);
  const t = useT();

  const decide = (saysCorrect: boolean) => {
    if (done || locked) return;
    setDone(true);
    const el = card.current;
    if (el) {
      el.classList.add("fly");
      el.style.transform = `translateX(${saysCorrect ? 140 : -140}%) rotate(${saysCorrect ? 18 : -18}deg)`;
      el.style.opacity = "0";
    }
    onAnswer({
      correct: saysCorrect === q.correct,
      hinted: false,
      ms: elapsed(),
      chars: plain(q.sentence).length,
      format: "swipe",
      production: false,
      correctText: q.correct ? t("This use is correct.", "השימוש במילה נכון.") : t("This use is wrong.", "השימוש במילה לא נכון."),
      explain: q.explain,
      explainHe: q.explainHe,
    });
  };

  const setStamps = (dx: number) => {
    if (yes.current) yes.current.style.opacity = String(Math.max(0, dx / 90));
    if (no.current) no.current.style.opacity = String(Math.max(0, -dx / 90));
  };

  return (
    <>
      {head(t("Swipe", "נכון או לא?"))}
      <h2 className="wq-prompt">{t("Is the word used correctly?", "האם המילה מתאימה למשפט?")}</h2>
      <p className="wq-sub">{t("Swipe right for yes, left for no.", "החליקו ימינה ל״כן״, שמאלה ל״לא״.")}</p>
      <div className="wq-deck">
        <div
          ref={card}
          className="wq-card"
          onPointerDown={(e) => {
            if (done || locked) return;
            drag.current.x0 = e.clientX;
            e.currentTarget.setPointerCapture(e.pointerId);
            e.currentTarget.classList.remove("fly");
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d.x0 === null) return;
            d.dx = e.clientX - d.x0;
            e.currentTarget.style.transform = `translateX(${d.dx}px) rotate(${d.dx / 18}deg)`;
            setStamps(d.dx);
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            if (d.x0 === null) return;
            d.x0 = null;
            if (Math.abs(d.dx) > 90) decide(d.dx > 0);
            else {
              e.currentTarget.classList.add("fly");
              e.currentTarget.style.transform = "";
              setStamps(0);
            }
            d.dx = 0;
          }}
        >
          <span ref={yes} className="wq-stamp yes">{t("YES", "כן")}</span>
          <span ref={no} className="wq-stamp no">{t("NO", "לא")}</span>
          <div>
            <Marked text={q.sentence} />
          </div>
        </div>
      </div>
      {dock(
        <>
          <LockNote locked={locked} />
          <div className="wq-row">
            <button className="wq-btn wq-btn-ghost" style={{ color: "var(--bad)" }} disabled={done || locked} onClick={() => decide(false)} data-key="ArrowLeft">
              {t("✕ Wrong use", "✕ לא נכון")}
            </button>
            <button className="wq-btn wq-btn-ghost" style={{ color: "var(--good)" }} disabled={done || locked} onClick={() => decide(true)} data-key="ArrowRight">
              {t("✓ Correct", "✓ נכון")}
            </button>
          </div>
        </>,
      )}
    </>
  );
}

// ── Produce: chat reply or word family, typed or with letter tiles ─

const DECOY_LETTERS = "aeioulnrst";

/** Puts tapped letters into the answer's shape: "getalong" → "get along". */
function fillPattern(answer: string, letters: string): string {
  let k = 0;
  return [...answer].map((c) => (/[a-z]/.test(c) ? (letters[k++] ?? "") : c)).join("");
}

export function ProduceScreen({
  entry,
  q,
  mode,
  showCue,
  realWords,
  onAnswer,
  head,
  dock,
}: Base & { q: ChatQuestion | FamilyQuestion; mode: "typed" | "tiles"; showCue: boolean; realWords: string[] }) {
  const answer = q.answer.toLowerCase();
  const [typed, setTyped] = useState("");
  const [usedTiles, setUsedTiles] = useState<number[]>([]);
  const [hinted, setHinted] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [result, setResult] = useState<"ok" | "no" | null>(null);
  const triedAlso = useRef(false);
  const t = useT();
  const hebrew = useHebrewUI();
  const { elapsed } = useLockAndTimer(0);
  // Tiles are letters only; spaces and apostrophes ("get along", "you're") are filled in.
  const answerLetters = answer.replace(/[^a-z]/g, "");
  const tiles = useMemo(() => {
    const letters = [...answer.replace(/[^a-z]/g, "")];
    for (let i = 0; i < 2; i++) letters.push(DECOY_LETTERS[Math.floor(Math.random() * DECOY_LETTERS.length)]);
    for (let i = letters.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [letters[i], letters[j]] = [letters[j], letters[i]];
    }
    return letters;
  }, [answer]);

  const finish = (given: string) => {
    const alsoFits = q.type === "chat" ? (q.alsoFits ?? []).map(normalize) : [];
    if (!triedAlso.current && alsoFits.includes(normalize(given))) {
      triedAlso.current = true;
      setNote(
        t(
          `Good English! “${given.trim()}” fits too, but we're practising a different word. Try again.`,
          `אנגלית טובה! “${given.trim()}” מתאימה גם, אבל אנחנו מתרגלים מילה אחרת. נסו שוב.`,
        ),
      );
      setTyped("");
      setUsedTiles([]);
      return;
    }
    const grade = gradeTyped(given, answer, realWords);
    setResult(grade === "wrong" ? "no" : "ok");
    onAnswer({
      correct: grade !== "wrong",
      typo: grade === "typo",
      hinted,
      ms: elapsed(),
      chars: 0,
      format: mode,
      production: true,
      correctText: q.answer,
      picked: given.trim(),
      explain:
        grade === "typo"
          ? t(`Small spelling slip, counted correct. It's spelled “${q.answer}”.`, `טעות כתיב קטנה, נחשב נכון. כותבים “${q.answer}”.`)
          : undefined,
    });
  };

  const tapTile = (i: number) => {
    if (result || usedTiles.includes(i)) return;
    const next = typed + tiles[i];
    setUsedTiles([...usedTiles, i]);
    setTyped(next);
    if (next.length === answerLetters.length) finish(fillPattern(answer, next));
  };
  const backspace = () => {
    if (result || !usedTiles.length) return;
    setUsedTiles(usedTiles.slice(0, -1));
    setTyped(typed.slice(0, -1));
  };

  const boxes = <Boxes answer={answer} typed={typed.toLowerCase()} ghostFirst={showCue} />;
  const hintBody =
    q.type === "family" ? (
      <span>{q.hint}</span>
    ) : (
      <>
        <span className="wq-he" dir="rtl" lang="he" style={{ background: "none", padding: 0 }}>
          {entry.he}
        </span>
        {!showCue && (
          <span>
            {t("Starts with", "מתחילה באות")} <b>{answer[0]}</b>
          </span>
        )}
      </>
    );

  return (
    <>
      {head(q.type === "family" ? t("Word family", "משפחת מילים") : showCue ? t("Recall", "השלימו את המילה") : t("Recall · from memory", "השלימו · מהזיכרון"))}
      {q.type === "chat" ? (
        <>
          <h2 className="wq-prompt">{t(`Finish your reply to ${q.who}`, `השלימו את התשובה שלכם ל־⁨${q.who}⁩`)}</h2>
          <div className="wq-chat">
            <div className="wq-msg them">
              <span className="who">{q.who}</span>
              {q.them}
            </div>
            <div className="wq-msg me">
              <Marked text={q.me} gap={boxes} />
            </div>
          </div>
          {showCue && (
            <p className="wq-cue">
              {hebrew ? (
                <>
                  בעברית:{" "}
                  <b dir="rtl" lang="he">
                    {entry.he}
                  </b>
                </>
              ) : (
                <>
                  Meaning: <b>{entry.definition}</b>
                </>
              )}
            </p>
          )}
        </>
      ) : (
        <>
          <h2 className="wq-prompt">
            {t("Complete with the right form of", "השלימו בצורה הנכונה של")} <mark>{entry.word}</mark>
          </h2>
          <p className="wq-sentence">
            <Marked text={q.sentence} gap={boxes} />
          </p>
        </>
      )}
      {note && <div className="wq-note-box">{note}</div>}
      {hinted && <div className="wq-hint-box">{hintBody}</div>}

      {mode === "typed" ? (
        <>
          <input
            className={`wq-answer ${result ?? ""}`}
            type="text"
            value={typed}
            placeholder={showCue ? t(`Starts with “${answer[0]}”…`, `מתחילה ב־“${answer[0]}”…`) : t("Type the word", "הקלידו את המילה")}
            maxLength={answer.length + 4}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            aria-label="Your answer"
            disabled={!!result}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && typed.trim()) finish(typed);
            }}
            onFocus={(e) => setTimeout(() => e.target.scrollIntoView({ block: "center", behavior: "smooth" }), 300)}
          />
          {/[֐-׿]/.test(typed) && <p className="wq-cue">{t("Your keyboard is set to Hebrew. Switch it to English to answer.", "המקלדת בעברית. החליפו לאנגלית כדי לענות.")}</p>}
          <div className="wq-row">
            <button className="wq-btn wq-btn-ghost" disabled={hinted || !!result} onClick={() => setHinted(true)}>
              {t("💡 Hint", "💡 רמז")}
            </button>
            <button className="wq-btn wq-btn-primary" disabled={!typed.trim() || !!result} onClick={() => finish(typed)}>
              {t("Check", "בדיקה")}
            </button>
          </div>
        </>
      ) : (
        dock(
          <>
            <div className="wq-tiles">
              {tiles.map((t, i) => (
                <button key={i} className={`wq-tile ${usedTiles.includes(i) ? "used" : ""}`} onClick={() => tapTile(i)} aria-label={t}>
                  {t}
                </button>
              ))}
            </div>
            <div className="wq-row">
              <button className="wq-btn wq-btn-ghost" disabled={hinted || !!result} onClick={() => setHinted(true)}>
                {t("💡 Hint", "💡 רמז")}
              </button>
              <button className="wq-btn wq-btn-ghost" disabled={!usedTiles.length || !!result} onClick={backspace} aria-label="Delete last letter">
                {t("⌫ Undo", "⌫ מחיקה")}
              </button>
            </div>
          </>,
        )
      )}
    </>
  );
}

// ── Pick all that fit ──────────────────────────────────────────────

export function PickScreen({ entry, q, lockMs, onAnswer, head, dock }: Base & { q: PickQuestion }) {
  const options = useShuffled(q.options, q.id);
  const [sel, setSel] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  const { locked, elapsed } = useLockAndTimer(lockMs);

  const check = () => {
    setChecked(true);
    const correct = q.options.every((o, i) => o.correct === sel.includes(i));
    onAnswer({
      correct,
      hinted: false,
      ms: elapsed(),
      chars: q.options.map((o) => plain(o.text)).join(" ").length,
      format: "pick",
      production: false,
      correctText: q.options.filter((o) => o.correct).map((o) => `• ${plain(o.text)}`).join("\n"),
      explain: q.explain,
    });
  };

  return (
    <>
      {head("Pick all that fit")}
      <h2 className="wq-prompt">
        Which sentences use <mark>{entry.word}</mark> correctly?
      </h2>
      <p className="wq-sub">Choose all the correct ones.</p>
      <div className="wq-opts">
        {options.map(({ item, original }) => {
          const on = sel.includes(original);
          let state = on ? "picked" : "";
          if (checked) state = item.correct ? (on ? "right" : "missed") : on ? "wrong" : "";
          return (
            <button
              key={original}
              className={`wq-opt wq-check ${state}`}
              disabled={checked || locked}
              aria-pressed={on}
              onClick={() => setSel(on ? sel.filter((i) => i !== original) : [...sel, original])}
            >
              <span className="box">{on ? "✓" : ""}</span>
              <span>
                <Marked text={item.text} />
              </span>
            </button>
          );
        })}
      </div>
      {dock(
        <>
          <LockNote locked={locked} />
          <button className="wq-btn wq-btn-primary" disabled={!sel.length || checked || locked} onClick={check}>
            Check
          </button>
        </>,
      )}
    </>
  );
}

// ── Word bank ──────────────────────────────────────────────────────

export interface BankLine {
  entry: WordEntry;
  q: ChatQuestion;
}

export function BankScreen({
  lines,
  distractors,
  onDone,
  dock,
}: {
  lines: BankLine[];
  distractors: string[];
  onDone: (results: { word: string; qid: string; correct: boolean }[], ms: number) => void;
  dock: Dock;
}) {
  const chips = useShuffled([...lines.map((l) => l.q.answer), ...distractors], lines.map((l) => l.q.id).join());
  const [filled, setFilled] = useState<(number | null)[]>(lines.map(() => null));
  const [active, setActive] = useState(0);
  const [checked, setChecked] = useState(false);
  const { elapsed } = useLockAndTimer(0);

  const place = (chip: number) => {
    if (checked) return;
    const next = [...filled];
    next[active] = chip;
    setFilled(next);
    const empty = next.findIndex((f) => f === null);
    if (empty >= 0) setActive(empty);
  };

  return (
    <>
      <div className="wq-eyebrow">Word bank</div>
      <h2 className="wq-prompt">Fill each gap with the right word</h2>
      <p className="wq-sub">Two words won&apos;t be used.</p>
      <div className="wq-bank-lines">
        {lines.map((l, i) => {
          const chip = filled[i];
          const word = chip === null ? null : chips[chip].item;
          let state = chip !== null ? "filled" : "";
          if (checked) state = word?.toLowerCase() === l.q.answer.toLowerCase() ? "right" : "wrong";
          return (
            <p key={l.q.id} className="wq-sentence">
              <Marked
                text={l.q.me}
                gap={
                  <button
                    className={`wq-slot ${state} ${active === i && !checked ? "active" : ""}`}
                    onClick={() => {
                      if (checked) return;
                      setActive(i);
                      if (chip !== null) setFilled(filled.map((f, k) => (k === i ? null : f)));
                    }}
                    aria-label={`Gap ${i + 1}${word ? `: ${word}` : ""}`}
                  >
                    {word ?? " "}
                  </button>
                }
              />
            </p>
          );
        })}
      </div>
      {dock(
        <>
          <div className="wq-chips">
            {chips.map(({ item }, i) => (
              <button key={i} className="wq-chip-btn" disabled={checked || filled.includes(i)} onClick={() => place(i)}>
                {item}
              </button>
            ))}
          </div>
          <button
            className="wq-btn wq-btn-primary"
            disabled={checked || filled.some((f) => f === null)}
            onClick={() => {
              setChecked(true);
              onDone(
                lines.map((l, i) => ({
                  word: l.entry.word,
                  qid: l.q.id,
                  correct: chips[filled[i]!].item.toLowerCase() === l.q.answer.toLowerCase(),
                })),
                elapsed(),
              );
            }}
          >
            Check
          </button>
        </>,
      )}
    </>
  );
}

// ── Write your own sentence ────────────────────────────────────────

export function WriteScreen({ entry, onDone, dock }: { entry: WordEntry; onDone: (text: string | null) => void; dock: Dock }) {
  const [text, setText] = useState("");
  const forms = useMemo(() => formsOf(entry), [entry]);
  const words = text.trim().split(/\s+/).filter(Boolean);
  // Forms can be phrases ("get along", "was born"), so look for them in the whole sentence.
  const sentence = ` ${text.toLowerCase().replace(/[^a-z' ]/g, " ").replace(/\s+/g, " ")} `;
  const usesWord = forms.some((f) => sentence.includes(` ${f} `));
  const valid = usesWord && words.length >= 5;

  return (
    <>
      <div className="wq-eyebrow">Bonus · +20 XP</div>
      <h2 className="wq-prompt">
        Write your own sentence with <mark>{entry.word}</mark>
      </h2>
      <p className="wq-sub">About your life, your friends, school, anything. Your teacher may read it.</p>
      <textarea
        className="wq-textarea"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={`e.g. something you want to ${entry.pos === "verb" ? entry.word : "talk about"}…`}
        autoCapitalize="sentences"
        aria-label="Your sentence"
        maxLength={300}
      />
      <p className="wq-cue">
        {!text.trim()
          ? "At least 5 words, using the word (any form)."
          : !usesWord
            ? `Use “${entry.word}” (or a form of it) in your sentence.`
            : words.length < 5
              ? "A little longer: at least 5 words."
              : "Looks good!"}
      </p>
      {dock(
        <div className="wq-row">
          <button className="wq-btn wq-btn-link" onClick={() => onDone(null)}>
            Skip
          </button>
          <button className="wq-btn wq-btn-primary" disabled={!valid} onClick={() => onDone(text.trim())}>
            Save
          </button>
        </div>,
      )}
    </>
  );
}

// ── Beginners: matching game ───────────────────────────────────────

/** Match each English word to its Hebrew meaning. Click one, then the other (either order). */
export function MatchScreen({
  entries,
  onDone,
}: {
  entries: WordEntry[];
  onDone: (results: { word: string; correct: boolean }[], ms: number) => void;
}) {
  const t = useT();
  const key = entries.map((e) => e.word).join("|");
  const english = useShuffled(entries.map((e) => e.word), `${key}:en`);
  const hebrew = useShuffled(entries.map((e) => heText(e.he)), `${key}:he`);
  const [en, setEn] = useState<number | null>(null);
  const [he, setHe] = useState<number | null>(null);
  const [matched, setMatched] = useState<number[]>([]);
  const [wrong, setWrong] = useState<[number, number] | null>(null);
  const missed = useRef(new Set<number>());
  const { elapsed } = useLockAndTimer(0);

  const tryPair = (a: number | null, b: number | null) => {
    if (a === null || b === null) return;
    if (a === b) {
      const next = [...matched, a];
      setMatched(next);
      setEn(null);
      setHe(null);
      if (next.length === entries.length) {
        setTimeout(() => onDone(entries.map((e, i) => ({ word: e.word, correct: !missed.current.has(i) })), elapsed()), 400);
      }
    } else {
      missed.current.add(a);
      setWrong([a, b]);
      setTimeout(() => {
        setWrong(null);
        setEn(null);
        setHe(null);
      }, 600);
    }
  };

  const cls = (side: "en" | "he", i: number) => {
    if (matched.includes(i)) return "done";
    if (wrong && wrong[side === "en" ? 0 : 1] === i) return "wrong";
    return (side === "en" ? en : he) === i ? "picked" : "";
  };

  return (
    <>
      <div className="wq-eyebrow">{t("Matching game", "משחק התאמה")}</div>
      <h2 className="wq-prompt">{t("Match each word to its meaning", "התאימו כל מילה לפירוש שלה")}</h2>
      <p className="wq-sub">{t("Click a word, then its meaning.", "לחצו על מילה, ואז על הפירוש שלה.")}</p>
      <div className="wq-match">
        <div className="wq-match-col">
          {english.map(({ item, original }) => (
            <button
              key={original}
              className={`wq-match-btn ${cls("en", original)}`}
              disabled={matched.includes(original) || !!wrong}
              onClick={() => {
                setEn(original);
                tryPair(original, he);
              }}
            >
              {entries[original].emoji && <span aria-hidden="true">{entries[original].emoji} </span>}
              {item}
            </button>
          ))}
        </div>
        <div className="wq-match-col">
          {hebrew.map(({ item, original }) => (
            <button
              key={original}
              dir="rtl"
              lang="he"
              className={`wq-match-btn wq-match-he ${cls("he", original)}`}
              disabled={matched.includes(original) || !!wrong}
              onClick={() => {
                setHe(original);
                tryPair(en, original);
              }}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

// ── Beginners: Hebrew → English with letter tiles ──────────────────

export function SpellScreen({ entry, onAnswer, dock }: { entry: WordEntry; onAnswer: (r: AnswerResult) => void; dock: Dock }) {
  const t = useT();
  const answer = entry.word.toLowerCase();
  const answerLetters = answer.replace(/[^a-z]/g, "");
  const [typed, setTyped] = useState("");
  const [used, setUsed] = useState<number[]>([]);
  const [hinted, setHinted] = useState(false);
  const [result, setResult] = useState<"ok" | "no" | null>(null);
  const { elapsed } = useLockAndTimer(0);
  useSayOnce(entry.word);
  const tiles = useMemo(() => {
    const letters = [...answerLetters];
    for (let i = 0; i < 2; i++) letters.push(DECOY_LETTERS[Math.floor(Math.random() * DECOY_LETTERS.length)]);
    for (let i = letters.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [letters[i], letters[j]] = [letters[j], letters[i]];
    }
    return letters;
  }, [answerLetters]);

  const tap = (i: number) => {
    if (result || used.includes(i)) return;
    const next = typed + tiles[i];
    setUsed([...used, i]);
    setTyped(next);
    if (next.length === answerLetters.length) {
      const correct = next === answerLetters;
      setResult(correct ? "ok" : "no");
      onAnswer({ correct, hinted, ms: elapsed(), chars: 0, format: "tiles", production: true, correctText: entry.word });
    }
  };

  return (
    <>
      <div className="wq-eyebrow">{t("Spell it", "איך כותבים באנגלית?")}</div>
      <h2 className="wq-prompt">{t("Build the English word for:", "בנו את המילה באנגלית:")}</h2>
      <p className="wq-sentence wq-he-prompt" dir="rtl" lang="he">
        {entry.emoji ? `${heText(entry.he)} ${entry.emoji}` : heText(entry.he)}
      </p>
      <p className="wq-sentence wq-spell-boxes">
        <Boxes answer={answer} typed={fillPattern(answer, typed)} ghostFirst={hinted} />
      </p>
      <div className="wq-hear-row">
        <HearIt word={entry.word} />
      </div>
      {dock(
        <>
          <div className="wq-tiles">
            {tiles.map((l, i) => (
              <button key={i} className={`wq-tile ${used.includes(i) ? "used" : ""}`} onClick={() => tap(i)} aria-label={l}>
                {l}
              </button>
            ))}
          </div>
          <div className="wq-row">
            <button className="wq-btn wq-btn-ghost" disabled={hinted || !!result || typed.length > 0} onClick={() => setHinted(true)}>
              {t("💡 First letter", "💡 האות הראשונה")}
            </button>
            <button
              className="wq-btn wq-btn-ghost"
              disabled={!used.length || !!result}
              onClick={() => {
                setUsed(used.slice(0, -1));
                setTyped(typed.slice(0, -1));
              }}
              aria-label="Delete last letter"
            >
              {t("⌫ Undo", "⌫ מחיקה")}
            </button>
          </div>
        </>,
      )}
    </>
  );
}
