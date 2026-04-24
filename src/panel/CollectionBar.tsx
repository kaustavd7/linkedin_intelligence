// src/panel/CollectionBar.tsx
// Progress bar shown during auto-scroll collection.

import type { CSSProperties } from "react";
import type { AutoScrollProgress } from "../shared/types";

interface Props {
  progress: AutoScrollProgress | null;
  onStart: () => void;
  onStop: () => void;
}

export function CollectionBar({ progress, onStart, onStop }: Props) {
  const isCollecting = progress?.state === "collecting";
  const isDone = progress?.state === "done" || progress?.state === "stopped";

  return (
    <div style={styles.container}>
      {/* Animated gradient line when collecting */}
      {isCollecting && <div style={styles.progressLine} />}

      <div style={styles.row}>
        {isCollecting ? (
          <>
            <div style={styles.textGroup}>
              <span style={styles.dot} />
              <span style={styles.label}>
                Collecting... <strong>{progress.postsFound}</strong> posts
              </span>
            </div>
            <button style={styles.stopBtn} onClick={onStop}>
              Stop
            </button>
          </>
        ) : isDone ? (
          <>
            <span style={styles.doneLabel}>
              Collected <strong>{progress?.postsFound ?? 0}</strong> posts
            </span>
            <button style={styles.startBtn} onClick={onStart}>
              Collect more
            </button>
          </>
        ) : (
          <>
            <span style={styles.idleLabel}>Auto-collect posts from your feed</span>
            <button style={styles.startBtn} onClick={onStart}>
              Start
            </button>
          </>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  container: {
    position: "relative",
    background: "var(--surface)",
    borderBottom: "1px solid var(--border)",
    overflow: "hidden",
  },
  progressLine: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    background: "linear-gradient(90deg, #6366f1, #a78bfa, #6366f1)",
    backgroundSize: "200% 100%",
    animation: "shimmer 1.4s ease infinite",
  },
  row: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "10px 16px",
  },
  textGroup: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: "50%",
    background: "#6366f1",
    animation: "pulseGlow 2s ease infinite",
    flexShrink: 0,
  },
  label: {
    fontSize: 12,
    color: "var(--text)",
  },
  doneLabel: {
    fontSize: 12,
    color: "var(--text-2)",
  },
  idleLabel: {
    fontSize: 12,
    color: "var(--text-3)",
  },
  stopBtn: {
    fontSize: 11,
    fontWeight: 600,
    color: "#ef4444",
    background: "#fef2f2",
    border: "1px solid #fecaca",
    borderRadius: 8,
    padding: "4px 12px",
    cursor: "pointer",
  },
  startBtn: {
    fontSize: 11,
    fontWeight: 600,
    color: "#6366f1",
    background: "var(--accent-soft)",
    border: "1px solid #c7d2fe",
    borderRadius: 8,
    padding: "4px 12px",
    cursor: "pointer",
  },
};
