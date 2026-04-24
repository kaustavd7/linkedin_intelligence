// src/content/extractor.ts
// Pure function: DOM → Post[]. No side-effects, no network, no storage.
//
// LinkedIn uses hashed class names that change on every deploy.
// All selectors use data-testid attributes or aria-label patterns instead.

import type { Post } from "../shared/types";
import { SELECTORS } from "../shared/prompts";

export interface ExtractionResult {
  posts: Post[];
  /** Maps post ID → DOM element, used by enrichPostUrls() */
  postElements: Map<string, HTMLElement>;
}

export function extractVisiblePosts(): ExtractionResult {
  const feed = document.querySelector(SELECTORS.feedContainer);
  if (!feed) return { posts: [], postElements: new Map() };

  const posts: Post[] = [];
  const postElements = new Map<string, HTMLElement>();
  const processed = new Set<Element>();

  feed.querySelectorAll<HTMLElement>(SELECTORS.postText).forEach((textBox) => {
    // Walk up to the direct child of the feed — that's the post container
    let postEl: HTMLElement = textBox;
    while (postEl.parentElement && postEl.parentElement !== feed) {
      postEl = postEl.parentElement;
    }

    // One post container may have multiple expandable boxes (e.g. quoted posts)
    if (processed.has(postEl)) return;
    processed.add(postEl);

    try {
      const post = extractSinglePost(postEl, textBox);
      if (post) {
        posts.push(post);
        postElements.set(post.id, postEl);
      }
    } catch {
      // Malformed node — skip silently
    }
  });

  return { posts, postElements };
}

function extractSinglePost(postEl: HTMLElement, textBox: HTMLElement): Post | null {
  const text = textBox.textContent?.trim() ?? "";
  if (text.length < 20) return null;

  // ---- Author ----
  // Strategy 1 (most reliable): three-dot menu button "Open control menu for post by {Name}"
  // This always refers to the actual post author, not a liker/sharer shown above the post.
  let authorName = "Unknown";
  const menuBtn = postEl.querySelector<HTMLButtonElement>(
    'button[aria-label^="Open control menu for post by"]'
  );
  if (menuBtn) {
    const menuLabel = menuBtn.getAttribute("aria-label") ?? "";
    authorName = menuLabel.replace(/^Open control menu for post by\s+/i, "").trim() || "Unknown";
  }

  // Strategy 2: avatar aria-label "View {Name}'s profile" — find the one matching the menu name
  let avatarEl: Element | null = null;
  if (authorName !== "Unknown") {
    // Try to find the avatar that matches the known author name
    const allAria = postEl.querySelectorAll('[aria-label*="profile"]');
    for (const el of allAria) {
      const label = el.getAttribute("aria-label") ?? "";
      const parsed = parseAuthorName(label);
      if (parsed === authorName) {
        avatarEl = el;
        break;
      }
    }
    // Fallback: any avatar element (may be the liker, but we already have the correct name)
    if (!avatarEl) {
      avatarEl = postEl.querySelector(SELECTORS.authorAvatar)
        || postEl.querySelector('[aria-label*="profile"]');
    }
  } else {
    // No menu button — fall back to avatar aria-label
    avatarEl = postEl.querySelector(SELECTORS.authorAvatar)
      || postEl.querySelector('[aria-label*="profile"]');
    const ariaLabel = avatarEl?.getAttribute("aria-label") ?? "";
    authorName = parseAuthorName(ariaLabel);

    if (authorName === "Unknown") {
      const allAria = postEl.querySelectorAll("[aria-label]");
      for (const el of allAria) {
        const label = el.getAttribute("aria-label") ?? "";
        if (label.startsWith("View ") && label.includes("profile")) {
          authorName = parseAuthorName(label);
          if (authorName !== "Unknown") {
            avatarEl = el;
            break;
          }
        }
      }
    }
  }

  // The actor block is the common parent of [avatarLink, infoLink, ...buttons]
  const actorBlock = avatarEl?.closest("a")?.parentElement;
  const infoLink = actorBlock?.children[1] as HTMLElement | undefined;
  const { authorHeadline, profileUrl } = parseActorInfo(infoLink);

  // ---- Post URL ----
  // LinkedIn no longer exposes post permalinks in the feed DOM.
  // Look for real post links (not company page links like /company/X/posts/).
  const postLink = postEl.querySelector<HTMLAnchorElement>(
    'a[href*="/feed/update/"]'
  );
  const url = postLink?.href || profileUrl || "";

  // ---- Engagement ----
  const reactionsCount = extractReactions(postEl);
  const commentsCount = extractComments(postEl);

  // ---- Image ----
  // Exclude avatar images; post media src contains "media" or "dms"
  const imgEl = [...postEl.querySelectorAll<HTMLImageElement>("img")].find(
    (img) =>
      (img.src.includes("/media/") || img.src.includes("/dms/")) &&
      !img.closest('a[href*="/in/"]')
  );
  const imageUrl = imgEl?.src || undefined;

  const id = hashString(`${authorName}-${text.slice(0, 50)}`);

  // Stamp the DOM element so we can scroll to it later from the panel
  postEl.setAttribute("data-li-intel-id", id);

  return {
    id,
    url,
    authorName,
    authorHeadline,
    text: text.slice(0, 2000),
    imageUrl,
    reactionsCount,
    commentsCount,
    repostsCount: 0,       // Not exposed in the current feed DOM
    postedAt: new Date(),  // LinkedIn removed accessible timestamps from feed DOM
    extractedAt: Date.now(),
  };
}

