'use client';

import { useEffect } from 'react';
import { resetBodyScroll } from '@/lib/body-scroll-lock';

/**
 * 페이지 진입 시 남아 있는 스크롤 잠금을 강제로 정리한다.
 * 모달·오버레이가 열린 채 라우트가 바뀐 경우처럼, 잠금 주체 없이
 * body에 overflow:hidden / position:fixed가 남아 스크롤이 막히는 것을 막는다.
 */
export default function ResetBodyScroll() {
    useEffect(() => {
        resetBodyScroll();
    }, []);

    return null;
}
