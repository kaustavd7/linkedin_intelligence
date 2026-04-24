// src/background/aiQueue.ts
// Collects posts, batches them, calls AI (direct or proxy), merges enrichment back.
// Supports Anthropic, OpenAI, or custom proxy. All failures are soft.

import type { RankedPost, AIEnrichment, AIProvider } from "../shared/types";
import { buildBatchScoringPrompt, AI_BATCH_SIZE, AI_BATCH_DEBOUNCE_MS, CACHE_TTL_MS } from "../shared/prompts";
import { CONFIG } from "../shared/config";
import { storage } from "./storage";

import type { SignalType } from "../shared/types";

interface AIResponseItem {
  idx: number;
  summary: string;
  qualityScore: number;
  signal: SignalType;
}

const API_TIMEOUT_MS = 45_000;

let pendingPosts: RankedPost[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

// Settings cached from last enqueue call
let currentProvider: AIProvider = "openai";
let currentApiKey = "";
let currentProxyUrl = "";

export function enqueueForAI(
  posts: RankedPost[],
  provider: AIProvider,
  apiKey: string,
  proxyUrl: string,
): void {
  currentProvider = provider;
  // Use hardcoded key from config as fallback when user hasn't set one
  currentApiKey = apiKey || (provider === "openai" ? CONFIG.OPENAI_API_KEY : "");
  currentProxyUrl = proxyUrl;

  // Skip if no credentials configured
  if (provider === "proxy" && !proxyUrl) return;
  if (provider !== "proxy" && !currentApiKey) return;

  const threshold = Date.now() - CACHE_TTL_MS;
  const needsEnrichment = posts.filter(
    (p) => !p.ai || p.ai.enrichedAt < threshold
  );
  if (!needsEnrichment.length) return;

  const existingIds = new Set(pendingPosts.map((p) => p.id));
  pendingPosts.push(...needsEnrichment.filter((p) => !existingIds.has(p.id)));

  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(flushBatch, AI_BATCH_DEBOUNCE_MS);
}

async function flushBatch(): Promise<void> {
  if (!pendingPosts.length) return;

  const batch = pendingPosts.splice(0, AI_BATCH_SIZE);

  try {
    const prompt = buildBatchScoringPrompt(batch);
    const raw = await callAI(prompt, currentProvider, currentApiKey, currentProxyUrl);
    const enrichments = parseAIResponse(raw);
    await mergeEnrichments(batch, enrichments);

    if (pendingPosts.length > 0) {
      // 25s gap between batches — stays within OpenAI free tier (3 RPM)
      flushTimer = setTimeout(flushBatch, 25_000);
    }
  } catch (err) {
    console.error("[LI-Intel] AI batch failed:", err);
    pendingPosts.unshift(...batch);
  }
}

// ---- API callers ----

async function callAI(
  prompt: string,
  provider: AIProvider,
  apiKey: string,
  proxyUrl: string,
): Promise<string> {
  switch (provider) {
    case "anthropic":
      return callAnthropic(prompt, apiKey);
    case "openai":
      return callOpenAI(prompt, apiKey);
    case "proxy":
      return callProxy(prompt, proxyUrl);
  }
}

async function callAnthropic(prompt: string, apiKey: string): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 4096,
        temperature: 0.2,
        messages: [
          {
            role: "user",
            content: prompt + "\n\nRespond with ONLY a valid JSON array. No markdown fences, no explanation.",
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Anthropic API error ${response.status}: ${text.slice(0, 300)}`);
    }

    const data = await response.json() as {
      content: Array<{ type: string; text: string }>;
    };

    const textBlock = data.content?.find((b) => b.type === "text");
    if (!textBlock?.text) throw new Error("Anthropic returned empty response");
    return textBlock.text;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function callOpenAI(prompt: string, apiKey: string): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: "You are a precise analyst. Always respond with valid JSON only.",
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`OpenAI error ${response.status}: ${text.slice(0, 300)}`);
    }

    const data = await response.json() as {
      choices: Array<{ message: { content: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("OpenAI returned empty response");
    return content;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function callProxy(prompt: string, proxyUrl: string): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const response = await fetch(proxyUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Proxy returned ${response.status}`);
    }

    const data = await response.json() as { results?: unknown };

    // Proxy returns { results: [...] }, stringify for parseAIResponse
    if (data.results && Array.isArray(data.results)) {
      return JSON.stringify(data.results);
    }
    throw new Error("Unexpected proxy response shape");
  } finally {
    clearTimeout(timeoutId);
  }
}

// ---- Response parsing ----

const VALID_SIGNALS = new Set<string>([
  "hiring", "startup", "builders", "knowledge",
  "personal", "news", "engagement_bait", "none",
]);

function parseAIResponse(raw: string): AIResponseItem[] {
  // Strip markdown fences if model wraps in ```json ... ```
  const cleaned = raw.replace(/^```(?:json)?\s*/m, "").replace(/\s*```\s*$/m, "").trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error(`AI response is not valid JSON: ${cleaned.slice(0, 200)}`);
  }

  const arr: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as Record<string, unknown>)?.results)
      ? (parsed as Record<string, unknown>).results as unknown[]
      : [];

  if (!arr.length) {
    throw new Error(`AI response contains no results: ${cleaned.slice(0, 200)}`);
  }

  return arr
    .filter((item): item is Record<string, unknown> =>
      typeof item === "object" && item !== null &&
      typeof (item as Record<string, unknown>).idx === "number" &&
      VALID_SIGNALS.has((item as Record<string, unknown>).signal as string)
    )
    .map((item) => ({
      idx: item.idx as number,
      summary: String(item.summary ?? "").slice(0, 120).trim(),
      qualityScore: clamp(Number(item.qualityScore ?? 0), 0, 10),
      signal: item.signal as SignalType,
    }));
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

// ---- Merge enrichments ----

async function mergeEnrichments(
  batch: RankedPost[],
  enrichments: AIResponseItem[]
): Promise<void> {
  const enrichmentMap = new Map(enrichments.map((e) => [e.idx, e]));
  const now = Date.now();

  const enriched = batch.map((post, idx) => {
    const e = enrichmentMap.get(idx);
    if (!e) return post;

    const ai: AIEnrichment = {
      summary: e.summary,
      qualityScore: e.qualityScore,
      signal: e.signal,
      enrichedAt: now,
    };

    const aiBoost = (e.qualityScore / 10) * 20;
    const engagement = post.reactionsCount + post.commentsCount;

    return {
      ...post,
      ai,
      signal: e.signal,
      rankScore: Math.min(100, post.deterministicScore + aiBoost),
      isGem: engagement < 20 && post.text.length > 300 && e.signal !== "engagement_bait",
    };
  });

  const stored = (await storage.get("rankedPosts")) ?? [];
  const enrichedIds = new Set(enriched.map((p) => p.id));
  const merged = [
    ...enriched,
    ...stored.filter((p) => !enrichedIds.has(p.id)),
  ].sort((a, b) => b.rankScore - a.rankScore);

  await storage.set("rankedPosts", merged);

  chrome.runtime.sendMessage({
    type: "AI_ENRICHMENT_DONE",
    payload: { posts: merged, lastUpdated: now },
  }).catch(() => {});
}
