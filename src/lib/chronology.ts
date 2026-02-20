/**
 * Parser for bismarck.md — extracts preamble, early years, and structured
 * chronological events from the Almanac (1830–1867).
 *
 * Runs at build time. All downstream pages and components consume the
 * outputs of parseChronology().
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ChronoEvent {
  year: number;
  month?: number; // 1–12
  day?: number; // 1–31
  precision: "year" | "month" | "day" | "fuzzy";
  rawDate: string; // original bold text, e.g. "End December / early January"
  slug: string; // e.g. "1864-03-07", "1864-03", "1864"
  text: string; // full markdown body of the entry (after the date prefix)
  yearHeading: string; // the ### heading, e.g. "1836, age 21"
}

export interface SearchEntry {
  slug: string;
  rawDate: string;
  textPreview: string;
  year: number;
  anchorId: string;
}

export interface Chronology {
  /** Markdown before `## CHRONOLOGY` — quotes, essays, tables. */
  preamble: string;
  /** Markdown between `## CHRONOLOGY` and `### 1830` — the early unstructured years. */
  earlyYears: string;
  /** Parsed events from ### 1830 onward. */
  events: ChronoEvent[];
  /** Events grouped by year. */
  yearIndex: Map<number, ChronoEvent[]>;
  /** Event count per year (for density bars). */
  yearCounts: Map<number, number>;
  /** Lightweight records for the search index. */
  searchEntries: SearchEntry[];
  /** Ordered list of years present in the almanac. */
  years: number[];
}

// ---------------------------------------------------------------------------
// Month lookup
// ---------------------------------------------------------------------------

const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

const MONTH_NAMES = Object.keys(MONTHS);

