/**
 * 실제 수집 시각 (latest collected-at)
 *
 * 신선도를 "파일 커밋 시각"으로 재면, 수집이 실패해 옛 데이터가 보존되거나 링크 정리처럼
 * 수집과 무관한 수정만 있어도 '최신'으로 보인다(2026-12: 국가유산 행사 10-11 수집분이 두 달 넘게
 * 'fresh', 대한민국 구석구석 05-18 수집분이 링크 정리 커밋 때문에 'fresh').
 *
 * 수집기가 항목마다 남기는 수집 시각(dataCollectedAt 등) 중 가장 최근 값을 돌려준다.
 * 항목에 수집 시각이 없는 원천은 null → 호출 쪽에서 예전 방식(커밋 시각)으로 대체한다.
 */
export const COLLECTED_AT_FIELDS = ['dataCollectedAt', 'collectedAt', 'scrapedAt', 'fetchedAt'];

export function recordsOf(json) {
  if (Array.isArray(json)) return json;
  if (json && typeof json === 'object') {
    for (const key of ['items', 'performances', 'data', 'events']) {
      if (Array.isArray(json[key])) return json[key];
    }
  }
  return [];
}

/** 항목들의 수집 시각 중 가장 최근 ISO 문자열. 없거나 해석 불가면 null. 미래 시각은 무시한다. */
export function latestCollectedAt(json, now = new Date()) {
  let best = null;
  const limit = now.getTime() + 60 * 60 * 1000; // 시계 차이 1시간까지만 허용
  for (const item of recordsOf(json)) {
    if (!item || typeof item !== 'object') continue;
    for (const field of COLLECTED_AT_FIELDS) {
      const value = item[field];
      if (!value) continue;
      const t = Date.parse(String(value));
      if (Number.isNaN(t) || t > limit) continue;
      if (best === null || t > best) best = t;
    }
  }
  return best === null ? null : new Date(best).toISOString();
}
