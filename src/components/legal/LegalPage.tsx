// src/components/legal/LegalPage.tsx
// Shared layout for the privacy policy and terms of use
import Link from "next/link";
import { LEGAL_EFFECTIVE_DATE } from "@/lib/legal";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="max-w-2xl mx-auto px-4 md:px-6 py-8 pb-32 text-surface-300 text-[15px] leading-relaxed">
      <h1 className="text-2xl font-bold text-surface-50">{title}</h1>
      <p className="text-xs text-surface-500 mt-1 mb-6">Effective {LEGAL_EFFECTIVE_DATE}</p>
      <div className="space-y-6 [&_h2]:text-surface-100 [&_h2]:font-semibold [&_h2]:text-base [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_p+p]:mt-2 [&_a]:text-primary-400 [&_a]:underline">
        {children}
      </div>
      <p className="mt-10 text-xs text-surface-500">
        <Link href="/privacy">Privacy policy</Link> · <Link href="/terms">Terms of use</Link>
      </p>
    </article>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
