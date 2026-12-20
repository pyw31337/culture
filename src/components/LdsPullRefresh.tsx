'use client';

/**
 * LDS §32-7 당기면 늘어나기 — 공용 SDK(LDSMotion.bindPull)로 맨 위에서 당겨 새로고침.
 * 문서 스크롤(html)을 스크롤 컨테이너로, 본문(body)을 당겨지는 내용으로 연결한다.
 */
import { useEffect } from 'react';
import { getLdsMotion } from '@/lib/lds-motion';

export default function LdsPullRefresh() {
    useEffect(() => {
        let cancelled = false;
        let tries = 0;
        let timer: number | undefined;

        const bind = () => {
            if (cancelled) return;
            const M = getLdsMotion();
            if (!M || typeof M.bindPull !== 'function') {
                if (tries++ < 12) timer = window.setTimeout(bind, 250);
                return;
            }
            const el = document.documentElement as HTMLElement & { __ldsPullBound?: boolean };
            if (el.__ldsPullBound) return;
            el.setAttribute('data-lds-pull', '72');
            M.bindPull(el, {
                // body 에 will-change: transform 이 붙으면(lds-pull__content) body 가 fixed 자식의 기준이 되어
                // Portal 로 body 에 붙는 모달·시트가 화면 밖으로 밀린다. html 자체를 당겨 내용으로 쓴다.
                content: el,
                threshold: 72,
                onRefresh: () => window.location.reload(),
            });
        };

        bind();
        return () => {
            cancelled = true;
            if (timer) window.clearTimeout(timer);
        };
    }, []);

    return null;
}
