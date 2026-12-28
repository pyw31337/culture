import test from 'node:test';
import assert from 'node:assert/strict';
import { createRunBudget, budgetMsFromEnv, scraperRunBudgetMs, CI_DEFAULT_RUN_BUDGET_MS } from '../scripts/utils/scraper-budget';

test('run budget: remaining time, reserve check and per-item timeout clamp', () => {
    const now = Date.now();
    // 200s budget that started 190s ago → ~10s left
    const almostDone = createRunBudget(200_000, now - 190_000);
    assert.ok(almostDone.remainingMs() <= 10_000, 'remaining should be ~10s');
    assert.ok(almostDone.remainingMs() > 8_000, 'remaining should be ~10s');
    assert.equal(almostDone.expired(15_000), true, 'a 15s reserve no longer fits');
    assert.equal(almostDone.expired(5_000), false, 'a 5s reserve still fits');
    // Only ~2s left after the 8s margin → floor at 5s instead of overrunning the budget
    assert.equal(almostDone.perItemTimeoutMs(25_000, 8_000, 5_000), 5_000);

    const fresh = createRunBudget(200_000, now);
    assert.equal(fresh.expired(199_000), false);
    assert.equal(fresh.perItemTimeoutMs(25_000, 8_000, 5_000), 25_000);
});

test('run budget: expired when the deadline has passed', () => {
    const b = createRunBudget(1_000, Date.now() - 2_000);
    assert.equal(b.remainingMs(), 0);
    assert.equal(b.expired(), true);
    assert.equal(b.expired(0), true);
    assert.ok(b.elapsedMs() >= 1_900);
});

test('run budget: no budget (local default) never expires and keeps the configured timeout', () => {
    const unlimited = createRunBudget(Number.POSITIVE_INFINITY);
    assert.equal(unlimited.expired(1_000_000), false);
    assert.equal(unlimited.perItemTimeoutMs(25_000, 8_000, 5_000), 25_000);
});

test('budgetMsFromEnv: positive values only, otherwise the default', () => {
    const key = 'CULTURE_TEST_SCRAPER_BUDGET_MS';
    delete process.env[key];
    assert.equal(budgetMsFromEnv(key, 210_000), 210_000);
    process.env[key] = '120000';
    assert.equal(budgetMsFromEnv(key, 210_000), 120_000);
    process.env[key] = '0';
    assert.equal(budgetMsFromEnv(key, 210_000), 210_000);
    process.env[key] = 'not-a-number';
    assert.equal(budgetMsFromEnv(key, 210_000), 210_000);
    delete process.env[key];
});

test('scraperRunBudgetMs: CI gets the tight default, local stays unlimited, explicit env wins', () => {
    const key = 'CULTURE_TEST_RUN_BUDGET_MS';
    const previousCi = process.env.GITHUB_ACTIONS;
    delete process.env[key];

    process.env.GITHUB_ACTIONS = 'true';
    assert.equal(scraperRunBudgetMs(key), CI_DEFAULT_RUN_BUDGET_MS);
    assert.equal(scraperRunBudgetMs(key, 400_000), 400_000);
    process.env[key] = '150000';
    assert.equal(scraperRunBudgetMs(key), 150_000);
    delete process.env[key];

    delete process.env.GITHUB_ACTIONS;
    assert.equal(scraperRunBudgetMs(key), Number.POSITIVE_INFINITY);

    if (previousCi === undefined) delete process.env.GITHUB_ACTIONS;
    else process.env.GITHUB_ACTIONS = previousCi;
});
