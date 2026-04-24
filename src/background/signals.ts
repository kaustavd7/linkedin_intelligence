// src/background/signals.ts
// Fast, zero-cost signal detection via keyword patterns.
// Covers all categories with varying confidence levels.
// AI classifier runs later and overrides these when available.

import type { Post, PostWithSignal, SignalType } from "../shared/types";

// ---- Regex patterns ----
// Each pattern is tested against post TEXT only (not headline) unless noted.
// This prevents headline keywords from contaminating classification.

const HIRING_PATTERNS = [
  /we'?re hiring/i,
  /we are hiring/i,
  /hiring alert/i,
  /\bhiring\b.*\b(engineer|developer|designer|manager|analyst|lead|intern|generalist|architect|consultant)\b/i,
  /looking for a?n?\s+[\w\s]+(engineer|developer|designer|manager|analyst|lead)/i,
  /join (?:our|my) team/i,
  /open (?:role|position)s?\b/i,
  /job opening/i,
  /apply (?:now|here|below|today)/i,
  /\bpositions? available\b/i,
  /\b(?:remote|onsite|hybrid)\s+(?:role|position|job|opportunity)\b/i,
  /\b(?:dm|message) me (?:if|for|your)\b/i,
  /\b(?:role|position) at\b/i,
  /\btalent acquisition\b/i,
  /\bjob (?:alert|post|listing)\b/i,
];

