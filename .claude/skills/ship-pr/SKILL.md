---
name: ship-pr
description: Prepare and open a GitHub pull request for the current branch with the gh CLI. Runs the quality gates, gets a test-reviewer pass, writes a QA-style PR description, then watches CI and triages failures. Use when asked to open, ship or check a PR.
argument-hint: [optional PR title]
disable-model-invocation: true
---

Open a pull request for the current branch. Title: $ARGUMENTS (if empty, write one from the commits).

## 1. Gates: stop at the first failure and report it
1. `git status --short` and `git branch --show-current`. Refuse to work on `main`. Say what is uncommitted and ask before committing it.
2. Run `npm run typecheck` and `npm test`. For new or changed specs, also run `npx playwright test <files> --repeat-each=3`.
3. Ask the **test-reviewer** subagent to review the branch (`git diff main...HEAD`). Any *blocker* stops the PR. List any *should-fix* items for the user.
4. If the branch changes anything under `app/`, run the `/explore-changes` steps (through step 5, the report). A *not ready* verdict stops the PR. Otherwise carry its coverage table into the PR body. Skip this step when `app/` is untouched.

## 2. Open the PR: ask the user first
- Show the title and body below, then **ask for a yes** before running `git push -u origin HEAD` and `gh pr create --base main --title "<title>" --body-file <tmp file>`.
- Body template:
  ```
  ## What changed
  <2–4 bullets, behavior-focused>
  ## How it was tested
  - Typecheck: pass · Suites: <api/ui/a11y counts> · Repeat runs: <files ×3>
  - Reviewer: <verdict, should-fix items addressed or deferred>
  - Change exploration: <coverage table from /explore-changes, or "no app changes">
  ## Risk
  <what could break, what isn't covered>
  ```

## 3. Watch CI
- `gh pr checks --watch` (or `gh run list --branch <branch> --limit 3` then `gh run view <id>`).
- If a job fails, download its log with `gh run view <id> --log-failed`, then follow the `/triage-failure` steps on it. Report the cause and the proposed fix. Don't push fixes without asking.
- When everything is green, give the PR URL. Never merge. Merging is the user's call.
