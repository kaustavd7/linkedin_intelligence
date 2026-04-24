// src/content/index.ts
// Content script entry point — injected into linkedin.com/feed/* pages.

import type { ExtensionMessage, AutoScrollConfig } from "../shared/types";
import { startObserver } from "./observer";
import { startAutoScroll, stopAutoScroll } from "./autoScroll";

startObserver();

// Listen for messages from the side panel (routed via background)
chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse: (result: unknown) => void) => {
    switch (message.type) {
      case "AUTO_SCROLL_START": {
        const config = message.payload as Partial<AutoScrollConfig> | undefined;
        startAutoScroll(config);
        sendResponse(true);
        return true;
      }

      case "AUTO_SCROLL_STOP": {
        stopAutoScroll();
        sendResponse(true);
        return true;
      }

      case "SCROLL_TO_POST": {
        const postId = message.payload as string;
        const el = document.querySelector<HTMLElement>(`[data-li-intel-id="${postId}"]`);

        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          window.focus();

          const prev = el.style.outline;
          const prevOffset = el.style.outlineOffset;
          el.style.outline = "3px solid #6366f1";
          el.style.outlineOffset = "4px";
          setTimeout(() => {
            el.style.outline = prev;
            el.style.outlineOffset = prevOffset;
          }, 2500);
          sendResponse(true);
        } else {
          sendResponse(false);
        }
        return true;
      }
    }
  }
);
