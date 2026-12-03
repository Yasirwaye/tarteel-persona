// src/hooks/useLiveRecitation.ts
"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { apiUrl } from "@/lib/apiBase";
import { PcmRecorder } from "@/lib/pcmRecorder";
import { StreamingRecognizer } from "@/lib/streamingRecognizer";
import { loadQuranVocabulary, type WordStatus } from "@/lib/arabicUtils";
import {
  LiveRecitationEngine,
  RateLimitError,
  type EngineUpdate,
  type Transcriber,
} from "@/lib/liveRecitationEngine";

export interface LiveWord {
  expected: string;
  spoken: string | null;
  status: "pending" | WordStatus;
  /**
   * Recited past but its verdict not in yet (a mistake awaiting its second
   * hearing): shown as plain text when verses are hidden, so words appear in
   * reading order instead of leaving a hole until the verdict lands.
   */
  revealed?: boolean;
  index: number;
  surahId: number;
  ayahNumber: number;
}

export interface LiveRecitationState {
  isRecording: boolean;
  isProcessing: boolean;
  volumeLevel: number;
  words: LiveWord[];
  currentWordIndex: number;
  accuracy: number;
  duration: number;
  error: string | null;
  spokenSoFar: string;
  /** Latest text from the fast lane (≈0.3 s behind the reciter) */
  liveText: string;
}

interface UseLiveRecitationOptions {
  expectedText: string;
  wordAyahMap: { surahId: number; ayahNumber: number }[];
  expectedWords: string[];
  /**
   * Follow the reciter from wherever they start (like Tarteel) instead of
   * requiring them to begin at the first expected word.
   */
  allowStartAnywhere?: boolean;
}

// Fast lane: the browser's streaming recognizer marks words green ~0.3 s after
// they are said. Set NEXT_PUBLIC_RECITATION_FAST_LANE=0 to use Whisper alone.
const FAST_LANE_ENABLED = process.env.NEXT_PUBLIC_RECITATION_FAST_LANE !== "0";

/** POST one audio window to the transcription route. */
const transcribe: Transcriber = async (audio, { quality, final }) => {
  const fd = new FormData();
  fd.append("audio", audio, "recitation.wav");
  fd.append("quality", quality);
  if (final) fd.append("final", "1");
  const res = await fetch(apiUrl("/api/transcribe-stream"), { method: "POST", body: fd });
  const data = await res.json().catch(() => ({}));
  if (res.status === 429) throw new RateLimitError(Math.min(30, Number(data.retryAfter) || 4));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return {
    text: String(data.text || "").trim(),
    hallucinated: data.hallucinated === true,
    rpm: Number(data.rpm) || undefined,
  };
};

/**
 * A recitation being handed to another surah: the mic, fast lane and audio
 * copy keep running so the reciter is never interrupted; the next session
 * (the new surah's) picks them up in startRecording().
 */
interface Handoff {
  rec: PcmRecorder;
  fast: StreamingRecognizer | null;
  mediaRecorder: MediaRecorder | null;
  chunks: Blob[];
  /** Where the new session starts in the running recording */
  startAtSample: number;
  /** Where the reciter is: the verse recognized before switching */
  at?: { surahId: number; ayah: number };
  expires: ReturnType<typeof setTimeout>;
}
let handoff: Handoff | null = null;

function dropHandoff() {
  if (!handoff) return;
  clearTimeout(handoff.expires);
  handoff.fast?.stop();
  if (handoff.mediaRecorder?.state === "recording") handoff.mediaRecorder.stop();
  handoff.rec.stop();
  handoff = null;
}

