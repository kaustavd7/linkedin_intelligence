// src/background/index.ts
// MV3 service worker: message router and orchestration hub.
// Ephemeral — all state is written to chrome.storage immediately.

import type {
  ExtensionMessage,
  PostsExtractedPayload,
  RankedPostsPayload,
} from "../shared/types";
import { rankPosts } from "./ranker";
import { detectSignals } from "./signals";
import { enqueueForAI } from "./aiQueue";
import { storage } from "./storage";

// Open the side panel when the user clicks the extension icon
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (r?: unknown) => void
  ) => {
    handleMessage(message, sender).then(sendResponse).catch(console.error);
    return true; // keep the message channel open for the async response
  }
);

async function handleMessage(
  message: ExtensionMessage,
  sender: chrome.runtime.MessageSender
): Promise<unknown> {
  switch (message.type) {
    case "POSTS_EXTRACTED": {
      const payload = message.payload as PostsExtractedPayload;
      const posts = payload.posts;
      if (!posts.length) return;

      // Fill in the real tab ID the content script couldn't know
      payload.tabId = sender.tab?.id ?? -1;

      // Step 1 — deterministic ranking (instant, no AI)
      const withSignals = detectSignals(posts);
      const ranked = rankPosts(withSignals);

      // Step 2 — merge with stored posts and persist
      // Keep posts from the last 24 h so opening a new tab doesn't wipe history
      const existing = (await storage.get("rankedPosts")) ?? [];
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      const freshExisting = existing.filter((p) => p.extractedAt > cutoff);
      const newIds = new Set(ranked.map((p) => p.id));
      const merged = [
        ...ranked,
        ...freshExisting.filter((p) => !newIds.has(p.id)),
      ].sort((a, b) => b.rankScore - a.rankScore);

      await storage.set("rankedPosts", merged);
      await storage.set("lastFetchAt", Date.now());

      // Step 3 — push merged list to side panel immediately
      broadcastToPanel({
        type: "RANKED_POSTS_READY",
        payload: { posts: merged, lastUpdated: Date.now() } satisfies RankedPostsPayload,
      });

      // Step 4 — async AI enrichment (non-blocking; panel gets a second push when done)
      const settings = await storage.get("settings");
      if (settings?.aiEnabled) {
        enqueueForAI(
          merged,
          settings.aiProvider ?? "anthropic",
          settings.apiKey ?? "",
          settings.apiProxyUrl ?? "",
        );
      }
      break;
    }

    case "REQUEST_REFRESH": {
      const cached = await storage.get("rankedPosts");
      const lastFetchAt = await storage.get("lastFetchAt");
      if (cached?.length) {
        broadcastToPanel({
          type: "RANKED_POSTS_READY",
          payload: { posts: cached, lastUpdated: lastFetchAt ?? 0 } satisfies RankedPostsPayload,
        });
      }
      break;
    }

    case "SCROLL_TO_POST":
    case "AUTO_SCROLL_START":
    case "AUTO_SCROLL_STOP": {
      // Forward to any LinkedIn tab in the current window
      const tabs = await chrome.tabs.query({
        currentWindow: true,
        url: "https://www.linkedin.com/*",
      });
      for (const tab of tabs) {
        if (!tab.id) continue;
        const result = await chrome.tabs.sendMessage(tab.id, message).catch(() => false);
        if (result) return true;
      }
      return false;
    }

    case "AUTO_SCROLL_PROGRESS":
    case "AUTO_SCROLL_DONE": {
      // Forward from content script to the panel
      broadcastToPanel(message);
      break;
    }
  }
}

function broadcastToPanel(message: ExtensionMessage): void {
  chrome.runtime.sendMessage(message).catch(() => {
    // Panel may not be open — not an error
  });
}
