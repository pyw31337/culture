'use client';

/**
 * 라우트가 바뀔 때 남아 있는 스크롤 잠금을 정리한다.
 *
 * 이전 화면의 오버레이·모달이 어떤 이유로 정리를 마치지 못하고 body의
 * overflow:hidden(또는 position:fixed)이 남으면, 새로 들어온 페이지가
 * 세로 스크롤이 되지 않는 것처럼 보인다. 잠금 주체가 살아 있는 정상 잠금은
 * 건드리지 않고(lockCount > 0), 아무도 잠그지 않았는데 스타일만 남은 경우만 푼다.
 */
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { unlockIfLeaked } from '@/lib/body-scroll-lock';

export default function ScrollLockReset() {
    const pathname = usePathname();

    useEffect(() => {
        unlockIfLeaked();
    }, [pathname]);

    useEffect(() => {
        // 뒤로가기로 bfcache에서 복원될 때도 같은 정리가 필요하다.
        const handlePageShow = (event: PageTransitionEvent) => {
            if (event.persisted) unlockIfLeaked();
        };
        window.addEventListener('pageshow', handlePageShow);
        return () => window.removeEventListener('pageshow', handlePageShow);
    }, []);

    return null;
}
