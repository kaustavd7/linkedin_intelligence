# LinkedIn Intelligence

A Chrome extension that turns your LinkedIn feed into a ranked, segmented signal layer. Posts are extracted from the DOM, scored with a two-stage pipeline (instant regex + async AI), and surfaced in a side panel grouped by category.

Built as a personal tool to cut through the noise on LinkedIn — most posts are low-signal, and the good ones get buried under engagement bait.

## What it does

- **Auto-collects posts** from your LinkedIn feed (auto-scroll engine with human-like cadence)
- **Segments posts** into 8 categories: Hiring, Startups, Builders, Insights, Stories, News, Bait, Gems
- **Two-stage classifier**: regex patterns for instant categorization, OpenAI (`gpt-4o-mini`) for nuance
- **Ranks by quality**: engagement + text length + AI score, with a "Gem" flag for high-quality posts that got ignored
- **Deep links back**: each post has a direct link to the original LinkedIn permalink, extracted via the three-dot menu

## Tech stack

- **Chrome Extension MV3** — service worker, content scripts, side panel API
- **TypeScript + React 18 + Vite** — `@crxjs/vite-plugin` for HMR and MV3 bundling
- **OpenAI API** — direct call from the service worker (no proxy needed for personal use)
- **Chrome Storage API** — all state persisted locally; nothing leaves your machine except AI calls

## Architecture

```
LinkedIn feed DOM
      ↓
Content script (extractor + auto-scroll + URL enrichment via clipboard)
      ↓
Service worker (signal detection → ranking → AI batch queue → storage)
      ↓
Side panel (React UI — filter bar, post cards, settings)
```

Three entry points:
- [`src/content/`](src/content/) — runs on linkedin.com, extracts posts and handles auto-scroll
- [`src/background/`](src/background/) — service worker, message router, ranking + AI orchestration
- [`src/panel/`](src/panel/) — React side panel UI

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure your OpenAI key
cp src/shared/config.example.ts src/shared/config.ts
# then edit config.ts and paste your key (get one at platform.openai.com/api-keys)

# 3. Build
npm run build

# 4. Load in Chrome
# Open chrome://extensions → enable Developer Mode → "Load unpacked" → select the `dist/` folder
```

## Usage

1. Click the extension icon — the side panel opens
2. Navigate to [linkedin.com/feed](https://www.linkedin.com/feed)
3. Click **Start Collecting** in the side panel — the feed auto-scrolls and posts stream in
4. Use the filter bar to switch between categories (Gems, Hiring, Startups, etc.)
5. Click **View Post** on any card to open the original LinkedIn permalink

## Notable design decisions

- **Regex before AI**: the regex layer handles ~40% of posts at zero cost and latency. AI only runs on what the regex can't classify, and overrides regex when confident.
- **Clipboard-based URL extraction**: LinkedIn doesn't expose post permalinks in the feed DOM. The extension programmatically opens the three-dot menu, clicks "Copy link to post", and reads the sentinel-checked clipboard.
- **Author detection from menu button**: the `"Open control menu for post by {Name}"` aria-label is the only DOM element that reliably names the actual author (avatar aria-labels get contaminated by "X likes this" banners).
- **`isGem` as an orthogonal flag**: quality content with low engagement can belong to any category. Separating this from the primary signal prevents it from competing with category tabs.

## Scripts

- `npm run dev` — Vite watch mode
- `npm run build` — production build into `dist/`
- `npm run type-check` — TypeScript check without emitting

## Status

Working personal tool. Currently self-hosted (OpenAI key lives in `src/shared/config.ts`, gitignored). For a public launch, the AI call would move behind a Cloudflare Worker proxy with per-user rate limiting — the extension already has a `proxy` provider mode for that.
