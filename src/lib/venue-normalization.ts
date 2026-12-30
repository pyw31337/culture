/**
 * Venue text normalization / placeholder detection shared by the data generator and tests.
 *
 * 2026-12-30 정규화 백필:
 *  - `'장소 확인 필요'` 424건을 감사한 결과 실제 장소가 있는데 지워진 경우가 있었다.
 *    · 인터파크 "신세계본점 더 헤리티지 4F 뮤지엄/ THE HERITAGE 4F" → `/` 가 들어 있다는 이유만으로 generic 처리.
 *    · 맘맘 "The New Children's Museum" → 주소가 '서울특별시' 뿐이라 venue 까지 함께 지워짐.
 *  - 영화는 상영등급(ageRating)을 venue 자리에 저장해 두어 '장소 확인 필요'/'등급 미정'/'전체 관람가'가 venue 로 노출됐다.
 */

function compact(value?: unknown): string {
    if (typeof value !== 'string') {
        if (value === null || value === undefined) return '';
        return String(value).trim();
    }
    return value.replace(/\s+/g, ' ').trim();
}

export const NON_VENUE_TEXT_PATTERNS = [
    /위치\s*정보/,
    /상품\s*상세/,
    /상세\s*페이지/,
    /예약\s*후/,
    /집합\s*장소/,
    /사전\s*조율/,
    /만남의\s*장소/,
    /담당\s*강사/,
    /프로그램마다/,
    /장소가\s*상이/,
    /프로그램별\s*상이/,
    /모카\s*클래스/,
    /단체\s*전시회/,
    /전국\s*출강/,
    /무료\s*각인/,
    /커플\/?친구/,
    /기초\s*마스터/,
    /주\s*과정/,
    /원데이\s*클래스/,
    /정규\s*클래스/,
];

export const GENERIC_VENUE_EXACTS = new Set([
    '서울',
    '서울특별시',
    '경기도',
    '서울/강남',
    '홍대/신촌/이대',
    '홍대/연남',
    '서울/강서',
    '서울/강서/마곡',
    '강남/역삼',
    '송파/잠실/강남',
    '수원/동탄/오산/평택',
    '홍대/단체/출강',
    '성수/단체/출강',
]);

/** `/` 로만 이어진 지역/동네 나열인지 (예: "서울/경기", "홍대/연남"). */
const REGION_SLASH_TOKEN = /^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|경기도|강원|충북|충남|전북|전남|경북|경남|제주|홍대|신촌|이대|연남|강남|역삼|잠실|송파|강서|마곡|성수|수원|동탄|오산|평택|출강|단체|건대|왕십리|명동|종로)$/;

/** 영화 상영등급 문자열. 2026-12-30 이전에는 이 값이 영화 venue 자리에 들어 있었다. */
const MOVIE_RATING_PATTERN = /^(?:등급\s*미정|등급\s*없음|전체\s*관람가|(?:12|15|19)세\s*(?:이상)?\s*관람가|청소년\s*관람불가|제한\s*상영가|미정)$/;

export function isMovieRatingText(value?: string): boolean {
    return MOVIE_RATING_PATTERN.test(compact(value));
}

export function hasDetailedAddress(value?: string): boolean {
    const address = compact(value);
    if (!address || address === '정보 없음' || address === '주소 정보 없음') return false;
    if (/[·ㆍ]/.test(address) && !/\d/.test(address)) return false;
    if (address.split(' ').filter(Boolean).length < 3) return false;
    if (!/\d/.test(address) && /(시|군|구|동|읍|면)$/.test(address)) return false;
    return /(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|충청|전라|경상)/.test(address);
}

export function normalizeAddressRegionWords(value?: string): string {
    return compact(value)
        // 2026 전남·광주 통합: KOPIS now writes "전남광주통합특별시 <구/시/군> ...". The former
        // 광주광역시 districts stay 광주, everything else is 전남 -- without this the whole province
        // fell through to region 'etc' (hidden under every region filter).
        .replace(/전남광주통합특별시\s*(동구|서구|남구|북구|광산구)(?=\s|$)/g, '광주 $1')
        .replace(/전남광주통합특별시/g, '전남')
        .replace(/세종특별자치시|세종시/g, '세종')
        .replace(/서울특별시|서울시/g, '서울')
        .replace(/부산광역시|부산시/g, '부산')
        .replace(/대구광역시|대구시/g, '대구')
        .replace(/인천광역시|인천시/g, '인천')
        .replace(/광주광역시|광주시/g, '광주')
        .replace(/대전광역시|대전시/g, '대전')
        .replace(/울산광역시|울산시/g, '울산')
        .replace(/경기도/g, '경기')
        .replace(/강원특별자치도|강원도/g, '강원')
        .replace(/충청북도/g, '충북')
        .replace(/충청남도/g, '충남')
        .replace(/전북특별자치도|전라북도/g, '전북')
        .replace(/전라남도/g, '전남')
        .replace(/경상북도/g, '경북')
        .replace(/경상남도/g, '경남')
        .replace(/제주특별자치도|제주도/g, '제주');
}

