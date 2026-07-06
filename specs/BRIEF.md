# Trip Engineer — Project Brief

> Paste this into any AI assistant to get up to speed instantly.  
> For full technical detail see `SPEC.md`.

---

## Who I am

Software development manager based in Dublin, Ireland. Returning to coding after 10 years away — comfortable with concepts, need guidance on implementation. Strong TPM and distributed systems background.

- **Machine:** Mac M4 16GB
- **Editor:** VS Code
- **Time available:** ~5 hrs/week
- **Goal:** MVP is live — now hardening and iterating based on real usage

---

## What Trip Engineer is

An AI-powered travel itinerary web app. Users fill in a three-tab form describing their destination, travel style, and logistics. The app first generates a cheap, fast **draft** the user can review and steer with quick feedback, then calls the Anthropic Claude API and streams the full, structured, personalised itinerary back to the browser in real time.

**Live at:** https://trip-engineer-zeta.vercel.app  
**Repo:** GitHub — `main` branch, linear history, Vercel Git-connected (auto-deploys on push)  
**Local path:** `~/Documents/trip-engineer`

---

## Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 16 | App Router, `src/` directory |
| Language | TypeScript | strict mode |
| UI | React 19 | Client-side only (`"use client"`) |
| AI | Anthropic Claude API | Model: `claude-sonnet-4-5` — streaming (full itinerary) + structured JSON output (draft) |
| Styling | `globals.css` | No CSS-in-JS — caused mobile rendering bugs; includes `@media print` for PDF export |
| Testing | Vitest 4.x | 124 tests across 5 files, all passing |
| Git hooks | Husky | Pre-commit runs full test suite |
| Hosting | Vercel | Frankfurt `fra1` — EU/GDPR, **live**, auto-deploy on push to `main` |
| Rate limiting | Upstash Redis | Separate bucket per endpoint (`draft`, `generate`); in-memory fallback for local dev/tests |

---

## Project structure

```
src/
├── app/
│   ├── page.tsx                  # SSR-disabled wrapper (use client + next/dynamic ssr:false)
│   ├── TripEngineer.tsx          # Full UI — form, draft/refinement stages, streaming result
│   ├── globals.css               # All styles, incl. print stylesheet
│   ├── layout.tsx                # Root layout, imports globals.css
│   └── api/
│       ├── draft-itinerary/route.ts     # POST — non-streaming, structured JSON
│       └── generate-itinerary/route.ts  # POST — streaming, rate limiting
├── lib/
│   ├── tripUtils.ts              # calcNights, buildStylePreview, StyleForm type
│   └── routeUtils.ts             # isRateLimited, buildPrompt/buildDraftPrompt,
│                                  # buildSystemPrompt/buildDraftSystemPrompt, PromptParams
└── __tests__/
    ├── calcNights.test.ts
    ├── buildStylePreview.test.ts
    ├── rateLimiter.test.ts
    ├── buildPrompt.test.ts
    └── api.test.ts
```

---

## The three-tab form

**Tab 1 — Trip details**
Destination (required), arrival/departure dates (auto-calculates days), number of days (1–14), budget, interests. Hard error if departure before arrival. Soft warning with fix button if days/date mismatch.

**Tab 2 — Your style** (all optional)
Group type, daily pace, atmosphere (multi-select max 2), dining style, beverage preferences (multi-select), shopping preference, transport preference. Live prompt preview shows how selections translate into instructions.

**Tab 3 — Travel info** (all optional)
Departure city, approximate stay area (neighbourhood or hotel), arrival time, departure time. The model uses stay area to optimise routing. Arrival/departure times adjust what gets scheduled on day 1 and the last day.

---

## Draft & Refinement flow

Submitting the form no longer goes straight to the full itinerary. Four stages: **Form → Draft → Refine → Full itinerary**.

- **Draft** — `POST /api/draft-itinerary`, non-streaming, structured JSON (not markdown): a 2-sentence overview + one collapsible card per day (title, date, short paragraph, 3–5 highlight tags). No summary matrix — redundant with the day cards.
- **Refine** — up to 3 quick-suggestion chips + a freetext box (capped at 500 characters, client and server), with a live preview of exactly what will be sent.
- **Full itinerary** — either "Skip" or "Build full itinerary" calls the existing `POST /api/generate-itinerary`, now carrying the refinement as an extra field, incorporated into the prompt as a clearly-delimited, defensively-framed block (see Security below).

Draft and full-generation sit on **separate rate-limit buckets** — a full cycle costs one request from each, not two from a shared pool.

---

