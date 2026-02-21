/**
 * Build-time generated search index for cross-page search.
 * Returns a JSON file containing all searchable entries.
 */

import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import type { SearchEntry, SearchIndex } from "@/lib/search-index";
import { parseYearEntries } from "@/lib/chronology";

const MONTH_NAMES = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

/** Normalise text for search matching. */
function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Create search text from various fields. */
function makeSearchText(parts: string[]): string {
  return parts.map(normalise).filter(Boolean).join(" ");
}

export const GET: APIRoute = async () => {
  const collection = await getCollection("chronology");
  const entries: SearchEntry[] = [];

  // Sort by order
  const sorted = [...collection].sort((a, b) => a.data.order - b.data.order);

  for (const page of sorted) {
    const { id, data, body } = page;

    // Add page-level entry
    entries.push({
      slug: id,
      title: data.title,
      type: data.type,
      year: data.year,
      order: data.order,
      label: data.title,
      searchText: makeSearchText([
        data.title,
        data.year ? String(data.year) : "",
        id,
      ]),
      sortValue: data.order * 10000,
      kind: "page",
    });

    // For year pages, add individual date entries
    if (data.type === "year" && data.year && body) {
      const yearEntries = parseYearEntries(body, data.year);

      for (let i = 0; i < yearEntries.length; i++) {
        const event = yearEntries[i];
        const anchor = `d-${event.slug}`;

        // Create a readable label for the entry
        let label = event.rawDate;
        if (!label.includes(String(data.year))) {
          label = `${event.rawDate}, ${data.year}`;
        }

        // Build search text including month names and date formats
        const searchParts = [
          event.rawDate,
          String(event.year),
          event.slug,
          anchor,
        ];

        // Add month name if present
        if (event.month) {
          searchParts.push(MONTH_NAMES[event.month - 1]);
        }

        entries.push({
          slug: id,
          title: data.title,
          type: data.type,
          year: data.year,
          order: data.order,
          anchor,
          label,
          searchText: makeSearchText(searchParts),
          sortValue: data.order * 10000 + i + 1,
          kind: "entry",
        });
      }
    }
  }

  const index: SearchIndex = {
    entries,
    generated: new Date().toISOString(),
  };

  return new Response(JSON.stringify(index), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=3600",
    },
  });
};
