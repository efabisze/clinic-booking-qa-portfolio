---
name: new-api-test
description: Add API tests for an appointments business rule or endpoint behavior in this repo's style (data-driven validation rows, boundary tests, stateful flows). Use when asked to test a new or changed API rule.
argument-hint: <business rule or behavior, e.g. "reason may not contain only whitespace">
---

Add API test coverage for: $ARGUMENTS

1. **Understand the rule.** Read `app/server.js` to find how the endpoint behaves today, and `tests/api/appointments.spec.ts` for the existing coverage. If the rule isn't implemented yet, say so and ask before changing the app.
2. **Pick the right shape:**
   - *Something that must be rejected* → add a row to the `invalidCases` table: `{ name, override, field }`, with exactly one failing field. The name finishes the sentence "rejects booking when …".
   - *An edge that must be accepted* → add a case to the "accepts the boundaries" test. Use `freshDay()` if it needs an exact time.
   - *A multi-step flow* (book → cancel → rebook, conflicts) → write a separate `test(...)` that arranges data with `appointments.book(aBooking())`.
   - *A new endpoint* → first add a typed method to `src/api/AppointmentsClient.ts`, then write the tests.
3. **Follow CLAUDE.md:** import `test`/`expect` from `src/fixtures`, build data only with `aBooking({...})`, never hard-code dates, and assert both status code and body. Add an assertion that the date of birth is absent whenever a response contains appointment data.
4. **Cover both sides:** for every rejection rule, check the nearest valid value passes (for example, 500 characters accepted and 501 rejected).
5. **Verify:** run `npm run typecheck`, then `npx playwright test --project=api --repeat-each=3`. Report the new test titles and the run result.
