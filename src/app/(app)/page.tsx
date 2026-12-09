// src/app/(app)/page.tsx
// Home: one clear next step (continue where you stopped), a gentle daily goal,
// the verse of the day, reviews when due, and recent surahs
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, ChevronRight, Mic, MoonStar, Brain, Target, Check } from "lucide-react";
import { surahsMetadata } from "@/data/quran/metadata/surahs";
import { useReaderStore } from "@/stores/readerStore";
import { useMemorizationStore } from "@/stores/memorizationStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useActivityStore } from "@/stores/activityStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useMushafNavStore } from "@/stores/mushafNavStore";
import { useHydrated } from "@/hooks/useHydrated";
import VerseOfTheDay from "@/components/home/VerseOfTheDay";
import { cn } from "@/lib/utils";

const HIJRI_MONTHS = [
  "Muharram", "Safar", "Rabi' I", "Rabi' II", "Jumada I", "Jumada II",
  "Rajab", "Sha'ban", "Ramadan", "Shawwal", "Dhu al-Qi'dah", "Dhu al-Hijjah",
];

/**
 * Today's Hijri date ("Jumada II 23, 1448 AH"). Numbers come from the Umm
 * al-Qura calendar when the browser has it; the month names are our own, since
 * some (Android's WebView) fall back to Gregorian names and a "BC" era. Without
 * Islamic calendar support the tabular (arithmetic) calendar is used.
 */
function getIslamicDate(): string {
  const now = new Date();
  try {
    const fmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
      day: "numeric",
      month: "numeric",
      year: "numeric",
    });
    if (fmt.resolvedOptions().calendar.startsWith("islamic")) {
      const part = (t: string) => Number(fmt.formatToParts(now).find((p) => p.type === t)?.value);
      const [d, m, y] = [part("day"), part("month"), part("year")];
      if (d && m >= 1 && m <= 12 && y > 1300) return `${HIJRI_MONTHS[m - 1]} ${d}, ${y} AH`;
    }
  } catch {
    // fall through to the arithmetic calendar
  }
  // Tabular Islamic calendar from the Julian day number
  const jd = Math.floor(now.getTime() / 86400000 + 2440587.5);
  const l0 = jd - 1948440 + 10632;
  const n = Math.floor((l0 - 1) / 10631);
  const l1 = l0 - 10631 * n + 354;
  const j =
    Math.floor((10985 - l1) / 5316) * Math.floor((50 * l1) / 17719) +
    Math.floor(l1 / 5670) * Math.floor((43 * l1) / 15238);
  const l2 =
    l1 -
    Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) -
    Math.floor(j / 16) * Math.floor((15238 * j) / 43) +
    29;
  const m = Math.floor((24 * l2) / 709);
  const d = l2 - Math.floor((709 * m) / 24);
  const y = 30 * n + j - 30;
  return `${HIJRI_MONTHS[m - 1]} ${d}, ${y} AH`;
}

/** First mushaf page of each juz (Madani mushaf, 604 pages) */
const JUZ_START = [1, 22, 42, 62, 82, 102, 121, 142, 162, 182, 201, 222, 242, 262, 282, 302, 322, 342, 362, 382, 402, 422, 442, 462, 482, 502, 522, 542, 562, 582];
const juzOfPage = (page: number) => JUZ_START.filter((p) => p <= page).length;

const GOAL_CHOICES = [1, 2, 5, 10, 20];
const NO_ITEMS: never[] = [];

/** Midnight (local) of the day `daysAgo` before today */
function dayStart(daysAgo: number): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d.getTime();
}

