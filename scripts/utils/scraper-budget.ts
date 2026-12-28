/**
 * Wall-clock budget helpers shared by scrapers.
 *
 * The daily workflow runs each scraper inside `timeout ... 240s` (optional) or
 * `480s` (critical) and restores the pre-run checkpoint whenever the process
 * exits non-zero — SIGTERM (exit 143) included. A scraper that runs into that
 * external timeout therefore loses everything it collected in the run, and the
 * optional phase's shared budget (measured from the start of the whole step)
 * then skips every optional source scheduled after it.
 *
 * Each scraper keeps its own deadline below the external timeout instead:
 * stop starting new work with enough margin left to save and close the
 * browser, write the partial result, and exit 0.
 */
export const PROCESS_STARTED_AT = Date.now();

/** Budget used on GitHub Actions when no explicit env value is set: below the 240s optional timeout. */
export const CI_DEFAULT_RUN_BUDGET_MS = 210_000;

/**
 * Positive milliseconds from an env var, or the fallback when unset/invalid.
 */
export function budgetMsFromEnv(envName: string, defaultMs: number): number {
  const parsed = Number(process.env[envName]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultMs;
}

/**
 * Run budget for a scraper.
 * - an explicit `<ENV>` value (ms) always wins;
 * - on GitHub Actions (where the workflow wraps the scraper in `timeout 240s`
 *   or `480s`) default to `ciDefaultMs`;
 * - locally the Mac scheduler allows 2700s per scraper and has its own time
 *   window, so keep that behaviour: no self-imposed budget unless one is set.
 */
export function scraperRunBudgetMs(envName: string, ciDefaultMs: number = CI_DEFAULT_RUN_BUDGET_MS): number {
  const explicit = Number(process.env[envName]);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  return process.env.GITHUB_ACTIONS === 'true' ? ciDefaultMs : Number.POSITIVE_INFINITY;
}

export interface RunBudget {
  readonly startedAt: number;
  readonly budgetMs: number;
  /** ms since the run started */
  elapsedMs(): number;
  /** ms left before the budget ends (never negative; Infinity when there is no budget) */
  remainingMs(): number;
  /** true when `reserveMs` or less is left — too late to start new work */
  expired(reserveMs?: number): boolean;
  /** a single operation's timeout, clamped to what is left after a closing margin */
  perItemTimeoutMs(timeoutMs: number, marginMs?: number, minMs?: number): number;
}

export function createRunBudget(budgetMs: number, startedAt: number = PROCESS_STARTED_AT): RunBudget {
  const deadline = startedAt + budgetMs;
  const remainingMs = () => Math.max(0, deadline - Date.now());
  return {
    startedAt,
    budgetMs,
    elapsedMs: () => Date.now() - startedAt,
    remainingMs,
    expired: (reserveMs = 0) => remainingMs() <= reserveMs,
    perItemTimeoutMs: (timeoutMs, marginMs = 0, minMs = 1000) =>
      Math.max(minMs, Math.min(timeoutMs, remainingMs() - marginMs)),
  };
}
