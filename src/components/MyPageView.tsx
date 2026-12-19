'use client';

/**
 * 컬처플로우 — 마이페이지(/mypage)
 *
 * 한 화면에서 내 문화 취향 전부를 본다.
 *   ① 좋아요한 콘텐츠
 *   ② 좋아요한 공연장 + 그 공연장에서 열리는 공연
 *   ③ 좋아요로 분석한 내 취향과 맞춤 추천 (TasteView 임베드)
 *   ④ 렛츠 계정 로그인 상태·연동
 * 자료: /data/taste-index.json (전체 콘텐츠 색인) · /data/venues.json (공연장 주소·좌표)
 * 좋아요·찜한 공연장은 기기에 저장되고, 로그인하면 렛츠 계정에도 남는다.
 */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ExternalLink, Heart, MapPin, User } from 'lucide-react';
import BottomNav from '@/components/BottomNav';
import TasteView from '@/components/TasteView';
import { useUserPreferences } from '@/hooks/useUserPreferences';
import { useLetsAccount, openLetsPanel, letsLogout } from '@/hooks/useLetsAccount';
import { safeStorage } from '@/lib/safeStorage';

/** 색인 한 줄 — [id, 제목, 장르idx, 지역idx, 요금idx, 실내외idx, 평일주말idx, 연령idx, 포스터, 공연장] */
type TasteItem = [string, string, number, number, number, number, number, number, string, string];

type TasteIndex = {
    genres: string[];
    regions: string[];
    prices: string[];
    indoor: string[];
    time: string[];
    age: string[];
    items: TasteItem[];
};

type VenueInfo = { address?: string; district?: string; lat?: number; lng?: number };

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const EMPTY_INDEX: TasteIndex = { genres: [], regions: [], prices: [], indoor: [], time: [], age: [], items: [] };

const heartSvg = (
    <svg viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20s-7-4.4-9-9.2C1.7 7.5 4 4.5 7.2 4.5c2 0 3.5 1.1 4.8 2.8 1.3-1.7 2.8-2.8 4.8-2.8 3.2 0 5.5 3 4.2 6.3C19 15.6 12 20 12 20z" />
    </svg>
);

const posterOf = (item?: TasteItem) => (item ? String(item[8] || '') : '');

function Card({
    item,
    index,
    liked,
    onToggleLike,
    compact = false,
}: {
    item: TasteItem;
    index: TasteIndex;
    liked: boolean;
    onToggleLike: (id: string) => void;
    compact?: boolean;
}) {
    const id = String(item[0]);
    const title = String(item[1]);
    const genre = index.genres[Number(item[2])] || '';
    const region = index.regions[Number(item[3])] || '';
    const venue = String(item[9] || '');
    const thumb = posterOf(item);
    const meta = [genre, region].filter(Boolean).join(' · ');

    return (
        <div className={`myp-card${compact ? ' compact' : ''}`}>
            <div className="ph">
                <a href={`${BASE}/#p=${encodeURIComponent(id)}`} className="plink" aria-label={`${title} 보기`}>
                    {thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={/^https?:\/\//.test(thumb) ? thumb : `${BASE}${thumb}`} alt="" loading="lazy" />
                    ) : null}
                </a>
                <button
                    type="button"
                    className={`myp-heart${liked ? '' : ' off'}`}
                    aria-pressed={liked}
                    aria-label={`${title} 좋아요 ${liked ? '해제' : ''}`}
                    onClick={() => onToggleLike(id)}
                >
                    {heartSvg}
                </button>
            </div>
            <div className="cap">
                <a href={`${BASE}/#p=${encodeURIComponent(id)}`} className="ttl">{title}</a>
                <p className="mt">{venue ? `${meta}${meta ? ' · ' : ''}${venue}` : meta}</p>
            </div>
        </div>
    );
}

