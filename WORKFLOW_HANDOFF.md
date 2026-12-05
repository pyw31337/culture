# Workflow handoff

- Canonical handoff: https://github.com/pyw31337/macmini-workflow-handoff
- Read the canonical repository `AGENTS.md` and latest `inventory/workflows.json` before changing automated jobs.
- Any change to `.github/workflows/`, collection cadence, deployment triggers, secrets names, or local scheduler replacements must update this file and the canonical handoff repository in the same change.
- Never commit secret values, `.env` files, tokens, cookies, or machine-specific paths.

The authoritative workflow files remain in this repository under `.github/workflows/`. GitHub-hosted Actions do not depend on the old Mac.

## Local AI steps (local scheduler plans)

- `scripts/scraper-plan.json` plans `local` and `local-light` end with two **optional** steps: `ai-dedupe-judge` and `ai-intro-images` (Ollama + Apple Vision, Mac mini only).
- They exit 0 and change nothing when Ollama, `swiftc`, macOS or enough free memory is missing. No trigger, cadence, secret or `.github/workflows/` change.
- Outputs are committed caches (`src/data/ai-dedupe-judgments.json`, `src/data/ai-detail-extractions.json`); GitHub Actions only reads them.
- Rollback: delete the two plan entries; `generate-data` ignores empty caches.
- Canonical inventory (`macmini-workflow-handoff`) still needs its scheduled/manual sync run to pick this up.

## Unit tests in the deploy workflow

- `.github/workflows/deploy.yml` runs `npm test` (Node built-in runner, `tests/*.test.ts`) right after `npm ci`, before data validation and the build. No trigger, schedule, secret or permission change.
- The tests use inline fixtures only (no `public/data`), so they do not depend on the daily data refresh.
- A failing test stops the deploy, including deploys called from `daily-update.yml`. Rollback: delete that one step.
- Canonical inventory (`macmini-workflow-handoff`) needs its sync run to pick this up.
