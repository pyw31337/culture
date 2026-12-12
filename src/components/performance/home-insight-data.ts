// 홈 인사이트 카드용 순수 변환 로직.
// culture_analysis.json(어느 화면도 읽지 않던 분석 파일)의 inventory 집계를
// 카드 문구로 바꾼다. 수치는 전부 파일에서 런타임 계산하고 하드코딩하지 않는다.
// 날짜 상대 지표(오늘 종료 등)는 분석 생성일 기준으로 날짜를 붙여 표기하므로
// 카탈로그 갱신이 늦어져도 "오늘"인 척하지 않는다.

export interface CultureAnalysisInventory {
    records?: number;
    dated?: number;
    undated?: number;
    ending_today?: number;
    ending_within_7d?: number;
    ending_within_30d?: number;
    by_genre?: Array<{ key: string; count: number }>;
    by_region?: Array<{ key: string; count: number }>;
}

export interface CultureAnalysis {
    generated_at?: string;
    sections?: { inventory?: CultureAnalysisInventory };
}

export interface HomeInsightCard {
    key: string;
    label: string;
    value: string;
    sub: string;
}

export interface HomeInsight {
    /** 분석 생성 시각(KST) 표기. (i) 뒤에 둔다. */
    generatedLabel: string;
    cards: HomeInsightCard[];
}

const fmt = (n: number) => n.toLocaleString('ko-KR');
const pct = (part: number, total: number) => (total > 0 ? `${((part / total) * 100).toFixed(1)}%` : '');

function kstDateLabel(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul',
        month: 'long',
        day: 'numeric',
    }).format(date);
}

function kstDateTimeLabel(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    }).format(date);
}

export function buildHomeInsight(
    analysis: CultureAnalysis | null | undefined,
    genreLabels: Record<string, string>,
): HomeInsight | null {
    const inv = analysis?.sections?.inventory;
    if (!inv || !inv.records) return null;
    const total = inv.records;
    const generatedAt = analysis?.generated_at || '';
    const baseDate = generatedAt ? kstDateLabel(generatedAt) : '';
    const cards: HomeInsightCard[] = [];

    if (typeof inv.ending_within_7d === 'number') {
        cards.push({
            key: 'ending',
            label: '마감 임박',
            value: `${fmt(inv.ending_within_7d)}건`,
            sub: [
                baseDate ? `${baseDate} 기준 7일 내 종료` : '7일 내 종료',
                typeof inv.ending_today === 'number' ? `그날 종료 ${fmt(inv.ending_today)}건` : '',
                typeof inv.ending_within_30d === 'number' ? `30일 내 ${fmt(inv.ending_within_30d)}건` : '',
            ].filter(Boolean).join(' · '),
        });
    }

    const regions = (inv.by_region || []).filter((r) => r.count > 0);
    if (regions.length > 0) {
        const [top, ...rest] = regions;
        cards.push({
            key: 'region',
            label: '지역 분포',
            value: `${top.key} ${fmt(top.count)}건`,
            sub: [`전체의 ${pct(top.count, total)}`, ...rest.slice(0, 2).map((r) => `${r.key} ${fmt(r.count)}건`)].join(' · '),
        });
    }

    const genres = (inv.by_genre || []).filter((g) => g.count > 0);
    if (genres.length > 0) {
        const [top, ...rest] = genres;
        const labelOf = (key: string) => genreLabels[key] || key;
        cards.push({
            key: 'genre',
            label: '장르 구성',
            value: `${labelOf(top.key)} ${fmt(top.count)}건`,
            sub: [`전체의 ${pct(top.count, total)}`, ...rest.slice(0, 2).map((g) => `${labelOf(g.key)} ${fmt(g.count)}건`)].join(' · '),
        });
    }

    cards.push({
        key: 'scale',
        label: '일정 규모',
        value: `${fmt(total)}건`,
        sub: [
            typeof inv.dated === 'number' ? `날짜 있는 일정 ${fmt(inv.dated)}건` : '',
            typeof inv.undated === 'number' ? `상시·기간 미정 ${fmt(inv.undated)}건` : '',
        ].filter(Boolean).join(' · '),
    });

    if (cards.length === 0) return null;
    return { generatedLabel: generatedAt ? kstDateTimeLabel(generatedAt) : '', cards };
}
