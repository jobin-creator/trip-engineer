# CLAUDE.md — Trip Engineer

> This file is read automatically by Claude Code at session start.
> Full spec lives in Specs/SPEC.md. Read that before making any changes.


---

## Who I am

Software development manager based in Dublin, Ireland. Returning to coding after 10 years away — comfortable with concepts, need guidance on implementation. Strong TPM and distributed systems background.

- **Machine:** Mac M4 16GB
- **Editor:** VS Code
- **Time available:** ~5 hrs/week
- **Goal:** Get MVP live, validate with real users, then grow

---

## What Trip Engineer is

An AI-powered travel itinerary web app. Users fill in a three-tab form describing their destination, travel style, and logistics. The app calls the Anthropic Claude API and streams a structured, personalised itinerary back to the browser in real time.

**Live at:** Not yet deployed (Phase 2)  
**Repo:** GitHub — `main` branch, linear history  
**Local path:** `~/Documents/trip-engineer`

---

## Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 15 | App Router, `src/` directory |
| Language | TypeScript | strict mode |
| UI | React 18 | Client-side only (`"use client"`) |
| AI | Anthropic Claude API | Model: `claude-sonnet-4-5` |
| Styling | `globals.css` | No CSS-in-JS — caused mobile rendering bugs |
| Testing | Vitest 4.x | 101 tests across 5 files, all passing |
| Git hooks | Husky | Pre-commit runs full test suite |
| Hosting | Vercel (planned) | Frankfurt `fra1` — EU/GDPR |
| Rate limiting | In-memory Map | Replace with Upstash Redis before production |

---
## Current state

MVP is complete and working on both localhost and local network IP.

- Three-tab form: Trip details, Your style, Travel info
- Streaming itinerary generation via Anthropic SDK
- Summary matrix table (Day × Morning/Afternoon/Evening)
- Traveller style profile (group type, pace, atmosphere, dining, beverages, shopping, transport)
- Date validation with hard error and soft mismatch warning
- Dark mode, mobile responsive
- 101 passing tests across 5 files (Vitest)
- Husky pre-commit hook blocks commits on test failure
- Business logic in src/lib/ — imported by both app and tests

Full technical detail, architectural decisions, and Phase 2 roadmap in Specs/SPEC.md.

## Project structure

```
src/
├── app/
│   ├── page.tsx                  # SSR-disabled wrapper (use client + next/dynamic ssr:false)
│   ├── TripEngineer.tsx          # Full UI — 3-tab form, streaming result display
│   ├── globals.css               # All styles
│   ├── layout.tsx                # Root layout, imports globals.css
│   └── api/generate-itinerary/
│       └── route.ts              # POST endpoint — streaming, rate limiting
├── lib/
│   ├── tripUtils.ts              # calcNights, buildStylePreview, StyleForm type
│   └── routeUtils.ts             # isRateLimited, buildPrompt, PromptParams type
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
Group type, daily pace, atmosphere (multi-select max 2), dining style, beverage preferences (multi-select), shopping preference, transport preference. Live prompt preview shows how selections translate into instructions for Claude.

**Tab 3 — Travel info** (all optional)
Departure city, approximate stay area (neighbourhood or hotel), arrival time, departure time. Claude uses stay area to optimise routing. Arrival/departure times adjust what Claude schedules on day 1 and the last day.

---

## How the API works

`POST /api/generate-itinerary` — Next.js App Router route, server-side only.

- Validates destination (required), clamps days to 1–14
- Rate limits: 5 requests per IP per 15-minute window
- Calls `claude-sonnet-4-5` via Anthropic SDK streaming
- Returns `text/plain` stream — browser reads chunks as they arrive
- `ANTHROPIC_API_KEY` lives in `.env.local` — never sent to browser

**Prompt output structure:**
1. Summary matrix table — Day × Morning/Afternoon/Evening
2. Day-by-day detail with activities, practical tips, routing notes
3. Weather and seasonal advice, Getting there section

---

## Test suite

101 tests, 5 files, all passing. Run with `npm test`.

Pure functions only — `calcNights`, `buildStylePreview`, `isRateLimited`, `buildPrompt`, and API input validation rules. React components and CSS tested manually on real devices.

Husky pre-commit hook blocks any commit where tests fail.

---

## Key architectural decisions (and why)

**`page.tsx` is a thin SSR-disabled wrapper.** React hydration mismatches caused tab buttons to silently lose their event listeners on mobile browsers accessing via local IP. `next/dynamic` with `ssr: false` fixes this by skipping server rendering entirely for the interactive form.

**All styles in `globals.css`, no CSS-in-JS.** `styled-jsx` with `overflow: hidden` on parent containers created stacking contexts that swallowed touch events on mobile WebKit. Moving to a plain CSS file fixed both the rendering and the touch issues.

**Business logic in `src/lib/`.** `calcNights`, `buildStylePreview`, `isRateLimited`, and `buildPrompt` are extracted into shared utils imported by both the app and the test suite. No duplication.

---

## Coding style preferences

- Explain what each file does before showing the code
- One file at a time with exact path
- Wireframe before any UI changes
- Spec (`SPEC.md`) is the source of truth — check it before proposing changes
- Commit messages follow conventional commits (`feat:`, `fix:`, `chore:`, etc.)

---

## What's next (Phase 2)

1. Vercel deploy + `vercel.json` with `fra1` region lock and `maxDuration: 30`
2. Upstash Redis rate limiter (replaces in-memory Map)
3. Environmentalise `next.config.ts` — make `allowedDevOrigins` conditional on `NODE_ENV`
4. `AbortController` timeout in `route.ts` — 45-second safety cutoff for long streams
5. Pacing arc prompt improvement
6. Rainy day contingency tips

---

## Environment variables

| Variable | Required | Where |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | `.env.local` locally, Vercel dashboard in production |
| `UPSTASH_REDIS_REST_URL` | Planned | Vercel dashboard |
| `UPSTASH_REDIS_REST_TOKEN` | Planned | Vercel dashboard |
