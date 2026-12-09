'use client';

/**
 * 렛츠 통합 계정 SDK 로더 (2026-12-09)
 *
 * SDK는 붙는 자리에 로그인·검색 버튼을 먼저 그려 넣는다. 이 스크립트가 React
 * 하이드레이션보다 먼저 실행되면, React가 서버 HTML과 다른 DOM을 보고
 * "React #418 (하이드레이션 실패)" 페이지 에러를 낸다. <head>의 동기 스크립트도,
 * next/script의 afterInteractive도 큰 목록 페이지에서는 하이드레이션이 끝나기
 * 전에 실행될 수 있어 에러가 남았다.
 *
 * 그래서 이 컴포넌트의 useEffect(하이드레이션이 끝난 뒤 실행)에서 스크립트를
 * 붙인다. SDK가 없으면 로그인 바만 잠시 늦게 나타나고 화면 동작에는 영향이 없다.
 */
import { useEffect } from 'react';

const SDK_SRC = 'https://pyw31337.github.io/lets/sdk/lets-auth.js?v=search3';

export default function LetsAuthLoader() {
    useEffect(() => {
        if (typeof document === 'undefined') return;
        if ((window as unknown as { LetsAuth?: unknown }).LetsAuth) return;
        if (document.querySelector('script[data-lets-auth-loader]')) return;

        const script = document.createElement('script');
        script.src = SDK_SRC;
        script.async = true;
        script.dataset.letsAuthLoader = '';
        document.body.appendChild(script);
    }, []);

    return null;
}
