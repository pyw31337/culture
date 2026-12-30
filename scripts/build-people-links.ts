/**
 * 렛츠컬처 출연진·감독·제작진 이름 → 렛츠피플 인물 링크 사전 계산 색인.
 *
 * 렛츠피플의 정확 일치 샤드(`/data/search/exact/<00..ff>.json`)만으로 이름을 대조한다.
 *  - 정확히 1명 일치 → `person.html?id=<id>`
 *  - 동명이인(2명 이상) · 미일치 → `people.html?q=<이름>` (검색 폴백, 동명이인을 임의로 합치지 않음)
 *
 * 결과: `public/data/people-links.json`, `public/data/people-links-report.json`
 *
 * 사용:
 *   npx tsx scripts/build-people-links.ts
 *   npx tsx scripts/build-people-links.ts --people-exact-dir /path/to/people/_site/data/search/exact
 *   PEOPLE_EXACT_DIR=/path npx tsx scripts/build-people-links.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import {
    cleanPersonName,
    letsPeopleExactBucket,
    normalizePersonName,
    resolveLetsPeopleMatch,
    splitPersonNames,
    type LetsPeopleExactRow,
    type LetsPeopleExactTable,
} from '../src/lib/letspeople';

const PEOPLE_EXACT_BASE_URL = 'https://pyw31337.github.io/people/data/search/exact';
const OUTPUT_DIR = path.join(process.cwd(), 'public', 'data');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'people-links.json');
const REPORT_FILE = path.join(OUTPUT_DIR, 'people-links-report.json');
const PERFORMANCES_FILE = path.join(OUTPUT_DIR, 'performances.json');

type PerfLite = {
    id: string;
    title: string;
    cast?: Array<string | { name?: string }>;
    director?: string;
    crew?: string[];
};

type BucketSource = 'live' | 'local' | 'none';

function argValue(flag: string): string | null {
    const index = process.argv.indexOf(flag);
    if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
    return null;
}

function getExactDir(): string | null {
    return argValue('--people-exact-dir') || process.env.PEOPLE_EXACT_DIR || null;
}

function getInputFile(): string {
    return argValue('--input') || PERFORMANCES_FILE;
}

async function fetchWithRetry(url: string, attempts = 3): Promise<Response> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
            const response = await fetch(url);
            if (response.ok) return response;
            lastError = new Error(`${response.status} ${response.statusText}`);
        } catch (error) {
            lastError = error;
        }
        if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function loadBuckets(buckets: string[], exactDir: string | null): Promise<{
    tables: Map<string, LetsPeopleExactTable>;
    source: BucketSource;
    missing: string[];
}> {
    const tables = new Map<string, LetsPeopleExactTable>();
    const missing: string[] = [];

    if (exactDir) {
        for (const bucket of buckets) {
            const file = path.join(exactDir, `${bucket}.json`);
            if (!fs.existsSync(file)) {
                missing.push(bucket);
                continue;
            }
            tables.set(bucket, JSON.parse(fs.readFileSync(file, 'utf8')) as LetsPeopleExactTable);
        }
        return { tables, source: 'local', missing };
    }

    const concurrency = 4;
    let cursor = 0;
    const worker = async () => {
        while (cursor < buckets.length) {
            const bucket = buckets[cursor];
            cursor += 1;
            try {
                const response = await fetchWithRetry(`${PEOPLE_EXACT_BASE_URL}/${bucket}.json`);
                tables.set(bucket, (await response.json()) as LetsPeopleExactTable);
            } catch {
                missing.push(bucket);
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, buckets.length) }, () => worker()));
    return { tables, source: 'live', missing };
}

function collectNames(performances: PerfLite[]) {
    const castKeys = new Set<string>();
    const allNames = new Map<string, string>();
    const add = (raw: string, target?: Set<string>) => {
        const cleaned = cleanPersonName(raw);
        const key = normalizePersonName(cleaned);
        if (!key) return;
        if (!allNames.has(key)) allNames.set(key, cleaned);
        target?.add(key);
    };

    const castItems: Array<{ id: string; title: string; keys: string[] }> = [];
    const directorKeys = new Set<string>();
    const crewKeys = new Set<string>();

    for (const performance of performances) {
        const itemKeys: string[] = [];
        for (const member of performance.cast ?? []) {
            const raw = typeof member === 'string' ? member : member?.name;
            if (typeof raw !== 'string') continue;
            add(raw, castKeys);
            const key = normalizePersonName(cleanPersonName(raw));
            if (key) itemKeys.push(key);
        }
        if (itemKeys.length > 0) {
            castItems.push({ id: performance.id, title: performance.title, keys: [...new Set(itemKeys)] });
        }
        for (const name of splitPersonNames(performance.director)) add(name, directorKeys);
        for (const crew of performance.crew ?? []) {
            if (typeof crew === 'string') add(crew, crewKeys);
        }
    }

    return { allNames, castKeys, directorKeys, crewKeys, castItems };
}

async function main() {
    if (!fs.existsSync(getInputFile())) {
        console.error(`performances.json not found: ${getInputFile()}`);
        process.exit(1);
    }
    const performances = JSON.parse(fs.readFileSync(getInputFile(), 'utf8')) as PerfLite[];
    const { allNames, castKeys, directorKeys, crewKeys, castItems } = collectNames(performances);

    const keys = [...allNames.keys()].sort();
    const buckets = [...new Set(keys.map((key) => letsPeopleExactBucket(key)))].sort();
    const { tables, source, missing } = await loadBuckets(buckets, getExactDir());

    const single: Record<string, string> = {};
    const fallbackKeys: string[] = [];
    const kindByKey = new Map<string, 'single' | 'homonym' | 'unmatched'>();

    for (const key of keys) {
        const bucket = letsPeopleExactBucket(key);
        const rows = tables.get(bucket)?.[key] as LetsPeopleExactRow[] | undefined;
        const match = missing.includes(bucket) ? { kind: 'unmatched' as const } : resolveLetsPeopleMatch(allNames.get(key) || key, rows);
        kindByKey.set(key, match.kind);
        if (match.kind === 'single') single[key] = match.id;
        else fallbackKeys.push(key);
    }

    const countKinds = (subset: Set<string>) => {
        const counts = { names: subset.size, single: 0, homonym: 0, unmatched: 0 };
        for (const key of subset) {
            const kind = kindByKey.get(key);
            if (kind === 'single') counts.single += 1;
            else if (kind === 'homonym') counts.homonym += 1;
            else counts.unmatched += 1;
        }
        return counts;
    };

    const castStats = countKinds(castKeys);
    const castItemsWithSingle = castItems.filter((item) => item.keys.some((key) => kindByKey.get(key) === 'single')).length;
    const castItemsOnlySearch = castItems.length - castItemsWithSingle;
    const castOccurrences = castItems.reduce((sum, item) => sum + item.keys.length, 0);

    const stats = {
        names: keys.length,
        single: Object.keys(single).length,
        fallback: fallbackKeys.length,
        homonym: [...kindByKey.values()].filter((kind) => kind === 'homonym').length,
        unmatched: [...kindByKey.values()].filter((kind) => kind === 'unmatched').length,
        cast: {
            ...castStats,
            items: castItems.length,
            itemsWithSingleMatch: castItemsWithSingle,
            itemsOnlySearchFallback: castItemsOnlySearch,
            nameItemLinks: castOccurrences,
        },
        director: countKinds(directorKeys),
        crew: countKinds(crewKeys),
        buckets: buckets.length,
        bucketsMissing: missing.length,
    };

    const payload = {
        schema: 'culture.people_links.v1',
        generatedAt: new Date().toISOString(),
        source: source === 'local' ? 'local-people-exact-shards' : PEOPLE_EXACT_BASE_URL,
        sourceMode: source,
        stats,
        single,
        fallback: fallbackKeys.sort(),
    };

    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    fs.writeFileSync(OUTPUT_FILE, JSON.stringify(payload));
    const report = {
        schema: 'culture.people_links_report.v1',
        generatedAt: payload.generatedAt,
        source: payload.source,
        sourceMode: source,
        inputItems: performances.length,
        stats,
        missingBuckets: missing.sort(),
    };
    fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2));

    console.log(`people-links: ${keys.length} names → single ${stats.single} / fallback ${stats.fallback} (homonym ${stats.homonym}, unmatched ${stats.unmatched})`);
    console.log(`cast: ${castStats.names} names (single ${castStats.single}) · ${castItems.length} items (single-match ${castItemsWithSingle}, search-only ${castItemsOnlySearch})`);
    console.log(`buckets ${buckets.length} (missing ${missing.length}) · wrote ${path.relative(process.cwd(), OUTPUT_FILE)}`);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
