---
name: explore-changes
description: Change-driven exploratory testing. Read what changed on this branch, work out which behavior is new or at risk, explore only that in the Playwright MCP browser and the API, and report what the branch's tests don't cover. Use before a PR, or when asked what a change might have broken.
argument-hint: [base ref, default main; or a PR number]
---

Explore the behavior this branch changes. Base: $ARGUMENTS (default `main`; if it's a number, use `gh pr diff <n>` instead of git).

The point is to test what the diff makes risky, not to run a fixed checklist. If the diff gives nothing to explore, say so and stop.

## 1. Read the change
- Gather the diff: `git diff --merge-base <base>` (committed and uncommitted), plus `git status --short` for new files.
- Sort the changed files into three groups:
  - **Behavior:** `app/`. This is what gets explored.
  - **Tests:** `tests/`, `src/`, `perf/`. These show what the author already thought to check.
  - **Other:** docs and config. Ignore these unless they change how the app runs (ports, Docker, env).
- **No behavior change** (only tests, docs or config): report "No app behavior changed. Nothing to explore." and stop. To check test-only changes, suggest the `test-reviewer` agent instead.

## 2. Build a change map
For each behavior change, write one row:
`Change (file:lines) | What behaves differently now | Neighbors that could break | Tests in this diff that cover it`

**Neighbors** are what the diff doesn't touch but depends on the changed code. For example:
- A validation rule feeds the UI error text, the `aria-invalid` and focus handling, and the live-region announcement.
- A slot or date change feeds `/api/slots`, the UI time list, the double-booking (409) path, and the k6 script's random slots.
- A response-shape change feeds the privacy rule (the date of birth must never be returned), the typed client and the UI confirmation text.

## 3. Write charters: at most 3, ranked by risk
Each charter is one sentence tied to a row of the map: "Explore <changed behavior> through <UI / API / keyboard> to find <the specific risk>."
Prioritize changed behavior that **no test in the diff covers**, then neighbors.
Show the map and charters to the user before exploring.

## 4. Explore against the branch's code
- The app must be built from this working tree. If `http://localhost:3000/api/health` already answers, it may be running older code. Ask the user to stop it rather than exploring a stale build. Otherwise, start `npm run app` in the background and remember you started it.
- Use the `playwright` MCP tools for the UI (`browser_snapshot` after each step for labels, `aria-invalid`, focus and live-region text). Use Playwright's API client or `curl` for API probes. Check `browser_console_messages` and `browser_network_requests` after each action.
- Spend about 10 actions per charter. Let what you see choose the next action, and follow up on anything surprising. Stay on `localhost:3000`, and use only made-up patient data.

## 5. Report
1. A **coverage table**: `Change | Covered by tests in this diff? | Explored: OK / BUG / QUESTION | Gap`.
2. For each **BUG**, the steps to reproduce, expected and actual results, severity, and the diff lines most likely at fault. Don't fix the app.
3. A one-line verdict: *ready*, *ready with gaps noted*, or *not ready*.

## 6. Close the gaps: only with the user's yes
- Draft tests for the gaps, following CLAUDE.md (fixtures, page-object locators, `aBooking()`/`freshDay()`, `invalidCases` rows). Generated MCP code is a starting point only.
- First stop the app you started in step 4, then run `npm run typecheck` and the affected project with `--repeat-each=3`. The explored app still holds the session's bookings, which would collide with test data.
- A test that exposes a real bug gets `test.fail()` and a comment pointing to the bug report.
