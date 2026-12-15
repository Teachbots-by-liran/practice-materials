"use client";

// Anti-skip: after a mistake the student can't tap straight past the explanation.
// The button fills up while it's locked, then unlocks (and takes the focus, so Enter works).

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useT } from "./lang";

/** How long the Continue button stays locked after a wrong answer. */
export const MISTAKE_LOCK_MS = 3000;

export function useUnlock(ms: number): boolean {
  const [open, setOpen] = useState(ms <= 0);
  useEffect(() => {
    if (ms <= 0) {
      setOpen(true);
      return;
    }
    setOpen(false);
    const t = setTimeout(() => setOpen(true), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return open;
}

export function LockedButton({
  ms,
  className = "wq-btn wq-btn-primary",
  onClick,
  children,
}: {
  ms: number;
  className?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  const open = useUnlock(ms);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) ref.current?.focus();
  }, [open]);
  return (
    <button
      ref={ref}
      className={`${className} wq-locked-btn ${open ? "" : "waiting"}`}
      style={{ "--lock": `${ms}ms` } as CSSProperties}
      disabled={!open}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** Stable order of two or three options, so they don't jump around on re-render. */
function order(options: string[], key: string): number[] {
  let seed = [...key].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 5);
  const idx = options.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    const j = seed % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}

/**
 * "Fix it yourself": after a wrong answer, the student taps the right answer to move on.
 * options[0] is the right one. Locked for a moment first, so the answer gets read.
 */
export function FixChoice({
  options,
  ms = MISTAKE_LOCK_MS,
  hebrew,
  onFixed,
}: {
  options: string[];
  ms?: number;
  /** The options are Hebrew (right-to-left). */
  hebrew?: boolean;
  onFixed: () => void;
}) {
  const t = useT();
  const open = useUnlock(ms);
  const shown = useMemo(() => order(options, options.join("|")), [options]);
  const [wrong, setWrong] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  return (
    <div className="wq-fix">
      <div className="wq-label">{t("Tap the right answer to go on", "לחצו על התשובה הנכונה כדי להמשיך")}</div>
      <div className={`wq-fix-opts wq-locked-wrap ${open ? "" : "waiting"}`} style={{ "--lock": `${ms}ms` } as CSSProperties}>
        {shown.map((i) => (
          <button
            key={i}
            className={`wq-opt ${hebrew ? "wq-opt-he" : ""} ${done && i === 0 ? "right" : ""} ${wrong === i ? "wrong" : ""}`}
            dir={hebrew ? "rtl" : undefined}
            lang={hebrew ? "he" : undefined}
            disabled={!open || done}
            onClick={() => {
              if (i === 0) {
                setDone(true);
                setTimeout(onFixed, 350);
              } else {
                setWrong(i);
                setTimeout(() => setWrong(null), 500);
              }
            }}
          >
            {options[i]}
          </button>
        ))}
      </div>
    </div>
  );
}
