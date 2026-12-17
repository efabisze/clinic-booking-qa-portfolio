---
name: new-page-object
description: Create or extend a Playwright page object for a page or component of the demo app, using accessible locators, and register it as a fixture. Use when a new page or form needs UI tests.
argument-hint: <page path or component, e.g. "/appointments/:id cancel screen">
---

Create or extend a page object for: $ARGUMENTS

1. **Look at the real page.** Read the HTML in `app/public/` and the routes in `app/server.js`. If the app is running and a browser tool is available, also open the page and list its accessible roles and labels.
2. **Write the class** in `src/pages/<Name>Page.ts`, modeled on `src/pages/BookingPage.ts`:
   - `readonly` locators built in the constructor using only `getByRole` and `getByLabel`, with `{ exact: true }` where labels overlap. If an element has no accessible name, report it as an accessibility bug. Don't fall back to CSS.
   - A `goto()` that waits for a visible heading and any data the page loads, so later steps never race.
   - Intent-level methods (`cancel()`, `fill(data)`), plus `expect…` helpers for repeated assertions. No assertions on business outcomes inside the page object.
3. **Register it** in `src/fixtures.ts` as a fixture named in camelCase (for example `cancelPage`).
4. **Add a smoke spec** in `tests/ui/` with a `beforeEach` that calls `goto()` and one happy-path test, plus an axe scan in `tests/a11y/` for the new page's main state.
5. **Verify:** run `npm run typecheck`, then `npx playwright test --project=ui --project=a11y --repeat-each=3`. Report the locators you chose and any elements that lacked accessible names.
