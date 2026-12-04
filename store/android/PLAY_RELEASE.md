# Tilawah — Google Play release guide

Everything Play Console asks for, in order. Items marked **YOU** need your action.

## 0. Before building the final release

1. **YOU — contact email.** Create the public email, then set `CONTACT_EMAIL` in
   `src/lib/legal.ts` (it is `REPLACE-WITH-CONTACT-EMAIL` now). The privacy policy,
   terms and store listing all show it.
2. **YOU — back up the upload key.** `~/.tilawah/tilawah-upload.jks` and
   `~/.tilawah/keystore.properties` (holds the password). Copy both to a password
   manager or an encrypted drive. Never commit them. With Play App Signing a lost
   upload key can be reset through Play support, but it takes days.
   Upload key SHA-256: `D9:9B:C4:9A:41:66:C2:18:85:3D:A6:D9:AD:BE:BD:57:CE:DF:16:57:24:56:A6:19:E6:61:34:F9:86:CC:DC:06`
3. **YOU — cap the API costs** (the app's server can only slow abuse down):
   - Vercel → Project → Firewall → add a rate-limit rule for `/api/*`
     (for example 120 requests/minute per IP).
   - Groq console and NVIDIA account: set spending / usage limits.
4. **Optional — domain.** The site and API live at `tarteel-persona.vercel.app`.
   "Tarteel" is another company's product name; renaming the Vercel project (for
   example `tilawah-app`) gives a cleaner privacy-policy URL. If you rename it, set
   `NEXT_PUBLIC_API_BASE` in `.env.production.local` to the new address and rebuild.
5. Build: `npm run build:native`, `npx cap sync android`, then in `android/`:
   `./gradlew bundleRelease` → `android/app/build/outputs/bundle/release/app-release.aab`
   (run builds in a copy of the project while your dev server is running).

## 1. Create the app

- App name: **Tilawah: Quran Recitation** (30 characters max)
- Default language: English
- App or game: **App** · Free or paid: **Free**
- Declarations: Developer Program Policies ✔, US export laws ✔

## 2. Store listing

**Short description (80 max):**
Recite the Quran and get word-by-word feedback. Read, memorize and reflect.

**Full description:**

Tilawah helps you read, recite and memorize the Quran.

RECITE WITH FEEDBACK
• Recite aloud and see each word marked as you go: correct, a mistake, or skipped
• Start anywhere: Tilawah finds the verse you are reciting and turns to its page
• Test yourself with the verses hidden; they appear as you recite them
• Your recordings stay on your phone, so you can listen back

READ THE MUSHAF
• The full Madani mushaf, page by page, with surah, juz and hizb
• Translations: Saheeh International, Pickthall, The Clear Quran, Yusuf Ali, Muhammad Asad
• Listen to renowned reciters, verse by verse or the whole surah
• Key messages and insights for every surah

MEMORIZE
• Track every surah, juz and hizb you have memorized
• Review pages on a spaced-repetition schedule

EVERY DAY
• Verse of the Day with a private reflection journal
• Prayer times with adhan notifications
• Bookmarks, notes, reading history and activity statistics

PRIVATE BY DESIGN
No accounts, no ads, no tracking. Your progress is kept on your device. Your voice
is sent for checking only while you recite, and is not stored on our server.

Recitation checking is automatic and is a learning aid, not a replacement for a
qualified teacher.

**Graphics:** `icon-512.png`, `feature-graphic.png`, `screenshots/*.png` (1080×1920).

**Category:** Education (alternative: Books & Reference) · **Tags:** Quran, Islam, education
**Contact details:** the public email · Website: your site URL
**Privacy policy URL:** `https://<your site>/privacy`

## 3. App content (Policy section)

| Form | Answer |
|---|---|
| Privacy policy | `https://<your site>/privacy` |
| App access | All functionality is available without special access (no login) |
| Ads | No ads |
| Content rating | Questionnaire below |
| Target audience | **13–15, 16–17, 18+**. Not designed for children. "Could appeal to children": No (it is a study tool) |
| News app | No |
| COVID-19 tracing | No |
| Data safety | Below |
| Government app | No |
| Financial features | None |
| Health | No |
| Permissions: exact alarms | `SCHEDULE_EXACT_ALARM` needs no declaration (USE_EXACT_ALARM was removed) |

### Content rating (IARC questionnaire)
Category: **Reference, News, or Educational**. Answer **No** to violence, sexuality,
language, controlled substances, gambling, user interaction / sharing between
users, sharing location with other users, and digital purchases. Expected rating:
Everyone / PEGI 3 / IARC 3+.

### Data safety
- Does the app collect or share user data? **Yes** (collect).
- Encrypted in transit: **Yes**. Users can request deletion: data is on the device
  and deleted in-app (Settings → Data → Clear All Data); nothing is kept on the server.

| Data type | Collected | Shared | Ephemeral | Required? | Purpose |
|---|---|---|---|---|---|
| Audio → Voice or sound recordings | Yes | No (Groq is a service provider) | **Yes** | Optional (only when reciting / voice search) | App functionality |
| Location → Approximate location (the city and country typed for prayer times) | Yes | No | Yes | Optional | App functionality |

Not collected: personal info, financial info, health, messages, photos/videos,
files, calendar, contacts, app activity, web browsing, device IDs, crash logs,
diagnostics. (Recordings, notes and progress stay on the device; Google does not
count data that never leaves the device.)

## 4. Release

1. Testing → **Internal testing** first: create a release, upload `app-release.aab`,
   add yourself as a tester, install from the Play link on both your Android phones.
2. New personal developer accounts must run a **closed test with at least 12 testers
   for 14 days** before production access is granted.
3. Production → create release → upload the same `.aab` → release notes:
   "First release of Tilawah: recitation feedback, mushaf, memorization, prayer times."
4. Each later release: raise `versionCode` (and `versionName`) in `android/app/build.gradle`.

## Security audit record (December 2026)

Fixed: open API proxy (origin allowlist, rate limits, size limits, generic errors),
NVIDIA key preview endpoint, client "system" prompt injection, unused transcription
route, Capacitor 8.6.2 (remote content at the app origin), Next.js 15.5.29
(RCE/SSRF/DoS advisories), postcss override, WebView debugging off in release,
website security headers, Play-compliant exact alarms, consent before voice upload,
complete in-app data deletion, Tarteel branding removed.

Accepted (build-time only, never shipped to users): `next-pwa`/workbox chain
(`serialize-javascript`, `rollup-plugin-terser`), `tar` in the Capacitor CLI,
`brace-expansion`/`glob`/`minimatch` in build tooling.

Open items to confirm: translation licences (The Clear Quran, Muhammad Asad and
Saheeh International are copyrighted; they are loaded from alquran.cloud);
NVIDIA terms before re-enabling AI chat in the app.
