import "server-only";
import { z } from "zod";

export type InputPart = { type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: "high" };
type Output = { status: string; output?: { type: string; content?: { type: string; text?: string }[] }[] };

async function respond(options: Record<string, unknown>, search = false) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error("OpenAI ist für Krileo noch nicht eingerichtet");
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(search ? 110000 : 90000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-6.3-astra", store: false, reasoning: { effort: "medium" }, ...options }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    const code = String(err?.error?.code || "")
      .replace(/[^a-z_]/gi, "")
      .slice(0, 40);
    throw new Error("Astra · OpenAI " + res.status + " " + code);
  }
  const body: Output = await res.json();
  const text = body.output
    ?.filter((x) => x.type === "message")
    .flatMap((x) => x.content ?? [])
    .filter((x) => x.type === "output_text")
    .map((x) => x.text)
    .join("\n")
    .trim();
  if (body.status !== "completed" || !text) throw new Error("Astra hat keine vollständige Antwort geliefert");
  return text;
}

export async function researchWeb(prompt: string, timezone?: string) {
  return respond(
    {
      input: prompt,
      tools: [
        {
          type: "web_search",
          ...(timezone
            ? {
                user_location: {
                  type: "approximate",
                  country: "DE",
                  region: "Baden-Württemberg",
                  city: "Metzingen",
                  timezone,
                },
              }
            : {}),
        },
      ],
      tool_choice: "required",
      max_tool_calls: timezone ? 15 : 6,
      max_output_tokens: timezone ? 12000 : 6000,
    },
    true,
  );
}

export async function structured<T extends z.ZodType>(schema: T, system: string, user: string | InputPart[], max: number) {
  const text = await respond({
    instructions: system,
    input: [{ role: "user", content: user }],
    max_output_tokens: max,
    text: {
      format: {
        type: "json_schema",
        name: "krileo_social",
        strict: true,
        schema: z.toJSONSchema(schema, { target: "draft-7" }),
      },
    },
  });
  const result = schema.safeParse(JSON.parse(text));
  if (!result.success) throw new Error("Astra hat ein ungültiges Format geliefert");
  return result.data;
}
