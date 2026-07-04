import Anthropic from "@anthropic-ai/sdk";
import { NextRequest } from "next/server";

// ---------------------------------------------------------------------------
// Rate limiter and prompt builder — imported from shared utils
// ---------------------------------------------------------------------------
import { isRateLimited, buildPrompt, rateLimitMap } from "@/lib/routeUtils";

const anthropic = new Anthropic();

// Observed generation speed on claude-sonnet-4-5 is ~33 tokens/sec for this
// prompt style — a real 3-day request took 45s to produce ~1,500 of a
// possible 4,096 tokens. These numbers keep worst-case generation time
// under STREAM_TIMEOUT_MS even at a conservative ~25 tokens/sec.
const BASE_MAX_TOKENS = 1400; // covers summary matrix, weather, getting-there
const MAX_TOKENS_PER_DAY = 650; // per day-by-day detail section
const MAX_TOKENS_CAP = 5000; // ceiling so trips >14 days can't blow the timeout

const STREAM_TIMEOUT_MS = 200 * 1000;

// Must exceed STREAM_TIMEOUT_MS with margin — Vercel hard-kills the function
// at this many seconds, before our own graceful abort/error message can fire.
// Hobby plan's hard ceiling is 300s, so this leaves ~40s of buffer.
export const maxDuration = 260;

// ---------------------------------------------------------------------------
// POST /api/generate-itinerary
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

  if (await isRateLimited(ip)) {
    return new Response(
      JSON.stringify({ error: "Too many requests. Please wait 15 minutes before trying again." }),
      { status: 429, headers: { "Content-Type": "application/json" } }
    );
  }

  let params: {
    destination: string;
    days: number;
    interests: string;
    budget: string;
    departureCity: string;
    stayArea: string;
    arrivalDate: string;
    arrivalTime: string;
    departureDate: string;
    departureTime: string;
    groupType: string;
    pace: string;
    atmosphere: string[];
    diningStyle: string;
    beverages: string[];
    shopping: string;
    transport: string;
  };

  try {
    const body = await request.json();
    params = {
      destination: (body.destination ?? "").trim(),
      days: Math.min(Math.max(parseInt(body.days ?? "3", 10), 1), 14),
      interests: (body.interests ?? "").trim(),
      budget: (body.budget ?? "mid-range").trim(),
      departureCity: (body.departureCity ?? "").trim(),
      stayArea: (body.stayArea ?? "").trim(),
      arrivalDate: (body.arrivalDate ?? "").trim(),
      arrivalTime: (body.arrivalTime ?? "").trim(),
      departureDate: (body.departureDate ?? "").trim(),
      departureTime: (body.departureTime ?? "").trim(),
      groupType: (body.groupType ?? "").trim(),
      pace: (body.pace ?? "").trim(),
      atmosphere: Array.isArray(body.atmosphere) ? body.atmosphere.map(String) : [],
      diningStyle: (body.diningStyle ?? "").trim(),
      beverages: Array.isArray(body.beverages) ? body.beverages.map(String) : [],
      shopping: (body.shopping ?? "").trim(),
      transport: (body.transport ?? "").trim(),
    };
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request body." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!params.destination) {
    return new Response(JSON.stringify({ error: "destination is required." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const abortController = new AbortController();
      const timeout = setTimeout(() => abortController.abort(), STREAM_TIMEOUT_MS);

      try {
        const maxTokens = Math.min(
          BASE_MAX_TOKENS + MAX_TOKENS_PER_DAY * params.days,
          MAX_TOKENS_CAP
        );

        const anthropicStream = anthropic.messages.stream(
          {
            model: "claude-sonnet-4-5",
            max_tokens: maxTokens,
            messages: [{ role: "user", content: buildPrompt(params) }],
          },
          { signal: abortController.signal }
        );

        for await (const chunk of anthropicStream) {
          if (
            chunk.type === "content_block_delta" &&
            chunk.delta.type === "text_delta"
          ) {
            controller.enqueue(new TextEncoder().encode(chunk.delta.text));
          }
        }
        controller.close();
      } catch (error) {
        const message = abortController.signal.aborted
          ? "The itinerary took too long to generate. Please try again."
          : error instanceof Anthropic.APIError
            ? `Anthropic API error: ${error.status}`
            : "An unexpected error occurred.";
        controller.enqueue(new TextEncoder().encode(`\n\nError: ${message}`));
        controller.close();
      } finally {
        clearTimeout(timeout);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
