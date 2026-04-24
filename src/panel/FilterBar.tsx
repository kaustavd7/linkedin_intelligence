// src/panel/FilterBar.tsx

import type { CSSProperties } from "react";
import type { SignalType } from "../shared/types";

export type FilterMode = SignalType | "all" | "gems";

interface Props {
  active: FilterMode;
  counts: Record<FilterMode, number>;
  onSelect: (mode: FilterMode) => void;
}

const CATEGORIES: Array<{ mode: FilterMode; label: string; icon: string }> = [
  { mode: "all",              label: "All",       icon: "✦" },
  { mode: "gems",             label: "Gems",      icon: "💎" },
  { mode: "hiring",           label: "Hiring",    icon: "💼" },
  { mode: "startup",          label: "Startups",  icon: "🚀" },
  { mode: "builders",         label: "Builders",  icon: "🔨" },
  { mode: "knowledge",        label: "Insights",  icon: "🧠" },
  { mode: "personal",         label: "Stories",   icon: "📖" },
  { mode: "news",             label: "News",      icon: "📰" },
  { mode: "engagement_bait",  label: "Bait",      icon: "🎣" },
];

export function FilterBar({ active, counts, onSelect }: Props) {
  return (
    <div style={styles.bar}>
      {CATEGORIES.map(({ mode, label, icon }) => {
        const isActive = active === mode;
        const count = counts[mode];
        // Hide categories with 0 posts (except "all" and active)
        if (count === 0 && mode !== "all" && !isActive) return null;
        return (
          <button
            key={mode}
            className="chip"
            onClick={() => onSelect(mode)}
            style={{
              ...styles.chip,
              ...(isActive ? styles.chipActive : styles.chipInactive),
            }}
          >
            <span style={styles.emoji}>{icon}</span>
            <span>{label}</span>
            {count > 0 && (
              <span style={{
                ...styles.count,
                ...(isActive ? styles.countActive : styles.countInactive),
              }}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  bar: {
    display: "flex",
    gap: 6,
    overflowX: "auto",
    paddingBottom: 12,
    scrollbarWidth: "none",
  },
  chip: {
    display: "flex",
    alignItems: "center",
    gap: 5,
    padding: "6px 12px",
    borderRadius: 20,
    border: "1px solid transparent",
    fontSize: 11,
    fontWeight: 600,
    cursor: "pointer",
    whiteSpace: "nowrap",
    flexShrink: 0,
    letterSpacing: "-0.1px",
    lineHeight: 1,
  },
  chipActive: {
    background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
    color: "#ffffff",
    border: "1px solid transparent",
    boxShadow: "0 2px 8px rgba(99,102,241,0.3)",
  },
  chipInactive: {
    background: "var(--surface)",
    color: "var(--text-2)",
    border: "1px solid var(--border)",
  },
  emoji: {
    fontSize: 11,
  },
  count: {
    borderRadius: 10,
    padding: "1px 6px",
    fontSize: 9,
    fontWeight: 700,
    marginLeft: 1,
  },
  countActive: {
    background: "rgba(255,255,255,0.25)",
    color: "#ffffff",
  },
  countInactive: {
    background: "var(--bg)",
    color: "var(--text-3)",
  },
};
