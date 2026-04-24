// src/background/storage.ts
// Typed wrapper around chrome.storage.local.
// All reads/writes go through here — single source of truth.

import type { StorageSchema } from "../shared/types";
import { DEFAULT_SETTINGS } from "../shared/types";

type StorageKey = keyof StorageSchema;

export const storage = {
  async get<K extends StorageKey>(key: K): Promise<StorageSchema[K] | null> {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(key, (result) => {
        // lastError MUST be read inside the callback, otherwise Chrome logs an unchecked error
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve((result[key] as StorageSchema[K]) ?? null);
      });
    });
  },

  async set<K extends StorageKey>(key: K, value: StorageSchema[K]): Promise<void> {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set({ [key]: value }, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  },

  async getAll(): Promise<Partial<StorageSchema>> {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(null, (result) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(result as Partial<StorageSchema>);
      });
    });
  },

  /** Ensure defaults are written on first install / service worker restart */
  async initialise(): Promise<void> {
    const settings = await this.get("settings");
    if (!settings) {
      await this.set("settings", DEFAULT_SETTINGS);
    }
  },
};

// Run on every service worker startup (idempotent — only writes if missing)
storage.initialise().catch(console.error);
