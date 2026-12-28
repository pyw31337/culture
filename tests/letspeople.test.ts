import assert from 'node:assert/strict';
import test from 'node:test';
import {
    cleanPersonName,
    letsPeopleExactBucket,
    resolveLetsPeopleUrl,
    splitPersonNames,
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
});

test('정확히 일치하는 인물이 없으면 무링크다', () => {
    assert.equal(resolveLetsPeopleUrl('없는인물', []), null);
    assert.equal(resolveLetsPeopleUrl('봉준', [['wd-Q495980', '봉준호', '문화예술', []]]), null);
    assert.equal(resolveLetsPeopleUrl('', undefined), null);
});

test('역할 표기와 여러 명 표기를 정리한다', () => {
    assert.equal(cleanPersonName('감독: 봉준호'), '봉준호');
    assert.equal(cleanPersonName('봉준호(감독)'), '봉준호');
    assert.deepEqual(splitPersonNames('봉준호, 한진원 외 2명'), ['봉준호', '한진원']);
});

test('정확 일치 버킷은 렛츠피플 계산식과 같다', () => {
    assert.equal(letsPeopleExactBucket('봉준호'), '01');
    assert.equal(letsPeopleExactBucket('김민수'), 'dc');
});
