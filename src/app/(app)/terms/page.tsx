// src/app/(app)/terms/page.tsx
import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Section } from "@/components/legal/LegalPage";
import { CONTACT_EMAIL, COUNTRY, PUBLISHER } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms of use" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use">
      <Section title="Agreement">
        <p>
          Tilawah is provided by {PUBLISHER}. By using the app or the website you agree to these terms and to
          the <Link href="/privacy">privacy policy</Link>. If you do not agree, please do not use them.
        </p>
      </Section>

      <Section title="Use of the app">
        <ul>
          <li>Tilawah is free and for personal learning, reading, recitation practice and memorization.</li>
          <li>You must be 13 or older, or use it with a parent or guardian.</li>
          <li>
            Do not misuse the app or its server: no automated or bulk requests, no attempts to reach the
            speech-recognition or AI services other than through the app, and no interference with others&apos;
            use.
          </li>
        </ul>
      </Section>

      <Section title="Recitation checking is a learning aid">
        <p>
          Recitation is checked automatically by speech recognition. It can mark a correct word as a mistake or
          miss a real one, and it does not assess tajweed fully. It does not replace learning with a qualified
          teacher. AI answers on the website are for learning only and are not religious rulings; verify them
          with qualified scholars.
        </p>
      </Section>

      <Section title="Quran content and credits">
        <ul>
          <li>
            Quran text: <a href="https://tanzil.net" target="_blank" rel="noopener noreferrer">Tanzil Project</a>{" "}
            (CC BY 3.0, used unmodified), via alquran.cloud; Quran data also from quran.com
          </li>
          <li>
            Translations: Saheeh International; Marmaduke Pickthall; The Clear Quran (Dr. Mustafa Khattab);
            Abdullah Yusuf Ali; Muhammad Asad. Each remains the property of its rights holders.
          </li>
          <li>Recitations: everyayah.com and mp3quran.net</li>
          <li>Mushaf page fonts: King Fahd Glorious Quran Printing Complex (via quran.com)</li>
          <li>Prayer times: AlAdhan (aladhan.com)</li>
        </ul>
        <p>
          The Quran text is shown as provided and is not modified. If you find an error in any text, please tell us.
        </p>
      </Section>

      <Section title="No warranty">
        <p>
          The app is provided &quot;as is&quot;, without warranties of any kind. It may be unavailable at times,
          and prayer times are calculated and may differ from your local mosque&apos;s; follow your local
          announcements. To the extent the law allows, {PUBLISHER} is not liable for any loss arising from use of
          the app.
        </p>
      </Section>

      <Section title="Changes and ending">
        <p>
          These terms may change; the current version is always here, with its effective date. You may stop using
          the app at any time by uninstalling it.
        </p>
      </Section>

      <Section title="Law and contact">
        <p>
          These terms are governed by the laws of {COUNTRY}. Questions: {" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </Section>
    </LegalPage>
  );
}