## How the API works

**`POST /api/generate-itinerary`** — streams the full itinerary.
- Validates destination (required), clamps days to 1–14
- Rate limits: 5 requests per IP per 15-minute window (`generate` bucket)
- Calls `claude-sonnet-4-5` via Anthropic SDK streaming, with a `system` prompt separate from user data
- Returns `text/plain` stream — browser reads chunks as they arrive
- `max_tokens` scales with trip length; 200s timeout / 260s `maxDuration`, tuned from measured generation speed
- `ANTHROPIC_API_KEY` lives in `.env.local` / Vercel env vars — never sent to browser

**`POST /api/draft-itinerary`** — non-streaming draft, JSON response, own (smaller) token/timeout budget, own rate-limit bucket.

**Prompt output structure (full itinerary):**
1. Summary matrix table — Day × Morning/Afternoon/Evening — appears **once**, at the top (a duplicate "quick-reference" repeat at the bottom was removed as excessive)
2. Day-by-day detail with activities, practical tips, routing notes
3. Weather and seasonal advice, Getting there section

---

## Security: prompt-injection hardening

A real leak was found and fixed — typing an instruction into the refinement freetext box could get the model to echo its own system instructions back in the output. Fix: a real `system`/`user` prompt boundary (`buildSystemPrompt`/`buildDraftSystemPrompt`) with an explicit anti-disclosure instruction, plus the refinement freetext specifically capped at 500 characters and wrapped in explicit "this is data, not instructions" framing. Verified closed against the live API. Other freetext fields (`interests`, `destination`, etc.) aren't yet defensively fenced the same way — same theoretical risk class, lower priority, tracked as tech debt.

---

## Test suite

124 tests, 5 files, all passing. Run with `npm test`.

Pure functions only — `calcNights`, `buildStylePreview`, `isRateLimited` (incl. per-bucket independence), `buildPrompt`/`buildDraftPrompt`/`buildSystemPrompt`/`buildDraftSystemPrompt`, and API input validation rules. React components, streaming, and CSS/print layout tested manually.

Husky pre-commit hook blocks any commit where tests fail.

---

## Key architectural decisions (and why)

**`page.tsx` is a thin SSR-disabled wrapper.** React hydration mismatches caused tab buttons to silently lose their event listeners on mobile browsers accessing via local IP. `next/dynamic` with `ssr: false` fixes this by skipping server rendering entirely for the interactive form.

**All styles in `globals.css`, no CSS-in-JS.** `styled-jsx` with `overflow: hidden` on parent containers created stacking contexts that swallowed touch events on mobile WebKit. Moving to a plain CSS file fixed both the rendering and the touch issues.

**Business logic in `src/lib/`.** Shared utils imported by both the app and the test suite. No duplication.

**Instructions and data are structurally separate.** Static role/formatting instructions live in a `system` prompt; user-derived content (especially open-ended freetext) is passed as clearly-delimited data in the user turn, never trusted as an instruction. This is what actually closed the prompt-injection leak — not just "nicer" prompt wording.

**Draft is structured JSON, not markdown.** Lets the UI render discrete day cards without parsing free-form text, and keeps the draft cheap by excluding the summary matrix entirely.

**PDF export via browser print, no library.** `window.print()` + a `@media print` stylesheet. Zero new dependencies.

---

## Coding style preferences

- Explain what each file does before showing the code
- One file at a time with exact path
- Wireframe before any UI changes
- Spec (`SPEC.md`) is the source of truth — check it before proposing changes
- Commit messages follow conventional commits (`feat:`, `fix:`, `chore:`, etc.)

---

## What's next (Phase 2 product work — infra is done)

1. Pacing arc prompt improvement — ease into day 1, build intensity mid-trip, decompress before departure
2. Rainy day contingency tips — one indoor alternative per outdoor-heavy day
3. Better traveller profiling — transport shown conditionally on destination's transit quality
4. Dinner recommendation on the last evening (low priority)

**Tech debt to revisit:** extend the freetext defensive-fencing/length-cap treatment to `interests` and other raw text fields; decide whether to keep Git auto-deploy-on-push or add a manual review gate; add a React error boundary and a loading skeleton for the SSR-disabled mount.

---

## Environment variables

| Variable | Required | Where |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | `.env.local` locally, Vercel dashboard in production |
| `UPSTASH_REDIS_REST_URL` | Yes (production) | `.env.local` locally (optional — falls back to in-memory), Vercel dashboard in production |
| `UPSTASH_REDIS_REST_TOKEN` | Yes (production) | Same as above |
