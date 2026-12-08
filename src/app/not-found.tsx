'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import RainbowBackground from '@/components/ui/RainbowBackground';
import { Home } from 'lucide-react';

export default function NotFound() {
    useEffect(() => {
        // 다른 화면과 같은 테마(기본 어두움)로 그린다. 이 화면은 환경설정 훅을 마운트하지 않아
        // 흰 바탕에 흰 글씨가 되던 문제가 있었다.
        const storedTheme = localStorage.getItem('theme');
        document.documentElement.classList.toggle('dark', storedTheme !== 'light');

        const match = window.location.pathname.match(/\/p\/([^/]+)\/?$/);
        if (!match) return;

        const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
        const decodedId = decodeURIComponent(match[1]);
        const timer = setTimeout(() => {
            window.location.replace(`${basePath}/#p=${encodeURIComponent(decodedId)}`);
        }, 300);

        return () => clearTimeout(timer);
    }, []);

    return (
        <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gray-900 text-white light:bg-white light:text-gray-900">
            <RainbowBackground />
            
            <div className="relative z-10 text-center px-4">
                <h1 className="mb-4 text-9xl font-black opacity-20 light:opacity-10">404</h1>
                <h2 className="text-3xl font-bold mb-6">요청하신 페이지를 찾을 수 없습니다.</h2>
                <p className="mb-10 max-w-md mx-auto text-gray-400 light:text-gray-600">
                    존재하지 않거나 아직 정적 페이지가 생성되지 않은 공연 정보일 수 있습니다.<br />
                    홈으로 돌아가 최신 문화 정보를 확인해보세요.
                </p>
                
                <Link 
                    href="/"
                    className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-2xl bg-purple-600 px-8 py-4 font-bold leading-none text-white shadow-xl shadow-purple-900/20 transition-all hover:scale-105 hover:bg-purple-500 active:scale-95"
                >
                    <Home size={20} />
                    Culture Flow 홈으로 이동
                </Link>
            </div>
            
            {/* 3D Floating Squares Effect */}
            <div className="bg-squares opacity-30 sm:opacity-50 pointer-events-none">
                {[...Array(10)].map((_, i) => (
                    <div key={i} className="bg-square" />
                ))}
            </div>
        </main>
    );
}
