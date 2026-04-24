// src/panel/index.tsx
// Side panel root. Hydrates from storage on mount, then listens for push updates.

import { useState, useEffect } from "react";
import type { CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { PostCard } from "./PostCard";
import { FilterBar } from "./FilterBar";
import type { FilterMode } from "./FilterBar";
import { CollectionBar } from "./CollectionBar";
import { Settings } from "./Settings";
import type {
  RankedPost,
  ExtensionMessage,
  RankedPostsPayload,
  AutoScrollProgress,
} from "../shared/types";

function App() {
  const [posts, setPosts] = useState<RankedPost[]>([]);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [scrollProgress, setScrollProgress] = useState<AutoScrollProgress | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    chrome.storage.local.get(["rankedPosts", "lastFetchAt"], (result) => {
      if (result.rankedPosts?.length) {
        setPosts(result.rankedPosts as RankedPost[]);
        setLastUpdated((result.lastFetchAt as number) ?? null);
      }
      setLoading(false);
    });

    chrome.runtime.sendMessage({ type: "REQUEST_REFRESH", payload: null }).catch(() => {});

    const listener = (message: ExtensionMessage) => {
      if (message.type === "RANKED_POSTS_READY" || message.type === "AI_ENRICHMENT_DONE") {
        const payload = message.payload as RankedPostsPayload;
        setPosts(payload.posts);
        setLastUpdated(payload.lastUpdated);
        setLoading(false);
      }
      if (message.type === "AUTO_SCROLL_PROGRESS" || message.type === "AUTO_SCROLL_DONE") {
        setScrollProgress(message.payload as AutoScrollProgress);
      }
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  const visiblePosts = posts.filter((p) => {
    if (filter === "all") return true;
    if (filter === "gems") return p.isGem;
    return p.signal === filter;
  });

  const counts: Record<FilterMode, number> = {
    all: posts.length,
    gems: posts.filter((p) => p.isGem).length,
    hiring: posts.filter((p) => p.signal === "hiring").length,
    startup: posts.filter((p) => p.signal === "startup").length,
    builders: posts.filter((p) => p.signal === "builders").length,
    knowledge: posts.filter((p) => p.signal === "knowledge").length,
    personal: posts.filter((p) => p.signal === "personal").length,
    news: posts.filter((p) => p.signal === "news").length,
    engagement_bait: posts.filter((p) => p.signal === "engagement_bait").length,
    none: posts.filter((p) => p.signal === "none").length,
  };

  const handleStartScroll = () => {
    chrome.storage.local.get("settings", (result) => {
      const maxPosts = result.settings?.autoScrollMaxPosts ?? 100;
      chrome.runtime.sendMessage({
        type: "AUTO_SCROLL_START",
        payload: { maxPosts, scrollSpeedMs: 1200, pauseProbability: 0.15 },
      }).catch(() => {});
    });
    setScrollProgress({ state: "collecting", postsFound: 0, scrollCount: 0 });
  };

  const handleStopScroll = () => {
    chrome.runtime.sendMessage({ type: "AUTO_SCROLL_STOP", payload: null }).catch(() => {});
  };

  return (
    <div style={styles.container}>
      {/* Header */}
      <header style={styles.header}>
        <div style={styles.headerGradient} />
        <div style={styles.headerContent}>
          <div style={styles.headerTop}>
            <div style={styles.logoGroup}>
              <div style={styles.logoIcon}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
                </svg>
              </div>
              <span style={styles.logo}>Intelligence</span>
            </div>
            <div style={styles.headerRight}>
              {lastUpdated && (
                <span style={styles.timestamp}>
                  <span style={styles.liveDot} />
                  {formatAge(lastUpdated)}
                </span>
              )}
              <span style={styles.postCount}>{posts.length} posts</span>
              <button
                style={styles.settingsBtn}
                onClick={() => setSettingsOpen(true)}
                title="Settings"
              >
                ⚙
              </button>
            </div>
          </div>
          <FilterBar active={filter} counts={counts} onSelect={setFilter} />
        </div>
      </header>

      {/* Collection bar */}
      <CollectionBar
        progress={scrollProgress}
        onStart={handleStartScroll}
        onStop={handleStopScroll}
      />

      {/* Feed */}
      <main style={styles.feed}>
        {loading && <SkeletonList />}
        {!loading && visiblePosts.length === 0 && <EmptyState filter={filter} />}
        {!loading && visiblePosts.map((post, i) => (
          <PostCard key={post.id} post={post} index={i} />
        ))}
      </main>

      {/* Settings overlay */}
      <Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

function SkeletonList() {
  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          style={{
            ...styles.skeleton,
            height: 90 + (i % 3) * 20,
            animationDelay: `${i * 0.12}s`,
          }}
        />
      ))}
    </>
  );
}

