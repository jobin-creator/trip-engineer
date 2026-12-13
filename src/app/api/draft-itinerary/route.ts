import Anthropic from "@anthropic-ai/sdk";
import { NextRequest } from "next/server";
import {
  isRateLimited,
  buildDraftPrompt,
  buildDraftSystemPrompt,
  DRAFT_ITINERARY_SCHEMA,
  DraftItinerary,
  PromptParams,
} from "@/lib/routeUtils";

const anthropic = new Anthropic();

// Draft output is a fraction of the full itinerary's size (no day-by-day
// detail, no weather/getting-there sections, no matrix table) — smaller
// token/time budget than the full endpoint, but with the same measured
// ~25-33 tokens/sec margin methodology (worst case DRAFT_MAX_TOKENS_CAP at
// 25 tok/s is ~88s, so give real headroom above that rather than guessing).
// Scaled up ~30% from the original claude-sonnet-4-5 numbers for
// claude-sonnet-5-5's newer, less efficient tokenizer.
const DRAFT_BASE_MAX_TOKENS = 390;
const DRAFT_MAX_TOKENS_PER_DAY = 195;
const DRAFT_MAX_TOKENS_CAP = 2860;
const DRAFT_TIMEOUT_MS = 100 * 1000;
export const maxDuration = 130;

// ---------------------------------------------------------------------------
// POST /api/draft-itinerary
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

  if (await isRateLimited("draft", ip)) {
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
      refinement: { chips: [], freetext: "" }, // irrelevant at draft time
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

  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), DRAFT_TIMEOUT_MS);

  try {
    const maxTokens = Math.min(
      DRAFT_BASE_MAX_TOKENS + DRAFT_MAX_TOKENS_PER_DAY * params.days,
      DRAFT_MAX_TOKENS_CAP
    );

    const message = await anthropic.messages.create(
      {
        model: "claude-sonnet-5-5",
        max_tokens: maxTokens,
        system: buildDraftSystemPrompt(),
        messages: [{ role: "user", content: buildDraftPrompt(params) }],
        output_config: {
          // Thinking defaults to adaptive at "high" effort on this model;
          // "low" keeps latency/cost close to the non-thinking behaviour
          // this budget and timeout were originally tuned around.
          effort: "low",
          format: { type: "json_schema", schema: DRAFT_ITINERARY_SCHEMA },
        },
      },
      { signal: abortController.signal }
    );

    const textBlock = message.content.find((block) => block.type === "text");
    if (!textBlock) {
      throw new Error("No text content in draft response.");
    }

    const draft = JSON.parse(textBlock.text) as DraftItinerary;

    return new Response(JSON.stringify(draft), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const message = abortController.signal.aborted
      ? "The draft took too long to generate. Please try again."
      : error instanceof Anthropic.APIError
        ? `Anthropic API error: ${error.status}`
        : "Could not read the draft response. Please try again.";
    return new Response(JSON.stringify({ error: message }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  } finally {
    clearTimeout(timeout);
  }
}
