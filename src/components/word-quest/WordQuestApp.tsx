"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { StudyConfig } from "@/lib/vocab/classroom";
import { dayKey } from "@/lib/vocab/dates";
import { DEFAULT_LIST_ID } from "@/lib/vocab/lists";
import { mergeProgress } from "@/lib/vocab/merge";
import { clearProgress, emptyProgress, loadProgress, saveProgress } from "@/lib/vocab/progress";
import { autoNewWords, emptyStats, type LessonStats } from "@/lib/vocab/lesson";
import { applyPlacement, buildSession, dueWords, MAX_REVIEWS, recentAccuracy, reviewGamePlan, type SessionPlan } from "@/lib/vocab/scheduler";
import { localConfig, needsPlacement, studyLists, withConfig } from "@/lib/vocab/study";
import type { StudentProgress } from "@/lib/vocab/types";
import {
  classesAvailable,
  classInfo,
  fetchLesson,
  sameClass,
  fetchMe,
  loadCachedConfig,
  loadSession,
  pushProgress,
  saveCachedConfig,
  saveSession,
  type CloudSession,
} from "./cloud";
import { Home } from "./Home";
import { LessonEnd, LessonHome, WaitingScreen } from "./Lesson";
import { LangProvider } from "./lang";
import { Placement } from "./Placement";
import { Results } from "./Results";
import { Session, type SessionSummary } from "./Session";
import { JoinForm, Welcome } from "./Welcome";

type View = "loading" | "welcome" | "join" | "placement" | "home" | "session" | "results" | "lesson-end";
type Round = "goal" | "more" | "game";

/** While waiting for the lesson, check often; during it, check now and then whether it has ended. */
const WAIT_POLL_MS = 5000;
const LESSON_POLL_MS = 15000;

const SYNC_DELAY_MS = 4000;

