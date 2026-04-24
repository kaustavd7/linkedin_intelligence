// src/content/observer.ts
// Watch the feed for new posts and forward them to the background worker.

import { extractVisiblePosts, enrichPostUrls, isPostPermalink } from "./extractor";
import type { ExtensionMessage, PostsExtractedPayload } from "../shared/types";

const EXTRACT_DEBOUNCE_MS = 2_000;
const SCROLL_DEBOUNCE_MS = 1_000;

// Track IDs of posts already forwarded in this page session.
const sentIds = new Set<string>();
// Track IDs of posts whose URLs have already been enriched.
const enrichedIds = new Set<string>();

let extractTimer: ReturnType<typeof setTimeout> | null = null;
let scrollTimer: ReturnType<typeof setTimeout> | null = null;
let enriching = false;

function scheduleExtraction(): void {
  if (extractTimer) clearTimeout(extractTimer);
  extractTimer = setTimeout(runExtraction, EXTRACT_DEBOUNCE_MS);
}

function runExtraction(): void {
  const { posts, postElements } = extractVisiblePosts();
  if (posts.length === 0) return;

  // Only send if at least one post is new to this session
  const hasNew = posts.some((p) => !sentIds.has(p.id));
  if (!hasNew) return;

  posts.forEach((p) => sentIds.add(p.id));

  // Send posts immediately (without URLs) for fast ranking
  sendPosts(posts);

  // Enrich URLs in the background for posts we haven't enriched yet
  const unenriched = posts.filter((p) => !enrichedIds.has(p.id));
  if (unenriched.length > 0 && !enriching) {
    enriching = true;
    enrichPostUrls(unenriched, postElements)
      .then((enrichedPosts) => {
        enrichedPosts.forEach((p) => enrichedIds.add(p.id));
        // Send updated posts with URLs
        const hasUrls = enrichedPosts.some((p) => isPostPermalink(p.url));
        if (hasUrls) sendPosts(enrichedPosts);
      })
      .catch(() => {
        console.debug("[LI-Intel] URL enrichment failed");
      })
      .finally(() => {
        enriching = false;
      });
  }
}

function sendPosts(posts: import("../shared/types").Post[]): void {
  const payload: PostsExtractedPayload = {
    posts,
    tabId: -1, // Background fills this in via sender.tab.id
  };

  const message: ExtensionMessage<PostsExtractedPayload> = {
    type: "POSTS_EXTRACTED",
    payload,
  };

  chrome.runtime.sendMessage(message, () => {
    if (chrome.runtime.lastError) {
      console.debug("[LI-Intel] Background not ready:", chrome.runtime.lastError.message);
    }
  });
}

export function startObserver(): void {
  console.debug("[LI-Intel] Content script initialised");

  // 1. Initial extraction on page load
  scheduleExtraction();

  // 2. Infinite scroll — watch for new post text boxes added to the feed
  const mutationObserver = new MutationObserver((mutations) => {
    const hasFeedNodes = mutations.some((m) =>
      Array.from(m.addedNodes).some(
        (n) => n instanceof HTMLElement &&
          (n.getAttribute("data-testid") === "expandable-text-box" ||
            n.querySelector('[data-testid="expandable-text-box"]') !== null)
      )
    );
    if (hasFeedNodes) scheduleExtraction();
  });

  mutationObserver.observe(document.body, { childList: true, subtree: true });

  // 3. Scroll — user may reveal more posts without a DOM addition firing first
  window.addEventListener("scroll", () => {
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(scheduleExtraction, SCROLL_DEBOUNCE_MS);
  }, { passive: true });

  // 4. LinkedIn SPA navigation — back/forward reloads the feed in-place.
  window.addEventListener("popstate", () => {
    sentIds.clear();
    enrichedIds.clear();
    scheduleExtraction();
  });
}
