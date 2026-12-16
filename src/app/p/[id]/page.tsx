import { getAllPerformances } from '@/lib/performance-data';
import ShareRedirect from '@/components/ShareRedirect';
import { Metadata } from 'next';
import ContentDetailView from '@/components/ContentDetailView';
import RainbowBackground from '@/components/ui/RainbowBackground';
import { pickDetailPageExportCandidates } from '@/lib/detail-page-export';
import { buildStructuredData } from '@/lib/event-structured-data';

interface PageProps {
    params: Promise<{ id: string }>;
}

export const dynamicParams = false;

export async function generateStaticParams() {
    const performances = await getAllPerformances();
    const candidates = pickDetailPageExportCandidates(performances);
    // 교차 출처 중복 병합으로 사라진 id로 공유된 예전 /p/{id} 링크도 열리게 한다.
    // 그 id로는 카드가 없으므로 본문이 ShareRedirect 로 /#p={id} 에 보내고,
    // 목록은 aliasIds 로 같은 카드를 연다(PerformanceList).
    if (!candidates.some((p) => (p.aliasIds || []).length > 0)) {
        return candidates.map((p) => ({ id: p.id }));
    }
    const params = new Map<string, { id: string }>();
    for (const p of candidates) {
        params.set(p.id, { id: p.id });
        for (const alias of p.aliasIds || []) {
            if (!params.has(alias)) params.set(alias, { id: alias });
        }
    }
    return [...params.values()];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { id } = await params;
    const decodedId = decodeURIComponent(id);
    const performances = await getAllPerformances();
    const p = performances.find((perf) => perf.id === decodedId);

    if (!p) {
        return {
            title: 'Culture Flow - 전국 통합 문화 검색',
            description: '전국 모든 문화 정보를 한눈에 확인하세요.',
            openGraph: {
                title: 'Culture Flow',
                description: '전국 모든 문화 정보를 한눈에 확인하세요.',
                url: 'https://pyw31337.github.io/culture/',
                siteName: 'Culture Flow',
                images: [
                    {
                        url: 'https://pyw31337.github.io/culture/images/og-image.jpg',
                        width: 1200,
                        height: 600,
                        alt: 'Culture Flow Preview',
                    },
                ],
                type: 'website',
            },
            twitter: {
                card: 'summary_large_image',
                title: 'Culture Flow',
                description: '전국 모든 문화 정보를 한눈에 확인하세요.',
                images: ['https://pyw31337.github.io/culture/images/og-image.jpg'],
            },
        };
    }

    const productionHost = 'https://pyw31337.github.io';
    const basePath = '/culture';
    const posterUrl = p.image || p.poster || p.backupPoster || '';
    
    // Ensure absolute URL construction is robust
    // If it already has the basePath (like /culture), don't add it again.
    let cleanPosterPath = posterUrl;
    if (!posterUrl.startsWith('http') && !posterUrl.startsWith('data:')) {
        if (!posterUrl.startsWith(basePath) && !posterUrl.startsWith('/')) {
            cleanPosterPath = `/${posterUrl}`;
        }
    }

    const absolutePosterUrl = posterUrl.startsWith('http')
        ? posterUrl
        : posterUrl.startsWith(basePath)
            ? `${productionHost}${posterUrl}`
            : `${productionHost}${basePath}${cleanPosterPath}`;

    return {
        title: `${p.title} - Culture Flow`,
        description: `${p.date} | ${p.venue} | 전국 통합 문화 검색 Culture Flow`,
        openGraph: {
            title: `${p.title} - Culture Flow`,
            description: `${p.date} | ${p.venue} | 전국 통합 문화 검색 Culture Flow`,
            url: `${productionHost}${basePath}/p/${id}/`,
            siteName: 'Culture Flow',
            images: [
                {
                    url: absolutePosterUrl,
                    width: 800,
                    height: 1100,
                    alt: p.title,
                },
            ],
            type: 'article',
        },
        twitter: {
            card: 'summary_large_image',
            title: `${p.title} - Culture Flow`,
            description: `${p.date} | ${p.venue} | 전국 통합 문화 검색 Culture Flow`,
            images: absolutePosterUrl,
        },
    };
}

export default async function PerformanceSharePage({ params }: PageProps) {
    const { id } = await params;
    const decodedId = decodeURIComponent(id);
    const performances = await getAllPerformances();
    const p = performances.find((perf) => perf.id === decodedId);

    if (!p) return <ShareRedirect id={decodedId} />;

    return (
        <main className="relative min-h-screen flex flex-col items-center justify-center overflow-hidden selection:bg-emerald-500/30 inverted-share-theme transition-colors duration-500">
            {/* Premium Animated Background */}
            <RainbowBackground />
            
            {/* 3D Floating Squares Effect */}
            <div className="bg-squares opacity-30 sm:opacity-50">
                {[...Array(10)].map((_, i) => (
                    <div key={i} className="bg-square" />
                ))}
            </div>

            {/* Content Container */}
            <ContentDetailView performance={p} mode="standalone" />

            {/* SEO Structured Data */}
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{
                    __html: JSON.stringify(buildStructuredData(p, `https://pyw31337.github.io/culture/p/${id}/`)).replace(/</g, '\\u003c'),
                }}
            />
        </main>
    );
}