export function WordQuestApp({ joinCode }: { joinCode?: string } = {}) {
  const [view, setView] = useState<View>("loading");
  /** The class behind the link the student opened, if any. */
  const [invite, setInvite] = useState<{ code: string; name: string; beginner?: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [session, setSession] = useState<CloudSession | null>(null);
  const [config, setConfig] = useState<StudyConfig | null>(null);
  const [canJoin, setCanJoin] = useState(false);
  const [plan, setPlan] = useState<SessionPlan | null>(null);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [today, setToday] = useState(() => dayKey());
  const [offline, setOffline] = useState(false);
  const [round, setRound] = useState<Round>("goal");
  const [endStats, setEndStats] = useState<LessonStats | null>(null);
  /** Set when this computer's sign-in belongs to a lesson that has since ended. */
  const staleSignIn = useRef(false);

  const progressRef = useRef<StudentProgress | null>(null);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sync = useCallback(async (keepalive = false) => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = null;
    const s = loadSession();
    const p = progressRef.current;
    if (!s || !p) return;
    const merged = await pushProgress(s.token, p, keepalive);
    setOffline(!merged);
    if (merged && !keepalive) {
      // Keep anything answered while the request was in flight.
      const latest = progressRef.current ? mergeProgress(progressRef.current, merged) : merged;
      progressRef.current = latest;
      setProgress(latest);
      saveProgress(latest);
    }
  }, []);

  const update = useCallback(
    (p: StudentProgress) => {
      progressRef.current = p;
      setProgress(p);
      saveProgress(p);
      // At most one save every few seconds, so the teacher's live dashboard stays current.
      if (loadSession() && !syncTimer.current) syncTimer.current = setTimeout(() => sync(), SYNC_DELAY_MS);
    },
    [sync],
  );

  /** Loads the class setup and server progress, merging with what's on this phone. */
  const connect = useCallback(
    async (s: CloudSession, local: StudentProgress | null) => {
      const me = await fetchMe(s.token, dayKey());
      if (me.status === "signed-out") {
        saveSession(null);
        setSession(null);
        return null;
      }
      if (me.status === "offline") {
        setOffline(true);
        return local;
      }
      setOffline(false);
      // Shared computers: a sign-in from a lesson that has ended doesn't carry over.
      staleSignIn.current = !!s.lessonId && me.config.lesson?.id !== s.lessonId;
      setConfig(me.config);
      saveCachedConfig(me.config);
      const base = local ?? emptyProgress(s.nickname, me.config.mainListId);
      const merged = withConfig(me.progress ? mergeProgress(base, me.progress) : base, me.config);
      return { ...merged, name: s.nickname };
    },
    [],
  );

  useEffect(() => {
    (async () => {
      const local = loadProgress();
      const s = loadSession();
      setSession(s);
      setConfig(loadCachedConfig());
      setCanJoin(await classesAvailable());
      let p = local;
      if (s) p = (await connect(s, local)) ?? (loadSession() ? local : null);
      if (staleSignIn.current) {
        signOutToJoin();
        return;
      }
      if (p) {
        progressRef.current = p;
        setProgress(p);
        saveProgress(p);
        if (loadSession()) sync();
      }

      // Opened from a class link: already in that class → practise; otherwise → join it.
      if (joinCode) {
        const info = await classInfo(joinCode);
        if (info.ok && sameClass(loadSession(), info)) {
          window.history.replaceState(null, "", "/word-quest");
        } else if (info.ok) {
          setInvite({ code: info.code, name: info.name, beginner: info.beginner });
          setView("join");
          return;
        } else {
          setNotice(
            info.offline
              ? "No connection right now. Check your internet and open the class link again."
              : "This class link doesn't work anymore. Ask your teacher for the new one.",
          );
        }
      }
      setView(p ? "home" : "welcome");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connect, sync, joinCode]);

  // Phones keep tabs open for days: pick up the new date and fresh class setup on return,
  // and save progress when the student switches away.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setToday(dayKey());
        const s = loadSession();
        if (s && progressRef.current)
          connect(s, progressRef.current).then((p) => {
            if (staleSignIn.current) signOutToJoin();
            else if (p) update(p);
          });
      } else if (syncTimer.current) {
        sync(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connect, sync, update]);

  const effectiveConfig = useMemo(() => (progress ? config ?? localConfig(progress) : null), [config, progress]);
  const lists = useMemo(() => (progress && effectiveConfig ? studyLists(effectiveConfig, progress) : null), [effectiveConfig, progress]);

  // Nothing new to check in this list (every word already started): skip its placement.
  useEffect(() => {
    if (!progress || !lists || !needsPlacement(progress, lists.main.id, effectiveConfig)) return;
    if (lists.main.words.every((w) => progress.words[w.word])) update(applyPlacement(progress, lists.main, [], today));
  }, [progress, lists, effectiveConfig, today, update]);

  const beginner = !!effectiveConfig?.beginner;

  // ── Lessons ──
  // undefined: not in a class (or an old cached setup); null: in a class, no lesson running.
  const lesson = session ? effectiveConfig?.lesson : undefined;
  const lessonId = lesson?.id ?? null;
  /** The scheduler's date: the lesson day during a lesson, so spacing counts in lessons. */
  const day = lesson ? lesson.day : today;

  /** Signs this computer out and opens the class's sign-in, ready for the next student. */
  const signOutToJoin = useCallback(() => {
    const s = loadSession();
    const wasBeginner = !!loadCachedConfig()?.beginner;
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = null;
    saveSession(null);
    saveCachedConfig(null);
    clearProgress();
    setSession(null);
    setConfig(null);
    setProgress(null);
    progressRef.current = null;
    setPlan(null);
    setSummary(null);
    setEndStats(null);
    staleSignIn.current = false;
    if (s?.classCode) {
      setInvite({ code: s.classCode, name: s.className, beginner: wasBeginner });
      setView("join");
    } else setView("welcome");
  }, []);

  // Remember which lesson this sign-in belongs to, so it ends with the lesson.
  useEffect(() => {
    const s = loadSession();
    if (s && lessonId && s.lessonId !== lessonId) {
      const next = { ...s, lessonId };
      saveSession(next);
      setSession(next);
    }
  }, [lessonId]);

  // Waiting: start as soon as the teacher starts the lesson. During it: notice when it ends.
  const inClass = lesson !== undefined;
  useEffect(() => {
    if (!inClass || view === "lesson-end") return;
    let stop = false;
    const check = async () => {
      const s = loadSession();
      if (!s) return;
      const r = await fetchLesson(s.token);
      if (stop) return;
      if (r.status === "signed-out") return signOutToJoin();
      if (r.status !== "ok") return;
      const now = r.lesson?.id ?? null;
      if (now === lessonId) return;
      if (lessonId || s.lessonId) {
        // The lesson ended: save everything, show the summary, then sign out.
        const p = progressRef.current;
        const ended = lessonId ?? s.lessonId;
        await sync();
        if (stop) return;
        setEndStats(p?.lesson && p.lesson.id === ended ? p.lesson : null);
        setView("lesson-end");
      } else {
        const p = await connect(s, progressRef.current);
        if (p && !stop) update(p);
      }
    };
    const timer = setInterval(check, lessonId ? LESSON_POLL_MS : WAIT_POLL_MS);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [inClass, lessonId, view, connect, sync, update, signOutToJoin]);

  // Keyboard on a computer: 1–4 pick an option, letters fill the tiles, Backspace undoes,
  // ← / → answer a swipe question. Enter already presses the focused Continue button.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      const enabled = (sel: string) =>
        [...document.querySelectorAll<HTMLButtonElement>(sel)].filter((b) => !b.disabled && b.offsetParent !== null);
      let target: HTMLButtonElement | undefined;
      if (/^[1-9]$/.test(e.key)) target = enabled(".wq-opts .wq-opt")[Number(e.key) - 1];
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") target = enabled(`[data-key="${e.key}"]`)[0];
      else if (e.key === "Backspace") target = enabled('[aria-label="Delete last letter"]')[0];
      else if (/^[a-z']$/i.test(e.key))
        target = enabled(".wq-tile:not(.used)").find((b) => b.getAttribute("aria-label")?.toLowerCase() === e.key.toLowerCase());
      if (target) {
        e.preventDefault();
        target.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const render = (): ReactNode => {
    if (view === "lesson-end") return <LessonEnd stats={endStats} onDone={signOutToJoin} />;

    if (view === "loading") {
      return (
        <div className="wq-app">
          <div className="wq-center">Loading…</div>
        </div>
      );
    }

    if (view === "join") {
      return (
        <JoinForm
          invite={invite}
          signedInAs={session && invite && !sameClass(session, invite) ? session : null}
          onCancel={() => {
            setInvite(null);
            window.history.replaceState(null, "", "/word-quest");
            setView(progress ? "home" : "welcome");
          }}
          onJoined={async (s) => {
            // Shared computers: progress already on this computer belongs to whoever used it before
            // (another student, or someone practising without a class). Only keep it for the same account.
            const previous = loadSession();
            if (!previous || previous.token !== s.token) {
              clearProgress();
              saveCachedConfig(null);
              setConfig(null);
              progressRef.current = null;
            }
            saveSession(s);
            setSession(s);
            const p = await connect(s, progressRef.current);
            if (p) update(p);
            sync();
            setInvite(null);
            window.history.replaceState(null, "", "/word-quest");
            setView("home");
          }}
        />
      );
    }

    if (view === "welcome" || !progress || !lists || !effectiveConfig) {
      return (
        <Welcome
          canJoin={canJoin}
          notice={notice}
          onJoin={() => setView("join")}
          onSolo={(name) => {
            update(emptyProgress(name, DEFAULT_LIST_ID));
            setView("home");
          }}
        />
      );
    }

    // In a class, practice happens only during a lesson.
    if (session && lesson === null) return <WaitingScreen session={session} onSignOut={signOutToJoin} />;

    // A placement check for each new main list, so known words get harder questions.
    if (needsPlacement(progress, lists.main.id, effectiveConfig) && view !== "session" && view !== "results") {
      const unseen = { ...lists.main, words: lists.main.words.filter((w) => !progress.words[w.word]) };
      if (unseen.words.length) {
        return <Placement list={unseen} onDone={(known) => update(applyPlacement(progress, lists.main, known, day))} />;
      }
    }

    if (view === "session" && plan) {
      return (
        <Session
          list={lists.combined}
          sourceOf={lists.sourceOf}
          progress={progress}
          plan={plan}
          day={day}
          lesson={lesson ? { id: lesson.id, round } : undefined}
          onProgress={update}
          onExit={() => {
            sync();
            setView("home");
          }}
          onFinish={(s) => {
            setSummary(s);
            setView("results");
            setTimeout(() => sync(), 0);
          }}
        />
      );
    }

    if (view === "results" && summary) {
      return <Results summary={summary} progress={progress} list={lists.main} today={day} lessonMode={!!lesson} onHome={() => setView("home")} />;
    }

    if (session && lesson) {
      const unseenMain = lists.main.words.filter((w) => !progress.words[w.word]).length;
      const goalNew = Math.min(
        unseenMain,
        lesson.goalNew ?? autoNewWords({ beginner, pace: progress.pace, accuracy: recentAccuracy(progress), unseen: unseenMain }),
      );
      const started = lists.combined.words.filter((w) => progress.words[w.word]).length;
      const startRound = (r: Round) => {
        const p =
          r === "game"
            ? reviewGamePlan(lists.combined, progress, Math.random)
            : buildSession(lists.main, progress, day, Math.random, {
                newCount: r === "goal" ? goalNew : Math.min(3, unseenMain),
                extras: lists.extras.map((e) => e.list),
                reviewOnly: lists.reviewOnly,
                focus: effectiveConfig.focus,
                simple: beginner,
              });
        if (!p || !p.items.length) return;
        const now = new Date().toISOString();
        const cur = progress.lesson?.id === lesson.id ? progress.lesson : emptyStats(lesson.id, now);
        update({ ...progress, lesson: r === "goal" ? { ...cur, goalTotal: p.items.length, done: 0, lastAt: now } : { ...cur, lastAt: now } });
        setRound(r);
        setPlan(p);
        setView("session");
      };
      return (
        <LessonHome
          progress={progress}
          session={session}
          list={lists.main}
          day={day}
          stats={progress.lesson?.id === lesson.id ? progress.lesson : null}
          goalNew={goalNew}
          reviews={Math.min(dueWords(progress, lists.combined, day).length, MAX_REVIEWS)}
          unseen={unseenMain}
          canPlayGame={started >= 3}
          onStartGoal={() => startRound("goal")}
          onMoreWords={() => startRound("more")}
          onGame={() => startRound("game")}
          onProgress={update}
          onSignOut={signOutToJoin}
        />
      );
    }

    return (
      <Home
        progress={progress}
        lists={lists}
        config={effectiveConfig}
        session={session}
        offline={offline}
        canJoin={canJoin}
        today={today}
        onProgress={update}
        onJoin={() => setView("join")}
        onSignOut={() => {
          saveSession(null);
          saveCachedConfig(null);
          clearProgress();
          setSession(null);
          setConfig(null);
          setProgress(null);
          progressRef.current = null;
          setView("welcome");
        }}
        onStart={(extraNew) => {
          const p = buildSession(lists.main, progress, today, Math.random, {
            extraNew,
            extras: lists.extras.map((e) => e.list),
            reviewOnly: lists.reviewOnly,
            focus: effectiveConfig.focus,
            simple: beginner,
          });
          if (!p.items.length) return;
          setPlan(p);
          setView("session");
        }}
      />
    );
  };

  // The sign-in page of a beginner class is in Hebrew too (known from the class link).
  return <LangProvider hebrew={beginner || (view === "join" && !!invite?.beginner)}>{render()}</LangProvider>;
}
