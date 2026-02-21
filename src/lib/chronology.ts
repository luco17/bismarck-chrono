/**
 * Parser for year page content — extracts structured chronological events
 * from markdown text.
 *
 * Used by [slug].astro to render individual date entries with anchors
 * for year pages from the content collection.
 */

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
 * followed by a month name or year.
 */
function hasFuzzyPrefix(text: string): boolean {
  const lower = text.toLowerCase();
  for (const prefix of FUZZY_PREFIXES) {
    if (lower.startsWith(prefix + " ")) {
      const rest = lower.slice(prefix.length).trim();
      const firstWord = rest.split(/\s+/)[0];
      if (firstWord === "of") {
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

  const has4DigitYear = /\b\d{4}\b/.test(trimmed);
  const hasMonth = findMonth(trimmed) !== undefined;

  if (!has4DigitYear && !hasMonth) {
    return null;
  }

  const yearMatch = trimmed.match(/\b(\d{4})\b/);
  const explicitYear = yearMatch ? parseInt(yearMatch[1], 10) : undefined;
  const year = explicitYear ?? contextYear;

  const isFuzzy = hasFuzzyPrefix(trimmed);

  // Try to match: day(s) month year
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

  // Month-year or month-only
  const month = findMonth(trimmed);
  if (month) {
    if (isFuzzy) {
      return { year, month, precision: "fuzzy", rawDate: trimmed };
    }
    const monthRange = trimmed.match(/^(\w+)\s*[-–]\s*(\w+)$/);
    if (monthRange && findMonth(monthRange[1]) && findMonth(monthRange[2])) {
      return { year, month, precision: "fuzzy", rawDate: trimmed };
    }
    return { year, month, precision: "month", rawDate: trimmed };
  }

  // Year-only
  if (has4DigitYear && !hasMonth && /^\d{4}(-\d{1,4})?(\s*\([^)]*\))?$/.test(trimmed)) {
    return { year, precision: "year", rawDate: trimmed };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Slug generation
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

// ---------------------------------------------------------------------------
// Duplicate slug handling
// ---------------------------------------------------------------------------

function deduplicateSlugs(events: ChronoEvent[]): void {
  const seen = new Map<string, number>();

  for (const event of events) {
    const baseSlug = event.slug;
    const count = seen.get(baseSlug) ?? 0;
    const nextCount = count + 1;
    seen.set(baseSlug, nextCount);

    if (count > 0) {
      event.slug = `${baseSlug}-entry-${nextCount}`;
    }
  }
}

// ---------------------------------------------------------------------------
// Markdown rendering
// ---------------------------------------------------------------------------

const mdProcessor = unified()
  .use(remarkParse)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeStringify, { allowDangerousHtml: true });

/** Convert a markdown string to HTML. */
export function renderMarkdown(md: string): string {
  return mdProcessor.processSync(md).toString();
}

// ---------------------------------------------------------------------------
// Year entry parser
// ---------------------------------------------------------------------------

const BOLD_PREFIX_RE = /^\*\*(.+?)\*\*/;
const YEAR_HEADING_RE = /^###\s+(\d{4})\b(.*)/;

/**
 * Parse date entries from a year page's markdown content.
 * Used by [slug].astro to render individual entries with anchors.
 */
export function parseYearEntries(markdown: string, contextYear: number): ChronoEvent[] {
  const lines = markdown.split("\n");
  const events: ChronoEvent[] = [];

  let currentYearHeading = String(contextYear);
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

  for (const line of lines) {
    // Check for year heading
    const headingMatch = line.match(YEAR_HEADING_RE);
    if (headingMatch) {
      currentYearHeading = line.replace(/^###\s+/, "").trim();
      continue;
    }

    // Check for bold prefix (potential date entry)
    const boldMatch = line.match(BOLD_PREFIX_RE);
    if (boldMatch) {
      const parsed = parseBoldDate(boldMatch[1], contextYear);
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
        const afterBold = line.replace(BOLD_PREFIX_RE, "").trim();
        if (afterBold) {
          textLines.push(afterBold);
        }
        continue;
      }
    }

    // Regular line — attach to current event
    if (currentEvent) {
      textLines.push(line);
    }
  }

  flushEvent();
  deduplicateSlugs(events);

  return events;
}