export default function HomePage() {
  // Saved data and the clock exist only in the browser: until hydration ends,
  // render as the server did (empty) so the HTML matches, then fill in
  const hydrated = useHydrated();

  const storedLastRead = useReaderStore((s) => s.lastRead);
  const storedRecentReads = useReaderStore((s) => s.recentReads);
  const storedRecentIds = useReaderStore((s) => s.recentSurahs);
  const storedSessions = useSessionStore((s) => s.sessions);
  const storedActivities = useActivityStore((s) => s.activities);
  const storedMemorization = useMemorizationStore((s) => s.pages);
  const goal = useSettingsStore((s) => s.dailyPageGoal) || 1;
  const setGoal = useSettingsStore((s) => s.setDailyPageGoal);
  const [goalOpen, setGoalOpen] = useState(false);

  const lastRead = hydrated ? storedLastRead : null;
  const recentReads = hydrated ? storedRecentReads : NO_ITEMS;
  const recentIds = hydrated ? storedRecentIds : NO_ITEMS;
  const sessions = hydrated ? storedSessions : NO_ITEMS;
  const activities = hydrated ? storedActivities : NO_ITEMS;

  // ── Continue ──────────────────────────────────────────────────────
  const lastPage = lastRead ? recentReads.find((r) => r.surahId === lastRead.surahId)?.page : undefined;
  const continueHref = lastRead ? `/surah/${lastRead.surahId}?ayah=${lastRead.ayahNumber}` : "/surah/1";
  const progress = lastRead ? Math.round((lastRead.ayahNumber / Math.max(1, lastRead.totalAyahs)) * 100) : 0;

  // ── Today and this week ───────────────────────────────────────────
  // Pages read or recited today (each page once), and which of the last
  // seven days had any reading, recitation or review
  const { pagesToday, week } = useMemo(() => {
    // Days exist only on the phone (its own date and time zone): the server's
    // render shows empty dots, so the two always match
    if (!hydrated) {
      return { pagesToday: 0, week: Array.from({ length: 7 }, (_, i) => ({ label: "\u00a0", active: false, today: i === 6 })) };
    }
    const today = dayStart(0);
    const pages = new Set<number>();
    for (const s of sessions) if (s.startedAt >= today) s.pages.forEach((p) => pages.add(p));
    const days = Array.from({ length: 7 }, (_, i) => {
      const from = dayStart(6 - i);
      const to = from + 86400000;
      const active =
        sessions.some((s) => s.startedAt >= from && s.startedAt < to) ||
        activities.some((a) => a.type === "memorization" && a.timestamp >= from && a.timestamp < to);
      return { label: new Date(from).toLocaleDateString("en-US", { weekday: "narrow" }), active, today: i === 6 };
    });
    return { pagesToday: pages.size, week: days };
  }, [hydrated, sessions, activities]);
  const goalMet = pagesToday >= goal;

  // ── Reviews due (memorization) ────────────────────────────────────
  const dueCount = useMemo(() => {
    if (!hydrated) return 0;
    return useMemorizationStore.getState().getDueReviews().length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, storedMemorization]);

  // ── Recent surahs (not the one being continued) ───────────────────
  const recent = recentIds
    .filter((id) => id !== lastRead?.surahId)
    .map((id) => surahsMetadata.find((s) => s.id === id))
    .filter((s): s is (typeof surahsMetadata)[number] => !!s)
    .slice(0, 4);

  return (
    <div className="max-w-2xl mx-auto px-4 md:px-6 pt-6 pb-32 space-y-6">
      {/* ── Welcome ─────────────────────────────────────────────────── */}
      <header className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary-900/40 border border-primary-700/30 flex items-center justify-center flex-shrink-0">
          <MoonStar className="w-5 h-5 text-primary-300" />
        </div>
        <div className="min-w-0">
          <p className="text-lg font-semibold text-surface-50 leading-tight">
            Ahlan wa sahlan{" "}
            <span className="font-arabic text-xl text-gold-300/90" dir="rtl" lang="ar">
              أهلًا وسهلًا
            </span>
          </p>
          <p className="text-xs text-surface-500">{hydrated ? getIslamicDate() : "\u00a0"}</p>
        </div>
      </header>

      {/* ── Continue: the one main action ───────────────────────────── */}
      <section className="rounded-2xl bg-gradient-to-br from-primary-900/40 via-surface-900/70 to-surface-900/90 border border-primary-800/30 p-5">
        {lastRead ? (
          <>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-400">Continue</p>
            <div className="mt-1 flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-bold text-surface-50 truncate">{lastRead.surahName}</h2>
              <span className="font-arabic text-xl text-surface-300 flex-shrink-0" dir="rtl" lang="ar">
                {lastRead.surahNameArabic}
              </span>
            </div>
            <p className="text-sm text-surface-400 mt-0.5">
              Verse {lastRead.ayahNumber}
              {lastPage ? ` · Page ${lastPage} · Juz ${juzOfPage(lastPage)}` : ""}
            </p>
            <div className="mt-3 flex items-center gap-3">
              <div className="flex-1 h-1.5 bg-surface-800 rounded-full overflow-hidden">
                <div className="h-full bg-primary-500 rounded-full" style={{ width: `${progress}%` }} />
              </div>
              <span className="text-xs text-surface-500 tabular-nums">{progress}% of the surah</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Link
                href={continueHref}
                className="flex items-center justify-center gap-2 rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-semibold py-3 transition-colors"
              >
                <BookOpen className="w-4 h-4" /> Read
              </Link>
              <Link
                href={continueHref}
                onClick={() => useMushafNavStore.getState().setAutoRecite("recite")}
                className="flex items-center justify-center gap-2 rounded-xl bg-surface-800/80 hover:bg-surface-700 border border-white/[0.06] text-surface-100 font-semibold py-3 transition-colors"
              >
                <Mic className="w-4 h-4" /> Recite
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-400">Begin</p>
            <h2 className="mt-1 text-xl font-bold text-surface-50">Start with Al-Fatihah</h2>
            <p className="text-sm text-surface-400 mt-0.5">The opening of the Quran, 7 verses</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Link
                href="/surah/1"
                className="flex items-center justify-center gap-2 rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-semibold py-3 transition-colors"
              >
                <BookOpen className="w-4 h-4" /> Read
              </Link>
              <Link
                href="/surah"
                className="flex items-center justify-center gap-2 rounded-xl bg-surface-800/80 hover:bg-surface-700 border border-white/[0.06] text-surface-100 font-semibold py-3 transition-colors"
              >
                All surahs
              </Link>
            </div>
          </>
        )}
      </section>

      {/* ── Today: a small goal and the week, nothing to lose ───────── */}
      <section className="rounded-2xl bg-surface-900/60 border border-white/[0.05] p-4">
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => setGoalOpen(!goalOpen)}
            className="flex items-center gap-2 text-left"
            aria-expanded={goalOpen}
          >
            <span
              className={cn(
                "w-8 h-8 rounded-full flex items-center justify-center",
                goalMet ? "bg-primary-600 text-white" : "bg-surface-800 text-primary-300"
              )}
            >
              {goalMet ? <Check className="w-4 h-4" /> : <Target className="w-4 h-4" />}
            </span>
            <span>
              <span className="block text-sm font-semibold text-surface-100">
                {goalMet
                  ? `Today · ${pagesToday} ${pagesToday === 1 ? "page" : "pages"} read`
                  : `Today · ${pagesToday} of ${goal} ${goal === 1 ? "page" : "pages"}`}
              </span>
              <span className="block text-[11px] text-surface-500">
                {goalMet ? "Daily goal met. May Allah accept it" : "Tap to change your daily goal"}
              </span>
            </span>
          </button>
          <div className="flex items-end gap-1.5" aria-label="This week">
            {week.map((d, i) => (
              <div key={i} className="flex flex-col items-center gap-1">
                <span
                  className={cn(
                    "w-2.5 h-2.5 rounded-full",
                    d.active ? "bg-primary-400" : "bg-surface-700",
                    d.today && "ring-2 ring-primary-400/40"
                  )}
                />
                <span className={cn("text-[9px]", d.today ? "text-surface-300" : "text-surface-600")}>{d.label}</span>
              </div>
            ))}
          </div>
        </div>
        {goalOpen && (
          <div className="mt-3 flex flex-wrap gap-2">
            {GOAL_CHOICES.map((n) => (
              <button
                key={n}
                onClick={() => {
                  setGoal(n);
                  setGoalOpen(false);
                }}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs border transition-colors",
                  n === goal
                    ? "bg-primary-600 border-primary-500 text-white"
                    : "bg-surface-800/60 border-white/[0.06] text-surface-300 hover:border-primary-700/50"
                )}
              >
                {n === 20 ? "20 pages (1 juz)" : `${n} ${n === 1 ? "page" : "pages"}`}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* ── Verse of the day ────────────────────────────────────────── */}
      {hydrated && <VerseOfTheDay />}

      {/* ── Memorization reviews, only when some are due ────────────── */}
      {dueCount > 0 && (
        <Link
          href="/memorization/review"
          className="flex items-center gap-3 rounded-2xl bg-surface-900/60 border border-white/[0.05] p-4 hover:border-primary-700/40 transition-colors"
        >
          <span className="w-8 h-8 rounded-full bg-purple-900/40 flex items-center justify-center">
            <Brain className="w-4 h-4 text-purple-300" />
          </span>
          <span className="flex-1 text-sm font-semibold text-surface-100">
            Review due · {dueCount} {dueCount === 1 ? "page" : "pages"}
          </span>
          <ChevronRight className="w-4 h-4 text-surface-500" />
        </Link>
      )}

      {/* ── Recent surahs ───────────────────────────────────────────── */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider">
            {recent.length ? "Recent" : "Surahs"}
          </h3>
          <Link href="/surah" className="text-xs text-primary-400 hover:text-primary-300 flex items-center gap-1">
            All surahs <ChevronRight className="w-3 h-3" />
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          {(recent.length ? recent : surahsMetadata.filter((s) => [18, 36, 67].includes(s.id))).map((s) => (
            <Link
              key={s.id}
              href={`/surah/${s.id}`}
              className="px-3 py-2 rounded-xl bg-surface-900/60 border border-white/[0.05] hover:border-primary-700/40 text-sm text-surface-200 transition-colors"
            >
              {s.name}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
