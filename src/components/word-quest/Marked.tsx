import { Fragment, type ReactNode } from "react";

/** Renders "{word}" as a highlight and "{_}" as whatever `gap` is. */
export function Marked({ text, gap }: { text: string; gap?: ReactNode }) {
  const parts = text.split(/(\{[^{}]+\})/);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\{(.+)\}$/);
        if (!m) return <Fragment key={i}>{part}</Fragment>;
        if (m[1] === "_") return <Fragment key={i}>{gap ?? <span className="wq-gap">&nbsp;</span>}</Fragment>;
        return <mark key={i}>{m[1]}</mark>;
      })}
    </>
  );
}

/** A "Which word means…?" prompt: English, or Hebrew (right to left) in beginner courses. */
export function Prompt({ text }: { text: string }) {
  const hebrew = /[֐-׿]/.test(text);
  return hebrew ? (
    <p className="wq-sentence wq-he-prompt" dir="rtl" lang="he">
      {text}
    </p>
  ) : (
    <p className="wq-sentence">{text}</p>
  );
}

/** A glossary meaning without its numbering: "1. לצאת 2. לצאת לבלות" → "לצאת; לצאת לבלות". */
export function heText(he: string): string {
  return he.replace(/^\s*1\.\s*/, "").replace(/\s+\d\.\s*/g, "; ").trim();
}

/** Plain text with marks and gaps removed, for measuring how much there is to read. */
export function plain(text: string): string {
  return text.replace(/\{_\}/g, "___").replace(/[{}]/g, "");
}

export function Boxes({ answer, typed, ghostFirst }: { answer: string; typed: string; ghostFirst?: boolean }) {
  // One box per letter; spaces, apostrophes and hyphens ("get along", "you're") are shown as they are.
  const letters = typed.replace(/[^a-z]/g, "");
  let n = 0;
  return (
    <span className="wq-boxes" aria-hidden="true">
      {[...answer].map((c, k) => {
        if (!/[a-z]/.test(c)) return c === " " ? <span key={k} className="space" /> : <span key={k} className="sep">{c}</span>;
        const i = n++;
        const showGhost = i === 0 && ghostFirst && !letters;
        return (
          <i key={k} className={showGhost ? "ghost" : undefined}>
            {letters[i] ?? (showGhost ? c : "")}
          </i>
        );
      })}
    </span>
  );
}
