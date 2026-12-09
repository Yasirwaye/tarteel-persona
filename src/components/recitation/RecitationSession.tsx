// src/components/recitation/RecitationSession.tsx
"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  Loader2,
  ChevronRight,
  Eye,
  EyeOff,
  RotateCw,
  Award,
  AlignLeft,
  AlignRight,
  BookOpen,
  Layout,
  Check,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { surahsMetadata, type SurahMeta } from "@/data/quran/metadata/surahs";
import { PAGE_STARTS } from "@/data/quran/metadata/pages";
import type { MushafPageInfo } from "@/components/quran/MushafView";
import { useMushafNavStore } from "@/stores/mushafNavStore";
import { useReaderStore } from "@/stores/readerStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSurah } from "@/hooks/useQuran";
import { useKeepAwake } from "@/hooks/useKeepAwake";
import { requestConsent } from "@/lib/consent";
import { useLiveRecitation } from "@/hooks/useLiveRecitation";
import { useReadingSession } from "@/hooks/useReadingSession";
import { useSessionStore, sessionId, type SessionMistake } from "@/stores/sessionStore";
import { saveRecording } from "@/lib/recordingsDb";
import { locateRecitation, preloadRecitationLocator } from "@/lib/similarVerses";
import { fetchSurah } from "@/lib/quran-api";
import { fetchMadaniPage } from "@/lib/madaniData";
import { loadPageFont } from "@/lib/madaniFonts";
import {
  containsBasmala,
  isOpeningFormulaWord,
  normalizeRecitationWord,
  wordsMatch,
} from "@/lib/arabicUtils";
import { useRecitationStore } from "@/stores/recitationStore";
import { useAudioStore } from "@/stores/audioStore";
import { scoreRecitation, splitQuranWords } from "@/lib/arabicUtils";
import LiveRecitationView from "./LiveRecitationView";
import RecitationLegend from "./RecitationLegend";
import ReciteButton, { type ReciteMode } from "./ReciteButton";
import SurahInsightsSheet from "@/components/key-messages/SurahInsightsSheet";
import VerseActionsSheet from "@/components/quran/VerseActionsSheet";
import { hasKeyMessages } from "@/data/key-messages";

interface Props {
  surah: SurahMeta;
  /**
   * "practice" (the Recitation section) shows a breadcrumb and surah title;
   * "reader" (the Quran section) shows only the mushaf with the same controls.
   */
  variant?: "practice" | "reader";
}

type Stage = "ready" | "live" | "results";
type ViewMode = "translation" | "continuous" | "mushaf";

const VIEW_MODES: { id: ViewMode; label: string; icon: typeof BookOpen; mushafLayout?: "fill" | "spaced" }[] = [
  // Lines filled edge to edge, as printed (the default)
  { id: "mushaf", label: "Mushaf", icon: Layout, mushafLayout: "fill" },
  { id: "mushaf", label: "Mushaf (spaced)", icon: Layout, mushafLayout: "spaced" },
  { id: "continuous", label: "Arabic", icon: AlignRight },
  { id: "translation", label: "Translation", icon: AlignLeft },
];

/**
 * The surah a page turn onto mushaf page `page` opens: going forward, the surah
 * of the page's first verse; going back, the surah of its last verse.
 */
function surahAtPage(page: number, forward: boolean): number | null {
  if (page < 1 || page > 604) return null;
  if (forward) return PAGE_STARTS[page - 1].surahId;
  const next = PAGE_STARTS[page]; // first verse of the following page
  return !next ? 114 : next.ayah === 1 ? next.surahId - 1 : next.surahId;
}

