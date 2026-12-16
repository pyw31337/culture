'use client';

import { useEffect, type RefObject } from 'react';

/**
 * 상세 화면 포스터 패럴랙스.
 * 처음 열면 포스터 '위쪽'을 보여주고, 사용자가 내용을 스크롤하는 만큼 같은 프레임 안에서
 * 포스터의 보이는 영역을 아래로 옮겨 끝까지 스크롤하면(또는 프레임이 화면 밖으로 나가면) 포스터 '아래쪽'이 보이게 한다.
 *
 * - object-fit: cover + object-position 의 Y 값(0%→100%)만 바꾸므로, 프레임보다 세로가 길지 않은
 *   가로형 포스터는 자연스럽게 움직이지 않는다.
 * - 스크롤 소스는 화면 구성에 따라 다르다.
 *   1) 데스크톱: 포스터는 고정되고 오른쪽 본문만 스크롤 → 본문 스크롤 진행률
 *   2) 모바일 모달: 포스터와 본문이 함께 스크롤 → 포스터가 화면 밖으로 나갈 때까지의 진행률
 *   3) /p/[id] 모바일: 창(window) 스크롤 → 2)와 같은 방식
 * - passive 리스너 + requestAnimationFrame 으로 한 프레임에 한 번만 계산한다.
 * - prefers-reduced-motion 이면 위쪽 정렬만 하고 움직이지 않는다.
 */
export function usePosterParallax(options: {
    frameRef: RefObject<HTMLElement | null>;
    imageRef: RefObject<HTMLImageElement | null>;
    outerScrollRef: RefObject<HTMLElement | null>;
    contentScrollRef: RefObject<HTMLElement | null>;
    deps?: unknown[];
}) {
    const { frameRef, imageRef, outerScrollRef, contentScrollRef, deps = [] } = options;

    useEffect(() => {
        const image = imageRef.current;
        const frame = frameRef.current;
        if (!image || !frame || typeof window === 'undefined') return;

        image.style.objectPosition = '50% 0%';

        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        if (reduceMotion?.matches) return;

        const isScrollable = (el: HTMLElement | null) => {
            if (!el) return false;
            const overflowY = window.getComputedStyle(el).overflowY;
            return (overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight - el.clientHeight > 1;
        };

        const clamp = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

        const computeProgress = () => {
            const content = contentScrollRef.current;
            const outer = outerScrollRef.current;
            const frameHeight = frame.offsetHeight || 1;

            // 1) 본문만 스크롤되는 데스크톱 레이아웃
            if (isScrollable(content)) {
                const max = content!.scrollHeight - content!.clientHeight;
                return clamp(content!.scrollTop / max);
            }
            // 2) 포스터와 본문이 함께 스크롤되는 모바일 모달
            if (isScrollable(outer)) {
                const outerRect = outer!.getBoundingClientRect();
                const frameRect = frame.getBoundingClientRect();
                const frameTopInContent = frameRect.top - outerRect.top + outer!.scrollTop;
                const max = outer!.scrollHeight - outer!.clientHeight;
                const distance = Math.max(1, Math.min(max, frameTopInContent + frameHeight));
                return clamp(outer!.scrollTop / distance);
            }
            // 3) 창 스크롤(/p/[id] 모바일)
            const frameRect = frame.getBoundingClientRect();
            const frameTopInDoc = frameRect.top + window.scrollY;
            const docMax = document.documentElement.scrollHeight - window.innerHeight;
            const distance = Math.max(1, Math.min(docMax, frameTopInDoc + frameHeight));
            return clamp(window.scrollY / distance);
        };

        let raf = 0;
        let last = -1;
        const update = () => {
            raf = 0;
            const progress = computeProgress();
            if (Math.abs(progress - last) < 0.001) return;
            last = progress;
            image.style.objectPosition = '50% ' + (progress * 100).toFixed(2) + '%';
        };
        const schedule = () => {
            if (!raf) raf = window.requestAnimationFrame(update);
        };

        const targets: Array<HTMLElement | Window> = [window];
        if (outerScrollRef.current) targets.push(outerScrollRef.current);
        if (contentScrollRef.current) targets.push(contentScrollRef.current);
        targets.forEach((target) => target.addEventListener('scroll', schedule, { passive: true }));
        window.addEventListener('resize', schedule, { passive: true });
        image.addEventListener('load', schedule);

        let observer: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            observer = new ResizeObserver(schedule);
            observer.observe(frame);
            if (contentScrollRef.current) observer.observe(contentScrollRef.current);
        }

        const onMotionChange = () => {
            if (reduceMotion?.matches) {
                if (raf) window.cancelAnimationFrame(raf);
                image.style.objectPosition = '50% 0%';
            }
        };
        reduceMotion?.addEventListener?.('change', onMotionChange);

        schedule();

        return () => {
            if (raf) window.cancelAnimationFrame(raf);
            targets.forEach((target) => target.removeEventListener('scroll', schedule));
            window.removeEventListener('resize', schedule);
            image.removeEventListener('load', schedule);
            observer?.disconnect();
            reduceMotion?.removeEventListener?.('change', onMotionChange);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps);
}