/** Return the month number (1–12) if the text contains a month name. */
function findMonth(text: string): number | undefined {
  const lower = text.toLowerCase();
  for (const name of MONTH_NAMES) {
    if (lower.includes(name)) {
      return MONTHS[name];
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Fuzzy prefix detection
// ---------------------------------------------------------------------------

const FUZZY_PREFIXES = ["end of", "end", "late", "early", "mid-", "mid"];

/**
 * Check whether text starts with a fuzzy time prefix (End, Late, Early, Mid)
 * followed by a month name or year. "Late April" is fuzzy, "Late afternoon" is not.
 */
function hasFuzzyPrefix(text: string): boolean {
  const lower = text.toLowerCase();
  for (const prefix of FUZZY_PREFIXES) {
    if (lower.startsWith(prefix + " ")) {
      const rest = lower.slice(prefix.length).trim();
      // The word after the prefix must be a month name, a year, or another
      // fuzzy qualifier (e.g. "End of August" — "of" then month).
      const firstWord = rest.split(/\s+/)[0];
      if (firstWord === "of") {
        // "End of August" — check the word after "of"
        const secondWord = rest.split(/\s+/)[1];
        return secondWord ? findMonth(secondWord) !== undefined : false;
      }
      return findMonth(firstWord) !== undefined || /^\d{4}$/.test(firstWord);
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Date parsing from bold text
// ---------------------------------------------------------------------------

/**
 * Attempt to parse a bold prefix string into date components.
 * Returns null if the text is not a recognisable date.
 */
function parseBoldDate(
  boldText: string,
  contextYear: number,
): {
  year: number;
  month?: number;
  day?: number;
  precision: ChronoEvent["precision"];
  rawDate: string;
} | null {
  const trimmed = boldText.trim();

  // Reject obvious non-dates: if it has no month name and no 4-digit year, skip.
  const has4DigitYear = /\b\d{4}\b/.test(trimmed);
  const hasMonth = findMonth(trimmed) !== undefined;

  if (!has4DigitYear && !hasMonth) {
    return null;
  }

  // Extract an explicit 4-digit year if present.
  const yearMatch = trimmed.match(/\b(\d{4})\b/);
  const explicitYear = yearMatch ? parseInt(yearMatch[1], 10) : undefined;
  const year = explicitYear ?? contextYear;

  // Fuzzy prefix? (End, Late, Early, Mid)
  const isFuzzy = hasFuzzyPrefix(trimmed);

  // Try to match: day(s) month year — e.g. "1 April 1815", "10-11 February 1818"
  const dayMonthYear = trimmed.match(
    /^(?:[\w-]+\s+)?(\d{1,2})(?:-\d{1,2})?\s+(\w+)(?:\s+\d{4})?/,
  );
  if (!isFuzzy && dayMonthYear) {
    const dayCandidate = parseInt(dayMonthYear[1], 10);
    const monthCandidate = findMonth(dayMonthYear[2]);
    if (monthCandidate && dayCandidate >= 1 && dayCandidate <= 31) {
      return {
        year,
        month: monthCandidate,
        day: dayCandidate,
        precision: "day",
        rawDate: trimmed,
      };
    }
  }

  // Month-year or month-only: "March 1815", "September", "May-June"
  const month = findMonth(trimmed);
  if (month) {
    if (isFuzzy) {
      return { year, month, precision: "fuzzy", rawDate: trimmed };
    }
    // Check for month range like "May-June" — fuzzy
    const monthRange = trimmed.match(
      /^(\w+)\s*[-–]\s*(\w+)$/,
    );
    if (monthRange && findMonth(monthRange[1]) && findMonth(monthRange[2])) {
      return { year, month, precision: "fuzzy", rawDate: trimmed };
    }
    return { year, month, precision: "month", rawDate: trimmed };
  }

  // Year-only: e.g. "1830", "1811-16", "1819 (UK)".
  // Must be just digits, hyphens, spaces, and an optional parenthetical.
  // Rejects sentences that happen to contain a year like "1832 Reform Act."
  if (has4DigitYear && !hasMonth && /^\d{4}(-\d{1,4})?(\s*\([^)]*\))?$/.test(trimmed)) {
    return { year, precision: "year", rawDate: trimmed };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Slug and anchor ID generation
// ---------------------------------------------------------------------------

function pad2(n: number): string {
  return n.toString().padStart(2, "0");
}

function makeSlug(event: Pick<ChronoEvent, "year" | "month" | "day">): string {
  if (event.day && event.month) {
    return `${event.year}-${pad2(event.month)}-${pad2(event.day)}`;
  }
  if (event.month) {
    return `${event.year}-${pad2(event.month)}`;
  }
  return `${event.year}`;
}

function makeAnchorId(slug: string): string {
  return `d-${slug}`;
}

// ---------------------------------------------------------------------------
// Duplicate slug handling
// ---------------------------------------------------------------------------

function deduplicateSlugs(events: ChronoEvent[]): void {
  const seen = new Map<string, number>();
  for (const event of events) {
    const count = seen.get(event.slug) ?? 0;
    if (count > 0) {
      event.slug = `${event.slug}-${count + 1}`;
    }
    seen.set(event.slug.replace(/-\d+$/, ""), count + 1);
  }
}

// ---------------------------------------------------------------------------
// Text preview for search index
// ---------------------------------------------------------------------------

function makePreview(text: string, maxLength = 100): string {
  // Strip markdown formatting, collapse whitespace, truncate.
  const clean = text
    .replace(/\*\*[^*]+\*\*/g, "") // bold
    .replace(/[_*`#>\[\]]/g, "") // other markdown chars
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= maxLength) return clean;
  return clean.slice(0, maxLength).trimEnd() + "…";
}

// ---------------------------------------------------------------------------
// Main parser
// ---------------------------------------------------------------------------

/** Convert a markdown string to HTML using Astro's bundled remark/rehype. */
const mdProcessor = unified()
  .use(remarkParse)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeStringify, { allowDangerousHtml: true });

export function renderMarkdown(md: string): string {
  return mdProcessor.processSync(md).toString();
}

/** Regex to detect a bold prefix at the start of a line. */
const BOLD_PREFIX_RE = /^\*\*(.+?)\*\*/;

/** Regex to detect a year heading. */
const YEAR_HEADING_RE = /^###\s+(\d{4})\b(.*)/;

/** Regex to detect the chronology boundary. */
const CHRONOLOGY_HEADING_RE = /^##\s+CHRONOLOGY\b/i;

export function parseChronology(markdownPath?: string): Chronology {
  const filePath =
    markdownPath ?? resolve(import.meta.dirname ?? ".", "../../bismarck.md");
  const raw = readFileSync(filePath, "utf-8");
  const lines = raw.split("\n");

  // --- Phase 1: Split into three sections ---

  let chronologyStart = -1;
  let almanacStart = -1;

  for (let i = 0; i < lines.length; i++) {
    if (chronologyStart === -1 && CHRONOLOGY_HEADING_RE.test(lines[i])) {
      chronologyStart = i;
    }
    if (chronologyStart !== -1 && almanacStart === -1) {
      const match = lines[i].match(YEAR_HEADING_RE);
      if (match) {
        almanacStart = i;
        break;
      }
    }
  }

  if (chronologyStart === -1) {
    throw new Error("Could not find '## CHRONOLOGY' heading in markdown");
  }
  if (almanacStart === -1) {
    throw new Error("Could not find first ### year heading after CHRONOLOGY");
  }

  const preamble = lines.slice(0, chronologyStart).join("\n").trim();
  const earlyYears = lines.slice(chronologyStart, almanacStart).join("\n").trim();

  // --- Phase 2: Parse the Almanac (### 1830 onward) ---

  const events: ChronoEvent[] = [];
  let currentYear = 0;
  let currentYearHeading = "";
  let currentEvent: Partial<ChronoEvent> | null = null;
  let textLines: string[] = [];

  function flushEvent(): void {
    if (currentEvent && currentEvent.year) {
      const text = textLines.join("\n").trim();
      events.push({
        year: currentEvent.year!,
        month: currentEvent.month,
        day: currentEvent.day,
        precision: currentEvent.precision!,
        rawDate: currentEvent.rawDate!,
        slug: makeSlug(currentEvent as ChronoEvent),
        text,
        yearHeading: currentYearHeading,
      });
    }
    currentEvent = null;
    textLines = [];
  }

  for (let i = almanacStart; i < lines.length; i++) {
    const line = lines[i];

    // Check for year heading.
    const headingMatch = line.match(YEAR_HEADING_RE);
    if (headingMatch) {
      flushEvent();
      currentYear = parseInt(headingMatch[1], 10);
      currentYearHeading = line.replace(/^###\s+/, "").trim();
      continue;
    }

    // Check for bold prefix (potential date entry).
    const boldMatch = line.match(BOLD_PREFIX_RE);
    if (boldMatch) {
      const parsed = parseBoldDate(boldMatch[1], currentYear);
      if (parsed) {
        flushEvent();
        currentEvent = {
          year: parsed.year,
          month: parsed.month,
          day: parsed.day,
          precision: parsed.precision,
          rawDate: parsed.rawDate,
          yearHeading: currentYearHeading,
        };
        // The rest of the line after the bold prefix is the start of the text.
        const afterBold = line.replace(BOLD_PREFIX_RE, "").trim();
        if (afterBold) {
          textLines.push(afterBold);
        }
        continue;
      }
      // Bold text that didn't parse as a date — treat as content.
    }

    // Regular line — attach to current event or skip.
    if (currentEvent) {
      textLines.push(line);
    }
    // Lines before the first event in a year are year-level context.
    // We attach them to the year by creating a year-level event if needed.
  }

  // Flush the last event.
  flushEvent();

  // Deduplicate slugs (e.g. multiple entries for "1818").
  deduplicateSlugs(events);

  // --- Phase 3: Build indexes ---

  const yearIndex = new Map<number, ChronoEvent[]>();
  const yearCounts = new Map<number, number>();
  const years: number[] = [];

  for (const event of events) {
    if (!yearIndex.has(event.year)) {
      yearIndex.set(event.year, []);
      years.push(event.year);
    }
    yearIndex.get(event.year)!.push(event);
    yearCounts.set(event.year, (yearCounts.get(event.year) ?? 0) + 1);
  }

  years.sort((a, b) => a - b);

  // --- Phase 4: Build search entries ---

  const searchEntries: SearchEntry[] = events.map((e) => ({
    slug: e.slug,
    rawDate: e.rawDate,
    textPreview: makePreview(e.text),
    year: e.year,
    anchorId: makeAnchorId(e.slug),
  }));

  return {
    preamble,
    earlyYears,
    events,
    yearIndex,
    yearCounts,
    searchEntries,
    years,
  };
}
