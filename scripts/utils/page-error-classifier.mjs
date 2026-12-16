/**
 * 스모크 검사의 오류 분류기.
 *
 * 브라우저는 실패한 리소스 요청을 URL 없이 `Failed to load resource: ... 503`로만
 * 콘솔에 남긴다. 그래서 어느 요청이 실패했는지는 response/requestfailed 이벤트로 따로
 * 모으고, 여기서 우리 사이트 자산인지 외부 자산인지로 나눈다.
 *
 *  - 같은 오리진 실패 → 우리 잘못이므로 검사 실패
 *  - 외부 5xx·429 등 → 일시적일 수 있으므로 경고(재시도는 호출하는 쪽에서)
 *  - 외부 4xx → 남의 사이트에서 내려간 링크, 경고
 *  - 그 밖의 콘솔 오류·pageerror → 검사 실패
 *
 * 2026-12-16: 외부 포스터 CDN의 503 한 건 때문에 smoke-ui가 빨간불이 되어
 * 배포를 다시 돌려야 했던 일이 있어(실행 49639684304, 시도 1) 이 분류를 넣었다.
 */

/** 5xx·429는 상대 서버가 잠깐 막은 경우가 많아 재시도로 거른다. */
export const TRANSIENT_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

/** 콘솔 텍스트에 남는 잡음은 실패로 보지 않는다(브라우저·확장 기능). */
const IGNORED_CONSOLE_NOISE = /favicon|ERR_BLOCKED|net::ERR_/i;
/** 리소스 로드 실패는 콘솔 텍스트에 URL이 없다. 네트워크 이벤트로 판정한다. */
const RESOURCE_LOAD_NOISE = /Failed to load resource/i;
/** 화면 이동으로 끊긴 요청은 실패가 아니다(예전 콘솔 필터와 같은 기준). */
const ABORTED_REQUEST = /net::ERR_ABORTED|net::ERR_BLOCKED/i;
const isAbortedRequest = (status) => typeof status === 'string' && ABORTED_REQUEST.test(status);

export const isSameOriginUrl = (url, sameOrigin) => {
    try {
        return new URL(url).origin === sameOrigin;
    } catch {
        return false;
    }
};

/**
 * @param {object} input
 * @param {string[]} input.errors 콘솔·페이지 오류 문자열
 * @param {{url: string, status: number|string}[]} input.netFailures 4xx 이상 응답과 실패한 요청
 * @param {string} input.sameOrigin 우리 사이트 오리진(예: https://pyw31337.github.io)
 */
export function splitPageErrors({ errors, netFailures, sameOrigin }) {
    const appErrors = errors.filter(
        (text) => !IGNORED_CONSOLE_NOISE.test(text) && !RESOURCE_LOAD_NOISE.test(text),
    );

    const seen = new Set();
    const uniqueFailures = [];
    for (const failure of netFailures) {
        if (isAbortedRequest(failure.status)) continue;
        const key = `${failure.status}|${failure.url}`;
        if (seen.has(key)) continue;
        seen.add(key);
        uniqueFailures.push(failure);
    }

    const ownFailures = uniqueFailures.filter((failure) => isSameOriginUrl(failure.url, sameOrigin));
    const externalFailures = uniqueFailures.filter((failure) => !isSameOriginUrl(failure.url, sameOrigin));

    return {
        appErrors,
        ownFailures,
        externalTransient: externalFailures.filter((failure) => TRANSIENT_STATUS.has(Number(failure.status))),
        externalGone: externalFailures.filter((failure) => !TRANSIENT_STATUS.has(Number(failure.status))),
        /** 외부 자산 오류는 검사를 실패시키지 않지만, 판단에 쓸 수 있게 정리해 준다. */
        externalFailures,
    };
}

/** 실패로 기록할 상세 문자열. 우리 자산 실패는 URL까지 남겨 바로 원인을 찾게 한다. */
export function buildErrorDetails({ appErrors, ownFailures }, limit = 3) {
    return [
        ...appErrors,
        ...ownFailures.map((failure) => `자체 자산 ${failure.status}: ${failure.url}`),
    ].slice(0, limit);
}

export function errorCount({ appErrors, ownFailures }) {
    return appErrors.length + ownFailures.length;
}
