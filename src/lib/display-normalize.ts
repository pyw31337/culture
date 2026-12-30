/**
 * 공연·전시 화면 표시 정규화 — 렛츠 데이터 표시·정제 표준(v1, pyw31337/lets docs/DATA_DISPLAY_STANDARD.md)의 컬처 적용.
 * 원본 데이터(public/data/*.json)는 그대로 두고, 화면에 내보내기 직전에만 정리한다.
 * 같은 규칙의 공용 SDK: pyw31337/lets sdk/lets-format.js
 */

const MISSING_EXACT = new Set(['', '-', '–', '—', '−', '.', '/', '없음', '미상', '미확인', '정보없음', '정보 없음',
    'n/a', 'na', 'null', 'undefined', 'none', '알수없음', '알 수 없음', '?', '??', 'unknown']);
const MISSING_RE = /^(?:정보\s*)?(?:없음|미상|미확인|확인\s*불가|확인\s*필요|알\s*수\s*없음|unknown|n\/?a|null|none)$/i;

const ENTITY_MAP: Record<string, string> = { amp: '&', nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'", middot: '·', bull: '·', hellip: '…', ndash: '–', mdash: '—' };

export function isMissingDisplayValue(value: unknown): boolean {
    if (value == null) return true;
    if (typeof value === 'number') return !Number.isFinite(value);
    if (Array.isArray(value)) return value.length === 0 || value.every(isMissingDisplayValue);
    const s = String(value).trim().toLowerCase();
    return MISSING_EXACT.has(s) || MISSING_RE.test(s);
}

function decodeEntities(input: string): string {
    let s = input;
    for (let pass = 0; pass < 2; pass++) {
        const next = s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, body: string) => {
            const lower = body.toLowerCase();
            if (lower.startsWith('#')) {
                const code = lower.startsWith('#x') ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
                if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return m;
                try { return String.fromCodePoint(code); } catch { return m; }
            }
            return Object.prototype.hasOwnProperty.call(ENTITY_MAP, lower) ? ENTITY_MAP[lower] : m;
        });
        if (next === s) break;
        s = next;
    }
    return s;
}

/** HTML 엔티티·위키/마크다운 꼬리표·제로폭 문자·연속 공백을 정리한 표시용 텍스트. 결측 표기는 ''. */
export function cleanDisplayText(value: unknown): string {
    if (value == null) return '';
    let s = String(value).replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/\u00a0/g, ' ');
    s = s.replace(/<br\s*\/?>/gi, ' ');
    s = decodeEntities(s);
    s = s.replace(/<\/?(?:br|p|div|span|img|a|b|strong|em|i|u|ul|ol|li|table|tr|td|th|h[1-6]|sup|sub|hr)\b[^>]*>/gi, ' ');
    s = s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/__([^_\n]+)__/g, '$1').replace(/`([^`\n]+)`/g, '$1');
    s = s.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    return isMissingDisplayValue(s) ? '' : s;
}

/** 여러 줄 텍스트를 정리된 줄 배열로(빈 줄·결측 제거). */
export function cleanDisplayLines(value: unknown): string[] {
    if (value == null) return [];
    return String(value).replace(/\u00a0/g, ' ').split(/\r?\n/)
        .map((line) => cleanDisplayText(line))
        .filter(Boolean);
}

const PLACEHOLDER_VENUE_RE = /^(?:장소\s*(?:확인\s*필요|미정|미확인|미상)|확인\s*필요|정보\s*없음|미정)$/;

/**
 * 장소 표시: 앞뒤 구분자(·)와 중복 공백을 정리하고, '장소 확인 필요' 같은 안내 문구는 ''로 돌려준다(슬롯 숨김).
 * '경기 ·' 처럼 지역 뒤에 구분자만 남은 값은 '경기'로 정리한다.
 */
export function formatVenueDisplay(value: unknown): string {
    let text = cleanDisplayText(value);
    if (!text) return '';
    text = text.replace(/\s*[·ㆍ]\s*$/g, '').replace(/^[·ㆍ]\s*/g, '').replace(/\s+/g, ' ').trim();
    if (!text || PLACEHOLDER_VENUE_RE.test(text)) return '';
    return text;
}

function formatWonAmounts(text: string): string {
    return text.replace(/(?<![\d,])(\d{4,7})(\s*원)/g, (_, digits: string, unit: string) => `${Number(digits).toLocaleString('ko-KR')}${unit}`);
}

/**
 * 가격 표시: 줄바꿈으로 쌓인 좌석별 가격을 ' · ' 구분 한 줄로 정리하고, '70000원'을 '70,000원'으로 맞춘다.
 * 예) 'VIP석 70,000원\nR석 50,000원' → 'VIP석 70,000원 · R석 50,000원'
 */
export function formatPriceDisplay(value: unknown): string {
    const lines = cleanDisplayLines(value);
    if (!lines.length) return '';
    return formatWonAmounts(lines.join(' · '));
}

const FACILITY_RULES: Array<[RegExp, string]> = [
    [/^(?:무선\s*인터넷|와이파이|wi-?fi|wifi)$/i, '와이파이'],
    [/^장애인\s*주차$/, '장애인 주차'],
    [/^장애인\s*화장실$/, '장애인 화장실'],
    [/^수유(?:실|방)$/, '수유실'],
    [/^엘리베이터$/, '엘리베이터'],
    [/^주차(?:장)?$/, '주차'],
    [/^카페$/, '카페'],
];

/** 편의시설 라벨 정규화 — 같은 뜻의 다른 표기(장애인주차 등)를 하나로. */
export function canonicalFacilityLabel(value: unknown): string {
    const text = cleanDisplayText(value);
    if (!text) return '';
    const compact = text.replace(/\s+/g, ' ');
    for (const [re, label] of FACILITY_RULES) if (re.test(compact)) return label;
    return compact;
}

/** 편의시설 목록 — 정규화 + 중복 제거 후 ' · '로 이어 표시(최대 8개). */
export function formatVenueAmenities(value: unknown, max = 8): string {
    const raw = Array.isArray(value) ? value : (value == null ? [] : String(value).split(/[,/|·]/));
    const out: string[] = [];
    for (const item of raw) {
        const label = canonicalFacilityLabel(item);
        if (!label) continue;
        if (!out.includes(label)) out.push(label);
    }
    return out.slice(0, max).join(' · ');
}

/** 관람연령 표기 통일: '전체관람가' → '전체 관람가', '15세이상관람가' → '15세 이상 관람가'. 결측은 ''. */
export function formatAgeRatingDisplay(value: unknown): string {
    let text = cleanDisplayText(value);
    if (!text) return '';
    text = text.replace(/\s*관람가$/, ' 관람가').replace(/이상\s*관람가/g, ' 이상 관람가').replace(/\s+/g, ' ').trim();
    text = text.replace(/^전체\s*관람가$/, '전체 관람가');
    return text;
}
