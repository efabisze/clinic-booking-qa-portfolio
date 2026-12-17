# Clinic Booking QA Portfolio

A test automation framework for a demo **clinic appointment-booking app**: UI, API, accessibility and performance testing, all running in Docker and GitHub Actions.

| Area | Tools |
|---|---|
| UI end-to-end | Playwright, **TypeScript**, Page Object Model, custom fixtures |
| API | Playwright `APIRequestContext`, typed client, data-driven validation tests |
| Accessibility | **axe-core** (WCAG 2.1 AA) plus keyboard-only and screen-reader checks |
| Performance | **k6** with ramping load, custom metrics and pass/fail thresholds |
| Containers | **Docker** and Docker Compose (app, test runner and k6 as services) |
| CI/CD | **GitHub Actions**: type-check, tests, k6 and Docker jobs, reports as artifacts |

## What's being tested

`app/` is a small booking service with no dependencies, so the suite needs nothing external and never hits someone else's site:

- `GET /book`: an accessible appointment form
- `GET /api/slots`: appointment types and half-hour times (09:00–16:30) the UI is built from
- `POST /api/appointments`: validates the patient (name, real date of birth, email) and the booking (known type, a weekday 1–90 days ahead, a valid slot, reason ≤ 500 characters), then books it, or returns **409** if that slot is already taken
- `GET /api/appointments/:id` and `DELETE /api/appointments/:id`: look up and cancel. Cancelling frees the slot.
- The date of birth is used for validation only and is **never returned** (data minimization for health information)

All patient data in the tests is made up.

## Project layout

```
app/                       demo app under test
src/
  pages/BookingPage.ts     Page Object (locators by accessible role and label, not CSS)
  api/AppointmentsClient.ts typed API client
  data/bookings.ts         test data builders and per-worker slot allocation
  fixtures.ts              custom Playwright fixtures (page objects, API client, axe)
tests/
  ui/                      booking flows, slot-taken message, network mocking, loading states
  api/                     contract, privacy, double-booking, cancel/rebook, data-driven validation
  a11y/                    axe scans in several page states, keyboard-only flow, ARIA checks
perf/booking-load.js       k6 load test with thresholds
.github/workflows/ci.yml   CI pipeline
```

## Highlights

- **Page Object Model with accessible locators.** `getByLabel` and `getByRole` keep tests stable and double as an accessibility check: if a label disappears, the UI tests fail too.
- **Test data built for parallel runs.** A slot can only be booked once, and tests run in parallel against one app. My first version gave each test a "unique" slot, but tests that needed an exact time (the 09:00 and 16:30 boundaries) collided with other workers and failed intermittently. I fixed it by giving each Playwright worker its own block of days, plus a `freshDay()` helper for tests that need a specific time. The suite then passed repeatedly with one worker and with many.
- **API setup, UI assertion.** The "slot was just taken" test books the slot through the API (fast and reliable), then checks what the patient sees in the browser.
- **Data-driven validation.** Each business rule is one row in a table: impossible dates like Feb 30, future birth dates, weekends, the 90-day window, clinic hours, the half-hour grid, reason length. Separate tests check the boundaries (first and last slot, 500 vs 501 characters).
- **Stateful flows.** Double booking returns 409. Cancelling frees the slot, which can then be rebooked. Cancelling twice is safe.
- **Privacy checks.** The API tests and the load test both assert that the date of birth never comes back in a response.
- **Network control in UI tests.** `page.route` holds the API response to check the "Booking…" state, and aborts it to check the error message.
- **Accessibility beyond axe.** axe runs on the initial page, the error state and the confirmation state. Separate tests check `aria-invalid` and `aria-describedby` error announcements, the live region for results, and a keyboard-only booking.
- **Realistic load, with performance gates.** In the k6 test, 25 virtual patients race for random slots, so conflicts really happen. k6 is told that 409 is an expected answer, and each conflict is counted. The build fails if p95 latency goes over 300 ms, more than 1% of requests error, or business checks drop below 99%.

## How it works

### The Playwright tests

Every test uses the same four building blocks:

| Piece | File | Job |
|---|---|---|
| **Config** | `playwright.config.ts` | Starts the demo app before the run (`webServer`), sets `baseURL`, and splits tests into three projects: `api`, `ui`, `a11y` |
| **Fixtures** | `src/fixtures.ts` | Hands each test ready-made helpers: `bookingPage`, `appointments` (API client) and `makeAxeBuilder` |
| **Page object / API client** | `src/pages/BookingPage.ts`, `src/api/AppointmentsClient.ts` | Hide the "how" (locators, URLs) so the tests read as the "what" |
| **Data builders** | `src/data/bookings.ts` | `aBooking()` returns a valid booking in a free slot. Tests override only the field they care about. |

