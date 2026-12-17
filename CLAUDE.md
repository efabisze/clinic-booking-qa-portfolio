# Clinic Booking QA Portfolio: guide for Claude

This is a Playwright + TypeScript test framework for the demo clinic booking app in `app/`. It has three Playwright projects (`api`, `ui`, `a11y`) and a k6 load test (`perf/`), and it runs in Docker Compose and GitHub Actions. The README explains every part in depth; this file holds the rules to follow when changing it.

## Commands
- `npm test`: all suites. The config starts `app/server.js` automatically unless `BASE_URL` is set.
- `npm run test:api` / `test:ui` / `test:a11y`: one project. Add `-- -g "<title>"` to run one test.
- `npm run typecheck`: must pass before any change is done.
- `npx playwright test --repeat-each=5 --workers=4 <file>`: use this to prove a new test isn't flaky.
- `npm run perf`: k6, which needs the app running (`npm run app`) and k6 installed.
- Tests need a fresh app instance. Outside CI, Playwright reuses an app already on the port, and its old bookings collide with `freshDay()`/`uniqueSlot()`. Stop any `npm run app` first, or set `PORT=3001`.

## Layout
- `app/`: the system under test. Change it only when a task is about the app itself, never to make a test pass.
- `src/fixtures.ts`: tests import `test` and `expect` from here, **never** from `@playwright/test`. Fixtures: `bookingPage`, `appointments`, `makeAxeBuilder`.
- `src/pages/`: page objects. `src/api/`: the typed API client. `src/data/bookings.ts`: data builders.
- `tests/{api,ui,a11y}/`: specs, one folder per Playwright project.

## Test-writing rules
1. **Locators:** use `getByRole` and `getByLabel` (with `exact: true` when one label contains another). No CSS or XPath, except the documented `#<field>-error` ids, which `aria-describedby` points to.
2. **Locators live in page objects,** not in specs. Add a method or locator to the page object first.
3. **Test data:** always use `aBooking({ ...only the fields under test })`. Never hard-code a date or time. If a test needs an exact time (such as 09:00 or 16:30), take `freshDay()` first. Tests run fully parallel against one app, and a slot can be booked only once.
4. **Arrange through the API, assert through the UI** when the setup isn't what's being tested (`appointments.book(...)`).
5. **No fixed waits** (`waitForTimeout`). Rely on web-first `expect(...)` assertions. To observe in-flight or error states, control the network with `page.route`.
6. **Validation rules** go in the data-driven `invalidCases` table in `tests/api/appointments.spec.ts`, with one row per rule and exactly one failing field. Boundaries that should pass go in the boundaries test.
7. **Privacy:** the date of birth must never appear in any response. Keep or extend the assertions that check this. Use only made-up patient data.
8. **Accessibility:** UI changes need an axe scan of the new state (`makeAxeBuilder().analyze()` → `violations` equal to `[]`), plus a keyboard or ARIA check where axe can't judge.
9. Test titles describe behavior from the user's point of view ("tells the patient when the slot was just taken"), not the implementation.

## Done means
- `npm run typecheck` passes, and the affected project passes, run with `--repeat-each=3` for new tests.
- The README is updated if a new pattern, tool or suite was added.
- Docker: if `@playwright/test` is bumped, the image tag in `Dockerfile` must match it.

## Claude setup in this repo
- Skills in `.claude/skills/`: `/new-api-test`, `/new-page-object`, `/triage-failure`, `/explore-changes` (explores only the behavior the branch's `app/` diff changes, and reports what its tests miss), `/ship-pr` (gates, review, PR, CI watch; user-invoked only).
- MCP: `.mcp.json` defines a `playwright` server (pinned `@playwright/mcp` dev dependency, isolated Chrome profile, limited to `http://localhost:3000`). Use it for exploration only. Committed tests are written by hand in the page-object style, never pasted from generated code.
- GitHub: use the `gh` CLI. Read commands are allowed. `git push`, `gh pr create` and `gh pr merge` always ask first, and Claude never merges.
- Subagent `test-reviewer` (`.claude/agents/`): ask it to review new or changed tests before a PR.
- Hook: after Claude edits a `.ts` file, `.claude/hooks/typecheck.mjs` runs the type-check and reports errors back to Claude.
