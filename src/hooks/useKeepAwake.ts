// src/hooks/useKeepAwake.ts
"use client";

import { useEffect } from "react";
import { KeepAwake } from "@capacitor-community/keep-awake";
import { isNative } from "@/lib/platform";
import { warn } from "@/lib/logger";

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

/**
 * Keep the screen on while `active` (reading or reciting from the mushaf:
 * the phone must not dim every 20 s without a touch).
 * - Native apps: the keep-awake plugin (the OS's own idle-timer switch).
 * - Browsers: the Screen Wake Lock API, taken again whenever the page comes
 *   back to the foreground (the browser releases it when the page is hidden).
 */
export function useKeepAwake(active: boolean) {
  useEffect(() => {
    if (!active || typeof window === "undefined") return;

    if (isNative()) {
      KeepAwake.keepAwake().catch((e) => warn("[KeepAwake] failed:", e));
      return () => {
        KeepAwake.allowSleep().catch(() => {});
      };
    }

    const wakeLock = (navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
    }).wakeLock;
    if (!wakeLock) return;

    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const acquire = () => {
      if (document.visibilityState !== "visible") return;
      wakeLock
        .request("screen")
        .then((s) => {
          if (cancelled) void s.release();
          else sentinel = s;
        })
        .catch((e) => warn("[KeepAwake] wake lock refused:", e));
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      void sentinel?.release();
    };
  }, [active]);
}