export function useLiveRecitation({
  expectedText,
  wordAyahMap,
  expectedWords,
  allowStartAnywhere = false,
}: UseLiveRecitationOptions) {
  const buildInitialWords = useCallback((): LiveWord[] => {
    return expectedWords.map((w, i) => ({
      expected: w,
      spoken: null,
      status: "pending" as const,
      index: i,
      surahId: wordAyahMap[i]?.surahId ?? 0,
      ayahNumber: wordAyahMap[i]?.ayahNumber ?? 0,
    }));
  }, [expectedWords, wordAyahMap]);

  const initialState = useCallback(
    (): LiveRecitationState => ({
      isRecording: false,
      isProcessing: false,
      volumeLevel: 0,
      words: buildInitialWords(),
      currentWordIndex: 0,
      accuracy: 0,
      duration: 0,
      error: null,
      spokenSoFar: "",
      liveText: "",
    }),
    [buildInitialWords]
  );

  const [state, setState] = useState<LiveRecitationState>(initialState);

  const recorderRef = useRef<PcmRecorder | null>(null);
  const engineRef = useRef<LiveRecitationEngine | null>(null);
  // Last session's audio, kept for the dev-only "Download recording" button
  const lastRecordingRef = useRef<PcmRecorder | null>(null);
  const fastRef = useRef<StreamingRecognizer | null>(null);
  // Compressed copy of the session's audio (kept on the device for listening back)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const recordingBlobRef = useRef<Blob | null>(null);
  const sessionIdRef = useRef(0);
  const durationRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef(0);

  const expectedRef = useRef(expectedWords);
  expectedRef.current = expectedWords;
  const wordAyahMapRef = useRef(wordAyahMap);
  // Where a handed-over recitation is known to have started (word index), -1 if not
  const startWordRef = useRef(-1);
  wordAyahMapRef.current = wordAyahMap;

  const cleanup = useCallback(() => {
    if (durationRef.current) clearInterval(durationRef.current);
    durationRef.current = null;
    fastRef.current?.stop();
    fastRef.current = null;
    engineRef.current?.dispose();
    engineRef.current = null;
    recorderRef.current?.stop();
    recorderRef.current = null;
  }, []);

  // Reset when the passage changes
  useEffect(() => {
    sessionIdRef.current++;
    cleanup();
    setState(initialState());
  }, [expectedText, initialState, cleanup]);

  /** Engine snapshot → LiveWord statuses (unchanged words keep their identity). */
  const applyUpdate = useCallback((u: EngineUpdate) => {
    // Words between the first and the last one with a verdict were recited past
    let first = -1;
    let last = -1;
    u.words.forEach((t, i) => {
      if (t && t.status !== null) {
        if (first < 0) first = i;
        last = i;
      }
    });
    // Handed over at a recognized verse: everything from its start was recited
    const known = startWordRef.current;
    if (known >= 0 && first > known && last > first) first = known - 1;
    // Started a word or two into a verse: its opening was said too, just not
    // heard clearly (ولقد زينا heard as one word) — show it, uncoloured
    else if (first > 0) {
      const map = wordAyahMapRef.current;
      let vs = first;
      while (vs > 0 && first - vs < 2 && map[vs - 1]?.ayahNumber === map[first]?.ayahNumber && map[vs - 1]?.surahId === map[first]?.surahId) vs--;
      const atVerseStart = vs === 0 || map[vs - 1]?.ayahNumber !== map[first]?.ayahNumber;
      if (atVerseStart && vs < first && last > first) first = vs - 1;
    }
    setState((prev) => ({
      ...prev,
      words: prev.words.map((w, idx) => {
        const t = u.words[idx];
        if (!t || t.status === null) {
          const revealed = idx > first && idx < last;
          return w.status === "pending" && !!w.revealed === revealed
            ? w
            : { ...w, status: "pending" as const, spoken: null, revealed };
        }
        return t.status === w.status && t.spoken === w.spoken && !w.revealed
          ? w
          : { ...w, status: t.status, spoken: t.spoken, revealed: false };
      }),
      currentWordIndex: u.cursor,
      accuracy: u.accuracy,
      spokenSoFar: u.spokenSoFar,
    }));
  }, []);

  // The Quran word list lets the matcher tell a misheard word (not a Quran
  // word) from a different word; fetch it before the reciter starts.
  useEffect(() => {
    void loadQuranVocabulary();
  }, []);

  const startRecording = useCallback(async () => {
    void loadQuranVocabulary();
    sessionIdRef.current++;
    const sessionId = sessionIdRef.current;
    cleanup();
    setState(initialState());

    // Continuing a recitation handed over from another surah: reuse its mic
    const taken = handoff;
    if (taken) clearTimeout(taken.expires);
    handoff = null;

    const rec =
      taken?.rec ??
      new PcmRecorder({
        onLevel: (level) => {
          if (sessionId === sessionIdRef.current) {
            setState((s) => (Math.abs(s.volumeLevel - level) < 2 ? s : { ...s, volumeLevel: level }));
          }
        },
      });
    recorderRef.current = rec;
    lastRecordingRef.current = rec;

    try {
      if (!taken) await rec.start();
      if (sessionId !== sessionIdRef.current) {
        rec.stop();
        return;
      }
      const map = wordAyahMapRef.current;
      const verseStarts = map
        .map((w, i) => (i === 0 || w.ayahNumber !== map[i - 1].ayahNumber || w.surahId !== map[i - 1].surahId ? i : -1))
        .filter((i) => i >= 0);
      startWordRef.current = taken?.at
        ? Math.max(0, map.findIndex((w) => w.surahId === taken.at!.surahId && w.ayahNumber === taken.at!.ayah))
        : -1;
      const engine = new LiveRecitationEngine(expectedRef.current, allowStartAnywhere, {
        verseStarts,
        startAtSample: taken?.startAtSample,
        startWord: startWordRef.current >= 0 ? startWordRef.current : undefined,
        source: rec,
        transcribe,
        onUpdate: (u) => {
          if (sessionId === sessionIdRef.current) applyUpdate(u);
        },
        onError: (message) => {
          if (sessionId === sessionIdRef.current) setState((s) => ({ ...s, error: message }));
        },
      });
      engineRef.current = engine;
      engine.start();

      const onFastText = (text: string) => {
        if (sessionId !== sessionIdRef.current) return;
        engine.hint(text);
        setState((s) => (s.liveText === text ? s : { ...s, liveText: text }));
      };
      if (taken?.fast) {
        taken.fast.setOnText(onFastText);
        fastRef.current = taken.fast;
      } else if (FAST_LANE_ENABLED && StreamingRecognizer.isSupported()) {
        const fast = new StreamingRecognizer(onFastText);
        if (fast.start(rec.audioTrack ?? undefined)) fastRef.current = fast;
      }

      if (taken?.mediaRecorder) {
        mediaRecorderRef.current = taken.mediaRecorder;
        mediaChunksRef.current = taken.chunks;
      } else {
        startRecordingCopy(rec.audioTrack);
      }
      startTimeRef.current = Date.now();
      durationRef.current = setInterval(() => {
        if (sessionId !== sessionIdRef.current) return;
        setState((s) => ({ ...s, duration: (Date.now() - startTimeRef.current) / 1000 }));
      }, 250);
      setState((s) => ({ ...s, isRecording: true }));
    } catch (err) {
      const e = err as Error;
      const denied = e.name === "NotAllowedError" || /permission/i.test(e.message);
      setState((s) => ({
        ...s,
        error: denied ? "Microphone permission denied." : `Error: ${e.message}`,
        isRecording: false,
      }));
      cleanup();
    }
  }, [allowStartAnywhere, applyUpdate, cleanup, initialState]);

  /** Record a compressed copy of the mic (Opus/AAC, ~0.25 MB/min) alongside recognition */
  function startRecordingCopy(track: MediaStreamTrack | null) {
    recordingBlobRef.current = null;
    mediaChunksRef.current = [];
    if (!track || typeof MediaRecorder === "undefined") return;
    const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    try {
      const mr = new MediaRecorder(new MediaStream([track]), { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32000 });
      mr.ondataavailable = (e) => e.data.size && mediaChunksRef.current.push(e.data);
      mr.start(1000);
      mediaRecorderRef.current = mr;
    } catch {
      mediaRecorderRef.current = null;
    }
  }

  function stopRecordingCopy(): Promise<void> {
    const mr = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (!mr || mr.state === "inactive") return Promise.resolve();
    return new Promise((resolve) => {
      mr.onstop = () => {
        recordingBlobRef.current = new Blob(mediaChunksRef.current, { type: mr.mimeType || "audio/webm" });
        resolve();
      };
      mr.stop();
    });
  }

  const stopRecording = useCallback(async () => {
    const sessionId = sessionIdRef.current;
    const engine = engineRef.current;
    if (durationRef.current) clearInterval(durationRef.current);
    durationRef.current = null;
    fastRef.current?.stop();
    fastRef.current = null;
    // Finish the compressed copy before the mic track ends
    await stopRecordingCopy();
    // Stop the mic; the captured audio stays available for the last window
    recorderRef.current?.stop();
    recorderRef.current = null;
    setState((s) => ({ ...s, isRecording: false, volumeLevel: 0, isProcessing: true }));

    try {
      await engine?.finish();
    } catch (err) {
      if (sessionId === sessionIdRef.current) {
        setState((s) => ({ ...s, error: `Transcription failed: ${(err as Error).message}` }));
      }
    } finally {
      if (sessionId === sessionIdRef.current) {
        setState((s) => ({ ...s, isProcessing: false }));
      }
      if (engineRef.current === engine) engineRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    sessionIdRef.current++;
    cleanup();
    setState(initialState());
  }, [cleanup, initialState]);

  /** Reset a word range back to pending (e.g. to retry part of a passage). */
  const resetRange = useCallback((fromIndex: number, toIndex: number) => {
    setState((prev) => ({
      ...prev,
      words: prev.words.map((w, i) =>
        i >= fromIndex && i <= toIndex ? { ...w, spoken: null, status: "pending" as const } : w
      ),
      currentWordIndex: fromIndex,
    }));
  }, []);

  useEffect(() => {
    const sessionRef = sessionIdRef;
    return () => {
      sessionRef.current++;
      cleanup();
    };
  }, [cleanup]);

  /**
   * Hand the running recitation to the next session (another surah opening):
   * the engine stops, but the mic, fast lane and audio copy keep running.
   * The next session restarts `rewindSec` back, so the verse that was just
   * recognized is graded there too.
   */
  const handOff = useCallback((at?: { surahId: number; ayah: number }, rewindSec = 20): boolean => {
    const rec = recorderRef.current;
    if (!rec) return false;
    dropHandoff();
    handoff = {
      rec,
      fast: fastRef.current,
      mediaRecorder: mediaRecorderRef.current,
      chunks: mediaChunksRef.current,
      startAtSample: Math.max(0, rec.sampleCount - rewindSec * 16000),
      at,
      // Not picked up (the reciter went elsewhere): stop everything
      expires: setTimeout(dropHandoff, 15_000),
    };
    recorderRef.current = null;
    fastRef.current = null;
    mediaRecorderRef.current = null;
    sessionIdRef.current++;
    if (durationRef.current) clearInterval(durationRef.current);
    durationRef.current = null;
    engineRef.current?.dispose();
    engineRef.current = null;
    return true;
  }, []);

  /** The last session's recording for keeping: compressed when the browser can, else WAV */
  const takeRecording = useCallback((): Blob | null => {
    if (recordingBlobRef.current?.size) return recordingBlobRef.current;
    const rec = lastRecordingRef.current;
    return rec && rec.sampleCount > 0 ? rec.toWav(0, rec.sampleCount, "pcm16") : null;
  }, []);

  /** When the last session started (ms) */
  const getStartedAt = useCallback(() => startTimeRef.current, []);

  /** The last session's audio as a 16-bit WAV, exactly as the app heard it (for debugging). */
  const getRecordingWav = useCallback((): Blob | null => {
    const rec = lastRecordingRef.current;
    return rec && rec.sampleCount > 0 ? rec.toWav(0, rec.sampleCount, "pcm16") : null;
  }, []);

  return {
    ...state,
    startRecording,
    stopRecording,
    reset,
    resetRange,
    getRecordingWav,
    takeRecording,
    getStartedAt,
    handOff,
  };
}
