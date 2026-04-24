// src/shared/types.ts
// Central type definitions — imported by content, background, and panel

export interface Post {
  id: string;            // Deterministic hash of author+timestamp
  url: string;           // Direct link to the post
  authorName: string;
  authorHeadline: string;
  text: string;          // Full visible post text (truncated at 2000 chars)
  imageUrl?: string;
  reactionsCount: number;
  commentsCount: number;
  repostsCount: number;
  postedAt: Date;        // Parsed from relative timestamp ("2h ago")
  extractedAt: number;   // unix ms — when we saw this post
}

export type SignalType =
  | "hiring"
  | "startup"
  | "builders"
  | "knowledge"
  | "personal"
  | "news"
  | "engagement_bait"
  | "none";

export interface AIEnrichment {
  summary: string;       // 1-line insight, max 120 chars
  qualityScore: number;  // 0–10 float
  signal: SignalType;
  enrichedAt: number;    // unix ms
}

/** Post with pattern-detected signal — intermediate type used inside the background worker */
export interface PostWithSignal extends Post {
  detectedSignal: SignalType;
}

export interface RankedPost extends Post {
  rankScore: number;          // Final composite score 0–100
  deterministicScore: number; // Score before AI (fast path)
  signal: SignalType;         // Pre-AI: pattern detection. Post-AI: AI classifier.
  isGem: boolean;             // Low engagement + quality content (any category)
  ai?: AIEnrichment;          // Populated after AI round-trip
}

// ---- Message protocol ----

export type MessageType =
  | "POSTS_EXTRACTED"     // content → background
  | "RANKED_POSTS_READY"  // background → panel
  | "REQUEST_REFRESH"     // panel → background
  | "AI_ENRICHMENT_DONE"  // background → panel
  | "SCROLL_TO_POST"      // panel → content (via background)
  | "AUTO_SCROLL_START"   // panel → content (via background)
  | "AUTO_SCROLL_STOP"    // panel → content (via background)
  | "AUTO_SCROLL_PROGRESS" // content → panel (via background)
  | "AUTO_SCROLL_DONE";   // content → panel (via background)

export interface ExtensionMessage<T = unknown> {
  type: MessageType;
  payload: T;
}

export interface PostsExtractedPayload {
  posts: Post[];
  tabId: number;
}

export interface RankedPostsPayload {
  posts: RankedPost[];
  lastUpdated: number;
}

export interface AutoScrollConfig {
  maxPosts: number;          // Default 100
  scrollSpeedMs: number;     // Base delay between scrolls (800–2000ms)
  pauseProbability: number;  // Chance of a random longer pause (0.15)
}

export interface AutoScrollProgress {
  state: "collecting" | "paused" | "done" | "stopped";
  postsFound: number;
  scrollCount: number;
}

// ---- Storage schema ----

export interface StorageSchema {
  rankedPosts: RankedPost[];
  lastFetchAt: number;
  settings: UserSettings;
}

export type AIProvider = "anthropic" | "openai" | "proxy";

export interface UserSettings {
  aiEnabled: boolean;
  aiProvider: AIProvider;     // "anthropic" (direct), "openai" (direct), or "proxy" (custom URL)
  apiKey: string;             // Anthropic or OpenAI API key (stored locally, never sent to proxy)
  apiProxyUrl: string;        // Only used when aiProvider === "proxy"
  minQualityScore: number;    // Filter threshold 0–10
  maxAgeDays: number;         // Default 1
  autoScrollMaxPosts: number; // Default 100
  visibleCategories: SignalType[]; // Which categories to show in filter bar
}

export const DEFAULT_SETTINGS: UserSettings = {
  aiEnabled: true,
  aiProvider: "openai",
  apiKey: "",
  apiProxyUrl: "",
  minQualityScore: 0,
  maxAgeDays: 1,
  autoScrollMaxPosts: 100,
  visibleCategories: [
    "hiring", "startup", "builders", "knowledge",
    "personal", "news", "engagement_bait", "none",
  ],
};
