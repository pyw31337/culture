/**
 * 요청 작품과 외부 후보(TMDB·KMDb·위키백과)가 같은 작품인지 판정한다.
 *
 * 원칙: 제목이 같거나 비슷하다는 것만으로는 근거가 되지 않는다. 확인할 수 없으면 비워 둔다.
 *  - 제목이 정확히 같고 연도(±2)가 맞아야 한다.
 *  - 양쪽 감독을 알면 감독까지 맞아야 한다. 표기 문자가 달라 비교가 안 되면(예: 김승주 / Kim Seung-ju, 宮繁之 / 미야 시게유키)
 *    상영시간·국내 개봉일·출연·원제로 확인한다.
 *  - 제목이 일부만 같거나 영어 제목만 같으면 감독과 상영시간이 모두 맞을 때만 인정한다(다른 판본의 포스터를 막는다).
 * 외부 의존성 없음. 비밀값은 다루지 않습니다.
 */

/** 제목 비교용 — 모든 문장부호·기호·공백을 없앤다. 캐시 키(work-norm)와는 따로 둔다(키가 바뀌면 안 된다). */
export const titleKey = (t) => String(t ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** 사람 이름 비교용 — 로마자는 발음 구별 기호를 없애고 낱말 순서를 무시한다(LEE Jong-un = Jong-un Lee). */
export function personKey(name) {
  const s = String(name ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').normalize('NFC').toLowerCase();
  if (/[가-힣]/.test(s)) return s.replace(/[^\p{L}\p{N}]+/gu, '');
  return s.replace(/[^\p{L}\p{N}\s]+/gu, '').split(/\s+/).filter(Boolean).sort().join('');
}

// 한글 이름 ↔ 로마자 이름 비교용 자음 뼈대. 표기 관습(성/Sung/Seong, 박/Park/Pak)이 제각각이라 모음은 버리고 자음 계열만 본다.
const ONSET = ['k', 'k', 'n', 't', 't', 'r', 'm', 'p', 'p', 's', 's', '', 'c', 'c', 'c', 'k', 't', 'p', ''];
const CODA = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'r', 'k', 'm', 'r', 'r', 'r', 'p', 'r', 'm', 'p', 'p', 't', 't', 'N', 't', 't', 'k', 't', 'p', 't'];
const SURNAME = { park: 'pk', pak: 'pk', lee: '', yi: '', rhee: '', lim: 'm', rim: 'm', yim: 'm' };
const hangulSkeleton = (name) => [...String(name).replace(/[^가-힣]/g, '')].map((ch) => {
  const i = ch.charCodeAt(0) - 0xac00;
  return ONSET[Math.floor(i / 588)] + CODA[i % 28];
}).join('');
const latinToken = (t) => t.replace(/ng/g, 'N').replace(/ch/g, 'c').replace(/[jz]/g, 'c').replace(/[gq]/g, 'k').replace(/d/g, 't')
  .replace(/[bf]/g, 'p').replace(/l/g, 'r').replace(/[aeiouwyh]/g, '').replace(/([a-z])\1/g, '$1');

/** 한글 이름과 로마자 이름이 같은 사람의 표기일 수 있는지(성-이름, 이름-성 두 순서 모두). */
export function sameRomanizedName(hangul, latin) {
  const want = hangulSkeleton(hangul);
  const tokens = String(latin).normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (want.length < 3 || tokens.length < 2) return false;
  const join = ([surname, ...given]) => (SURNAME[surname] ?? latinToken(surname)) + given.map(latinToken).join('');
  return join(tokens) === want || join([tokens.at(-1), ...tokens.slice(0, -1)]) === want;
}

const isHangul = (s) => /[가-힣]/.test(s);
const isLatin = (s) => /[a-z]/i.test(s) && !isHangul(s);
function sameDirector(want = [], got = []) {
  if (overlap(keys(want, personKey), keys(got, personKey))) return true;
  return want.some((a) => got.some((b) => (isHangul(a) && isLatin(b) && sameRomanizedName(a, b)) || (isLatin(a) && isHangul(b) && sameRomanizedName(b, a))));
}

const keys = (list, fn) => new Set((list || []).map(fn).filter(Boolean));
const overlap = (a, b) => [...a].filter((x) => b.has(x)).length;
const yearOf = (d) => Number(String(d ?? '').replace(/[^0-9]/g, '').slice(0, 4)) || null;
const dayOf = (d) => {
  const s = String(d ?? '').replace(/[^0-9]/g, '');
  return s.length >= 8 ? Date.parse(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`) / 864e5 : NaN;
};

/** 요청 작품(+ KOBIS 영화 상세) → 대조 기준. info 가 없으면 제목·영어 제목·연도만으로 만든다. */
export function workIdentity(w = {}, info = null) {
  const people = (list) => (list || []).flatMap((p) => [p?.peopleNm, p?.peopleNmEn]).filter(Boolean);
  return {
    title: w.title || w.title_ko || '',
    titleEn: [w.title_en, w.titleEn, info?.movieNmEn].flat().filter(Boolean),
    imdbId: String(w.imdb_id || w.imdbId || info?.imdb_id || '').trim() || null,
    wikidataId: String(w.wikidata_id || w.wikidataId || info?.wikidata_id || '').trim() || null,
    titleOg: info?.movieNmOg || '',
    years: [...new Set([Number(w.year) || null, yearOf(info?.prdtYear), yearOf(info?.openDt)].filter(Boolean))],
    openDate: info?.openDt || '',
    runtime: Number(info?.showTm) || 0,
    koreanOnly: Boolean(info?.nations?.length) && info.nations.every((n) => n?.nationNm === '한국'),
    directors: people(info?.directors),
    cast: people(info?.actors),
  };
}

/** TMDB 상세 응답(credits·release_dates 포함) → 후보. 검색 결과 한 줄도 받지만 그때는 감독·상영시간이 비어 있다. */
export function tmdbCandidate(d = {}) {
  const people = (list) => (list || []).flatMap((p) => [p?.name, p?.original_name]).filter(Boolean);
  const kr = (d.release_dates?.results || []).filter((r) => r.iso_3166_1 === 'KR');
  const crew = [...(d.credits?.crew || []), ...(d.aggregate_credits?.crew || []).filter((c) => (c.jobs || []).some((j) => j.job === 'Director')).map((c) => ({ ...c, job: 'Director' }))];
  const date = d.release_date || d.first_air_date || '';
  return {
    title: d.title ?? d.name ?? '',
    originalTitle: d.original_title ?? d.original_name ?? '',
    date,
    koreanDates: [date, ...kr.flatMap((r) => (r.release_dates || []).map((x) => x.release_date))].filter(Boolean),
    runtime: Number(d.runtime) || 0,
    imdbId: d.imdb_id || d.external_ids?.imdb_id || null,
    wikidataId: d.wikidata_id || d.external_ids?.wikidata_id || null,
    posterPath: d.poster_path || null,
    language: d.original_language || '',
    mediaType: d.name !== undefined && d.title === undefined ? 'tv' : 'movie',
    directors: people(crew.filter((c) => c.job === 'Director')),
    cast: people(d.credits?.cast),
  };
}

/** 'exact' 한국어 제목 또는 원제가 같음 · 'partial' 영어 제목만 같거나 한쪽이 다른 쪽을 포함 · '' 다름 */
export function titleMatch(identity, cand) {
  const want = titleKey(identity.title);
  const got = [titleKey(cand.title), titleKey(cand.originalTitle)].filter(Boolean);
  if (!want || !got.length) return '';
  const og = titleKey(identity.titleOg);
  const words = (t) => String(t ?? '').normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' ');
  if ([cand.title, cand.originalTitle].some((t) => t && words(t) === words(identity.title))) return 'exact'; // 어순만 다름(부제가 앞뒤로 바뀐 표기)
  if (got.includes(want) || (og && titleKey(cand.originalTitle) === og)) return 'exact';
  if ((identity.titleEn || []).some((t) => got.includes(titleKey(t)))) return 'partial';
  return want.length >= 2 && got.some((t) => t.includes(want) || want.includes(t)) ? 'partial' : '';
}

export function yearMatch(identity, cand) {
  const y = yearOf(cand.date);
  return Boolean(y) && (identity.years || []).some((want) => Math.abs(want - y) <= 2);
}

/**
 * 같은 작품이면 { ok: true, confirmed }, 아니면 { ok: false, reason }.
 * confirmed=false 는 한쪽 감독을 몰라 제목·연도로만 맞춘 경우 — 같은 조건의 후보가 둘 이상이면 고르지 않는다.
 */
export function judgeMatch(identity, cand) {
  const no = (reason) => ({ ok: false, reason });
  // IMDb·위키데이터 ID가 같으면 제목 표기·연도 차이와 무관하게 같은 작품이다.
  if ((identity.imdbId && cand.imdbId === identity.imdbId) || (identity.wikidataId && cand.wikidataId === identity.wikidataId)) return { ok: true, confirmed: true };
  const title = titleMatch(identity, cand);
  if (!title) return no('제목 다름');

  const known = Boolean(identity.directors?.length && cand.directors?.length);
  const director = known && sameDirector(identity.directors, cand.directors);
  const gap = identity.runtime && cand.runtime ? Math.abs(identity.runtime - cand.runtime) : null;
  const yes = (confirmed) => ({ ok: true, confirmed });

  if (title === 'partial') return director && gap !== null && gap <= 3 ? yes(true) : no('제목 일부만 같음');
  if (!yearMatch(identity, cand)) return director && gap !== null && gap <= 3 ? yes(true) : no('연도 다름'); // 감독·상영시간까지 같으면 재개봉
  if (director) return yes(true);

  const foreign = Boolean(identity.koreanOnly && cand.language && cand.language !== 'ko');
  if (!known) {
    if (foreign) return no('제작국 다름');
    if (gap !== null && gap > 10) return no('상영시간 다름');
    if (cand.mediaType === 'tv' && identity.directors?.length) return no('감독 확인 불가'); // 극장 영화를 동명 TV 물로 잇지 않는다
    return yes(false);
  }
  // 감독 이름이 겹치지 않는다: 표기 문자만 다른 같은 사람일 수 있으므로 다른 사실로 확인한다.
  const castShared = overlap(keys(identity.cast, personKey), keys(cand.cast, personKey));
  if (castShared >= 2) return yes(true);
  if (foreign || gap === null || gap > 3) return no('감독 다름');
  const open = dayOf(identity.openDate);
  const sameRelease = (cand.koreanDates || []).some((d) => Math.abs(dayOf(d) - open) <= 14);
  const sameOriginal = Boolean(identity.titleOg) && titleKey(identity.titleOg) === titleKey(cand.originalTitle);
  const sameLength = identity.koreanOnly && cand.language === 'ko' && gap <= 1 && !cand.directors.some(isHangul);
  return sameRelease || castShared || sameOriginal || sameLength ? yes(true) : no('감독 다름');
}

/** 검색 결과에서 상세를 확인해 볼 만한 후보만 추린다(정확한 제목·가까운 연도 순). */
export function searchCandidates(results, identity, max = 4) {
  return (results || []).filter((r) => r)
    .map((r, i) => {
      const c = tmdbCandidate(r);
      return { r, i, title: titleMatch(identity, c), year: yearMatch(identity, c) };
    })
    .filter((x) => x.title)
    .sort((a, b) => (b.title === 'exact') - (a.title === 'exact') || b.year - a.year || Boolean(b.r.poster_path) - Boolean(a.r.poster_path) || a.i - b.i)
    .slice(0, max).map((x) => x.r);
}

/** 위키백과 요약 문서가 이 작품인지 — 제목이 정확히 같고 연도가 적혀 있어야 하며, 감독을 알면 본문에 나와야 한다. */
export function judgeWikipedia(identity, summary = {}) {
  const title = String(summary?.title ?? '').replace(/\s*\([^)]*\)\s*$/, '');
  if (titleMatch(identity, { title }) !== 'exact') return { ok: false, reason: '제목 다름' };
  const text = `${summary?.description ?? ''} ${summary?.extract ?? ''}`;
  const years = (text.slice(0, 300).match(/(?:19|20)\d{2}/g) || []).map(Number);
  if (!years.some((y) => (identity.years || []).some((w) => Math.abs(w - y) <= 1))) return { ok: false, reason: '연도 다름' };
  const body = titleKey(text);
  const director = (identity.directors || []).some((d) => titleKey(d).length >= 2 && body.includes(titleKey(d)));
  if (identity.directors?.length && !director) return { ok: false, reason: '감독 확인 불가' };
  return { ok: true, confirmed: director };
}
