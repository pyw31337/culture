import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildErrorDetails,
    errorCount,
    isSameOriginUrl,
    splitPageErrors,
    TRANSIENT_STATUS,
} from '../scripts/utils/page-error-classifier.mjs';

const SAME = 'https://pyw31337.github.io';
const classify = (errors, netFailures) => splitPageErrors({ errors, netFailures, sameOrigin: SAME });

test('외부 CDN 503 한 건은 검사를 실패시키지 않는다 (2026-12-16 smoke-ui 재현)', () => {
    const split = classify(
        ['console: Failed to load resource: the server responded with a status of 503 ()'],
        [{ url: 'https://wsrv.nl/?url=example.com/poster.webp', status: 503 }],
    );
    assert.equal(errorCount(split), 0);
    assert.equal(split.externalTransient.length, 1);
    assert.equal(split.externalTransient[0].status, 503);
});

test('우리 사이트 자산이 죽으면 검사는 실패하고 URL이 상세에 남는다', () => {
    const split = classify([], [{ url: `${SAME}/culture/_next/static/chunks/main.js`, status: 404 }]);
    assert.equal(errorCount(split), 1);
    assert.match(buildErrorDetails(split)[0], /자체 자산 404: .*main\.js/);
});

test('진짜 콘솔 오류·pageerror는 그대로 실패로 센다', () => {
    const split = classify(['console: TypeError: x is undefined', 'pageerror: ReferenceError: foo'], []);
    assert.equal(errorCount(split), 2);
});

test('favicon·차단된 요청은 잡음으로 본다', () => {
    const split = classify(
        ['console: Failed to load resource: net::ERR_BLOCKED_BY_CLIENT', 'console: favicon 404'],
        [],
    );
    assert.equal(errorCount(split), 0);
});

test('외부 4xx는 경고 대상으로만 분류된다', () => {
    const split = classify([], [{ url: 'https://www.kopis.or.kr/gone', status: 404 }]);
    assert.equal(errorCount(split), 0);
    assert.equal(split.externalGone.length, 1);
});

test('같은 실패가 여러 번 찍혀도 한 번만 센다', () => {
    const failure = { url: `${SAME}/culture/data/performances.json`, status: 500 };
    const split = classify([], [failure, failure, { ...failure }]);
    assert.equal(split.ownFailures.length, 1);
});

test('화면 이동으로 끊긴 요청(net::ERR_ABORTED)은 실패가 아니다', () => {
    const split = classify([], [
        { url: `${SAME}/culture/_next/image?url=poster.webp`, status: 'net::ERR_ABORTED' },
        { url: 'https://wsrv.nl/?url=poster.webp', status: 'net::ERR_BLOCKED_BY_CLIENT' },
    ]);
    assert.equal(errorCount(split), 0);
    assert.equal(split.externalFailures.length, 0);
});

test('오리진 판정과 일시 오류 상태 목록', () => {
    assert.equal(isSameOriginUrl(`${SAME}/culture/`, SAME), true);
    assert.equal(isSameOriginUrl('https://tickets.interpark.com/goods/1', SAME), false);
    assert.equal(isSameOriginUrl('not a url', SAME), false);
    for (const status of [408, 425, 429, 500, 502, 503, 504]) assert.ok(TRANSIENT_STATUS.has(status));
    assert.equal(TRANSIENT_STATUS.has(404), false);
});
