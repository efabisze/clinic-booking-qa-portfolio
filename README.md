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

## CI

Every push and pull request runs three jobs in parallel:

1. **Playwright**: type-check, then the UI, API and accessibility suites, publishing a JUnit summary and the HTML report.
2. **k6**: starts the app, runs the load test, and writes the results table (including slot conflicts handled) to the job summary.
3. **Docker**: builds both images and runs the whole suite against the containerized app.

A weekly scheduled run catches breakage from new browser or dependency versions.
