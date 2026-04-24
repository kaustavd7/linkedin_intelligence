// src/ai/handler.ts
// Deploy as a Cloudflare Worker, Vercel Edge Function, or Express route.
// Never expose your OpenAI key to the browser — this is the server-side proxy.
//
// Required environment variables:
//   OPENAI_API_KEY   — your OpenAI secret key
//   ALLOWED_ORIGIN   — your extension's chrome-extension://<id> origin (no trailing slash)

import type { AIResponseItem } from "./scorer";
import { parseAIResponse } from "./scorer";

export interface Env {
  OPENAI_API_KEY: string;
  ALLOWED_ORIGIN: string;
}

interface OpenAIResponse {
  choices: Array<{ message: { content: string } }>;
}

// Cloudflare Worker fetch handler
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Server-side origin guard — reject requests that don't come from the extension.
    // CORS headers alone only protect browser reads; this blocks the request entirely.
    const origin = request.headers.get("Origin") ?? "";
    if (env.ALLOWED_ORIGIN && origin !== env.ALLOWED_ORIGIN) {
      return new Response("Forbidden", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      return corsResponse(new Response(null, { status: 204 }), env);
    }

    if (request.method !== "POST") {
      return corsResponse(new Response("Method not allowed", { status: 405 }), env);
    }

    try {
      const body = await request.json() as { prompt?: string };
      if (!body.prompt) {
        return corsResponse(new Response("Missing prompt", { status: 400 }), env);
      }

      const raw = await callOpenAI(body.prompt, env.OPENAI_API_KEY);
      const results: AIResponseItem[] = parseAIResponse(raw);

      return corsResponse(
        new Response(JSON.stringify({ results }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
        env
      );
    } catch (err) {
      console.error("[LI-Intel proxy] error:", err);
      return corsResponse(new Response("Internal server error", { status: 500 }), env);
    }
  },
};

async function callOpenAI(prompt: string, apiKey: string): Promise<string> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.2,
      response_format: { type: "json_object" }, // Prevents markdown fences in output
      messages: [
        {
          role: "system",
          content: "You are a precise analyst. Always respond with valid JSON only. No markdown, no explanations.",
        },
        { role: "user", content: prompt },
      ],
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OpenAI error ${response.status}: ${text}`);
  }

  const data = await response.json() as OpenAIResponse;
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("OpenAI returned an empty response");
  return content;
}

function corsResponse(response: Response, env: Env): Response {
  const headers = new Headers(response.headers);
  // If ALLOWED_ORIGIN is unset (local dev), fall back to * — never do this in production
  headers.set("Access-Control-Allow-Origin", env.ALLOWED_ORIGIN || "*");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  return new Response(response.body, { status: response.status, headers });
}
