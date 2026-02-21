/**
 * Content collection configuration for the Bismarck chronology.
 * Defines the schema for all markdown pages in the chronology collection.
 */

import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const chronologyCollection = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/chronology" }),
  schema: z.object({
    title: z.string(),
    type: z.enum(["preliminary", "early-years", "year", "analysis"]),
    year: z.number().optional(),
    order: z.number(),
  }),
});

export const collections = {
  chronology: chronologyCollection,
};
