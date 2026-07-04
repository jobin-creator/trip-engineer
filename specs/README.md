# Specs

This folder holds the specs that describe Trip Engineer — what it is, how it's built, and how new features should be specified before implementation.

## Files in this folder

- **[BRIEF.md](BRIEF.md)** — Quick-context primer. Paste it into any AI assistant to get up to speed instantly: who the user is, tech stack, project structure, the three-tab form, how the API works, and what's next (Phase 2). Start here for a fast overview.
- **SPEC.md** — Full product specification. The source of truth for detailed behaviour: field-by-field UI tables, API request/response shape, rate-limiting rules, prompt-building conditional logic, test coverage, git workflow, and the prioritized Phase 2 / known-limitations list. Check this before proposing any change.

## Project context

- Trip Engineer is an AI-powered travel itinerary app (Next.js 15, App Router, TypeScript, Anthropic Claude API).
- Preserve the current app architecture and existing UX patterns.
- Prioritize mobile-friendly, clear, and resilient behaviour.
- Follow a wireframe-first and spec-driven approach — no building from a verbal description alone.

## Adding a new feature spec

Create a new `<feature-name>.spec.md` file in this folder using the structure below before starting implementation.

0. **Project context** — restate the points above as they apply to this feature.
1. **Goal** — what user problem or product outcome this feature solves.
2. **Context** — relevant existing behaviour, UI, or API boundaries (check `SPEC.md`).
3. **Inputs** — required and optional data the feature consumes.
4. **Rules** — business and product rules that must always hold.
5. **Expected behaviour** — what the system should do for valid and invalid inputs.
6. **Edge cases** — important corner cases and failure states.
7. **Acceptance criteria** — clear, testable statements that define completion.

Once a feature spec is implemented, fold any lasting architectural or behavioural facts back into `SPEC.md` so it stays the single source of truth.
