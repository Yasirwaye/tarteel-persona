// src/components/home/VerseOfTheDay.tsx
// Home page: today's verse, its translation and a play button (compact)
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Volume2, ChevronRight } from "lucide-react";
import { useSurah } from "@/hooks/useQuran";
import { useAudioStore } from "@/stores/audioStore";
import { getTodaysVerse } from "@/lib/dailyVerse";
import { surahsMetadata } from "@/data/quran/metadata/surahs";
import { fetchMadaniPage, type MadaniWord } from "@/lib/madaniData";
import { loadPageFont, getPageFontFamily } from "@/lib/madaniFonts";

export default function VerseOfTheDay() {
  const verse = getTodaysVerse();
  const { ayahs, isLoading } = useSurah(verse.surahId);
  const playAyah = useAudioStore((s) => s.playAyah);
  const ayah = useMemo(() => ayahs.find((a) => a.ayahNumber === verse.ayahNumber), [ayahs, verse.ayahNumber]);
  const surah = surahsMetadata.find((s) => s.id === verse.surahId);

  // The verse drawn as in the printed mushaf: its words from the mushaf page
  // in that page's own font (the plain text below is shown until it loads)
  const [mushaf, setMushaf] = useState<{ page: number; text: string }[] | null>(null);
  useEffect(() => {
    if (!ayah?.page) return;
    let cancelled = false;
    const page = ayah.page;
    // Each word in its own page's font (a verse can run on to the next page)
    const wordsOn = async (p: number) => {
      const [data] = await Promise.all([fetchMadaniPage(p), loadPageFont(p)]);
      return (data?.lines ?? [])
        .flatMap((l) => l.words)
        .filter((w: MadaniWord) => w.surahId === verse.surahId && w.ayahNumber === verse.ayahNumber)
        .map((w) => ({ page: p, text: w.text, end: w.charType === "end" }));
    };
    (async () => {
      const words = await wordsOn(page);
      if (words.length && !words[words.length - 1].end && page < 604) words.push(...(await wordsOn(page + 1)));
      // Only a complete verse (ending with its number); otherwise the plain text stays
      if (!cancelled && words.length && words[words.length - 1].end) setMushaf(words);
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [ayah?.page, verse.surahId, verse.ayahNumber]);

  return (
    <section className="rounded-2xl bg-gradient-to-br from-gold-950/30 via-surface-900/60 to-surface-900 border border-gold-800/20 p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-400">Verse of the day</p>
          <p className="text-sm text-surface-300 truncate">
            {surah?.name} {verse.surahId}:{verse.ayahNumber} · {verse.theme}
          </p>
        </div>
        <button
          onClick={() => playAyah(verse.surahId, verse.ayahNumber, surah?.versesCount ?? 1)}
          disabled={!ayah}
          className="p-2.5 rounded-xl bg-gold-900/30 hover:bg-gold-900/50 border border-gold-700/30 text-gold-400 transition-colors flex-shrink-0 disabled:opacity-40"
          title="Listen"
          aria-label="Listen to the verse of the day"
        >
          <Volume2 className="w-4 h-4" />
        </button>
      </div>
      {isLoading || !ayah ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-5 h-5 text-gold-400 animate-spin" />
        </div>
      ) : (
        <>
          {mushaf ? (
            <p
              className="flex flex-wrap justify-center items-baseline gap-x-[0.28em] text-[1.65rem] text-surface-50 leading-[2.1] mt-4 mb-1"
              dir="rtl"
              lang="ar"
              aria-label={ayah.textUthmani}
            >
              {mushaf.map((w, i) => (
                <span key={i} style={{ fontFamily: getPageFontFamily(w.page) }}>
                  {w.text}
                </span>
              ))}
            </p>
          ) : (
            <p className="font-arabic text-[1.6rem] text-right text-surface-50 leading-[2.6] mt-4 mb-1" dir="rtl" lang="ar">
              {ayah.textUthmani}
            </p>
          )}
          <p className="text-sm text-surface-300 leading-relaxed mt-2">&ldquo;{ayah.translation}&rdquo;</p>
          <Link
            href={`/surah/${verse.surahId}?ayah=${verse.ayahNumber}`}
            className="mt-3 inline-flex items-center gap-1 text-xs text-gold-400 hover:text-gold-300"
          >
            Read in context <ChevronRight className="w-3 h-3" />
          </Link>
        </>
      )}
    </section>
  );
}