export function getAddressAreaLabel(value?: string): string {
    const parts = normalizeAddressRegionWords(value)
        .split(' ')
        .filter((part) => part && part !== '·' && part !== 'ㆍ');
    if (parts.length >= 2 && /(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/.test(parts[0])) {
        return `${parts[0]} ${parts[1]}`;
    }
    return '';
}

export function getRegionIdFromAddress(value?: string): string {
    const region = normalizeAddressRegionWords(value).split(' ').filter(Boolean)[0];
    if (!region) return '';
    if (region === '서울') return 'seoul';
    if (region === '부산') return 'busan';
    if (region === '대구') return 'daegu';
    if (region === '인천') return 'incheon';
    if (region === '광주') return 'gwangju';
    if (region === '대전') return 'daejeon';
    if (region === '울산') return 'ulsan';
    if (region === '세종') return 'sejong';
    if (region === '경기') return 'gyeonggi';
    if (region === '강원') return 'gangwon';
    if (region === '충북') return 'chungbuk';
    if (region === '충남') return 'chungnam';
    if (region === '전북') return 'jeonbuk';
    if (region === '전남') return 'jeonnam';
    if (region === '경북') return 'gyeongbuk';
    if (region === '경남') return 'gyeongnam';
    if (region === '제주') return 'jeju';
    return '';
}

/**
 * `/` 가 포함돼도 장소명인 경우가 있다 (예: "신세계본점 더 헤리티지 4F 뮤지엄/ THE HERITAGE 4F").
 * 지역 나열("서울/경기"), 주소+안내문("서울 마포구 … / 주차불가 / …"), 제목형 대괄호 표기만 generic 으로 본다.
 */
export function isGenericSlashVenue(text: string): boolean {
    if (!text.includes('/')) return false;
    if (text.trim().endsWith('/')) return true;
    const parts = text.split('/').map((part) => part.trim()).filter(Boolean);
    // "서울/장안동", "수원/용인", "부산 / 요가" 처럼 한쪽이 지역·동네 이름이면 장소명이 아니다.
    if (parts.length >= 2 && (REGION_SLASH_TOKEN.test(parts[0]) || REGION_SLASH_TOKEN.test(parts[parts.length - 1]))) return true;
    if (parts.length >= 2 && parts.every((part) => REGION_SLASH_TOKEN.test(part) || /^[가-힣]{1,6}(?:동|읍|면|가)$/.test(part))) return true;
    if (/(주차|수업\s*시간|인원\s*:|운영\s*시간|문의|골목|근처|바로\s*옆)/.test(text)) return true;
    // "주3회 일3시간 / 주2회 일2시간" 같은 수업 일정 문구
    if (/주\s*\d+\s*회|\d+\s*시간|\d+\s*분/.test(text)) return true;
    // "<뮤지컬> 백설공주 - 부산 (27/01/16)" 처럼 제목·날짜가 섞인 값.
    if (/\d{2,4}\s*[./-]\s*\d{1,2}/.test(text)) return true;
    return false;
}

/**
 * 한/영 병기 장소명에서 대표 이름 하나를 고른다.
 * "신세계본점 더 헤리티지 4F 뮤지엄/ THE HERITAGE 4F" → "신세계본점 더 헤리티지 4F 뮤지엄".
 */
export function normalizeVenueCandidate(value?: string): string {
    let text = compact(value);
    if (!text) return text;
    // 대괄호 지역 태그 제거: "［종로］리얼샷" → "리얼샷", "［이천］ 파밀리에 승마장 승마체험" → "파밀리에 승마장 승마체험"
    const bracket = text.match(/^[\[［]\s*([^\]］]{1,24})\s*[\]］]\s*(.+)$/);
    if (bracket && bracket[2].trim()) text = bracket[2].trim();
    if (!text.includes('/')) return text;
    const parts = text.split('/').map((part) => part.trim()).filter(Boolean);
    if (parts.length !== 2) return text;
    const [first, second] = parts;
    const korean = /[가-힣]/;
    const latinOnly = /^[A-Za-z0-9 &.'()\-]+$/;
    if (korean.test(first) && !korean.test(second) && latinOnly.test(second)) return first;
    if (korean.test(second) && !korean.test(first) && latinOnly.test(first)) return second;
    return text;
}

export function isGenericOrNonVenueText(value?: string): boolean {
    const text = compact(value);
    if (!text) return true;
    if (GENERIC_VENUE_EXACTS.has(text)) return true;
    if (/^[\[［]/.test(text)) return true;
    if (/^online\b|온라인\s*(?:클래스|수업)|비대면/i.test(text)) return true;
    if (/^하루\s*\d+\s*(?:분|시간)/.test(text)) return true;
    if (isGenericSlashVenue(text)) return true;
    if (/^[·ㆍ]\s*\S/.test(text)) return true;
    if (/^(서울|부산|대구|인천|광주|대전|울산|세종|경기|경기도|강원|충북|충남|전북|전남|경북|경남|제주)\s*[·ㆍ]/.test(text)) return true;
    if (!/\d/.test(text) && /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|경기도|강원|충북|충남|전북|전남|경북|경남|제주)\s+[가-힣]+[구군시]$/.test(text)) return true;
    if (NON_VENUE_TEXT_PATTERNS.some((pattern) => pattern.test(text))) return true;
    if (text.length > 24 && /(합니다|드립니다|주세요|예정|참고|안내|확인)/.test(text)) return true;
    return false;
}

export type VenueSanitizeResult = {
    /** 표시할 장소명 ('' = 장소 없음/확인 필요) */
    venue: string;
    /** 정리된 주소 ('' = 의미 있는 주소 없음) */
    address: string;
    /** 좌표를 버려야 하는지 */
    clearCoordinates: boolean;
    /** venue 값이 바뀌었는지 */
    venueChanged: boolean;
};

/**
 * 장소 표시값 정리 규칙 (순수 함수).
 *  - venue 자체가 generic 일 때만 장소를 지역 라벨/공란으로 교체한다.
 *  - venue 가 살아 있으면 주소가 '서울특별시' 같은 약한 값이어도 장소를 지우지 않고 주소만 비운다.
 *  - 영화는 상영등급이 venue 에 남아 있으면 비운다(단일 상영 장소가 없는 콘텐츠).
 */
export function normalizeVenueIdentity(input: {
    genre?: string;
    venue?: string;
    address?: string;
    district?: string;
    hasFallbackCoordinate?: boolean;
}): VenueSanitizeResult {
    const rawVenue = compact(input.venue);
    const venue = normalizeVenueCandidate(rawVenue);
    const address = compact(input.address);
    const areaLabel = getAddressAreaLabel(address) || getAddressAreaLabel(venue);
    const detailedAddress = hasDetailedAddress(address);

    if (input.genre === 'movie') {
        // 영화는 전국 영화관 상영이라 단일 장소가 없다. 등급 문자열이 venue 자리에 있던 과거 버그도 여기서 정리한다.
        return {
            venue: '',
            address: detailedAddress ? address : '',
            clearCoordinates: !detailedAddress || Boolean(input.hasFallbackCoordinate),
            venueChanged: rawVenue !== '' || venue !== '',
        };
    }

    if (isGenericOrNonVenueText(venue)) {
        const safeVenue = areaLabel || compact(input.district) || '장소 확인 필요';
        return {
            venue: safeVenue,
            address: detailedAddress ? address : (areaLabel || ''),
            clearCoordinates: !detailedAddress || Boolean(input.hasFallbackCoordinate),
            venueChanged: safeVenue !== rawVenue,
        };
    }

    const addressIsWeak = isGenericOrNonVenueText(address) && !detailedAddress;
    if (addressIsWeak) {
        return {
            venue,
            address: '',
            clearCoordinates: true,
            venueChanged: venue !== rawVenue,
        };
    }

    return {
        venue,
        address,
        clearCoordinates: false,
        venueChanged: venue !== rawVenue,
    };
}
