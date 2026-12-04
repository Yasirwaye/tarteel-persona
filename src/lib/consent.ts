// src/lib/consent.ts
// Prominent disclosure + consent before the reciter's voice leaves the device
// (Google Play's User Data policy; informed consent under the Kenya Data
// Protection Act and GDPR). Asked once, remembered on the device.
"use client";

import { create } from "zustand";

export type ConsentKind = "voice";

const KEY = (kind: ConsentKind) => `consent-${kind}-v1`;

interface ConsentState {
  /** The question on screen, if any */
  asking: ConsentKind | null;
  answer: ((agreed: boolean) => void) | null;
}

export const useConsentStore = create<ConsentState>()(() => ({ asking: null, answer: null }));

export function hasConsent(kind: ConsentKind): boolean {
  try {
    return !!localStorage.getItem(KEY(kind));
  } catch {
    return false;
  }
}

/** Resolves true once the user has agreed (now or before), false if they decline. */
export function requestConsent(kind: ConsentKind): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (hasConsent(kind)) return Promise.resolve(true);
  return new Promise((resolve) => {
    useConsentStore.setState({
      asking: kind,
      answer: (agreed) => {
        if (agreed) {
          try {
            // When they agreed, kept as the record of consent
            localStorage.setItem(KEY(kind), new Date().toISOString());
          } catch {}
        }
        useConsentStore.setState({ asking: null, answer: null });
        resolve(agreed);
      },
    });
  });
}

/** Withdraw consent (Settings): asked again next time */
export function withdrawConsent(kind: ConsentKind): void {
  try {
    localStorage.removeItem(KEY(kind));
  } catch {}
}
