# Trip Engineer — Product Specification

**Version:** 1.0  
**Status:** MVP complete, pre-public  
**Last updated:** June 2026

---

## 1. Product Overview

Trip Engineer is an AI-powered travel itinerary web application. Users describe their destination, travel dates, personal style preferences, and logistics — the app generates a structured, personalised itinerary via the Anthropic Claude API, streamed to the browser in real time.

### 1.1 Goals

- Generate itineraries that feel personally crafted, not generically competent
- Optimise routing and recommendations based on where the user is staying
- Surface weather context and seasonal advice without requiring an external weather API
- Keep the API key server-side at all times — never exposed to the browser
- Support EU data residency (GDPR compliance via Vercel Frankfurt `fra1` region)

### 1.2 Non-goals (current version)

- User accounts or saved itineraries
- Real-time weather data (uses Claude's training knowledge instead)
- Google Maps autocomplete for stay area
- Multi-destination itineraries
- PDF or calendar export

---

## 2. Tech Stack

| Layer | Technology | Version | Notes |
|---|---|---|---|
| Framework | Next.js | 15 | App Router, `src/` directory |
| Language | TypeScript | 5.x | strict mode |
| UI | React | 18 | Client components only (`"use client"`) |
| AI | Anthropic Claude API | — | `claude-sonnet-4-5` (not `claude-sonnet-4-20250514`) |
| Markdown | react-markdown + remark-gfm | latest | Renders itinerary output including tables |
| Styling | CSS (globals.css) | — | CSS variables, dark mode via `prefers-color-scheme` |
| Testing | Vitest | 4.x | Node environment, globals enabled |
| Git hooks | Husky | latest | Pre-commit hook runs full test suite |
| Hosting | Vercel | — | Frankfurt `fra1` region (planned) |
| Rate limiting | In-memory Map | — | Swap for Upstash Redis before production |
| Version control | GitHub | — | `main` branch, linear history |

### 2.1 Environment variables

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key — server-side only, never sent to browser |
| `UPSTASH_REDIS_REST_URL` | Planned | Upstash Redis URL for production rate limiting |
| `UPSTASH_REDIS_REST_TOKEN` | Planned | Upstash Redis token for production rate limiting |

---

## 3. Project Structure

```
trip-engineer/
├── src/
│   ├── app/
│   │   ├── page.tsx                        # SSR-disabled wrapper (use client + next/dynamic)
│   │   ├── TripEngineer.tsx                # Full UI component
│   │   ├── globals.css                     # All styles — no CSS-in-JS
│   │   ├── layout.tsx                      # Root layout, imports globals.css
│   │   └── api/
│   │       └── generate-itinerary/
│   │           └── route.ts                # POST endpoint — streaming, rate limiting
│   ├── lib/
│   │   ├── tripUtils.ts                    # calcNights, buildStylePreview, StyleForm type
│   │   └── routeUtils.ts                   # isRateLimited, buildPrompt, PromptParams type
│   └── __tests__/
│       ├── calcNights.test.ts
│       ├── buildStylePreview.test.ts
│       ├── rateLimiter.test.ts
│       ├── buildPrompt.test.ts
│       └── api.test.ts
├── .husky/
│   └── pre-commit                          # Runs npm test before every commit
├── vitest.config.ts
├── tsconfig.json                           # Includes @/ path alias → src/
├── next.config.ts                          # allowedDevOrigins for local IP testing
├── SPEC.md                                 # This file
└── COMMANDS.md                             # All dev, git and deployment commands
```

### 3.1 Key architectural decisions

**`page.tsx` is a thin SSR-disabled wrapper.** `next/dynamic` with `{ ssr: false }` ensures `TripEngineer.tsx` only ever renders client-side. This eliminates React hydration mismatches that caused silent event listener failures on mobile browsers accessing via IP address.

**All styles in `globals.css`.** Moving away from `styled-jsx` / CSS-in-JS fixed rendering failures when the app was accessed via a local IP address instead of `localhost`. `overflow: hidden` on parent containers was also removed — it created stacking contexts that swallowed touch events on mobile WebKit.

**Business logic extracted to `src/lib/`.** `calcNights`, `buildStylePreview`, `isRateLimited`, and `buildPrompt` live in shared utils files imported by both the app and the test suite. No logic duplication.

---

## 4. UI — Three-tab Form

### 4.1 Tab 1: Trip details

| Field | Type | Validation | Notes |
|---|---|---|---|
| Destination | Text input | Required, non-empty | Blocks submit if empty |
| Arrival date | Date input | Optional | Auto-calculates days when both dates set |
| Departure date | Date input | Optional | Hard error if before arrival date |
| Number of days | Select (1–14) | Auto-synced from dates | Manual override allowed |
| Budget | Select | Required | budget / mid-range / luxury |
| Interests | Textarea | Optional | Freetext, passed directly to prompt |

**Date validation rules:**
- If departure < arrival → inline hard error, submit blocked, both inputs highlighted red
- If nights(arrival, departure) ≠ selected days → inline soft warning with one-click "Set to N" fix button
- Days field auto-updates when both dates are set and the calculated nights is a valid integer 1–14

### 4.2 Tab 2: Your style (all optional)

| Section | Field | Type | Options |
|---|---|---|---|
| Who's travelling | Group type | Single-select pill | Solo, Couple, Family with kids, Group of friends |
| Pace and style | Daily pace | Single-select pill | Relaxed, Moderate, Packed |
| Pace and style | Atmosphere | Multi-select checkbox pill (max 2) | Historic, Artistic, Beach/coastal, Modern/urban, Nature, Off the beaten path |
| Food and drink | Dining style | Single-select pill | Local/casual, Mix, Special experiences, Vegetarian/vegan |
| Food and drink | Beverage preferences | Multi-select checkbox pill | Specialty coffee, Tea, Wine/local drinks, Craft beer/pubs, Non-alcoholic only, Not a priority |
| Shopping | Shopping preference | Single-select pill | Not interested, Local markets, Quality brands/flagships, Wherever looks interesting |
| Getting around | Transport preference | Single-select pill | Metro/transit, Walking, Taxis, Cycling, Hiring a car |

**Prompt preview:** A live read-only box below the fields shows how current selections translate into prompt instructions. Updates on every selection change.

**Atmosphere cap:** Selecting 2 atmosphere options dims and disables the remaining unselected ones. Deselecting one re-enables them.

### 4.3 Tab 3: Travel info (all optional)

| Field | Type | Notes |
|---|---|---|
| Departure city | Text input | Used for travel time and jet lag context in prompt |
| Approximate stay area | Text input | Neighbourhood or hotel — used for routing optimisation |
| Arrival time (local) | Time input | Day 1 activities start after this |
| Departure time (local) | Time input | Last day winds down 3 hours before this |

**Weather callout:** Informational banner explaining that Claude will include weather and seasonal advice based on destination and dates.

### 4.4 Navigation

- Generate button available on all three tabs — travel style and info are always optional
- Tab 1 → Tab 2: "Add your travel style →" link
- Tab 2 → Tab 3: "Add travel info →" link
- Back buttons on tabs 2 and 3
- Tab badges: Trip details shows ✓ when destination is filled; Your style shows "N set"; Travel info shows "N added"

---

## 5. API Route

**Endpoint:** `POST /api/generate-itinerary`  
**File:** `src/app/api/generate-itinerary/route.ts`

### 5.1 Request body

```typescript
{
  destination: string        // required
  days: number               // clamped 1–14
  interests: string          // optional
  budget: string             // "budget" | "mid-range" | "luxury"
  arrivalDate: string        // ISO date string, optional
  arrivalTime: string        // HH:MM, optional
  departureDate: string      // ISO date string, optional
  departureTime: string      // HH:MM, optional
  departureCity: string      // optional
  stayArea: string           // optional
  groupType: string          // optional style profile field
  pace: string               // optional style profile field
  atmosphere: string[]       // optional, multi-value
  diningStyle: string        // optional style profile field
  beverages: string[]        // optional, multi-value
  shopping: string           // optional style profile field
  transport: string          // optional style profile field
}
```

### 5.2 Response

- **200:** `text/plain` stream — Claude's response chunks sent as they arrive
- **400:** JSON error — missing destination or invalid body
- **429:** JSON error — rate limit exceeded

### 5.3 Rate limiting

- In-memory `Map` keyed by IP address (from `x-forwarded-for` header)
- 5 requests per IP per 15-minute window
- Window resets after `RATE_LIMIT_WINDOW_MS` (15 minutes)
- **Known limitation:** resets on every serverless cold start — replace with Upstash Redis before production

### 5.4 Prompt structure

The prompt (`buildPrompt()` in `src/lib/routeUtils.ts`) instructs Claude to produce output in three parts:

1. **Summary matrix** — a `| Day | Morning | Afternoon | Evening |` table with one row per day, using real dates if provided. Repeated at the bottom for trips over 4 days.
2. **Day-by-day detail** — `## Day N: [Theme]` headings with 3–5 activities each, including a practical tip per activity and routing notes relative to `stayArea` if provided.
3. **End sections** — Weather and practical tips (seasonal advice, packing), Getting there (transport from departure city, airport transfer).

**Conditional prompt logic:**
- `arrivalTime` set → Claude skips morning activities on Day 1 if arrival is afternoon or later
- `departureTime` set → Claude winds down last day 3 hours before departure
- `stayArea` set → Claude adds walking/transit distances relative to the stay area
- `transport: "transit"` → Claude names specific Metro lines and stops (only if destination has good public transport)
- `beverages: ["nonalcoholic"]` → Claude avoids recommending bars and pubs
- `shopping: "none"` → Claude omits all shopping suggestions

---

## 6. Test Suite

**Framework:** Vitest 4.x  
**Environment:** Node  
**Config:** `vitest.config.ts` at project root  
**Test location:** `src/__tests__/`  
**Run command:** `npm test` (alias for `vitest run`)

### 6.1 Test files

| File | Function under test | Tests |
|---|---|---|
| `calcNights.test.ts` | `calcNights()` in `tripUtils.ts` | 15 |
| `buildStylePreview.test.ts` | `buildStylePreview()` in `tripUtils.ts` | 23 |
| `rateLimiter.test.ts` | `isRateLimited()` in `routeUtils.ts` | 9 |
| `buildPrompt.test.ts` | `buildPrompt()` in `routeUtils.ts` | 30 |
| `api.test.ts` | Input validation rules + prompt output sanity | 24 |
| **Total** | | **101** |

### 6.2 Coverage areas

**`calcNights`:** Valid ranges, single day, month/year boundaries, reversed dates (returns negative), empty strings (returns null), invalid strings (returns null), partial date strings (JavaScript parses YYYY-MM as valid).

**`buildStylePreview`:** Each group type, each pace label, single and multi-value atmosphere, each dining style, beverages (multi-select including `none` exclusion), shopping (`none` exclusion), transport. Full Madrid traveller profile integration test.

**`isRateLimited`:** First request allowed, increments counter, allows up to max, blocks at max, keeps blocking, window reset after expiry (using `vi.useFakeTimers`), independent tracking per IP.

**`buildPrompt`:** Destination and days always present, fallback interests, travel logistics section only appears when fields are set, style profile section only appears when fields are set, each style field maps to correct prompt instruction, matrix row count matches days, dated rows when arrivalDate set, departure row when departureDate set, repeat matrix for trips > 4 days, weather section always present, travel month derived from arrivalDate. Full Madrid profile integration test.

**`api` (validation rules):** Destination required, days clamped 1–14, budget defaults, array fields default to empty, date validation logic (reversed dates, mismatch detection). Prompt output sanity (no undefined/null in output, structure headings always present).

### 6.3 What is not tested

- React component rendering (PillGroup, CheckGroup, tab switching) — covered by manual device testing
- Streaming API response — integration test territory, requires live Anthropic API
- CSS rendering and mobile touch behaviour — manual testing only

---

## 7. Git Workflow

### 7.1 Branch strategy

Single `main` branch. All work committed directly to main at MVP stage. Feature branches to be introduced before team collaboration.

### 7.2 Pre-commit hook (Husky)

`.husky/pre-commit` runs `npm test` before every commit. If any test fails the commit is blocked. This ensures broken logic cannot reach the repository.

### 7.3 Commit message convention

```
type: description

Types:
  feat     — new feature
  fix      — bug fix
  refactor — code restructure, no behaviour change
  test     — test additions or corrections
  chore    — tooling, config, dependencies
  deploy   — deployment configuration
```

### 7.4 Commit history (as of spec creation)

```
34f7493  chore: add husky pre-commit hook to run tests before commit
5f122f6  feat: style profile tab, date validation, summary matrix, mobile fixes, SSR disabled
8e77db4  fix: move styles from styled-jsx to globals.css to fix IP address rendering
ce9e3d8  feat: add traveller style profile tab with beverage, shopping and transport preferences
54027dc  fix: render markdown tables with remark-gfm plugin and table styles
fce972d  fix: date validation, mismatch warning, move dates to tab 1
75b0a3a  feat: add travel info tab with streaming itinerary and weather tips
5a2ea85  fresh start
52c3937  Initial commit from Create Next App
```

---

## 8. Known Limitations and Planned Improvements

### 8.1 Before public launch (Phase 2)

| Item | Priority | Notes |
|---|---|---|
| Vercel deploy | High | Frankfurt `fra1` region lock via `vercel.json` |
| Upstash Redis rate limiter | High | Replace in-memory limiter — resets on cold start |
| `vercel.json` function timeout | High | Set `maxDuration: 30` — default 10s clips long itineraries |
| `AbortController` in route.ts | High | 45-second safety cutoff — prevents runaway requests on any platform |
| Environmentalise `next.config.ts` | Medium | Make `allowedDevOrigins` conditional on `NODE_ENV === "development"` |
| HTTPS | Resolved on deploy | Vercel provides HTTPS by default |

### 8.2 Phase 2 product improvements

| Item | Priority | Notes |
|---|---|---|
| Pacing arc | Medium | Prompt improvement — ease into day 1, build intensity mid-trip, decompress before departure |
| Rainy day contingency tips | Medium | One indoor alternative per day's outdoor-heavy activities |
| Better traveller profiling | Medium | Transport shown conditionally based on destination's transit quality |
| Dinner on last evening | Low | Prompt always closes last full evening with a meal recommendation |

### 8.3 Technical debt

| Item | Notes |
|---|---|
| In-memory rate limiter | Not production-safe — resets on every serverless cold start |
| No error boundary | React error boundary not yet implemented around the form |
| No loading skeleton | Form card shows blank placeholder during SSR-disabled mount |
| `allowedDevOrigins` hardcoded | `192.168.68.51` hardcoded in `next.config.ts` — to be made conditional on `NODE_ENV === "development"` (Phase 2) |

---

## 9. Design Principles

These principles guided MVP decisions and should guide future development.

**Wireframe before code.** All UI changes are reviewed as wireframes before implementation begins. No building from a verbal description alone.

**Prompt engineering is a first-class concern.** The prompt is as important as the UI. Changes to prompt structure go through the same review as UI changes.

**Optional fields should stay optional.** Every field added to the form must have a clean no-op path — the prompt must produce valid output whether or not the field is filled.

**Test the logic, not the framework.** Unit tests cover pure functions. React component behaviour and CSS rendering are validated manually on real devices.

**One source of truth.** Business logic lives in `src/lib/`. The UI and API route import from there — they do not redefine functions.

**Styles in CSS, not JavaScript.** `styled-jsx` and CSS-in-JS caused rendering failures on non-localhost origins. All styles live in `globals.css`.
