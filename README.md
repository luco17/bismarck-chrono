# Bismarck: A Chronology

![Bismarck: A Chronology](public/bismarckOG.webp)

A static site presenting Dominic Cummings' chronology and case study of Otto von Bismarck, "Bismarck: A Chronology to 1866 — the unrecognised simplicities of high performance."

The content is organised as year-by-year Markdown entries under `src/content/chronology/`, rendered as a single browsable chronology with a table of contents, in-page navigation, command-palette jump (`⌘K`), and full-text search.

Deployed at https://bismarck-chrono.pages.dev.

## Looking for the actual markdown files?

The chronology content lives in [`src/content/chronology/`](src/content/chronology/) — one Markdown file per year (e.g. `1815.md`, `1816.md`, …). See [Editing content](#editing-content) for the frontmatter shape.

## Stack

- [Astro](https://astro.build) 5
- [Alpine.js](https://alpinejs.dev) for light interactivity
- Markdown content collections (`src/content.config.ts`)

## Project structure

```text
.
├── astro.config.mjs
├── public/              # Static assets (favicon, OG image, search.json)
├── scripts/
│   └── migrate-content.ts
└── src/
    ├── components/      # Entry, TableOfContents, CommandJump, PageNav, ScrollToTop
    ├── content/
    │   └── chronology/  # Year-by-year Markdown entries
    ├── layouts/
    │   └── Base.astro
    ├── lib/             # chronology + search index helpers
    ├── pages/           # index.astro, [slug].astro, search-index.json.ts
    └── styles/
```

## Local development

Requires Node.js 18+ and npm.

```sh
npm install
npm run dev
```

The dev server runs at `http://localhost:4321`.

## Commands

| Command           | Action                                       |
| :---------------- | :------------------------------------------- |
| `npm install`     | Install dependencies                         |
| `npm run dev`     | Start local dev server at `localhost:4321`   |
| `npm run build`   | Build the production site to `./dist/`       |
| `npm run preview` | Preview the production build locally         |
| `npm run astro`   | Run Astro CLI commands (e.g. `astro check`)  |

## Editing content

Each year is a Markdown file in `src/content/chronology/`, with frontmatter for `title`, `type`, `year`, and `order`. Add or edit a file and the dev server will hot-reload the chronology and search index.
