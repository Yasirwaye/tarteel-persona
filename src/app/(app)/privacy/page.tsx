// src/app/(app)/privacy/page.tsx
import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/legal/LegalPage";
import { CONTACT_EMAIL, COUNTRY, PUBLISHER } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy policy" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <Section title="Summary">
        <p>
          Tilawah is a Quran reading, recitation and memorization app published by {PUBLISHER} ({COUNTRY}).
          There are no accounts, no ads and no tracking. What you do in the app is kept on your device. Your
          voice is sent for checking only when you recite or use voice search, and it is not stored on our server.
        </p>
      </Section>

      <Section title="What stays on your device">
        <p>These are saved only in the app&apos;s storage on your phone (or in your browser on the website):</p>
        <ul>
          <li>Recordings of your recitation sessions</li>
          <li>Recitation results, mistakes, sessions and activity statistics</li>
          <li>Memorization progress, bookmarks, notes and reflections</li>
          <li>Settings, your chosen reciter, and the city and country you set for prayer times</li>
        </ul>
        <p>
          We do not receive or keep a copy. If your Android device backs up apps to your Google account, the
          app&apos;s data may be included in that backup, under your Google account&apos;s own settings.
        </p>
      </Section>

      <Section title="What is sent, and to whom">
        <ul>
          <li>
            <strong>Your voice (recitation checking and voice search).</strong> While you recite, short pieces of
            audio are sent over an encrypted connection to our server (hosted by Vercel), which passes them to{" "}
            <a href="https://groq.com/privacy-policy/" target="_blank" rel="noopener noreferrer">Groq</a>, a
            speech-recognition service, and returns the recognized words. Our server does not store the audio
            or the words. You are asked before this happens for the first time.
          </li>
          <li>
            <strong>Browser speech recognition (website only).</strong> In some browsers the website also uses the
            browser&apos;s built-in speech recognition, which the browser maker (for example Google in Chrome)
            may process on its servers under its own privacy policy.
          </li>
          <li>
            <strong>Prayer times.</strong> The city and country you set are sent to{" "}
            <a href="https://aladhan.com" target="_blank" rel="noopener noreferrer">AlAdhan</a> to calculate
            prayer times. The app does not use your device&apos;s location.
          </li>
          <li>
            <strong>Quran text, translations and recitations.</strong> These are downloaded from alquran.cloud,
            quran.com, everyayah.com and mp3quran.net. Like any website, these services see your device&apos;s IP
            address when content is downloaded.
          </li>
          <li>
            <strong>AI chat (website only).</strong> Questions typed into the website&apos;s AI chat are sent
            through our server to NVIDIA&apos;s AI service to generate an answer. Chat history is kept only in your
            browser. AI chat is not part of the mobile app.
          </li>
        </ul>
      </Section>

      <Section title="Our server">
        <p>
          The server only relays requests to the services above. Its host keeps standard request logs (such as
          IP address and time) for a short period for security and to limit abuse; we use them for nothing else.
        </p>
      </Section>

      <Section title="What we do not do">
        <ul>
          <li>No accounts or sign-in, and no advertising</li>
          <li>No analytics or tracking, and no selling or sharing of your data for marketing</li>
          <li>No access to your location, contacts, photos or files</li>
        </ul>
      </Section>

      <Section title="Permissions">
        <ul>
          <li>Microphone: to hear your recitation, only while you choose to recite or search by voice</li>
          <li>Notifications, and Alarms &amp; reminders on Android: for prayer-time reminders and the adhan</li>
          <li>Internet: to download Quran content and check recitation</li>
        </ul>
      </Section>

      <Section title="Keeping and deleting your data">
        <p>
          Data on your device stays until you delete it. You can delete single recordings in Activity, delete
          everything in Settings → Data → Clear All Data, or uninstall the app. Our server keeps none of your
          content, so there is nothing to delete there.
        </p>
      </Section>

      <Section title="Children">
        <p>
          The app is meant for people aged 13 and over. Younger children can use it with a parent or guardian.
          We do not knowingly collect personal data from children.
        </p>
      </Section>

      <Section title="Your rights">
        <p>
          Under the Kenya Data Protection Act, 2019, the EU and UK GDPR and similar laws, you have the right to
          be informed, to access, correct and delete your personal data, and to object to its processing. Because
          your data is kept on your device, you can exercise most of these directly in the app. For anything else,
          contact us below. You may also complain to the Office of the Data Protection Commissioner (Kenya) or the
          data protection authority where you live.
        </p>
      </Section>

      <Section title="Security">
        <p>
          All connections use HTTPS. The keys for the speech-recognition and AI services are kept on the server
          and never shipped in the app.
        </p>
      </Section>

      <Section title="Changes">
        <p>
          If this policy changes, the new version will appear here with a new effective date. Significant
          changes will be announced in the app.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          {PUBLISHER} · <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
      </Section>
    </LegalPage>
  );
}
