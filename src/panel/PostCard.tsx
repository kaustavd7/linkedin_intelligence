// src/panel/PostCard.tsx

import type { RankedPost } from "../shared/types";

interface Props {
  post: RankedPost;
  index: number;
}

const SIGNAL_CONFIG: Record<string, { label: string; icon: string; bg: string; color: string; border: string } | null> = {
  hiring:          { label: "Hiring",   icon: "💼", bg: "#ecfdf5", color: "#059669", border: "#a7f3d0" },
  startup:         { label: "Startup",  icon: "🚀", bg: "#f5f3ff", color: "#7c3aed", border: "#c4b5fd" },
  builders:        { label: "Builders", icon: "🔨", bg: "#fff7ed", color: "#c2410c", border: "#fed7aa" },
  knowledge:       { label: "Insight",  icon: "🧠", bg: "#eff6ff", color: "#2563eb", border: "#bfdbfe" },
  personal:        { label: "Story",    icon: "📖", bg: "#fef2f2", color: "#dc2626", border: "#fecaca" },
  news:            { label: "News",     icon: "📰", bg: "#f0fdf4", color: "#16a34a", border: "#bbf7d0" },
  engagement_bait: { label: "Bait",     icon: "🎣", bg: "#fafafa", color: "#737373", border: "#e5e5e5" },
  none:            null,
};

const AVATAR_COLORS = [
  ["#eef2ff", "#6366f1"],
  ["#ecfdf5", "#10b981"],
  ["#fef3c7", "#d97706"],
  ["#f5f3ff", "#8b5cf6"],
  ["#fce7f3", "#ec4899"],
  ["#e0f2fe", "#0ea5e9"],
];

export function PostCard({ post, index }: Props) {
  const badge = SIGNAL_CONFIG[post.signal];
  const hasAI = !!post.ai;
  const scoreColor = post.rankScore >= 70 ? "#059669" : post.rankScore >= 40 ? "#d97706" : "#6b7280";

  const [bg, fg] = AVATAR_COLORS[index % AVATAR_COLORS.length];
  const initials = post.authorName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase() || "?";

  const hasPermalink = !!post.url && (
    post.url.includes("/feed/update/") ||
    (post.url.includes("/posts/") && !post.url.includes("/company/"))
  );

  return (
    <div
      className="post-card"
      style={{
        background: "#ffffff",
        borderRadius: 12,
        border: "1px solid #e5e7eb",
        padding: 16,
        marginBottom: 0,
        position: "relative",
        animationDelay: `${index * 0.04}s`,
      }}
    >
      {/* Score bar */}
      <div style={{
        position: "absolute",
        top: 0,
        left: 0,
        height: 3,
        borderRadius: "0 3px 3px 0",
        width: `${post.rankScore}%`,
        background: post.rankScore >= 70
          ? "linear-gradient(90deg, #10b981, #34d399)"
          : post.rankScore >= 40
            ? "linear-gradient(90deg, #f59e0b, #fbbf24)"
            : "linear-gradient(90deg, #9ca3af, #d1d5db)",
      }} />

      {/* Author row */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <div style={{
          width: 36, height: 36, borderRadius: 10,
          background: bg,
          display: "flex", alignItems: "center", justifyContent: "center",
          flexShrink: 0,
        }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: fg }}>{initials}</span>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: 13, fontWeight: 600, color: "#111827",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            display: "flex", alignItems: "center", gap: 4,
          }}>
            {post.authorName}
            {post.isGem && <span title="Hidden gem" style={{ fontSize: 10 }}>💎</span>}
          </div>
          {post.authorHeadline && (
            <div style={{
              fontSize: 11, color: "#6b7280", marginTop: 2,
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }} title={post.authorHeadline}>
              {truncate(post.authorHeadline, 55)}
            </div>
          )}
        </div>

        <div style={{ fontSize: 20, fontWeight: 800, color: scoreColor, flexShrink: 0 }}
             title={hasAI ? "AI-enhanced score" : "Estimated score"}>
          {post.rankScore}
        </div>
      </div>

      {/* Signal badge */}
      {badge && (
        <div style={{
          display: "inline-flex", alignItems: "center", gap: 5,
          padding: "4px 10px", borderRadius: 6,
          background: badge.bg, color: badge.color,
          border: `1px solid ${badge.border}`,
          fontSize: 11, marginBottom: 6,
        }}>
          <span>{badge.icon}</span>
          <span style={{ fontWeight: 600 }}>{badge.label}</span>
        </div>
      )}

      {/* Text preview / AI summary */}
      {post.ai?.summary ? (
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <div style={{
            width: 3, borderRadius: 3, flexShrink: 0,
            background: "linear-gradient(180deg, #6366f1, #a78bfa)",
          }} />
          <div style={{ fontSize: 12, color: "#1f2937", lineHeight: 1.6, fontWeight: 500 }}>
            {post.ai.summary}
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 12, color: "#374151", lineHeight: 1.6, marginBottom: 8 }}>
          {truncate(post.text, 140)}
        </div>
      )}

      {/* Footer: stats + view button */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        paddingTop: 8, borderTop: "1px solid #f3f4f6",
      }}>
        <div style={{ display: "flex", gap: 12 }}>
          {post.reactionsCount > 0 && (
            <span style={{ fontSize: 11, color: "#9ca3af" }}>♡ {formatCount(post.reactionsCount)}</span>
          )}
          {post.commentsCount > 0 && (
            <span style={{ fontSize: 11, color: "#9ca3af" }}>💬 {formatCount(post.commentsCount)}</span>
          )}
          {post.reactionsCount === 0 && post.commentsCount === 0 && (
            <span style={{ fontSize: 11, color: "#9ca3af" }}>No engagement</span>
          )}
        </div>
        <ViewPostButton url={post.url} hasPermalink={hasPermalink} />
      </div>
    </div>
  );
}

function ViewPostButton({ url, hasPermalink }: { url: string; hasPermalink: boolean }) {
  const label = hasPermalink ? "View post ↗" : url ? "View author ↗" : "";
  if (!label) return null;

  return (
    <button
      className="feed-btn"
      onClick={() => chrome.tabs.create({ url, active: true })}
      style={{
        fontSize: 11, color: "#6366f1", fontWeight: 600,
        background: "none", border: "none", cursor: "pointer",
        padding: "2px 6px", margin: "-2px -6px",
      }}
    >
      {label}
    </button>
  );
}

function truncate(str: string, len: number): string {
  return str.length > len ? str.slice(0, len).trimEnd() + "..." : str;
}

function formatCount(n: number): string {
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toString();
}
