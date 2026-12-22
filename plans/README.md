# Implementation Plans

Findings from the improve skill (2026-11-10, commit `8844f6d`), reconciled
with the code on 2026-12-23 at commit `266d9608`. Plans whose problem no
longer exists have been deleted. Each executor: read the plan fully before
starting, honor its STOP conditions, and compare its "Current state" excerpts
with the live code, because line numbers and file layout have moved.

## Status

| Plan | Title                                                                | Priority | Effort | Status |
| ---- | -------------------------------------------------------------------- | -------- | ------ | ------ |
| 003  | No second live subscription; cancelling one never wrongly downgrades | P2       | M      | TODO   |
| 004  | Unauthenticated requests stay out of the audit Discord channel       | P2       | S      | TODO   |

Status values: TODO | IN PROGRESS | BLOCKED (with one-line reason). Delete the plan when it is done or rejected.

003 needs a maintainer to run the Stripe sandbox E2E (`pnpm test:e2e:stripe`)
before merge; executors do not have the key.

## Open findings without a plan

Confirmed by reading the code, not yet planned. Each needs a decision first.

- **Security headers**: no `frame-ancestors` / `X-Frame-Options`,
  `X-Content-Type-Options` or `Referrer-Policy` on any response
  (`public/_headers`, `next.config.ts`). The signed-in profile and upgrade
  pages can be framed.
- **Unbounded profile fields**: Firestore rules limit the user's `name`, but
  accept any string for `avatarUrl` and analysis `title`
  (`firebase/firestore.rules`, `isUserProfileUpdateOnly`,
  `isValidAnalysisDocument`). `avatarUrl` is rendered as an image to other
  users on public analyses.
- **Deploy script**: `scripts/deploy.mjs` verifies inherited server secrets
  but not the `NEXT_PUBLIC_*` values baked into the client bundle.
- **`package.json` scripts `upload` and `firebase:deploy:prod`**: both reach
  production without the safeguards of `pnpm deploy` and the CI rules deploy.
- **Screen readers**: new dice results are not announced
  (`SimpleDiceOutput.tsx`, `DiceOutput.tsx` have no live region).

## Findings considered and rejected

- `Object.groupBy` instead of `src/shared/lib/groupBy.ts`: needs Safari 17.4,
  above the supported floor implied by `vite.config.ts` (`safari15`).
- Missing `event.id` de-duplication on Stripe webhooks: handlers re-fetch the
  subscription and converge; duplicates only repeat a notification. A TODO in
  `app.ts` already records the constraint.
- 30-day retention of old client assets and fail-closed deploy: documented
  decisions in `docs/workflow.md`.
- Client-visible feedback Discord webhook (`src/shared/lib/webhook.ts`):
  intentional; it only accepts feedback posts.
- Hard-coded Sentry DSN (`src/shared/lib/sentryClient.ts`): public by design.
- A discriminated union for the saved-characters list, toast store, game-system
  loader, save-operation feedback and public-list pagination: already explicit
  or already correct; rewriting them removes no bug.