function EmptyState({ filter }: { filter: FilterMode }) {
  const label = filter === "all" ? "" : `${filter} `;
  const icons: Record<string, string> = {
    all: "📡", gems: "💎", hiring: "💼", startup: "🚀",
    builders: "🔨", knowledge: "🧠", personal: "📖",
    news: "📰", engagement_bait: "🎣", none: "",
  };
  return (
    <div style={styles.empty}>
      <div style={styles.emptyIcon}>{icons[filter]}</div>
      <p style={styles.emptyTitle}>No {label}posts yet</p>
      <p style={styles.emptyBody}>
        Click "Start" above to auto-collect posts from your LinkedIn feed, or browse manually.
      </p>
    </div>
  );
}

function formatAge(ts: number): string {
  const mins = Math.round((Date.now() - ts) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

const styles: Record<string, CSSProperties> = {
  container: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    background: "var(--bg)",
  },
  header: {
    position: "relative",
    flexShrink: 0,
  },
  headerGradient: {
    position: "absolute",
    top: 0, left: 0, right: 0,
    height: 3,
    background: "linear-gradient(90deg, #6366f1, #8b5cf6, #a78bfa)",
  },
  headerContent: {
    padding: "16px 16px 0",
    background: "var(--surface)",
    borderBottom: "1px solid var(--border)",
  },
  headerTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  logoGroup: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  logoIcon: {
    width: 26, height: 26, borderRadius: 7,
    background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
    display: "flex", alignItems: "center", justifyContent: "center",
    boxShadow: "0 2px 8px rgba(99,102,241,0.25)",
  },
  logo: {
    fontSize: 14, fontWeight: 700,
    color: "var(--text)",
    letterSpacing: "-0.4px",
  },
  headerRight: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  timestamp: {
    fontSize: 11,
    color: "var(--text-3)",
    display: "flex",
    alignItems: "center",
    gap: 4,
  },
  liveDot: {
    width: 5, height: 5, borderRadius: "50%",
    background: "var(--green)",
    display: "inline-block",
    animation: "pulseGlow 2s ease infinite",
  },
  postCount: {
    fontSize: 10, fontWeight: 600,
    color: "var(--accent)",
    background: "var(--accent-soft)",
    padding: "2px 8px",
    borderRadius: 10,
  },
  settingsBtn: {
    background: "none",
    border: "none",
    fontSize: 16,
    cursor: "pointer",
    color: "var(--text-3)",
    padding: 2,
  },
  feed: {
    flex: 1,
    overflowY: "auto",
    padding: "12px 12px 20px",
    display: "flex",
    flexDirection: "column",
    gap: 10,
  },
  skeleton: {
    borderRadius: 12,
    background: "linear-gradient(90deg, #eeeef4 25%, #e4e4ec 50%, #eeeef4 75%)",
    backgroundSize: "200% 100%",
    animation: "shimmer 1.4s ease infinite",
  },
  empty: {
    textAlign: "center",
    paddingTop: 80,
    paddingLeft: 30,
    paddingRight: 30,
  },
  emptyIcon: {
    fontSize: 36,
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 15, fontWeight: 600,
    color: "var(--text)",
    marginBottom: 8,
  },
  emptyBody: {
    fontSize: 12,
    color: "var(--text-3)",
    lineHeight: 1.6,
  },
};

const root = createRoot(document.getElementById("root")!);
root.render(<App />);
