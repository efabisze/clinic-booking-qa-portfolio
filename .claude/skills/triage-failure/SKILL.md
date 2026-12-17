---
name: triage-failure
description: Diagnose failing or flaky Playwright tests in this repo. Reproduce, classify as app bug / test bug / flaky / environment, and propose a minimal fix. Use when tests fail locally or in CI.
argument-hint: [test title, file, or path to a CI log or junit.xml; empty = run the suite]
---

Triage the failure: $ARGUMENTS

1. **Collect evidence.**
   - If given a log or `test-results/junit.xml`, read it.
   - Otherwise run `npx playwright test --reporter=line` (narrowed with `-g` or a file if one was named).
   - For each failure, read the error, the expected vs. received values, and any `test-results/**/error-context.md`. If there's a trace (`trace.zip`), say which step failed.
2. **Reproduce.**
   - Rerun just the failing test.
   - Then rerun with `--repeat-each=10 --workers=4`. Then rerun with `--workers=1`.
   - If it passes alone but fails in parallel, suspect test-data collisions: hard-coded dates or times, or `freshDay()`/`uniqueSlot()` not being used.
3. **Classify** into exactly one category, with the evidence:
   - **App bug:** the app breaks a rule documented in the README or tests.
   - **Test bug:** a wrong expectation, a brittle locator, or a missing wait for data.
   - **Flaky:** passes sometimes. Name the race condition.
   - **Environment:** port in use, a reused long-lived app (`npm run app`, an exploration session) still holding bookings from earlier runs, browsers not installed, wrong `BASE_URL`, or a Docker image/library version mismatch.
4. **Propose the smallest fix** that follows CLAUDE.md. Never "fix" a test by loosening its assertion, adding `waitForTimeout`, or adding retries. If it's an app bug, write it up as a bug report (steps, expected, actual) and don't change the test.
5. **Report** in this format:
   `Test | Category | Root cause | Evidence | Fix`.
   Apply the fix only if the user asks. Then rerun with `--repeat-each=5` to prove it.
