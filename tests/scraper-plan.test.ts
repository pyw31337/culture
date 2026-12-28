import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const scraperPlans = JSON.parse(
    readFileSync(new URL('../scripts/scraper-plan.json', import.meta.url), 'utf8')
);

test('SSSD is included in every collection plan', () => {
    for (const mode of ['github', 'local', 'local-light']) {
        const entry = scraperPlans[mode].find((scraper: { name: string }) => scraper.name === 'sssd');
        assert.deepEqual(entry, {
            name: 'sssd',
            priority: 'optional',
            command: 'npx tsx scripts/scrape-sssd.ts',
        }, `${mode} plan must collect SSSD`);
    }
});

test('github plan: museum·culture-portal·tourism have dedicated slots so one timeout cannot starve the rest', () => {
    const github = scraperPlans.github as { name: string; priority: string }[];
    const indexOf = (name: string) => github.findIndex((entry) => entry.name === name);
    // These three used to be skipped whenever the shared optional budget
    // (1200s counted from the start of the scraper step, critical scrapers
    // included) ran out — museum then also hit its 240s timeout first.
    for (const name of ['museum', 'culture-portal', 'tourism']) {
        assert.equal(github[indexOf(name)]?.priority, 'critical', `${name} must not depend on the shared optional budget`);
    }
    // museum stays after the optional block that fits the budget, so its run time
    // cannot push those optional sources past the budget check.
    assert.ok(indexOf('museum') > indexOf('mochaclass'));
});
