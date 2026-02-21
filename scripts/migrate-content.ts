/**
 * Migration script to split bismarck.md into an Astro content collection.
 *
 * Creates individual markdown files in src/content/chronology/ with frontmatter
 * for each section of the chronology.
 *
 * Run with: npx tsx scripts/migrate-content.ts
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const SOURCE = resolve(ROOT, "bismarck.md");
const OUTPUT_DIR = resolve(ROOT, "src/content/chronology");

// Ensure output directory exists
if (!existsSync(OUTPUT_DIR)) {
  mkdirSync(OUTPUT_DIR, { recursive: true });
}

interface Section {
  slug: string;
  title: string;
  type: "preliminary" | "early-years" | "year" | "analysis";
  year?: number;
  order: number;
  content: string;
}

/** Create frontmatter YAML for a section. */
function makeFrontmatter(section: Section): string {
  const lines = ["---"];
  lines.push(`title: "${section.title.replace(/"/g, '\\"')}"`);
  lines.push(`type: ${section.type}`);
  if (section.year !== undefined) {
    lines.push(`year: ${section.year}`);
  }
  lines.push(`order: ${section.order}`);
  lines.push("---");
  return lines.join("\n");
}

/** Write a section to a markdown file. */
function writeSection(section: Section): void {
  const filename = `${section.slug}.md`;
  const filepath = resolve(OUTPUT_DIR, filename);
  const frontmatter = makeFrontmatter(section);
  const content = `${frontmatter}\n\n${section.content.trim()}\n`;
  writeFileSync(filepath, content, "utf-8");
  console.log(`  Created: ${filename}`);
}

