import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {
    __resetLetsPeopleCacheForTests,
    cleanPersonName,
    letsPeopleExactBucket,
    letsPeoplePersonUrl,
    letsPeopleSearchUrl,
    resolveLetsPeopleLinks,
    resolveLetsPeopleMatch,
    resolveLetsPeopleUrl,
    resolveLetsPeopleUrlFromIndex,
    splitPersonNames,
    type LetsPeopleLinkIndex,
} from '../src/lib/letspeople';

test('이름이 정확히 1명이면 렛츠피플 상세로 연결한다', () => {
    const rows = [['wd-Q495980', '봉준호', '문화예술', ['Bong Joon-ho']]];
    assert.equal(
        resolveLetsPeopleUrl('봉준호', rows),
        'https://pyw31337.github.io/people/person.html?id=wd-Q495980',
    );
    assert.equal(
        resolveLetsPeopleUrl('Bong Joon-ho', rows),
        'https://pyw31337.github.io/people/person.html?id=wd-Q495980',
    );
});

test('동명이인이면 렛츠피플 검색으로 연결한다', () => {
    const rows = [
        ['person-a', '김민수', '문화예술', []],
        ['person-b', '김민수', '스포츠', []],
    ];
    assert.equal(
        resolveLetsPeopleUrl('김민수', rows),
        `https://pyw31337.github.io/people/people.html?q=${encodeURIComponent('김민수')}`,
    );
    assert.deepEqual(resolveLetsPeopleMatch('김민수', rows), { kind: 'homonym', ids: ['person-a', 'person-b'] });
});

test('정확히 일치하는 인물이 없으면 렛츠피플 검색으로 연결한다', () => {
    assert.equal(resolveLetsPeopleUrl('없는인물', []), letsPeopleSearchUrl('없는인물'));
    assert.equal(
        resolveLetsPeopleUrl('봉준', [['wd-Q495980', '봉준호', '문화예술', []]]),
        letsPeopleSearchUrl('봉준'),
    );
    assert.equal(resolveLetsPeopleUrl('', undefined), null);
    assert.deepEqual(resolveLetsPeopleMatch('없는인물', []), { kind: 'unmatched' });
});

test('역할 표기와 여러 명 표기를 정리한다', () => {
    assert.equal(cleanPersonName('감독: 봉준호'), '봉준호');
    assert.equal(cleanPersonName('봉준호(감독)'), '봉준호');
    assert.equal(cleanPersonName('양준모 등'), '양준모');
    assert.deepEqual(splitPersonNames('봉준호, 한진원 외 2명'), ['봉준호', '한진원']);
});

test('정확 일치 버킷은 렛츠피플 계산식과 같다', () => {
    assert.equal(letsPeopleExactBucket('봉준호'), '01');
    assert.equal(letsPeopleExactBucket('김민수'), 'dc');
});

test('사전 계산 색인: single 이면 인물 상세, 아니면 검색 링크', () => {
    const index: LetsPeopleLinkIndex = {
        single: { '강균성': 'wd-Q19483499' },
        fallback: ['강민석'],
    };
    assert.equal(resolveLetsPeopleUrlFromIndex('강균성', index), letsPeoplePersonUrl('wd-Q19483499'));
    assert.equal(resolveLetsPeopleUrlFromIndex('강민석', index), letsPeopleSearchUrl('강민석'));
    assert.equal(resolveLetsPeopleUrlFromIndex('처음보는이름', index), letsPeopleSearchUrl('처음보는이름'));
    assert.equal(resolveLetsPeopleUrlFromIndex('', index), null);
});

test('resolveLetsPeopleLinks: 색인 우선, 색인에 없는 이름만 exact shard 조회', async () => {
    __resetLetsPeopleCacheForTests();
    const fetched: string[] = [];
    const index: LetsPeopleLinkIndex = {
        single: { '강균성': 'wd-Q19483499' },
        fallback: ['강민석', '없는배우'],
    };
    // 새로 추가된 이름 '새이름' 은 exact shard 를 조회해 1명이면 인물 상세로 간다.
    const newName = '새이름';
    const bucket = letsPeopleExactBucket(newName);
    const fetchFn = (async (input: RequestInfo | URL) => {
        const url = String(input);
        fetched.push(url);
        if (url.endsWith('/data/people-links.json')) {
            return new Response(JSON.stringify(index), { status: 200 });
        }
        if (url.endsWith(`/exact/${bucket}.json`)) {
            return new Response(JSON.stringify({ [newName]: [['wd-Q000001', newName, 'culture', []]] }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
    }) as typeof fetch;

    const links = await resolveLetsPeopleLinks(['강균성', '강민석', '없는배우', newName, ' '], fetchFn);

    assert.equal(links.get('강균성'), letsPeoplePersonUrl('wd-Q19483499'));
    assert.equal(links.get('강민석'), letsPeopleSearchUrl('강민석'));
    assert.equal(links.get('없는배우'), letsPeopleSearchUrl('없는배우'));
    assert.equal(links.get(newName), letsPeoplePersonUrl('wd-Q000001'));
    assert.equal(fetched.some((url) => url.endsWith('/data/people-links.json')), true);
    assert.equal(fetched.filter((url) => url.includes('/data/search/exact/')).length, 1);
});

test('커밋된 people-links.json 은 현재 cast 이름을 모두 커버하고 단일매치는 1명만 가리킨다', () => {
    const linksPath = path.join(process.cwd(), 'public', 'data', 'people-links.json');
    const reportPath = path.join(process.cwd(), 'public', 'data', 'people-links-report.json');
    const performancesPath = path.join(process.cwd(), 'public', 'data', 'performances.json');
    if (!fs.existsSync(linksPath) || !fs.existsSync(reportPath)) return;

    const index = JSON.parse(fs.readFileSync(linksPath, 'utf8')) as LetsPeopleLinkIndex;
    const report = JSON.parse(fs.readFileSync(reportPath, 'utf8')) as { stats: { cast: { names: number; single: number; items: number } } };
    const performances = JSON.parse(fs.readFileSync(performancesPath, 'utf8')) as Array<{ cast?: string[] }>;

    const castNames = new Set<string>();
    for (const performance of performances) {
        for (const name of performance.cast ?? []) {
            const key = cleanPersonName(name).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
            if (key) castNames.add(key);
        }
    }

    const single = index.single ?? {};
    const fallback = new Set(index.fallback ?? []);
    assert.equal(castNames.size, report.stats.cast.names);
    for (const key of castNames) {
        assert.equal(key in single || fallback.has(key), true, `cast 이름이 색인에 없습니다: ${key}`);
        assert.equal(key in single && fallback.has(key), false, `single 과 fallback 에 동시에 있습니다: ${key}`);
        if (key in single) assert.match(single[key], /\S/, `${key} 의 인물 id 가 비어 있습니다`);
    }
});
