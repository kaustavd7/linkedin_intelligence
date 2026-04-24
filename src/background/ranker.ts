// src/background/ranker.ts
// Deterministic scoring — no AI, runs in <5ms on 50 posts.
// AI scores are merged in separately via aiQueue.ts.

import type { PostWithSignal, RankedPost } from "../shared/types";
import { SCORING_WEIGHTS } from "../shared/prompts";

const HIGH_SIGNAL_HEADLINES = [
  "founder", "ceo", "cto", "researcher", "professor",
  "director", "vp ", "principal", "scientist", "engineer",
  "investor", "partner", "head of",
];

export function rankPosts(posts: PostWithSignal[]): RankedPost[] {
  const now = Date.now();

  // reduce avoids spread call-stack overflow on very large arrays
  const maxEngagement = posts.reduce(
    (max, p) => Math.max(max, p.reactionsCount + p.commentsCount * 2 + p.repostsCount * 3),
    1
  );

  return posts
    .map((p) => {
      const deterministicScore = computeScore(p, now, maxEngagement);
      const engagement = p.reactionsCount + p.commentsCount;
      return {
        ...p,
        signal: p.detectedSignal,
        deterministicScore,
        rankScore: deterministicScore, // AI may boost this later
        isGem: engagement < 20 && p.text.length > 300 && p.detectedSignal !== "engagement_bait",
      };
    })
    .sort((a, b) => b.rankScore - a.rankScore);
}

function computeScore(post: PostWithSignal, now: number, maxEngagement: number): number {
  // postedAt arrives as an ISO string after JSON serialisation across chrome.runtime.sendMessage
  const postedAtMs = new Date(post.postedAt).getTime();
  const ageMins = (now - postedAtMs) / 60_000;

  // Recency: exponential decay with 12 h half-life
  const recencyScore = Math.exp(-ageMins / (12 * 60));

  // Engagement: log-normalised; comments and reposts weighted higher
  const rawEngagement =
    post.reactionsCount + post.commentsCount * 2 + post.repostsCount * 3;
  const engagementScore = Math.log1p(rawEngagement) / Math.log1p(maxEngagement);

  // Content length: reward 200–1500 chars, penalise extremes
  const len = post.text.length;
  const lengthScore =
    len < 50   ? 0.1
    : len < 200  ? 0.5
    : len < 1500 ? 1.0
    : Math.max(0.4, 1 - (len - 1500) / 5000);

  // Media bonus
  const mediaScore = post.imageUrl ? 1.0 : 0.5;

  // Author signal: founder / researcher / etc. get a boost
  const headline = post.authorHeadline.toLowerCase();
  const authorScore = HIGH_SIGNAL_HEADLINES.some((kw) => headline.includes(kw))
    ? 1.0
    : 0.5;

  const composite =
    SCORING_WEIGHTS.recency       * recencyScore +
    SCORING_WEIGHTS.engagement    * engagementScore +
    SCORING_WEIGHTS.contentLength * lengthScore +
    SCORING_WEIGHTS.hasMedia      * mediaScore +
    SCORING_WEIGHTS.authorSignal  * authorScore;

  return Math.round(composite * 100);
}