/** Main migration logic. */
function migrate(): void {
  console.log("Reading bismarck.md...");
  const raw = readFileSync(SOURCE, "utf-8");
  const lines = raw.split("\n");

  console.log(`  Total lines: ${lines.length}`);

  // Find key section boundaries
  const headingIndices: { line: number; text: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith("## ") || lines[i].startsWith("### ")) {
      headingIndices.push({ line: i, text: lines[i] });
    }
  }

  // Build section map
  const sections: Section[] = [];
  let order = 0;

  // Find key headings
  const prelimNotesIdx = headingIndices.findIndex(h => h.text.includes("Preliminary notes"));
  const historicalForcesIdx = headingIndices.findIndex(h => h.text.includes("historical forces"));
  const pflanzIdx = headingIndices.findIndex(h => h.text.toLowerCase().includes("pflanze"));
  const familyIdx = headingIndices.findIndex(h => h.text.includes("Family and Schooling"));
  const chronologyIdx = headingIndices.findIndex(h => /^##\s+CHRONOLOGY/i.test(h.text));
  const schleswigIdx = headingIndices.findIndex(h => h.text.toLowerCase().includes("schleswig"));

  // Find first year heading (### 1830)
  const firstYearIdx = headingIndices.findIndex(h => /^###\s+\d{4}/.test(h.text));

  console.log("\nSection boundaries found:");
  console.log(`  Preliminary notes: line ${headingIndices[prelimNotesIdx]?.line}`);
  console.log(`  Historical forces: line ${headingIndices[historicalForcesIdx]?.line}`);
  console.log(`  Pflanze notes: line ${headingIndices[pflanzIdx]?.line}`);
  console.log(`  Family & Schooling: line ${headingIndices[familyIdx]?.line}`);
  console.log(`  CHRONOLOGY: line ${headingIndices[chronologyIdx]?.line}`);
  console.log(`  First year (1830): line ${headingIndices[firstYearIdx]?.line}`);
  console.log(`  Schleswig-Holstein: line ${headingIndices[schleswigIdx]?.line}`);

  // 1. Quotes section (everything before Preliminary notes)
  const quotesStart = 0;
  const quotesEnd = headingIndices[prelimNotesIdx].line;
  sections.push({
    slug: "quotes",
    title: "Opening Quotes",
    type: "preliminary",
    order: order++,
    content: lines.slice(quotesStart, quotesEnd).join("\n"),
  });

  // 2. Preliminary notes
  const prelimStart = headingIndices[prelimNotesIdx].line;
  const prelimEnd = headingIndices[historicalForcesIdx].line;
  sections.push({
    slug: "preliminary-notes",
    title: "Preliminary Notes",
    type: "preliminary",
    order: order++,
    content: lines.slice(prelimStart, prelimEnd).join("\n"),
  });

  // 3. Historical forces
  const histStart = headingIndices[historicalForcesIdx].line;
  const histEnd = headingIndices[pflanzIdx].line;
  sections.push({
    slug: "historical-forces",
    title: "Historical Forces",
    type: "preliminary",
    order: order++,
    content: lines.slice(histStart, histEnd).join("\n"),
  });

  // 4. Pflanze notes
  const pflanzStart = headingIndices[pflanzIdx].line;
  const pflanzEnd = headingIndices[familyIdx].line;
  sections.push({
    slug: "pflanze-notes",
    title: "Notes from Pflanze",
    type: "preliminary",
    order: order++,
    content: lines.slice(pflanzStart, pflanzEnd).join("\n"),
  });

  // 5. Family and Schooling
  const familyStart = headingIndices[familyIdx].line;
  const familyEnd = headingIndices[chronologyIdx].line;
  sections.push({
    slug: "family-schooling",
    title: "Family and Schooling",
    type: "preliminary",
    order: order++,
    content: lines.slice(familyStart, familyEnd).join("\n"),
  });

  // 6. Early years (CHRONOLOGY heading to first year heading)
  const earlyStart = headingIndices[chronologyIdx].line;
  const earlyEnd = headingIndices[firstYearIdx].line;
  sections.push({
    slug: "early-years",
    title: "Early Years (1806–1829)",
    type: "early-years",
    order: order++,
    content: lines.slice(earlyStart, earlyEnd).join("\n"),
  });

  // 7. Year sections from 1830 onwards
  // First, get all year headings
  const yearHeadings = headingIndices.filter(h => /^###\s+(\d{4})/.test(h.text));

  // Process years before Schleswig-Holstein
  const schleswigLine = headingIndices[schleswigIdx].line;

  for (let i = 0; i < yearHeadings.length; i++) {
    const current = yearHeadings[i];
    const yearMatch = current.text.match(/^###\s+(\d{4})/);
    if (!yearMatch) continue;

    const year = parseInt(yearMatch[1], 10);
    const startLine = current.line;

    // Determine end line
    let endLine: number;

    if (startLine < schleswigLine) {
      // Before Schleswig-Holstein section
      const nextHeading = headingIndices.find(h => h.line > startLine && h.line <= schleswigLine);
      if (nextHeading && nextHeading.line < schleswigLine) {
        endLine = nextHeading.line;
      } else {
        endLine = schleswigLine;
      }
    } else {
      // After Schleswig-Holstein section (1864-1867)
      const nextYear = yearHeadings[i + 1];
      if (nextYear) {
        endLine = nextYear.line;
      } else {
        endLine = lines.length;
      }
    }

    // Extract year heading text for title (e.g., "1836, age 21")
    const titleText = current.text.replace(/^###\s+/, "").trim();

    sections.push({
      slug: String(year),
      title: titleText,
      type: "year",
      year,
      order: order++,
      content: lines.slice(startLine, endLine).join("\n"),
    });

    // If this is 1863, insert Schleswig-Holstein section next
    if (year === 1863) {
      const schleswigStart = headingIndices[schleswigIdx].line;
      const schleswigEnd = yearHeadings.find(h => h.line > schleswigStart)!.line;
      sections.push({
        slug: "schleswig-holstein",
        title: "What did Bismarck really think about Schleswig-Holstein?",
        type: "analysis",
        order: order++,
        content: lines.slice(schleswigStart, schleswigEnd).join("\n"),
      });
    }
  }

  // Sort sections by order
  sections.sort((a, b) => a.order - b.order);

  // Write all sections
  console.log("\nWriting content files...");
  for (const section of sections) {
    writeSection(section);
  }

  console.log(`\nMigration complete! Created ${sections.length} files.`);

  // Print summary
  console.log("\nPage sequence:");
  for (const section of sections) {
    const yearInfo = section.year ? ` (${section.year})` : "";
    console.log(`  ${section.order}. ${section.title}${yearInfo} → ${section.slug}.md`);
  }
}

migrate();
