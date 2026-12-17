---
name: explore-and-draft
description: Exploratory testing session with the Playwright MCP browser. Drive the running demo app like a tester, record observations and bugs, then draft test cases that fit this repo's framework. Use when asked to explore a page, find bugs, or suggest missing tests.
argument-hint: [page or charter, e.g. "/book: error handling and keyboard use"; empty = /book]
---

Run a time-boxed exploratory session. Charter: $ARGUMENTS (default: `/book`, all behavior).

## 1. Set up
- Make sure the app is running: `GET http://localhost:3000/api/health` should return `{"status":"ok"}`. If it doesn't, start `npm run app` in the background, and remember that you started it.
- Use only the `playwright` MCP tools (`browser_navigate`, `browser_snapshot`, `browser_click`, `browser_type`, `browser_select_option`, `browser_press_key`, `browser_network_requests`, `browser_console_messages`). Stay on `http://localhost:3000`.
- Read `tests/` first, so you know what's already covered and can spend the session on what isn't.

## 2. Explore: about 15 actions, with a note after each
Use these heuristics and pick the ones the charter calls for:
- **Inputs:** empty, whitespace, max length ±1, unicode and emoji, leading zeros, impossible dates (Feb 30), today, weekends, day 90 and day 91.
- **State:** double submit, back button after booking, rebooking a cancelled slot, a slot taken in another tab (book it through the API first).
- **Accessibility:** move through the whole form with Tab and Enter only. Check after each step that `browser_snapshot` shows labels, `aria-invalid` and the live-region text.
- **Errors:** check `browser_console_messages` and `browser_network_requests` after each action for 4xx/5xx responses or JS errors.

Use only made-up patient data. Never type real personal information.

## 3. Report
Start with a session sheet:
`# | Action | Expected | Observed | Verdict (OK / BUG / QUESTION)`.

For each **BUG**, write steps to reproduce, the expected result, the actual result and the severity. Don't fix the app.

## 4. Draft tests
For each gap or bug, draft a test that follows CLAUDE.md:
- `test` comes from `src/fixtures`.
- Locators are added to the page object, not written in the spec.
- Data comes from `aBooking()` or `freshDay()`.
- Put it in the right project folder. A validation rule becomes an `invalidCases` row.

The MCP server can generate Playwright code (`--codegen typescript`). Use it as a starting point only, and rewrite it into the page-object style. Raw generated code isn't allowed in `tests/`.

Write the drafts to the spec files, then run `npm run typecheck` and the affected project with `--repeat-each=3`. Never run the tests against the app you explored: it still holds the bookings from the session, and `freshDay()`/`uniqueSlot()` hand out the same dates on every run, so tests would collide with them. Stop the app you started in step 1 first, or run the tests with `PORT=3001` set so Playwright starts a fresh app on another port. A test that fails because of a real app bug is marked with `test.fail()` and a comment linking it to the bug. Finish with the list of tests added and the run results.