export default function MyPageView() {
    const router = useRouter();
    const { likedIds, favoriteVenues, toggleLike } = useUserPreferences();
    const { user, loggedIn, ready } = useLetsAccount();

    const [index, setIndex] = useState<TasteIndex | null>(null);
    const [venues, setVenues] = useState<Record<string, VenueInfo>>({});

    // 사이트와 같은 테마로 — 저장값이 없으면 라이트(기본)
    useEffect(() => {
        try {
            const stored = safeStorage.get<'light' | 'dark'>('theme', 'light');
            document.documentElement.classList.toggle('dark', stored === 'dark');
        } catch { /* 무시 */ }
    }, []);

    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const res = await fetch(`${BASE}/data/taste-index.json`, { cache: 'force-cache' });
                if (res.ok) {
                    const data = (await res.json()) as TasteIndex;
                    if (alive) setIndex(data);
                }
            } catch { /* 색인이 없으면 좋아요 카드만 비어 보인다 */ }
            if (alive && !index) setIndex((prev) => prev || EMPTY_INDEX);
        })();
        (async () => {
            try {
                const res = await fetch(`${BASE}/data/venues.json`, { cache: 'force-cache' });
                if (res.ok) {
                    const data = (await res.json()) as Record<string, VenueInfo>;
                    if (alive) setVenues(data || {});
                }
            } catch { /* 주소·좌표가 없으면 이름만 보여준다 */ }
        })();
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const byId = useMemo(() => {
        const map = new Map<string, TasteItem>();
        (index?.items || []).forEach((item) => map.set(String(item[0]), item));
        return map;
    }, [index]);

    // 좋아요 콘텐츠 — 최근에 누른 것이 앞으로
    const likedItems = useMemo(() => {
        const out: TasteItem[] = [];
        const seen = new Set<string>();
        [...likedIds].reverse().forEach((id) => {
            if (seen.has(id)) return;
            seen.add(id);
            const item = byId.get(id);
            if (item) out.push(item);
        });
        return out;
    }, [likedIds, byId]);

    // 좋아요한 공연장 → 그 공연장에서 열리는 공연
    const venueGroups = useMemo(() => {
        const items = index?.items || [];
        return favoriteVenues.map((favorite) => {
            const nameKey = favorite.venueName.trim();
            const perfs = items.filter((item) => String(item[9] || '').trim() === nameKey);
            return { favorite, perfs };
        });
    }, [favoriteVenues, index]);

    const missingLikes = Math.max(0, likedIds.length - likedItems.length);
    const loading = index === null;

    return (
        <div className="myp-shell">
            <header className="myp-top">
                <button type="button" className="back" aria-label="홈으로" onClick={() => router.push('/')}>
                    <ArrowLeft size={22} />
                </button>
                <h1>마이페이지</h1>
                <span className="grow" />
                {/* 데스크톱(≥768px) 상단 메뉴 — 이 폭에서는 하단 탭바를 숨긴다 */}
                <nav className="myp-topnav" aria-label="주요 메뉴">
                    <Link href="/">홈</Link>
                    <Link href="/map">지도보기</Link>
                    <Link href="/calendar">달력보기</Link>
                </nav>
                {/* 렛츠 통합 계정 슬롯 — SDK 자동 버튼(검색·로그인)은 이 화면에서 쓰지 않는다 */}
                <div className="ct-lets-slot" data-lets-account="" aria-hidden="true" />
            </header>

            <main className="myp">
                {/* ④ 계정 */}
                <section className="myp-sec account" aria-label="렛츠 계정">
                    <p className="myp-eyebrow">렛츠 계정</p>
                    <div className="myp-account">
                        <span className={`myp-av${loggedIn ? '' : ' guest'}`} aria-hidden="true">
                            {loggedIn
                                ? (user?.name || user?.email || '?').trim().slice(0, 1).toUpperCase()
                                : <User size={24} />}
                        </span>
                        <div className="who">
                            {loggedIn && user ? (
                                <>
                                    <strong>{user.name || '렛츠 계정'}</strong>
                                    <span>{user.email || '로그인됨'} · 좋아요와 찜한 공연장이 계정에 함께 저장됩니다</span>
                                </>
                            ) : (
                                <>
                                    <strong>{ready ? '렛츠 계정으로 로그인' : '계정 확인 중…'}</strong>
                                    <span>로그인하면 좋아요·찜한 공연장이 계정에 저장되어 다른 기기에서도 이어집니다.</span>
                                </>
                            )}
                        </div>
                        <div className="myp-acts">
                            {loggedIn ? (
                                <>
                                    <button type="button" className="myp-btn ghost" onClick={() => openLetsPanel('activity')}>
                                        내 활동·설정
                                    </button>
                                    <button type="button" className="myp-btn ghost" onClick={() => { void letsLogout(); }}>
                                        로그아웃
                                    </button>
                                </>
                            ) : (
                                <button type="button" className="myp-btn" onClick={() => openLetsPanel('login')}>
                                    로그인
                                </button>
                            )}
                        </div>
                    </div>
                </section>

                {/* ① 좋아요한 콘텐츠 */}
                <section className="myp-sec" aria-label="좋아요한 콘텐츠">
                    <p className="myp-eyebrow">내 기록</p>
                    <div className="myp-sec-head">
                        <h2 className="myp-h2">좋아요한 콘텐츠 <span className="n">{likedItems.length}</span></h2>
                        {likedItems.length > 0 && (
                            <Link href="/?view=likes" className="myp-link">홈에서 크게 보기</Link>
                        )}
                    </div>
                    <p className="myp-sub">카드의 하트를 누른 콘텐츠입니다. 하트를 다시 누르면 이 목록에서 빠집니다.</p>

                    {loading ? (
                        <p className="myp-empty">불러오는 중…</p>
                    ) : likedItems.length > 0 ? (
                        <div className="myp-grid">
                            {likedItems.map((item) => (
                                <Card key={String(item[0])} item={item} index={index!} liked onToggleLike={toggleLike} />
                            ))}
                        </div>
                    ) : (
                        <div className="myp-empty-card">
                            <span className="myp-empty-icon" aria-hidden="true"><Heart size={18} /></span>
                            <div className="myp-empty-body">
                                <strong>아직 좋아요한 콘텐츠가 없습니다</strong>
                                <span>마음에 든 공연·전시의 하트를 누르면 여기에 모여 취향 분석에 쓰입니다.</span>
                            </div>
                            <Link href="/" className="myp-link">콘텐츠 둘러보기</Link>
                        </div>
                    )}
                    {missingLikes > 0 && (
                        <p className="myp-empty">이 기기 기록에만 남은 좋아요 {missingLikes}건은 콘텐츠를 다시 열면 목록에 나타납니다.</p>
                    )}
                </section>

                {/* ② 좋아요한 공연장 + 그 공연장의 공연 */}
                <section className="myp-sec" aria-label="좋아요한 공연장">
                    <p className="myp-eyebrow">장소</p>
                    <div className="myp-sec-head">
                        <h2 className="myp-h2">좋아요한 공연장 <span className="n">{favoriteVenues.length}</span></h2>
                        <Link href="/map" className="myp-link">지도에서 찾기</Link>
                    </div>
                    <p className="myp-sub">찜해 둔 공연장과, 그 공연장에서 지금 열리는 공연을 모아 보여줍니다.</p>

                    {favoriteVenues.length > 0 ? (
                        <div className="myp-venues">
                            {venueGroups.map(({ favorite, perfs }) => {
                                const info = venues[favorite.venueName.trim()] || {};
                                const where = [info.district, info.address].filter(Boolean).join(' · ');
                                const mapHref = `${BASE}/map/?mode=location${info.lat && info.lng ? `&lat=${info.lat}&lng=${info.lng}` : ''}&venue=${encodeURIComponent(favorite.venueName)}`;
                                return (
                                    <div className="myp-venue" key={favorite.id}>
                                        <div className="vhead">
                                            <span className="vpin" aria-hidden="true"><MapPin size={15} /></span>
                                            <span className="vname">{favorite.venueName}</span>
                                            <span className="vmeta">{where || `공연 ${perfs.length}건`}</span>
                                            <a className="vmore" href={mapHref}>
                                                지도에서 보기 <ExternalLink size={12} />
                                            </a>
                                        </div>
                                        {loading ? (
                                            <p className="myp-empty">불러오는 중…</p>
                                        ) : perfs.length > 0 ? (
                                            <>
                                                <div className="myp-strip">
                                                    {perfs.slice(0, 6).map((item) => (
                                                        <div className="item" key={String(item[0])}>
                                                            <Card
                                                                item={item}
                                                                index={index!}
                                                                liked={likedIds.includes(String(item[0]))}
                                                                onToggleLike={toggleLike}
                                                                compact
                                                            />
                                                        </div>
                                                    ))}
                                                </div>
                                                {perfs.length > 6 && (
                                                    <p className="myp-empty">
                                                        이 공연장 공연 {perfs.length}건 중 6건만 보여줍니다.{' '}
                                                        <a className="myp-link" href={mapHref}>지도에서 전체 보기</a>
                                                    </p>
                                                )}
                                            </>
                                        ) : (
                                            <p className="myp-empty">이 공연장에서 열리는 공연이 지금은 없습니다.</p>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="myp-empty-card">
                            <span className="myp-empty-icon" aria-hidden="true"><MapPin size={18} /></span>
                            <div className="myp-empty-body">
                                <strong>아직 찜한 공연장이 없습니다</strong>
                                <span>지도에서 단골 공연장을 찜해 두면, 그 공연장의 공연을 여기에 모아 보여줍니다.</span>
                            </div>
                            <Link href="/map" className="myp-link">지도에서 찾기</Link>
                        </div>
                    )}
                </section>

                {/* ③ 내 취향 분석 */}
                <section className="myp-sec" aria-label="내 취향 분석">
                    <TasteView embedded />
                </section>
            </main>

            <BottomNav
                activeMenu={null}
                currentViewMode="mypage"
                onMenuClick={(menu) => {
                    if (menu === 'location') router.push('/?sheet=location');
                    else if (menu === 'category') router.push('/?sheet=category');
                }}
                onMapClick={() => router.push('/map')}
                onCalendarClick={() => router.push('/calendar')}
                likeCount={likedIds.length}
                selectedGenre="all"
                searchMode="keyword"
            />
        </div>
    );
}
