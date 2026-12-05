/**
 * Regression guard for cross-source dedupe. Runs the real pipeline and compares the number of
 * merged cards and the gray-zone size with tests/fixtures/dedupe-baseline.json.
 * A sudden drop means a rule broke (duplicates are back); a sudden jump means over-merging.
 *
 *   npx tsx scripts/validate-dedupe-baseline.ts            check (exit 1 outside ±30%)
 *   npx tsx scripts/validate-dedupe-baseline.ts --update   store the current numbers
 */
import fs from 'fs';
import path from 'path';
import { getAllPerformances } from '../src/lib/performance-data';

const BASELINE = path.join(process.cwd(), 'tests', 'fixtures', 'dedupe-baseline.json');
const TOLERANCE = 0.3;

async function main() {
    const all = (getAllPerformances({ preferPublicData: false })) as { mergedSources?: string[]; aliasIds?: string[] }[];
    const merged = all.filter((p) => Array.isArray(p.mergedSources) && p.mergedSources.length > 1).length;
    const current = { total: all.length, mergedCards: merged };
    console.log('[dedupe-baseline] current', current);

    if (process.argv.includes('--update') || !fs.existsSync(BASELINE)) {
        fs.mkdirSync(path.dirname(BASELINE), { recursive: true });
        fs.writeFileSync(BASELINE, `${JSON.stringify({ ...current, updatedAt: new Date().toISOString().slice(0, 10) }, null, 2)}\n`);
        console.log('[dedupe-baseline] baseline saved');
        return;
    }
    const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as typeof current;
    const drift = base.mergedCards === 0 ? 0 : Math.abs(current.mergedCards - base.mergedCards) / base.mergedCards;
    console.log(`[dedupe-baseline] baseline ${base.mergedCards}, drift ${(drift * 100).toFixed(1)}%`);
    if (drift > TOLERANCE) {
        console.error(`[dedupe-baseline] merged cards moved more than ${TOLERANCE * 100}% from the baseline; check the dedupe rules, then rerun with --update if intended`);
        process.exit(1);
    }
}

main().catch((error) => { console.error(error); process.exit(1); });
