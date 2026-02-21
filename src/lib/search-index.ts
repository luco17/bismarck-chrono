/**
 * Search index types and utilities for cross-page search.
 */

export interface SearchEntry {
  /** Page slug (e.g., "1848", "schleswig-holstein") */
  slug: string;
  /** Page title */
  title: string;
  /** Page type */
  type: "preliminary" | "early-years" | "year" | "analysis";
  /** Year number for year pages */
  year?: number;
  /** Page order for sorting */
  order: number;
  /** Anchor ID for entries within year pages (e.g., "d-1864-03-07") */
  anchor?: string;
  /** Display label for the entry */
  label: string;
  /** Normalised search text for matching */
  searchText: string;
  /** Sort value for ordering results */
  sortValue: number;
  /** Kind of entry: page or date-entry within a page */
  kind: "page" | "entry";
}

/** The complete search index structure. */
export interface SearchIndex {
  entries: SearchEntry[];
  generated: string;
}
