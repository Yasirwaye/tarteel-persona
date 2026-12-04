// src/components/layout/ConsentDialog.tsx
"use client";

import Link from "next/link";
import { Mic } from "lucide-react";
import { useConsentStore } from "@/lib/consent";

/** Asked once before the reciter's voice is first sent for checking */
export default function ConsentDialog() {
  const asking = useConsentStore((s) => s.asking);
  const answer = useConsentStore((s) => s.answer);
  if (!asking || !answer) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="consent-title">
      <div className="w-full max-w-md rounded-2xl bg-surface-900 border border-white/[0.1] p-5 shadow-2xl">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-xl bg-primary-900/50 flex items-center justify-center">
            <Mic className="w-5 h-5 text-primary-300" />
          </div>
          <h2 id="consent-title" className="text-base font-semibold text-surface-50">
            Your voice is sent for checking
          </h2>
        </div>
        <div className="space-y-2 text-sm text-surface-300 leading-relaxed">
          <p>
            To check your recitation (and for voice search), Tilawah sends your voice in short
            pieces to its server, which passes them to <strong>Groq</strong>, a speech-recognition
            service, and gets the words back.
          </p>
          <p>
            The audio is not kept on our server. Recordings of your sessions are saved only on this
            device, and you can delete them any time (Activity, or Settings → Data).
          </p>
        </div>
        <Link href="/privacy" className="inline-block mt-3 text-sm text-primary-400 underline" onClick={() => answer(false)}>
          Privacy policy
        </Link>
        <div className="mt-5 flex gap-3">
          <button
            onClick={() => answer(false)}
            className="flex-1 h-11 rounded-xl bg-surface-800 text-surface-200 text-sm font-medium"
          >
            Not now
          </button>
          <button
            onClick={() => answer(true)}
            className="flex-1 h-11 rounded-xl bg-primary-600 text-white text-sm font-semibold"
          >
            Agree
          </button>
        </div>
      </div>
    </div>
  );
}
