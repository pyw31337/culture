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
