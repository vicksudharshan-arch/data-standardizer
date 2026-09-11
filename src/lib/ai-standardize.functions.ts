import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Only column WORDING is ever sent to the AI. No row values, ever.
const Input = z.object({
  headers: z.array(z.string()).min(1).max(300),
  keywords: z.array(z.string()).min(1).max(300),
});

export type AiSuggestion = {
  source: string;
  standard: string;
  is_new_keyword: boolean;
  reason: string;
};

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["suggestions"],
  properties: {
    suggestions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["source", "standard", "is_new_keyword", "reason"],
        properties: {
          source: { type: "string" },
          standard: { type: "string" },
          is_new_keyword: { type: "boolean" },
          reason: { type: "string" },
        },
      },
    },
  },
} as const;

export const suggestMappings = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => Input.parse(data))
  .handler(async ({ data }): Promise<{ suggestions: AiSuggestion[] }> => {
    const key = process.env["LOVABLE_API_KEY"];
    if (!key) throw new Error("AI is not configured.");

    const prompt = [
      "You standardize database/spreadsheet column names.",
      "Existing standard keywords (snake_case):",
      data.keywords.join(", "),
      "",
      "Source column wordings to map:",
      data.headers.join(" | "),
      "",
      "For every source column, return the best standard keyword.",
      "Reuse an existing keyword whenever the meaning matches; set is_new_keyword false.",
      "Only when nothing fits, propose a new snake_case keyword and set is_new_keyword true.",
      "Keep reason under 12 words. Return json.",
    ].join("\n");

    const res = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": key,
        "X-Lovable-AIG-SDK": "fetch",
      },
      body: JSON.stringify({
        model: "openai/gpt-6-astra",
        input: prompt,
        stream: true,
        reasoning: { effort: "low", summary: "auto" },
        text: {
          format: {
            type: "json_schema",
            name: "column_mappings",
            strict: true,
            schema,
          },
        },
      }),
    });

    if (!res.ok || !res.body) {
      const message = await res.text().catch(() => "");
      if (res.status === 429) throw new Error("AI is busy right now — try again in a moment.");
      if (res.status === 402)
        throw new Error("AI credits are exhausted. Add credits to keep using AI mapping.");
      throw new Error(message || `AI request failed (${res.status}).`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const event = JSON.parse(payload) as {
            type?: string;
            delta?: string;
            response?: { output_text?: string };
          };
          if (event.type === "response.output_text.delta" && typeof event.delta === "string") {
            text += event.delta;
          } else if (event.type === "response.completed" && event.response?.output_text) {
            if (!text) text = event.response.output_text;
          }
        } catch {
          /* ignore keep-alive fragments */
        }
      }
    }

    if (!text.trim()) return { suggestions: [] };

    const parsed = z
      .object({
        suggestions: z.array(
          z.object({
            source: z.string(),
            standard: z.string(),
            is_new_keyword: z.boolean(),
            reason: z.string(),
          }),
        ),
      })
      .safeParse(JSON.parse(text));

    if (!parsed.success) return { suggestions: [] };
    const allowed = new Set(data.headers);
    return {
      suggestions: parsed.data.suggestions.filter((s) => allowed.has(s.source) && s.standard),
    };
  });
