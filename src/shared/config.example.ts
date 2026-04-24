// src/shared/config.example.ts
// Copy this file to `config.ts` and fill in your API key.
// `config.ts` is gitignored so your key never leaves your machine.

export const CONFIG = {
  OPENAI_API_KEY: "sk-...",  // Get one at https://platform.openai.com/api-keys
  OPENAI_MODEL: "gpt-4o-mini",
} as const;
