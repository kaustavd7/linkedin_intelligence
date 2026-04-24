// src/ai/scorer.ts
// Parses and validates the raw JSON string returned by the AI model.
// Lives in src/ai/ so it can be imported by the Cloudflare Worker (handler.ts).

import type { SignalType } from "../shared/types";

export interface AIResponseItem {
  idx: number;
  summary: string;
  qualityScore: number; // 0–10 float
  signal: SignalType;
}

const VALID_SIGNALS = new Set<string>([
  "hiring", "startup", "builders", "knowledge",
  "personal", "news", "engagement_bait", "none",
]);

/**
 * Parse the raw content string from the AI model into validated response items.
 *
 * The prompt asks for a top-level "results" array inside a JSON object
 * (required by OpenAI's json_object response format), but we also accept a
 * bare array in case the model omits the wrapper.
 *
 * Invalid / malformed items are dropped rather than throwing, so a partial
 * AI failure never blocks the display of posts that were scored correctly.
 */
export function parseAIResponse(raw: string): AIResponseItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`AI response is not valid JSON: ${raw.slice(0, 200)}`);
  }

  const arr: unknown = Array.isArray(parsed)
    ? parsed
    : (parsed as Record<string, unknown>)?.results;

  if (!Array.isArray(arr)) {
    throw new Error(`AI response contains no results array: ${raw.slice(0, 200)}`);
  }

  return arr.filter(isRawItem).map((item) => ({
    idx: item.idx,
    summary: String(item.summary ?? "").slice(0, 120).trim(),
    qualityScore: clamp(Number(item.qualityScore ?? 0), 0, 10),
    signal: item.signal as AIResponseItem["signal"],
  }));
}

// ---- helpers ----

type RawItem = { idx: number; summary: unknown; qualityScore: unknown; signal: string };

function isRawItem(item: unknown): item is RawItem {
  if (typeof item !== "object" || item === null) return false;
  const o = item as Record<string, unknown>;
  return typeof o.idx === "number" && VALID_SIGNALS.has(o.signal as string);
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}
