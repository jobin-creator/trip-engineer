import Anthropic from "@anthropic-ai/sdk";
import { NextRequest } from "next/server";

// ---------------------------------------------------------------------------
// Rate limiter and prompt builder — imported from shared utils
// ---------------------------------------------------------------------------
import {
  isRateLimited,
  buildPrompt,
  buildSystemPrompt,
  rateLimitMap,
  PromptParams,
  MAX_REFINEMENT_FREETEXT_LENGTH,
} from "@/lib/routeUtils";

const anthropic = new Anthropic();

// Observed generation speed on claude-sonnet-4-5 was ~33 tokens/sec for this
// prompt style — a real 3-day request took 45s to produce ~1,500 of a
// possible 4,096 tokens. claude-sonnet-5-5 uses a newer tokenizer that takes
// ~30% more tokens for the same text, so these budgets are scaled up from
// the original claude-sonnet-4-5 numbers to keep the same effective content
// capacity; re-measure if trips start getting cut short.
const BASE_MAX_TOKENS = 1800; // covers summary matrix, weather, getting-there
const MAX_TOKENS_PER_DAY = 850; // per day-by-day detail section
const MAX_TOKENS_CAP = 6500; // ceiling so trips >14 days can't blow the timeout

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

  if (await isRateLimited("generate", ip)) {
    return new Response(
      JSON.stringify({ error: "Too many requests. Please wait 15 minutes before trying again." }),
      { status: 429, headers: { "Content-Type": "application/json" } }
    );
  }

  let params: PromptParams;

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
      refinement: {
        chips: Array.isArray(body.refinement?.chips)
          ? body.refinement.chips.map(String).slice(0, 3)
          : [],
        freetext: (body.refinement?.freetext ?? "").trim().slice(0, MAX_REFINEMENT_FREETEXT_LENGTH),
      },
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
            model: "claude-sonnet-5-5",
            max_tokens: maxTokens,
            // Thinking defaults to adaptive at "high" effort on this model;
            // "low" keeps latency/cost close to the non-thinking behaviour
            // this budget and timeout were originally tuned around.
            output_config: { effort: "low" },
            system: buildSystemPrompt(),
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