One test, start to finish:

```ts
// tests/ui/booking.spec.ts
test('tells the patient when the slot was just taken', async ({ bookingPage, appointments }) => {
  //                                                           ^ fixtures: Playwright builds these for each test
  const booking = aBooking();          // 1. Data: a valid booking in a slot no other test will touch
  await appointments.book(booking);    // 2. Arrange through the API: someone else books the slot first (fast, no UI)

  await bookingPage.book({ ...booking, patientName: 'Second Patient' });
  //                                   // 3. Act through the UI: the page object fills the form and clicks "Book appointment"

  await expect(bookingPage.result)     // 4. Assert what the patient sees. expect() retries until it passes or
    .toHaveText('That time is already booked. Please choose another.'); //    times out, so no manual waits are needed
});
// (beforeEach has already opened /book and waited for the time list to load.)
```

How each project checks the app:

- **`api`** talks to the server directly with Playwright's `request` context, with no browser. It checks status codes (201, 409, 422, 404), the response body, and that private fields are absent. The validation rules sit in one table, and a loop turns each row into its own named test.
- **`ui`** drives Chromium through the page object. `page.route()` intercepts the browser's calls to the API, so tests can **delay** a response (to see the "Booking…" state) or **fail** it (to see the error message) without changing the app.
- **`a11y`** runs axe-core, which scans the live page for WCAG 2.1 AA problems such as missing labels or low contrast. It scans three states: empty, showing errors, and confirmed. axe can't judge everything, so other tests check things a screen-reader or keyboard user depends on: error messages linked to their fields (`aria-describedby`), the result being announced (`aria-live`), and the whole form working without a mouse.

**Parallel runs and test data.** Playwright runs tests in several worker processes at once, all against one app, and a slot can only be booked once. `uniqueSlot()` reads `TEST_WORKER_INDEX` so each worker uses its own block of days and hands out that block's slots in order. A test that needs an exact time, like the 09:00 boundary, calls `freshDay()` to take a whole unused day.

### The k6 load test

k6 runs JavaScript that simulates many users at once. Each simulated user is a **virtual user (VU)**, and each VU runs the `default` function in a loop.

```js
// perf/booking-load.js (key parts)
stages: [
  { duration: '10s', target: 10 },  // ramp from 0 to 10 patients over 10 s (warm-up)
  { duration: '30s', target: 25 },  // climb to 25 and hold (the actual load)
  { duration: '10s', target: 0 },   // ramp down (lets in-flight requests finish)
],
thresholds: {                       // pass/fail rules: if any is broken, k6 exits non-zero and CI goes red
  http_req_failed: ['rate<0.01'],             // under 1% of requests fail
  http_req_duration: ['p(95)<300', 'p(99)<800'], // 95% of requests under 300 ms, 99% under 800 ms
  booking_create_duration: ['p(95)<250'],     // stricter limit just for creating a booking
  business_errors: ['rate<0.01'],             // the response was fast, but was it correct?
  checks: ['rate>0.99'],                      // over 99% of check() assertions pass
},
```

Each iteration, one VU:
1. **Books** a random type, weekday and time. With 25 VUs picking randomly, some pick a slot that's already taken.
2. **Reads** the booking back, and **cancels** about 20% of them, which frees slots just as real cancellations do.
3. **Pauses** 0.5–1 second ("think time"), because real users don't fire requests nonstop.

Details worth knowing:
- **A 409 isn't a failure here.** `http.setResponseCallback(http.expectedStatuses(200, 201, 204, 409))` tells k6 that "slot already taken" is a correct answer. Without it, every conflict would count as a failed request. Conflicts are counted in their own `slot_conflicts` metric.
- **`check()`** works like an assertion that doesn't stop the test: it records pass or fail, for example "date of birth not returned".
- **Custom metrics.** `Trend` records timings (`booking_create_duration`), `Rate` records a share (`business_errors`), and `Counter` records a count (`slot_conflicts`).
- **`tags: { name: ... }`** groups requests like `/api/appointments/abc-123` under one name. Otherwise every appointment ID would show up as a separate URL in the results.
- **`handleSummary()`** writes the results table that appears on the GitHub Actions run page, plus a JSON file with every metric.

**Reading the results:** p95 is the response time that 95% of requests beat. It's a better measure than the average, because one slow outlier can't hide behind many fast requests.

### Docker

Two images, joined by Docker Compose:

