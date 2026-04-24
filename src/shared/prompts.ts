// src/shared/prompts.ts
// Prompt templates for the AI layer.
// Keep these in shared/ so the proxy server can import them too.

import type { Post } from "./types";

/**
 * Batch prompt: send up to 20 posts, get back JSON array of scores.
 * Optimised for a single LLM call with structured output.
 */
export function buildBatchScoringPrompt(posts: Post[]): string {
  const items = posts
    .map(
      (p, i) => `[${i}] AUTHOR: ${p.authorName} — ${p.authorHeadline}
TEXT: ${p.text}
REACTIONS: ${p.reactionsCount} | COMMENTS: ${p.commentsCount}`
    )
    .join("\n\n---\n\n");

  return `You are an expert LinkedIn feed curator. Read each post carefully in its entirety — the full text and engagement metrics — before classifying it. Analyse these ${posts.length} posts and return a JSON array.

For each post, return:
- "idx": the post index (integer, 0-based)
- "summary": one insight sentence, max 100 chars, no filler phrases
- "qualityScore": 0.0–10.0 (10 = exceptional insight/unique perspective, 0 = spam/self-promo)
- "signal": one of "hiring" | "startup" | "builders" | "knowledge" | "personal" | "news" | "engagement_bait" | "none"

Signal definitions (classify by the BEST fitting category):
- "hiring": Job posting, recruiting intent, "we're hiring", role descriptions
- "startup": Funding announcement, product launch, founding story, company milestone
- "builders": Author showcasing something they built — a tool, app, side project, open source work
- "knowledge": Educational content, industry analysis, tutorials, frameworks, expert insights
- "personal": Career journeys, lessons learned, personal growth stories, life reflections
- "news": Industry news, market updates, trend analysis, citing reports or studies
- "engagement_bait": Generic motivational fluff, "agree?", "repost if", reshared viral content with no original thought. USE THIS ONLY AS A LAST RESORT — if a post has any genuine substance, classify it by its topic instead.
- "none": Doesn't clearly fit any category above

Quality scoring rubric:
- 9–10: Original research, contrarian take with evidence, or rare expert insight
- 7–8: Practical advice, well-argued opinion, or meaningful experience share
- 5–6: Competent but common perspective
- 3–4: Vague motivational content or lightly disguised self-promotion
- 0–2: Pure spam, engagement bait, or repost without commentary

Return ONLY a valid JSON array, no markdown, no explanation.

POSTS:
${items}`;
}

/**
 * Single-post deep summary — used for "expand" action in the panel.
 */
export function buildDeepSummaryPrompt(post: Post): string {
  return `Summarise this LinkedIn post in 2–3 sentences for a time-pressed professional.
Focus on: what is claimed, why it matters, and one critical question it raises.

AUTHOR: ${post.authorName} — ${post.authorHeadline}
POST: ${post.text}

Reply with plain text only, no bullets, no markdown.`;
}

/** Scoring weights for the deterministic ranker (no AI needed) */
export const SCORING_WEIGHTS = {
  recency: 0.35,      // Exponential decay over 24h
  engagement: 0.30,   // Normalised log(reactions + comments*2)
  contentLength: 0.15, // Proxy for effort; penalise <50 and >3000 chars
  hasMedia: 0.10,     // Image/video as quality signal
  authorSignal: 0.10, // Keyword hints in headline (researcher, founder, etc.)
} as const;

/**
 * LinkedIn DOM selectors — centralised here so extractor stays clean.
 * LinkedIn uses hashed class names that change on every deploy, so we
 * rely exclusively on data-testid attributes and aria-label patterns.
 */
export const SELECTORS = {
  feedContainer: '[data-testid="mainFeed"]',
  postText: '[data-testid="expandable-text-box"]',
  authorAvatar: '[aria-label^="View "][aria-label*="profile"]',
} as const;

export const AI_BATCH_SIZE = 10; // Smaller batches since we send full post text
export const AI_BATCH_DEBOUNCE_MS = 3000;
export const CACHE_TTL_MS = 30 * 60 * 1000; // 30 min