// ---- Helpers ----

/**
 * Check if a URL is an actual post permalink (not a profile or company page).
 * Real post URLs:  /posts/{author}_{slug}-{id}  or  /feed/update/urn:li:activity:{id}
 * False positives: /company/{slug}/posts/  (company page link)
 */
export function isPostPermalink(url: string): boolean {
  if (!url) return false;
  if (url.includes("/feed/update/")) return true;
  // /posts/{slug} but NOT /company/.../posts/
  if (url.includes("/posts/") && !url.includes("/company/")) return true;
  return false;
}

function parseAuthorName(ariaLabel: string): string {
  if (!ariaLabel) return "Unknown";
  // Handles:
  //   "View Shravan Tickoo's profile" → "Shravan Tickoo"
  //   "View Sneha Biswas' profile"    → "Sneha Biswas"  (name ending in s)
  //   "View 日本語名's profile"        → "日本語名"       (Unicode names)
  const name = ariaLabel
    .replace(/^View\s+/i, "")
    .replace(/[\u2019\u2018']s?\s+profile.*$/i, "")  // 's or just ' for names ending in s
    .replace(/\s+profile.*$/i, "")  // fallback if no possessive at all
    .trim();
  return name || "Unknown";
}

function parseActorInfo(infoLink: HTMLElement | undefined): {
  authorHeadline: string;
  profileUrl: string;
} {
  if (!infoLink) return { authorHeadline: "", profileUrl: "" };

  // innerText of the info link:
  //   "Shravan Tickoo\n\n \n • Following\n\nFounder @ Rethink Systems..."
  const lines = (infoLink.innerText ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  // The connection-degree / following indicator line: "• Following", "• 1st", etc.
  const connIdx = lines.findIndex((l) => /^[•·]\s*(Following|\d+(st|nd|rd|th))/i.test(l));
  let headline =
    connIdx >= 0
      ? lines.slice(connIdx + 1).join(" ").trim()
      : lines.slice(1).join(" ").trim();

  // Strip LinkedIn UI noise that leaks into the headline text
  headline = headline
    .replace(/Visit my website/gi, "")
    .replace(/\d+[smhdw]\s*[•·]?\s*$/i, "")       // trailing timestamp "1d •"
    .replace(/[•·]\s*$/g, "")                       // trailing bullet
    .replace(/\s{2,}/g, " ")
    .trim();

  const profileUrl = (infoLink as HTMLAnchorElement).href ?? "";

  return { authorHeadline: headline.slice(0, 200), profileUrl };
}

function extractReactions(postEl: HTMLElement): number {
  // Reactions count is a standalone number-only <span> with no class or aria-label
  const span = [...postEl.querySelectorAll("span")].find(
    (el) =>
      el.childElementCount === 0 && /^\d+$/.test(el.textContent?.trim() ?? "")
  );
  if (span) return parseInt(span.textContent!.trim(), 10);
  return extractCountNear(postEl, "reaction");
}

function extractComments(postEl: HTMLElement): number {
  return extractCountNear(postEl, "comment");
}

/**
 * Find a number adjacent to a keyword in a leaf element
 * (e.g. "3 comments", "80 reactions").
 */
function extractCountNear(postEl: HTMLElement, keyword: string): number {
  const el = [...postEl.querySelectorAll<HTMLElement>("*")].find(
    (e) =>
      e.childElementCount === 0 &&
      e.textContent?.toLowerCase().includes(keyword) &&
      /\d/.test(e.textContent ?? "")
  );
  const match = el?.textContent?.match(/(\d[\d,]*)/);
  return match ? parseInt(match[1].replace(/,/g, ""), 10) : 0;
}

/**
 * Enrich an array of posts with their permalink URLs by programmatically
 * opening each post's three-dot menu → "Copy link to post" → reading clipboard.
 * Returns a new array with `url` fields filled in where possible.
 */
export async function enrichPostUrls(
  posts: Post[],
  postElements: Map<string, HTMLElement>
): Promise<Post[]> {
  const enriched = [...posts];

  for (let i = 0; i < enriched.length; i++) {
    const post = enriched[i];
    // Skip if we already have a real post URL (not a profile URL)
    if (isPostPermalink(post.url)) {
      continue;
    }

    const postEl = postElements.get(post.id);
    if (!postEl) continue;

    try {
      const url = await extractPostUrl(postEl);
      if (url) enriched[i] = { ...post, url };
    } catch {
      // Menu interaction failed — keep existing url
    }
  }

  return enriched;
}

/**
 * Open a post's three-dot menu, click "Copy link to post", read the URL
 * from the clipboard, then close the menu. Returns the URL or null.
 */
async function extractPostUrl(postEl: HTMLElement): Promise<string | null> {
  // Find the three-dot button within this post
  const menuBtn = postEl.querySelector<HTMLButtonElement>(
    'button[aria-label^="Open control menu"]'
  );
  if (!menuBtn) return null;

  // Write a sentinel to clipboard so we can detect when LinkedIn overwrites it
  try {
    await navigator.clipboard.writeText("__li_intel_sentinel__");
  } catch {
    return null; // No clipboard access
  }

  // Click to open the dropdown
  menuBtn.click();

  // Wait for the menu to appear in the DOM (up to 1.5s)
  const menuItem = await waitForElement(
    () => {
      const items = document.querySelectorAll('[role="menuitem"]');
      return [...items].find((el) => el.textContent?.includes("Copy link")) as HTMLElement | undefined;
    },
    1500
  );

  if (!menuItem) {
    closeMenu();
    return null;
  }

  // Click "Copy link to post" — LinkedIn writes the URL to the clipboard
  (menuItem as HTMLElement).click();

  // Poll clipboard until sentinel is replaced or timeout (up to 2s)
  let url: string | null = null;
  const start = Date.now();
  while (Date.now() - start < 2000) {
    await sleep(150);
    try {
      const text = await navigator.clipboard.readText();
      if (text && text !== "__li_intel_sentinel__") {
        url = text;
        break;
      }
    } catch {
      break;
    }
  }

  // Ensure menu is closed
  await sleep(50);
  closeMenu();

  if (url && isPostPermalink(url)) {
    return url;
  }

  return null;
}

/** Poll for an element to appear, with timeout. */
function waitForElement<T>(
  finder: () => T | undefined | null,
  timeoutMs: number
): Promise<T | null> {
  return new Promise((resolve) => {
    const start = Date.now();
    const check = () => {
      const el = finder();
      if (el) return resolve(el);
      if (Date.now() - start > timeoutMs) return resolve(null);
      requestAnimationFrame(check);
    };
    check();
  });
}

function closeMenu(): void {
  // Try clicking the body to dismiss any open dropdown
  document.body.click();
  // Also dispatch Escape as fallback
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** DJB2 hash — fast, deterministic, good enough for post deduplication */
function hashString(str: string): string {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}