| Image | Built from | Contains |
|---|---|---|
| `demo-app` | `Dockerfile.app` (`node:24-alpine`) | Just the app. It's small, runs as a non-root user, and has a `HEALTHCHECK` that requests `/api/health` every 5 s |
| `tests` | `Dockerfile` (`mcr.microsoft.com/playwright`) | Playwright's official image, which already includes the browsers and their system libraries, plus this project's code |

```yaml
# docker-compose.yml (key parts)
services:
  demo-app:                           # the service name doubles as the hostname on Compose's private network
  tests:
    environment:
      BASE_URL: http://demo-app:3000  # the tests reach the app by name; with BASE_URL set, the config skips starting its own copy
    depends_on:
      demo-app:
        condition: service_healthy    # don't start until the app's HEALTHCHECK passes, so no early "connection refused"
    volumes:
      - ./playwright-report:/tests/playwright-report  # copy the HTML report back to your machine
  k6:
    image: grafana/k6:latest          # official k6 image, nothing to build
```

Details worth knowing:
- **The dependencies layer is cached.** The `Dockerfile` copies `package.json` and `package-lock.json` and runs `npm ci` **before** copying the tests. Changing a test then doesn't reinstall every package on the next build.
- **The Playwright image version must match the library version** (`v1.65.2` both in the `Dockerfile` and in `package.json`). If they differ, Playwright can't find the browsers.
- **Why the service is called `demo-app` and not `app`:** `.app` is a real web domain that browsers must load over HTTPS. Chrome applied that rule to a host named `app` and refused the plain-HTTP connection. A hostname that isn't a real domain avoids it.
- **`--exit-code-from tests`** makes `docker compose up` return the test container's exit code, so CI fails when a test fails.

## Running it

Needs Node 24+.

```bash
npm ci
npx playwright install chromium
npm test                 # all suites (the demo app starts automatically)
npm run test:api         # one suite: test:ui, test:api, test:a11y
npm run typecheck
npm run report           # open the HTML report
```

Performance (needs [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/)):

```bash
npm run app &            # start the demo app
npm run perf
```

Everything in Docker:

```bash
docker compose up --build --exit-code-from tests tests   # app + full Playwright suite
docker compose run --rm k6                               # app + k6 load test
```

Point the suite at any deployed copy of the app with `BASE_URL=https://… npm test`.

## AI-assisted workflow (Claude Code)

The repo is set up so that Claude Code follows the same rules a human contributor would:

| Piece | File | What it does |
|---|---|---|
| Project guide | `CLAUDE.md` | Conventions Claude must follow: locators by role or label, `aBooking()` data, no fixed waits, privacy checks, and what "done" means |
| Skills | `.claude/skills/` | `/new-api-test <rule>` adds data-driven and boundary tests. `/new-page-object <page>` builds an accessible page object and fixture. `/triage-failure` reproduces a failure, classifies it (app bug / test bug / flaky / environment) and proposes the smallest fix. |
| Subagent | `.claude/agents/test-reviewer.md` | A read-only senior-SDET reviewer that checks changed tests for flakiness, assertions that can't fail and coverage gaps, and reports by severity |
| Change-driven exploration (MCP) | `.mcp.json`, `.claude/skills/explore-changes/` | The Playwright MCP server gives Claude a real browser, limited to the local app. `/explore-changes` reads the branch's diff and maps each app change to the behavior it affects and its neighbors (UI errors, accessibility, the 409 path, privacy). It writes up to 3 risk-ranked charters, explores only those, and reports a coverage table of what the branch's tests miss. If no app code changed, it stops and says so. |
| GitHub workflow | `.claude/skills/ship-pr/` | `/ship-pr` runs the type-check and tests, gets the reviewer subagent's verdict, writes a QA-style PR description, opens the PR with `gh`, watches CI and triages failures. Pushing, opening and merging PRs always need a human yes. |
| Hook | `.claude/hooks/typecheck.mjs` | After Claude edits a `.ts` file, runs `tsc --noEmit` and sends any errors straight back, so broken code is fixed before it piles up |

AI writes the first draft. The same rules, type-check and repeat runs (`--repeat-each`) that apply to any test decide whether it's kept.

## CI

Every push and pull request runs three jobs in parallel:

1. **Playwright**: type-check, then the UI, API and accessibility suites, publishing a JUnit summary and the HTML report.
2. **k6**: starts the app, runs the load test, and writes the results table (including slot conflicts handled) to the job summary.
3. **Docker**: builds both images and runs the whole suite against the containerized app.

A weekly scheduled run catches breakage from new browser or dependency versions.
