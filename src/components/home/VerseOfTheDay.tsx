// src/components/home/VerseOfTheDay.tsx
// Home page: today's verse, its translation and a play button (compact)
"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Loader2, Volume2, ChevronRight } from "lucide-react";
import { useSurah } from "@/hooks/useQuran";
import { useAudioStore } from "@/stores/audioStore";
import { getTodaysVerse } from "@/lib/dailyVerse";
import { surahsMetadata } from "@/data/quran/metadata/surahs";

export default function VerseOfTheDay() {
  const verse = getTodaysVerse();
  const { ayahs, isLoading } = useSurah(verse.surahId);
  const playAyah = useAudioStore((s) => s.playAyah);
  const ayah = useMemo(() => ayahs.find((a) => a.ayahNumber === verse.ayahNumber), [ayahs, verse.ayahNumber]);
  const surah = surahsMetadata.find((s) => s.id === verse.surahId);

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
          <p className="font-arabic text-[1.6rem] text-right text-surface-50 leading-[2.6] mt-4 mb-1" dir="rtl" lang="ar">
            {ayah.textUthmani}
          </p>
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