export default function RecitationSession({ surah, variant = "practice" }: Props) {
  const router = useRouter();
  const isReader = variant === "reader";
  const [stage, setStage] = useState<Stage>("ready");
  const [insightsOpen, setInsightsOpen] = useState(false);
  // Ayah to show: from the URL (#ayah-5 or ?ayah=5) or a jump requested by the
  // navbar's surah index; the mushaf turns to its page
  const [jumpTo, setJumpTo] = useState<{ ayah: number; seq: number } | null>(null);
  useEffect(() => {
    const url = new URL(window.location.href);
    const n = Number(url.hash.match(/ayah-(\d+)/)?.[1] ?? url.searchParams.get("ayah"));
    if (n >= 1 && n <= surah.versesCount) setJumpTo({ ayah: n, seq: 0 });
  }, [surah.id, surah.versesCount]);
  // A jump requested for this surah applies on this very render (no flash of
  // the first page); the newer of the URL's ayah and the requested jump wins
  const jump = useMushafNavStore((s) => s.jump);
  const storeJump = useMemo(
    () => (jump?.surahId === surah.id ? { ayah: jump.ayah, seq: jump.seq } : null),
    [jump, surah.id]
  );
  const effectiveJump = storeJump && (!jumpTo || storeJump.seq >= jumpTo.seq) ? storeJump : jumpTo;
  // A surah opens in the mushaf layout; the layout button switches to the others
  const [viewMode, setViewMode] = useState<ViewMode>("mushaf");
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [reciteMenuOpen, setReciteMenuOpen] = useState(false);
  const mushafLayout = useSettingsStore((s) => s.mushafLayout);
  const setMushafLayout = useSettingsStore((s) => s.setMushafLayout);
  // What the mic button does: the option last chosen from its menu (kept between visits)
  const [reciteMode, setReciteModeState] = useState<ReciteMode>(() => {
    try {
      const m = localStorage.getItem("recite-mode");
      return m === "listen" || m === "test" ? m : "recite";
    } catch {
      return "recite";
    }
  });
  const setReciteMode = (m: ReciteMode) => {
    setReciteModeState(m);
    try {
      localStorage.setItem("recite-mode", m);
    } catch {}
  };
  // First ayah of the mushaf page on screen, so Listen starts from there
  const pageStartAyahRef = useRef(1);
  const setNavPosition = useMushafNavStore((s) => s.setPosition);
  const addRecentRead = useReaderStore((s) => s.addRecentRead);
  const handleMushafPageChange = useCallback(
    (info: MushafPageInfo) => {
      pageStartAyahRef.current = info.firstAyah;
      setNavPosition({ surahId: surah.id, ...info });
      addRecentRead({ surahId: surah.id, ayahNumber: info.firstAyah, page: info.page });
      // Home's "Continue Reading" opens this page, not the surah's start
      useReaderStore.getState().setLastRead({
        surahId: surah.id,
        surahName: surah.name,
        surahNameArabic: surah.nameArabic,
        ayahNumber: info.firstAyah,
        totalAyahs: surah.versesCount,
      });
    },
    [surah.id, surah.name, surah.nameArabic, surah.versesCount, setNavPosition, addRecentRead]
  );
  // The navbar's surah box only applies while the mushaf is on screen
  useEffect(() => {
    if (viewMode !== "mushaf") setNavPosition(null);
  }, [viewMode, setNavPosition]);
  // Tap on the mushaf hides / shows the navbar and bottom controls; press-and-hold opens an ayah's menu
  const chromeHidden = useMushafNavStore((s) => s.chromeHidden);
  const setChromeHidden = useMushafNavStore((s) => s.setChromeHidden);
  const selectedAyah = useMushafNavStore((s) => s.selectedAyah);
  const setSelectedAyah = useMushafNavStore((s) => s.setSelectedAyah);
  const handleAyahLongPress = useCallback(
    (surahId: number, ayah: number) => setSelectedAyah({ surahId, ayah }),
    [setSelectedAyah]
  );
  const closeVerseMenu = useCallback(() => setSelectedAyah(null), [setSelectedAyah]);
  useEffect(
    () => () => {
      setNavPosition(null);
      setChromeHidden(false);
      setSelectedAyah(null);
    },
    [setNavPosition, setChromeHidden, setSelectedAyah]
  );
  const [showTranslation, setShowTranslation] = useState(true);
  // Opened mid-test (the reciter moved here from another surah): hidden from
  // the first frame, or the whole page would flash before the test resumes
  const [hideArabic, setHideArabic] = useState(() => useMushafNavStore.getState().autoRecite === "test");
  const [retryRange, setRetryRange] = useState<{
    fromAyah: number;
    toAyah: number;
  } | null>(null);

  const recordedAttemptRef = useRef<boolean>(false);
  const stoppedRef = useRef<boolean>(false);

  const { ayahs, isLoading: ayahsLoading } = useSurah(surah.id);
  // Reading or reciting: the screen stays on without touching it
  useKeepAwake(true);
  const { addAttempt } = useRecitationStore();
  const { playSurah, playRange, stop: stopAudio } = useAudioStore();
  const isListening = useAudioStore((s) => s.isPlaying && s.currentSurahId === surah.id);
  const playerOpen = useAudioStore((s) => s.currentSurahId !== null);

  // Build expected text — either full surah or just retry range
  const { expectedText, expectedWords, wordAyahMap, activeAyahs } = useMemo(() => {
    const targetAyahs = retryRange
      ? ayahs.filter(
          (a) =>
            a.ayahNumber >= retryRange.fromAyah &&
            a.ayahNumber <= retryRange.toAyah
        )
      : ayahs;

    const text = targetAyahs.map((v) => v.textUthmani).join(" ");
    const words: string[] = [];
    const map: { surahId: number; ayahNumber: number }[] = [];
    for (const ayah of targetAyahs) {
      for (const w of splitQuranWords(ayah.textUthmani)) {
        words.push(w.normalized);
        map.push({ surahId: surah.id, ayahNumber: ayah.ayahNumber });
      }
    }

    return {
      expectedText: text,
      expectedWords: words,
      wordAyahMap: map,
      activeAyahs: targetAyahs,
    };
  }, [ayahs, retryRange, surah.id]);

  const {
    isRecording,
    isProcessing,
    volumeLevel,
    words,
    currentWordIndex,
    accuracy,
    duration,
    error,
    spokenSoFar,
    startRecording,
    stopRecording,
    reset,
    getRecordingWav,
    takeRecording,
    getStartedAt,
    handOff,
    liveText,
  } = useLiveRecitation({
    expectedText,
    wordAyahMap,
    expectedWords,
    // Full-surah practice follows the reciter from any verse; a retry starts at its verse
    allowStartAnywhere: !retryRange,
  });

  // Reading sessions (Activity page): the mushaf page on screen, paused while reciting
  const navPage = useMushafNavStore((st) => (st.position?.surahId === surah.id ? st.position.page : null));
  useReadingSession(surah.id, ayahs, viewMode === "mushaf" ? navPage : null, stage === "live");

  // Words heard that are not in the passage near the reciter's place: shown as
  // Arabic text between ✨ and the mic (correct words are just marked)
  const keepBasmala = useMemo(() => containsBasmala(expectedWords), [expectedWords]);
  const strayWords = useMemo(() => {
    if (stage !== "live" || !spokenSoFar) return [] as string[];
    const near = expectedWords.slice(Math.max(0, currentWordIndex - 20), currentWordIndex + 20);
    const stray: string[] = [];
    for (const raw of spokenSoFar.split(/\s+/).filter(Boolean).slice(-12).reverse()) {
      const w = normalizeRecitationWord(raw);
      if (!w || isOpeningFormulaWord(w, keepBasmala)) continue;
      if (near.some((e) => wordsMatch(e, w))) break; // back on the verse
      stray.unshift(raw);
    }
    return stray.slice(-6);
  }, [stage, spokenSoFar, expectedWords, currentWordIndex, keepBasmala]);

  // Where in the Quran the reciter is, from the fast lane's live text (≈0.3 s
  // behind; Whisper's text otherwise). Repeated verses wait for the next verse.
  // In another surah: hand the running recitation over and open it there (the
  // mic keeps going); in this one, turn to the verse if nothing is marked yet.
  const relocating = useRef(false);
  const lastFoundRef = useRef<{ surahId: number; ayah: number } | null>(null);
  useEffect(() => {
    if (stage !== "live" || !isRecording || relocating.current) return;
    // Both the fast lane's text and Whisper's: a phone's recognizer may hear
    // recitation poorly, and its text must not hide Whisper's
    const texts = [liveText, spokenSoFar]
      .map((t) =>
        t
          .split(/\s+/)
          .filter((raw) => {
            const w = normalizeRecitationWord(raw);
            return w && !isOpeningFormulaWord(w, keepBasmala);
          })
          .slice(-20)
      )
      .filter((heard) => heard.length >= 3);
    if (!texts.length) return;
    let cancelled = false;
    Promise.all(texts.map((heard) => locateRecitation(heard.join(" ")))).then(async (places) => {
      const found = places.find(Boolean) ?? null;
      if (cancelled || !found || relocating.current) return;
      const nav = useMushafNavStore.getState();
      if (found.surahId === surah.id) {
        if (words.every((w) => w.status === "pending")) nav.requestJump(surah.id, found.fromAyah);
        return;
      }
      // Already reciting here: a verse from another surah said by mistake (a
      // similar verse slipped in) is not a move. Only a longer stretch there is.
      // "Here" means a real stretch recited, not a few words that matched by
      // chance when the reciter started in the surah that happened to be open.
      if (words.filter((w) => w.status === "correct").length >= 10 && found.span < 12) return;
      // Found twice in a row (two separate hearings) before leaving the surah:
      // a misheard word can turn one verse's words into another's (و dropped
      // from وأولئك هم المفلحون reads as 7:157), but not the same way twice
      const prev = lastFoundRef.current;
      lastFoundRef.current = { surahId: found.surahId, ayah: found.ayah };
      if (!prev || prev.surahId !== found.surahId || Math.abs(prev.ayah - found.ayah) > 2) return;
      relocating.current = true;
      const startAyah = found.fromSurahId === found.surahId ? found.fromAyah : found.ayah;
      // Load the surah, its mushaf page (data + font) and the route first, then
      // switch: the page appears complete at once, like turning to it
      const target = `${basePathFor(isReader)}/${found.surahId}`;
      router.prefetch(target);
      const ayahsThere = await fetchSurah(found.surahId).catch(() => null);
      const page = ayahsThere?.find((a) => a.ayahNumber === startAyah)?.page;
      if (page) await Promise.all([fetchMadaniPage(page), loadPageFont(page)]).catch(() => {});
      if (useMushafNavStore.getState().autoRecite) return; // another switch already ran
      handOff({ surahId: found.surahId, ayah: startAyah });
      nav.setAutoRecite(hideArabic ? "test" : "recite");
      nav.requestJump(found.surahId, startAyah);
      toast.info(`${surahsMetadataName(found.surahId)} ${found.surahId}:${startAyah}`, { duration: 1500 });
      router.push(target);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveText, spokenSoFar, stage, isRecording]);
  useEffect(() => {
    relocating.current = false;
    lastFoundRef.current = null;
  }, [surah.id]);

  // The Quran's own spelling of each expected word (for the mistakes list)
  const displayWords = useMemo(
    () => activeAyahs.flatMap((a) => splitQuranWords(a.textUthmani).map((t) => t.display)),
    [activeAyahs]
  );

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  useEffect(() => {
    reset();
    setStage("ready");
    setRetryRange(null);
    recordedAttemptRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surah.id]);

  // Swiping past this surah's first or last page opens the surah that page
  // belongs to (in Juz 'Amma often several surahs away): have its verses and
  // route ready so that turn shows no loading screen
  useEffect(() => {
    if (!ayahs.length) return;
    const before = surahAtPage(ayahs[0].page - 1, false);
    const after = surahAtPage(ayahs[ayahs.length - 1].page + 1, true);
    for (const id of [before, after]) {
      if (!id || id === surah.id) continue;
      void fetchSurah(id).catch(() => {});
      router.prefetch(`${basePathFor(isReader)}/${id}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surah.id, ayahs.length]);

  // Opened because the reciter moved here from another surah: start reciting
  // again. A tick later and only if still mounted: with the surah preloaded this
  // runs on mount, and a mount that is immediately undone (React dev) would
  // otherwise stop the handed-over mic.
  useEffect(() => {
    if (ayahsLoading || !ayahs.length || !useMushafNavStore.getState().autoRecite) return;
    const t = setTimeout(() => {
      const mode = useMushafNavStore.getState().autoRecite;
      if (!mode) return;
      useMushafNavStore.getState().setAutoRecite(false);
      // A test stays a test in the new surah (verses hidden)
      setHideArabic(mode === "test");
      void handleStartReciting();
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ayahsLoading, ayahs.length, surah.id]);

  // After processing finishes, record the attempt and move to results
  useEffect(() => {
    if (
      stage === "live" &&
      !isRecording &&
      !isProcessing &&
      !recordedAttemptRef.current &&
      currentWordIndex > 0
    ) {
      recordedAttemptRef.current = true;

      const attemptedWords = words.filter((w) => w.status !== "pending");
      if (attemptedWords.length > 0) {
        const firstAyah = attemptedWords[0]?.ayahNumber ?? 1;
        const lastAyah =
          attemptedWords[attemptedWords.length - 1]?.ayahNumber ?? 1;

        // currentWordIndex = one past the last word the reciter reached.
        // Skipped words inside that range count as mistakes; unreached words don't.
        const attemptedCount = currentWordIndex;
        const countedWords = words.slice(0, attemptedCount);
        const score = scoreRecitation(countedWords.map((w) => w.status));
        const correctCount = score.correct;
        const incorrectCount = score.incorrect;
        const missedCount = score.missed;

        addAttempt({
          surahId: surah.id,
          surahName: surah.name,
          fromAyah: firstAyah,
          toAyah: lastAyah,
          accuracy: score.accuracy,
          correctCount,
          incorrectCount,
          missedCount,
          extraCount: 0,
          totalExpected: attemptedCount,
          expectedText: words.map((w) => w.expected).join(" "),
          spokenText: spokenSoFar,
          duration,
        });

        // Recitation session for the Activity page, with its recording kept on this device
        const mistakes: SessionMistake[] = countedWords
          .map((w, i) => ({ w, i }))
          .filter(({ w }) => w.status === "incorrect" || w.status === "missed")
          .map(({ w, i }) => ({
            ayah: w.ayahNumber,
            word: displayWords[i] ?? w.expected,
            kind: w.status === "incorrect" ? ("incorrect" as const) : ("missed" as const),
            heard: w.status === "incorrect" ? w.spoken : null,
          }));
        const recitedAyahs = new Set(attemptedWords.map((w) => w.ayahNumber));
        const pages = [...new Set(activeAyahs.filter((a) => recitedAyahs.has(a.ayahNumber)).map((a) => a.page))];
        const startedAt = getStartedAt() || Date.now() - duration * 1000;
        const id = sessionId();
        const blob = takeRecording();
        const recordingId = blob ? id : null;
        if (blob) saveRecording(id, blob).catch(() => toast.error("Couldn't save the recording on this device"));
        useSessionStore.getState().upsertSession({
          id,
          kind: "recitation",
          surahId: surah.id,
          fromAyah: firstAyah,
          toAyah: lastAyah,
          startedAt,
          endedAt: startedAt + Math.round(duration * 1000),
          activeSeconds: Math.round(duration),
          verses: recitedAyahs.size,
          pages,
          accuracy: score.accuracy,
          mistakes,
          recordingId,
        });
      }

      setStage("results");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording, isProcessing, stage, currentWordIndex]);

  const handleStartReciting = async () => {
    // First time: say where the voice goes and ask (remembered afterwards)
    if (!(await requestConsent("voice"))) return;
    preloadRecitationLocator(); // for recognizing a verse from anywhere in the Quran
    recordedAttemptRef.current = false;
    stoppedRef.current = false;
    setStage("live");
    await startRecording();
  };

  const handleRecite = () => {
    setHideArabic(false);
    void handleStartReciting();
  };

  const handleTest = () => {
    setHideArabic(true);
    void handleStartReciting();
  };

  const handleStopReciting = async () => {
    stoppedRef.current = true;
    await stopRecording();
  };

  // Stopped but nothing was recognized → back to ready instead of a stuck "live" bar
  useEffect(() => {
    if (
      stage === "live" &&
      stoppedRef.current &&
      !isRecording &&
      !isProcessing &&
      currentWordIndex === 0
    ) {
      stoppedRef.current = false;
      setStage("ready");
      toast.info("No recitation recognized — try again closer to the mic");
    }
  }, [stage, isRecording, isProcessing, currentWordIndex]);

  const handleRetryAll = () => {
    reset();
    setRetryRange(null);
    recordedAttemptRef.current = false;
    setStage("ready");
  };

  const handleRetryAyah = (ayahNumber: number) => {
    reset();
    setRetryRange({ fromAyah: ayahNumber, toAyah: ayahNumber });
    recordedAttemptRef.current = false;
    setStage("ready");
    toast.success(`Retrying verse ${ayahNumber}`);
  };

  const handlePlayReference = () => {
    if (retryRange) {
      playRange(
        surah.id,
        retryRange.fromAyah,
        retryRange.toAyah,
        surah.versesCount,
        1
      );
    } else {
      playSurah(surah.id, surah.versesCount, viewMode === "mushaf" ? pageStartAyahRef.current : 1);
    }
  };

  if (ayahsLoading) {
    return (
      <div className="flex items-center justify-center py-32">
        <Loader2 className="w-8 h-8 text-primary-400 animate-spin" />
      </div>
    );
  }

  // Swiping past the first / last mushaf page opens the neighbouring surah
  const basePath = isReader ? "/surah" : "/recitation";
  // Swiping off this surah's first / last page opens mushaf page `page` in the
  // surah that continues there: going forward, the surah of the page's first
  // verse; going back, the surah of its last verse (from its first verse on that page)
  const openMushafPage = (page: number, forward: boolean): boolean => {
    if (stage === "live" || page < 1 || page > 604) return false;
    const surahId = surahAtPage(page, forward)!;
    const start = PAGE_STARTS[page - 1];
    const ayah = forward || start.surahId === surahId ? start.ayah : 1;
    useMushafNavStore.getState().requestJump(surahId, ayah);
    if (surahId !== surah.id) router.push(`${basePath}/${surahId}`);
    return true;
  };

  // The mushaf fills the phone screen; tapping it hides the navbar and these
  // controls (not while reciting: the stop button lives here)
  const fullScreenPage = viewMode === "mushaf" && stage !== "results";
  // While the audio player is open (playing or paused) it has its own controls:
  // this bar steps aside until the player is closed with its X
  const barAside = playerOpen && stage !== "live" && !reciteMenuOpen;
  const controlsShown = !((chromeHidden || barAside) && stage !== "live" && !reciteMenuOpen);

  return (
    <div
      className={cn(
        "max-w-4xl mx-auto",
        // On phones the mushaf page fills the screen edge to edge
        // The navbar floats over this page (4rem): the mushaf's own top strip sits
        // under it; other layouts start below it
        fullScreenPage ? "md:px-6 md:pt-6" : cn("px-4 md:px-6", isReader ? "pt-[4.75rem]" : "pt-[5.5rem]")
      )}
      // The mushaf page is the end of the scroll: it reaches the bottom of the
      // screen (the floating controls sit on its own bottom strip)
      style={{ paddingBottom: fullScreenPage ? "var(--audio-player-h, 0px)" : "12rem" }}
    >
      {!isReader && (
      <>
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-surface-500 mb-6">
        <Link
          href="/recitation"
          className="hover:text-surface-300 transition-colors flex items-center gap-1"
        >
          <ChevronLeft className="w-3 h-3" />
          Recitation
        </Link>
        <ChevronRight className="w-3 h-3" />
        <span className="text-surface-300">{surah.name}</span>
        {retryRange && (
          <>
            <ChevronRight className="w-3 h-3" />
            <span className="text-amber-400">
              Retry: verse {retryRange.fromAyah}
              {retryRange.toAyah !== retryRange.fromAyah &&
                `–${retryRange.toAyah}`}
            </span>
          </>
        )}
      </div>

      {/* Header */}
      <div className="text-center mb-6">
        <h1 className="font-arabic text-4xl text-surface-50 mb-2">
          {surah.nameArabic}
        </h1>
        <p className="text-lg font-semibold text-surface-100">{surah.name}</p>
        <p className="text-xs text-surface-500 mt-1">
          {retryRange
            ? `Practicing verse ${retryRange.fromAyah}`
            : `${surah.versesCount} verses`}
        </p>
      </div>
      </>
      )}

      {/* Translation toggle (only in translation layout) */}
      {viewMode === "translation" && (
        <div className="sticky top-16 z-20 flex justify-end py-2 mb-4">
          <button
            onClick={() => setShowTranslation(!showTranslation)}
            className={cn(
              "p-2 rounded-xl border transition-all",
              showTranslation
                ? "bg-primary-800/40 border-primary-700/30 text-primary-300"
                : "bg-surface-800/60 border-white/[0.05] text-surface-400"
            )}
            title={showTranslation ? "Hide translations" : "Show translations"}
          >
            <AlignLeft className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Stats — show during results */}
      {stage === "results" && (
        <div className="grid grid-cols-3 gap-2 mb-4">
          <div className="glass rounded-xl px-3 py-2 text-center">
            <p className="text-[10px] text-surface-500 uppercase tracking-wider">
              Words
            </p>
            <p className="text-sm font-bold text-surface-100">
              {/* currentWordIndex = cursor set by useLiveRecitation = lastRealMatchIdx + 1 */}
              {currentWordIndex > 0
                ? `${currentWordIndex} / ${words.length}`
                : `0 / ${words.length}`}
            </p>
          </div>
          <div className="glass rounded-xl px-3 py-2 text-center">
            <p className="text-[10px] text-surface-500 uppercase tracking-wider">
              Accuracy
            </p>
            <p
              className={cn(
                "text-sm font-bold",
                accuracy >= 90
                  ? "text-emerald-400"
                  : accuracy >= 70
                  ? "text-gold-400"
                  : "text-surface-300"
              )}
            >
              {accuracy}%
            </p>
          </div>
          <div className="glass rounded-xl px-3 py-2 text-center">
            <p className="text-[10px] text-surface-500 uppercase tracking-wider">
              Time
            </p>
            <p className="text-sm font-bold text-surface-100 tabular-nums">
              {Math.floor(duration / 60)}:
              {Math.floor(duration % 60).toString().padStart(2, "0")}
            </p>
          </div>
        </div>
      )}

      {/* Legend — show during results or recording */}
      {(stage === "results" || stage === "live") && (
        <RecitationLegend className="mb-4" />
      )}

      {/* Main recitation view */}
      <LiveRecitationView
        ayahs={activeAyahs}
        words={words}
        currentWordIndex={currentWordIndex}
        mode={viewMode}
        showTranslation={showTranslation}
        hideArabic={hideArabic}
        isRecording={isRecording}
        surahId={surah.id}
        onRetryAyah={stage === "results" ? handleRetryAyah : undefined}
        onMushafPageChange={handleMushafPageChange}
        jumpTo={effectiveJump}
        onSwipePastEnd={(page) => openMushafPage(page, true)}
        onSwipePastStart={(page) => openMushafPage(page, false)}
        mushafFullBleed={
          fullScreenPage
            ? {
                // The controls' row: 1rem above the bottom + the 64px mic + a little air
                // (with the player open the bar is away: just the page number)
                footer: barAside ? 28 : 88,
                pageNumber: !controlsShown,
                // Always there (under the navbar while it shows): the page never resizes
                pageHeader: true,
              }
            : undefined
        }
        // Without the full-screen page (results): room for the floating controls
        mushafBottomInset={fullScreenPage ? 0 : 96}
        onMushafTap={() => setChromeHidden(!chromeHidden)}
        onAyahLongPress={handleAyahLongPress}
        selectedAyah={selectedAyah}
      />

      {/* Results card */}
      {stage === "results" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-6"
        >
          <ResultsCard accuracy={accuracy} />
          <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
            <button
              onClick={() => {
                reset();
                recordedAttemptRef.current = false;
                setStage("ready");
              }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-sm font-semibold transition-all"
            >
              <RotateCw className="w-4 h-4" />
              Try Again
            </button>
            {retryRange && (
              <button
                onClick={handleRetryAll}
                className="px-4 py-2.5 rounded-xl bg-surface-800/60 border border-white/[0.06] text-surface-300 hover:bg-surface-800 text-xs font-medium transition-all"
              >
                Full Surah
              </button>
            )}
            {!isReader && (
              <Link
                href="/recitation"
                className="px-4 py-2.5 rounded-xl bg-surface-800/60 border border-white/[0.06] text-surface-300 hover:bg-surface-800 text-xs font-medium transition-all"
              >
                Done
              </Link>
            )}
            {process.env.NODE_ENV === "development" && (
              <button
                onClick={() => {
                  const wav = getRecordingWav();
                  if (!wav) return toast.error("No recording to download");
                  const url = URL.createObjectURL(wav);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `recitation-${surah.id}-${new Date().toISOString().slice(0, 19).replace(/:/g, "")}.wav`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 10_000);
                }}
                className="px-3 py-2.5 rounded-xl text-surface-500 hover:text-surface-200 text-[11px] transition-all"
                title="Development only: save the audio this session heard"
              >
                Download recording
              </button>
            )}
          </div>
          <p className="text-xs text-surface-500 text-center mt-4">
            💡 Hover over any verse and click &quot;Retry&quot; to practice just that
            verse. Tap the mic to recite again.
          </p>
        </motion.div>
      )}

      {/* Bottom bar: layout + hide on the left, mic on the right (hold the mic for Listen / Recite / Test) */}
      <div
        className={cn(
          "fixed left-0 right-0 px-4 pointer-events-none transition-all duration-200",
          // Above the audio player when it is showing (it publishes its height)
          "bottom-[calc(max(var(--audio-player-h,0px),env(safe-area-inset-bottom))+1rem)]",
          // Phones: a bar like the navbar along the bottom (same navy, border on its edge)
          "max-md:bottom-[var(--audio-player-h,0px)] max-md:pt-3 max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom))]",
          // (solid: the navbar's 80% sits on the dark app, this one on the light page)
          "max-md:bg-surface-950 max-md:border-t max-md:border-white/[0.05] max-md:pointer-events-auto",
          reciteMenuOpen ? "z-[70]" : "z-40",
          // Hidden by a tap on the mushaf, except while reciting (the stop button lives here)
          !controlsShown && "opacity-0 translate-y-6 max-md:translate-y-full invisible"
        )}
      >
        <div className="max-w-2xl mx-auto flex items-end justify-between gap-3">
          <div
            className={cn(
              "flex-1 min-w-0 flex items-center gap-2 transition-opacity",
              reciteMenuOpen ? "opacity-40" : "pointer-events-auto"
            )}
          >
            <div className="relative">
              <AnimatePresence>
                {layoutMenuOpen && (
                  <>
                    <div className="fixed inset-0" onClick={() => setLayoutMenuOpen(false)} />
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      transition={{ duration: 0.15 }}
                      className="absolute bottom-full left-0 mb-2 w-44 p-1 rounded-2xl bg-surface-800/70 border border-white/[0.08] shadow-2xl"
                    >
                      {VIEW_MODES.map((m) => {
                        const Icon = m.icon;
                        const isActive = viewMode === m.id && (!m.mushafLayout || m.mushafLayout === mushafLayout);
                        return (
                          <button
                            key={m.label}
                            onClick={() => {
                              setViewMode(m.id);
                              if (m.mushafLayout) setMushafLayout(m.mushafLayout);
                              setLayoutMenuOpen(false);
                            }}
                            className={cn(
                              "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm transition-all",
                              isActive
                                ? "bg-primary-700/40 text-primary-200"
                                : "text-surface-300 hover:bg-surface-800/60"
                            )}
                          >
                            <Icon className="w-4 h-4" />
                            <span className="flex-1 text-left">{m.label}</span>
                            {isActive && <Check className="w-4 h-4" />}
                          </button>
                        );
                      })}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
              <button
                onClick={() => setLayoutMenuOpen((v) => !v)}
                className="relative w-12 h-12 rounded-full bg-surface-800/70 border border-white/[0.08] shadow-xl flex items-center justify-center text-surface-200 hover:text-surface-50 transition-all"
                title="Layout"
                aria-label="Change layout"
              >
                <BookOpen className="w-5 h-5" />
              </button>
            </div>

            <button
              onClick={() => setHideArabic(!hideArabic)}
              className={cn(
                "w-12 h-12 rounded-full border shadow-xl flex items-center justify-center transition-all",
                hideArabic
                  ? "bg-purple-900/60 border-purple-700/40 text-purple-200"
                  : "bg-surface-800/70 border-white/[0.08] text-surface-200 hover:text-surface-50"
              )}
              title={hideArabic ? "Show text" : "Hide text (test yourself)"}
              aria-label={hideArabic ? "Show text" : "Hide text"}
            >
              {hideArabic ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>

            {hasKeyMessages(surah.id) && (
              <button
                onClick={() => setInsightsOpen(true)}
                className="w-12 h-12 rounded-full bg-surface-800/70 border border-white/[0.08] shadow-xl flex items-center justify-center text-gold-400 hover:text-gold-300 transition-all"
                title="Key messages & insights"
                aria-label="Key messages and insights"
              >
                <Sparkles className="w-5 h-5" />
              </button>
            )}

            {stage === "live" && (
              <div className="flex items-center gap-2 px-3 h-12 rounded-full bg-surface-800/70 border border-white/[0.08] shadow-xl">
                {isProcessing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 text-primary-400 animate-spin" />
                    <span className="text-xs text-surface-300">Analyzing…</span>
                  </>
                ) : (
                  <>
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-xs text-surface-300 tabular-nums">
                      {Math.floor(duration / 60)}:{Math.floor(duration % 60).toString().padStart(2, "0")}
                    </span>
                  </>
                )}
              </div>
            )}

            {strayWords.length > 0 && (
              <div
                dir="rtl"
                className="min-w-0 flex-1 h-12 px-4 flex items-center rounded-full bg-surface-800/70 border border-amber-500/30 shadow-xl font-arabic text-lg text-amber-100 truncate"
                aria-label="Heard, not in this verse"
                title="Heard, not in this verse"
              >
                <span className="truncate">{strayWords.join(" ")}</span>
              </div>
            )}

            {retryRange && stage !== "live" && (
              <button
                onClick={handleRetryAll}
                className="h-12 px-4 rounded-full bg-surface-800/70 border border-white/[0.08] shadow-xl text-xs text-amber-300 transition-all"
                title="Back to full surah"
              >
                Verse {retryRange.fromAyah} · Full
              </button>
            )}
          </div>

          <div className="pointer-events-auto">
            <ReciteButton
              isLive={stage === "live" && isRecording}
              isProcessing={stage === "live" && isProcessing}
              volumeLevel={volumeLevel}
              menuOpen={reciteMenuOpen}
              onMenuOpenChange={setReciteMenuOpen}
              onStart={handleStartReciting}
              onStop={handleStopReciting}
              mode={reciteMode}
              onModeChange={setReciteMode}
              isListening={isListening}
              onListen={() => (isListening ? stopAudio() : handlePlayReference())}
              onRecite={handleRecite}
              onTest={handleTest}
            />
          </div>
        </div>
      </div>

      <VerseActionsSheet target={selectedAyah} onClose={closeVerseMenu} basePath={basePath} />

      <SurahInsightsSheet
        surahId={surah.id}
        open={insightsOpen}
        onClose={() => setInsightsOpen(false)}
      />
    </div>
  );
}

function ResultsCard({ accuracy }: { accuracy: number }) {
  const color =
    accuracy >= 90
      ? "text-emerald-400"
      : accuracy >= 70
      ? "text-gold-400"
      : accuracy >= 50
      ? "text-orange-400"
      : "text-red-400";

  const bg =
    accuracy >= 90
      ? "from-emerald-900/40 border-emerald-700/30"
      : accuracy >= 70
      ? "from-gold-900/40 border-gold-700/30"
      : accuracy >= 50
      ? "from-orange-900/40 border-orange-700/30"
      : "from-red-900/40 border-red-700/30";

  const message =
    accuracy >= 95
      ? "Mashallah! Excellent recitation!"
      : accuracy >= 85
      ? "Mashallah! Very good — small improvements to make."
      : accuracy >= 70
      ? "Good effort! Keep practicing."
      : accuracy >= 50
      ? "Decent attempt. Review and try again."
      : "Keep going! Practice makes perfect.";

  return (
    <div
      className={cn(
        "rounded-2xl p-6 border bg-gradient-to-br to-surface-900/40 text-center",
        bg
      )}
    >
      <Award className={cn("w-8 h-8 mx-auto mb-2", color)} />
      <p className={cn("text-4xl font-bold mb-1", color)}>{accuracy}%</p>
      <p className="text-xs text-surface-400">{message}</p>
    </div>
  );
}

function surahsMetadataName(id: number): string {
  return surahsMetadata[id - 1]?.name ?? `Surah ${id}`;
}

function basePathFor(isReader: boolean): string {
  return isReader ? "/surah" : "/recitation";
}
