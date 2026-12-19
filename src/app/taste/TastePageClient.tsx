'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, User } from 'lucide-react';
import TasteView from '@/components/TasteView';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';

export default function TastePageClient() {
    const router = useRouter();

    return (
        <div className="taste-shell">
            <header className="myp-top taste-top">
                <button
                    type="button"
                    className="back"
                    aria-label="뒤로가기"
                    onClick={() => {
                        if (window.history.length > 1) router.back();
                        else router.push('/mypage');
                    }}
                >
                    <ArrowLeft size={22} />
                </button>
                <Link href="/" className="taste-logo" aria-label="컬처플로우 홈">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`${BASE}/images/small/cultureflow-app-icon-cutout.webp`} alt="" width={28} height={28} />
                    <span>Culture Flow</span>
                </Link>
                <span className="taste-title">내 취향</span>
                <span className="grow" />
                <Link href="/mypage" className="taste-mypage">
                    <User size={15} aria-hidden="true" style={{ marginRight: 6 }} />
                    마이페이지
                </Link>
                {/* 렛츠 통합 계정 슬롯 — SDK 자동 버튼(검색·로그인)은 이 화면에서 쓰지 않는다 */}
                <div className="ct-lets-slot" data-lets-account="" aria-hidden="true" />
            </header>
            <TasteView />
        </div>
    );
}
