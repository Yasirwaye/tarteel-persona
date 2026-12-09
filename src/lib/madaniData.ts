// src/lib/madaniData.ts
// Fetch per-page word data with line numbers + v1 glyph codes

export interface MadaniWord {
  position: number;
  text: string;        // The glyph code (use with QPC-V1 font)
  charType: "word" | "end" | "pause" | "sajdah" | "rub-el-hizb";
  lineNumber: number;
  surahId: number;
  ayahNumber: number;
}

export interface MadaniLine {
  lineNumber: number;
  words: MadaniWord[];
  isCentered: boolean; // true for surah names + bismillah
}

export interface MadaniPage {
  pageNumber: number;
  lines: MadaniLine[];
  surahsOnPage: number[];
  juzNumber: number;
  hizbNumber: number;
  /** Which quarter of the hizb the page starts in, 1–4 (0 when unknown) */
  hizbQuarter: number;
}

/** fetch, tried again twice (after 0.5 s and 1.5 s) when the network fails */
async function fetchWithRetry(url: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(url);
    } catch (err) {
      if (attempt >= 2) throw err;
      await new Promise((r) => setTimeout(r, attempt === 0 ? 500 : 1500));
    }
  }
}

// In-memory cache — once fetched per session, never re-fetched
const pageCache = new Map<number, MadaniPage>();

export async function fetchMadaniPage(
  pageNumber: number
): Promise<MadaniPage | null> {
  if (pageCache.has(pageNumber)) return pageCache.get(pageNumber)!;

  try {
    const url = `https://api.quran.com/api/v4/verses/by_page/${pageNumber}?words=true&word_fields=line_number,code_v1,page_number,char_type_name&per_page=300`;
    const res = await fetchWithRetry(url);
    if (!res.ok) throw new Error(`API ${res.status}`);

    const data = await res.json();
    const verses = data.verses || [];

    // Build a FLAT list of all words with global page position
    // Process verses in order, words in order, assigning incremental position
    type FlatWord = MadaniWord & { pagePosition: number };
    const flatWords: FlatWord[] = [];
    let pagePos = 0;

    const surahs = new Set<number>();
    // Juz / hizb of the page's first verse (as in a printed mushaf's header)
    let juz = 0;
    let hizb = 0;
    let rub = 0;

    verses.forEach((v: { verse_key: string; juz_number?: number; hizb_number?: number; rub_el_hizb_number?: number; words?: Array<Record<string, unknown>> }) => {
      const [surahId, ayahNumber] = v.verse_key.split(":").map(Number);
      surahs.add(surahId);
      if (!juz && v.juz_number) juz = v.juz_number;
      if (!hizb && v.hizb_number) hizb = v.hizb_number;
      if (!rub && v.rub_el_hizb_number) rub = v.rub_el_hizb_number;

      (v.words || []).forEach((w) => {
        const ln = (w.line_number as number) || 0;
        if (!ln) return;

        flatWords.push({
          position: pagePos,
          pagePosition: pagePos,
          text: (w.code_v1 as string) || "",
          charType: ((w.char_type_name as string) || "word") as MadaniWord["charType"],
          lineNumber: ln,
          surahId,
          ayahNumber,
        });
        pagePos++;
      });
    });

    // Group words by line, preserving global page order within each line
    const linesMap = new Map<number, MadaniWord[]>();
    flatWords.forEach((w) => {
      if (!linesMap.has(w.lineNumber)) linesMap.set(w.lineNumber, []);
      linesMap.get(w.lineNumber)!.push(w);
    });

    // Build sorted lines
    const lines: MadaniLine[] = Array.from(linesMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([lineNumber, words]) => {
        // Words are already in page order from flatWords iteration
        const isCentered =
          words.length === 1 ||
          (words.length <= 3 && words.some((w) => w.charType === "end"));
        return {
          lineNumber,
          words,
          isCentered,
        };
      });

    const page: MadaniPage = {
      pageNumber,
      lines,
      surahsOnPage: Array.from(surahs).sort((a, b) => a - b),
      juzNumber: juz,
      hizbNumber: hizb,
      // rub' al-hizb is numbered 1–240 across the Quran, four to a hizb
      hizbQuarter: rub ? ((rub - 1) % 4) + 1 : 0,
    };

    pageCache.set(pageNumber, page);
    return page;
  } catch (err) {
    // A failed request on a phone (weak signal, the app in the background) is
    // expected, not a bug: the page is fetched again when it is next needed
    console.warn("[MadaniData] Could not fetch page", pageNumber, err);
    return null;
  }
}

/** A page fetched earlier this session, or null (lets a page turn render without waiting) */
export function getCachedMadaniPage(pageNumber: number): MadaniPage | null {
  return pageCache.get(pageNumber) ?? null;
}

/** Preload the two pages on each side, so swiping never waits on the network */
export function preloadAdjacentPagesData(pageNumber: number): void {
  [pageNumber - 1, pageNumber + 1, pageNumber - 2, pageNumber + 2]
    .filter((p) => p >= 1 && p <= 604)
    .forEach((p) => {
      fetchMadaniPage(p).catch(() => {});
    });
}