const STARTUP_PATTERNS = [
  /(?:raised|secured|closed)\s+(?:a\s+)?[\$€£₹][\d.,]+\s*(?:k|m|mn|million|billion|cr|crore|lakh)\b/i,
  /pre-?seed|seed round|series [a-e]/i,
  /we(?:'re| are) launching/i,
  /today we(?:'re| are) releasing/i,
  /\bfunding (?:round|announcement)\b/i,
  /\bstealth(?: mode)?\b/i,
  /\bfounded\s+\w+\s+(?:in\s+)?20\d\d/i,
  /\byc\s*(?:w|s)\d{2}\b/i,
  /\b(?:angel|venture|vc)\s+(?:fund|invest|capital|backed)\b/i,
  /\bbootstrapped\b/i,
];

const BUILDERS_PATTERNS = [
  /\bi (?:built|made|created|shipped|launched|developed|designed)\b/i,
  /\bwe(?:'ve| have) (?:built|shipped|launched)\b/i,
  /\bjust shipped\b/i,
  /\bside project\b/i,
  /\bopen.?source\b/i,
  /\bweekend project\b/i,
  /\bcheck (?:out|it out)\b.*\b(?:built|made|tool|app|project)\b/i,
  /github\.com\/[\w-]+\/[\w-]+/i,
  /producthunt\.com/i,
  /\bv[12]\.\d+\b.*\b(?:release|launch|live)\b/i,
  /\bhere'?s what I built\b/i,
  /\bmy (?:new )?(?:tool|app|project|extension|plugin|library)\b/i,
  /\bpet project\b/i,
  /\btool I (?:made|built|created)\b/i,
];

const NEWS_PATTERNS = [
  /\bbreaking\b/i,
  /\bjust announced\b/i,
  /\baccording to\b.*\b(?:report|study|survey|data|research)\b/i,
  /\bnew (?:study|report|research|survey|regulation|policy|law)\b/i,
  /\bmarket (?:update|trend|analysis|crash|rally)\b/i,
  /\bindustry report\b/i,
  /\bsurvey (?:shows|finds|reveals|says)\b/i,
  /\bresearch from\b/i,
  /\b(?:gartner|mckinsey|deloitte|forrester|bloomberg|reuters|rbi|sebi)\b/i,
  /\b(?:government|govt|ministry)\s+(?:announced|approved|released|launched)\b/i,
  /\bbudget 20\d\d\b/i,
  /\bregulat(?:ion|ory)\s+(?:change|update|framework)\b/i,
  /\bipo\b.*\b(?:filed|launched|listed|opens)\b/i,
  /\b(?:acquired|acquisition|merger)\b.*\b(?:billion|million|cr|crore)\b/i,
];

const KNOWLEDGE_PATTERNS = [
  /\bhere(?:'s| is) (?:what|how|why)\b/i,
  /\b\d+\s+(?:things|tips|ways|lessons|steps|mistakes|rules|principles|habits|hacks|strategies)\b/i,
  /\bhow to\b/i,
  /\bthread\b.*\b(?:on|about)\b/i,
  /\ba thread\b/i,
  /\bguide to\b/i,
  /\bframework for\b/i,
  /\blessons? (?:from|I|we|in)\b/i,
  /\btutorial\b/i,
  /\bcheat ?sheet\b/i,
  /\bpro tip\b/i,
  /\btakeaway[s]?\b/i,
  /\bhere(?:'s| is) (?:a |my )?(?:breakdown|summary|analysis|overview)\b/i,
  /\bwhat (?:I|we) learned\b/i,
  /\bthe (?:science|psychology|economics|math) (?:of|behind)\b/i,
  /\bmistake[s]? (?:I|we|most|every)\b/i,
  /\bmental model\b/i,
  /\bfirst principles\b/i,
  /\bdeep dive\b/i,
  /\bunpopular opinion\b/i,
  /\bcontrarian take\b/i,
  /\bhot take\b/i,
  /\b(?:beginner|advanced|complete)\s+guide\b/i,
];

const PERSONAL_PATTERNS = [
  /\byears? ago\b.*\b(?:I|my|we)\b/i,
  /\bmy (?:journey|story|experience|path|career)\b/i,
  /\bwhen I (?:started|was|first|quit|left|joined)\b/i,
  /\bI (?:quit|left|resigned|was fired|got laid off|was let go)\b/i,
  /\bI (?:remember|recall) when\b/i,
  /\b(?:life|career) (?:lesson|changing|update)\b/i,
  /\bgrateful\b.*\b(?:for|to)\b/i,
  /\bthankful\b/i,
  /\bpersonal (?:update|news|milestone)\b/i,
  /\bturning point\b/i,
  /\bI'?m? (?:excited|thrilled|proud|humbled)\b.*\b(?:to share|to announce|that)\b/i,
  /\bfrom .{3,20} to .{3,20}\b/i,  // "from X to Y" journey pattern
  /\bwork.?life balance\b/i,
  /\bburnout\b/i,
  /\bmental health\b/i,
  /\b(?:imposter|impostor) syndrome\b/i,
];

const ENGAGEMENT_BAIT_PATTERNS = [
  /\bagree\s*\?\s*$/im,             // ends with "agree?"
  /\brepost if\b/i,
  /\bshare if you\b/i,
  /\blike if you\b/i,
  /\bcomment .{0,15} below\b/i,
  /\bfollow me for\b/i,
  /\btag someone\b/i,
  /\btype "yes"\b/i,
  /\bdrop a\s*[🙋✋💪🔥👇]\b/i,
  /\bwho else\b.*\?\s*$/im,
  /\bthoughts\s*\?\s*$/im,          // post ending with just "thoughts?"
  /\bam I (?:the only one|right|wrong)\b/i,
];

export function detectSignals(posts: Post[]): PostWithSignal[] {
  return posts.map((post) => ({
    ...post,
    detectedSignal: classifyPost(post),
  }));
}

function classifyPost(post: Post): SignalType {
  const text = post.text;

  // Priority: hiring → startup → builders → news → knowledge → personal → engagement_bait → none
  // Test against POST TEXT only — headline is NOT included to prevent contamination
  // (e.g., a recruiter's headline saying "hiring" shouldn't tag all their posts)
  if (HIRING_PATTERNS.some((p) => p.test(text))) return "hiring";
  if (STARTUP_PATTERNS.some((p) => p.test(text))) return "startup";
  if (BUILDERS_PATTERNS.some((p) => p.test(text))) return "builders";
  if (NEWS_PATTERNS.some((p) => p.test(text))) return "news";
  if (KNOWLEDGE_PATTERNS.some((p) => p.test(text))) return "knowledge";
  if (PERSONAL_PATTERNS.some((p) => p.test(text))) return "personal";

  // Engagement bait — lowest priority, only if nothing else fits
  if (ENGAGEMENT_BAIT_PATTERNS.some((p) => p.test(text))) return "engagement_bait";

  return "none";
}
