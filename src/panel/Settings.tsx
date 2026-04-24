// src/panel/Settings.tsx
// Settings overlay panel.

import { useState, useEffect } from "react";
import type { CSSProperties } from "react";
import type { UserSettings } from "../shared/types";
import { DEFAULT_SETTINGS } from "../shared/types";

interface Props {
  open: boolean;
  onClose: () => void;
}

export function Settings({ open, onClose }: Props) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (!open) return;
    chrome.storage.local.get("settings", (result) => {
      if (result.settings) setSettings({ ...DEFAULT_SETTINGS, ...result.settings });
    });
  }, [open]);

  const update = (patch: Partial<UserSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    chrome.storage.local.set({ settings: next });
  };

  if (!open) return null;

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.panel} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <span style={styles.title}>Settings</span>
          <button style={styles.closeBtn} onClick={onClose}>✕</button>
        </div>

        {/* Auto-scroll */}
        <Section label="Auto-Scroll">
          <label style={styles.label}>Max posts to collect</label>
          <div style={styles.presets}>
            {[50, 100, 200, 500].map((n) => (
              <button
                key={n}
                onClick={() => update({ autoScrollMaxPosts: n })}
                style={{
                  ...styles.presetBtn,
                  ...(settings.autoScrollMaxPosts === n ? styles.presetActive : {}),
                }}
              >
                {n}
              </button>
            ))}
          </div>
        </Section>

        {/* AI */}
        <Section label="AI Enrichment">
          <div style={styles.row}>
            <span style={styles.label}>Enable AI</span>
            <Toggle
              value={settings.aiEnabled}
              onChange={(v) => update({ aiEnabled: v })}
            />
          </div>
          {settings.aiEnabled && (
            <span style={{ fontSize: 11, color: "var(--text-3)", marginTop: 6, display: "block" }}>
              Powered by GPT-4o-mini
            </span>
          )}
        </Section>

        {/* Post retention */}
        <Section label="Post Retention">
          <div style={styles.row}>
            <span style={styles.label}>Keep posts for (days)</span>
            <input
              type="number"
              min={1}
              max={7}
              value={settings.maxAgeDays}
              onChange={(e) => update({ maxAgeDays: parseInt(e.target.value) || 1 })}
              style={{ ...styles.input, width: 50, textAlign: "center" }}
            />
          </div>
        </Section>
      </div>
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={styles.section}>
      <div style={styles.sectionLabel}>{label}</div>
      {children}
    </div>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!value)}
      style={{
        width: 36,
        height: 20,
        borderRadius: 10,
        border: "none",
        background: value ? "#6366f1" : "#d1d5db",
        position: "relative",
        cursor: "pointer",
        transition: "background 0.2s",
      }}
    >
      <div style={{
        width: 16,
        height: 16,
        borderRadius: "50%",
        background: "#ffffff",
        position: "absolute",
        top: 2,
        left: value ? 18 : 2,
        transition: "left 0.2s",
        boxShadow: "0 1px 3px rgba(0,0,0,0.15)",
      }} />
    </button>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.3)",
    display: "flex",
    justifyContent: "flex-end",
    zIndex: 100,
  },
  panel: {
    width: "100%",
    maxWidth: 320,
    background: "var(--surface)",
    height: "100%",
    overflowY: "auto",
    boxShadow: "-4px 0 24px rgba(0,0,0,0.1)",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 16px 12px",
    borderBottom: "1px solid var(--border)",
  },
  title: {
    fontSize: 15,
    fontWeight: 700,
    color: "var(--text)",
  },
  closeBtn: {
    background: "none",
    border: "none",
    fontSize: 16,
    color: "var(--text-3)",
    cursor: "pointer",
    padding: 4,
  },
  section: {
    padding: "14px 16px",
    borderBottom: "1px solid var(--border)",
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: "var(--text-3)",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    marginBottom: 10,
  },
  label: {
    fontSize: 12,
    color: "var(--text-2)",
  },
  row: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  presets: {
    display: "flex",
    gap: 6,
    marginTop: 8,
  },
  presetBtn: {
    fontSize: 11,
    fontWeight: 600,
    padding: "5px 12px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg)",
    color: "var(--text-2)",
    cursor: "pointer",
  },
  presetActive: {
    background: "#6366f1",
    color: "#ffffff",
    border: "1px solid #6366f1",
  },
  input: {
    width: "100%",
    padding: "6px 10px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    fontSize: 12,
    color: "var(--text)",
    background: "var(--bg)",
    marginTop: 4,
    outline: "none",
  },
};
