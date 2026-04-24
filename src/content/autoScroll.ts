// src/content/autoScroll.ts
// Auto-scrolls the LinkedIn feed and clicks "Load More" to collect posts.
// Human-like timing with randomized delays and pauses.

import type { AutoScrollConfig, AutoScrollProgress, ExtensionMessage } from "../shared/types";

let running = false;
let shouldStop = false;
let config: AutoScrollConfig = {
  maxPosts: 100,
  scrollSpeedMs: 1200,
  pauseProbability: 0.15,
};

export function startAutoScroll(userConfig?: Partial<AutoScrollConfig>): void {
  if (running) return;

  config = { ...config, ...userConfig };
  running = true;
  shouldStop = false;

  console.debug("[LI-Intel] Auto-scroll started", config);
  scrollLoop(0, 0);
}

export function stopAutoScroll(): void {
  if (!running) return;
  shouldStop = true;
  console.debug("[LI-Intel] Auto-scroll stop requested");
}

export function isAutoScrolling(): boolean {
  return running;
}

function scrollLoop(scrollCount: number, staleCount: number): void {
  if (shouldStop || !running) {
    finish("stopped");
    return;
  }

  // Count posts by raw text boxes (faster than waiting for stamped IDs)
  const postsFound = document.querySelectorAll('[data-testid="expandable-text-box"]').length;

  // Check if we've reached the target
  if (postsFound >= config.maxPosts) {
    finish("done");
    return;
  }

  // Stale detection: if no new posts after 30 scrolls, feed is likely exhausted
  // High threshold because LinkedIn lazy-loads and our extraction has a 2s debounce
  if (staleCount >= 30) {
    console.debug("[LI-Intel] Feed exhausted — no new posts after 30 scrolls");
    finish("done");
    return;
  }

  // Try to click "Load More" / "New posts" buttons
  clickLoadMore();

  // Scroll down with variable distance
  const distance = randomBetween(600, 1200);
  window.scrollBy({ top: distance, behavior: "smooth" });

  // Report progress
  sendProgress({
    state: "collecting",
    postsFound,
    scrollCount: scrollCount + 1,
  });

  // Calculate delay for next scroll
  let delay = config.scrollSpeedMs + randomBetween(-300, 300);

  // Random "reading" pause (15% chance)
  if (Math.random() < config.pauseProbability) {
    delay += randomBetween(2000, 5000);
  }

  // Check for new posts after scroll settles
  setTimeout(() => {
    const newCount = document.querySelectorAll('[data-testid="expandable-text-box"]').length;
    const isStale = newCount <= postsFound;
    scrollLoop(scrollCount + 1, isStale ? staleCount + 1 : 0);
  }, delay);
}

function finish(state: "done" | "stopped"): void {
  running = false;
  shouldStop = false;

  const postsFound = document.querySelectorAll('[data-testid="expandable-text-box"]').length;
  console.debug(`[LI-Intel] Auto-scroll ${state}: ${postsFound} posts`);

  sendProgress({ state, postsFound, scrollCount: 0 });

  // Send done message
  const msg: ExtensionMessage<AutoScrollProgress> = {
    type: "AUTO_SCROLL_DONE",
    payload: { state, postsFound, scrollCount: 0 },
  };
  chrome.runtime.sendMessage(msg).catch(() => {});
}

function sendProgress(progress: AutoScrollProgress): void {
  const msg: ExtensionMessage<AutoScrollProgress> = {
    type: "AUTO_SCROLL_PROGRESS",
    payload: progress,
  };
  chrome.runtime.sendMessage(msg).catch(() => {});
}

/**
 * Detect and click LinkedIn's "Load More" or "New posts" buttons.
 * Uses multiple strategies since LinkedIn's DOM is unstable.
 */
function clickLoadMore(): void {
  // Strategy 1: aria-label patterns
  const ariaBtn = document.querySelector<HTMLButtonElement>(
    'button[aria-label*="new update"], button[aria-label*="New post"]'
  );
  if (ariaBtn) {
    ariaBtn.click();
    console.debug("[LI-Intel] Clicked load-more (aria-label)");
    return;
  }

  // Strategy 2: text content scan for buttons
  const buttons = document.querySelectorAll<HTMLButtonElement>("button");
  for (const btn of buttons) {
    const text = btn.textContent?.trim() ?? "";
    if (/^(new (posts|updates)|load more|show more)/i.test(text)) {
      btn.click();
      console.debug("[LI-Intel] Clicked load-more (text match):", text);
      return;
    }
  }
}

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
