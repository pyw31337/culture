/**
 * 컬처플로우 — 화면 스크롤 잠금 공용 유틸 (2026-12-09)
 *
 * 문제: 캘린더·지도 오버레이, 상세 모달이 각자 `document.body.style.overflow`를
 * 직접 'hidden'으로 쓰고, 잠금을 풀 때 "내가 잠그기 직전 값"을 그대로 되돌렸다.
 * 잠금 주체가 둘 이상 겹치면(예: 목록 페이지의 오버레이 잠금 + 그 안의 캘린더 잠금)
 * 늦게 풀리는 쪽이 'hidden'을 되돌려 놓아, 이후 라우트로 이동해도 body가 계속
 * 잠긴 채 남았다. 그 결과 /movie 같은 페이지에서 세로 스크롤이 전혀 되지 않았다.
 *
 * 해결: 잠금을 참조 카운트로 관리한다. 마지막 잠금이 풀릴 때 단 한 번만 원래
 * 스타일로 되돌리므로, 어떤 순서로 겹치고 풀려도 'hidden'이 남지 않는다.
 * 라우트 이동 시에는 resetBodyScroll()로 잔여 잠금을 강제로 정리한다.
 */

type SavedStyle = {
    overflow: string;
    paddingRight: string;
    position: string;
    top: string;
    width: string;
};

let lockCount = 0;
let savedStyle: SavedStyle | null = null;
let savedScrollY = 0;
let frozen = false;

function applyLock(freeze: boolean) {
    const body = document.body;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
        body.style.paddingRight = `${scrollbarWidth}px`;
    }
    document.documentElement.style.overflow = 'hidden';

    if (freeze) applyFreeze();
}

function applyFreeze() {
    const body = document.body;
    // 이미 고정된 경우 기준 위치를 유지한다.
    if (body.style.position !== 'fixed') {
        savedScrollY = window.scrollY;
    }
    body.style.position = 'fixed';
    body.style.top = `-${savedScrollY}px`;
    body.style.width = '100%';
    frozen = true;
}

function releaseAll() {
    const body = document.body;
    if (savedStyle) {
        body.style.overflow = savedStyle.overflow;
        body.style.paddingRight = savedStyle.paddingRight;
        body.style.position = savedStyle.position;
        body.style.top = savedStyle.top;
        body.style.width = savedStyle.width;
    } else {
        body.style.overflow = '';
        body.style.paddingRight = '';
        body.style.position = '';
        body.style.top = '';
        body.style.width = '';
    }
    document.documentElement.style.overflow = '';

    if (frozen) {
        window.scrollTo({ top: savedScrollY, behavior: 'auto' });
    }

    savedStyle = null;
    frozen = false;
    savedScrollY = 0;
}

/**
 * 화면 스크롤을 잠근다. 반환값(해제 함수)은 정확히 한 번만 효과가 있다.
 *
 * @param freeze true면 body를 position:fixed로 고정한다(모달 뒤 목록 위치 보존).
 *               iOS처럼 overflow:hidden만으로 잠기지 않는 환경에서 필요하다.
 */
export function lockBodyScroll(freeze = false): () => void {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
        return () => { };
    }

    if (lockCount === 0) {
        savedStyle = {
            overflow: document.body.style.overflow,
            paddingRight: document.body.style.paddingRight,
            position: document.body.style.position,
            top: document.body.style.top,
            width: document.body.style.width,
        };
        savedScrollY = window.scrollY;
        applyLock(freeze);
    } else if (freeze && !frozen) {
        applyFreeze();
    }

    lockCount += 1;
    let released = false;

    return () => {
        if (released) return;
        released = true;
        lockCount = Math.max(0, lockCount - 1);
        if (lockCount === 0) releaseAll();
    };
}

/**
 * 잠금 주체가 하나도 남아 있지 않은데 스타일만 잠긴 채 남았을 때만 푼다.
 * 라우트 이동 시점에 호출해, 정상적으로 새 화면이 건 잠금은 건드리지 않는다.
 */
export function unlockIfLeaked(): void {
    if (typeof document === 'undefined') return;
    if (lockCount > 0) return;

    const body = document.body;
    const html = document.documentElement;
    const leaked =
        body.style.overflow === 'hidden' ||
        body.style.position === 'fixed' ||
        html.style.overflow === 'hidden';
    if (leaked) releaseAll();
}

/**
 * 남아 있는 잠금을 모두 무시하고 스크롤을 되살린다.
 * 라우트 이동·뒤로가기(bfcache 복원)처럼 잠금 주체가 사라졌는데
 * 스타일이 남았을 수 있는 시점에 호출한다.
 */
export function resetBodyScroll(): void {
    if (typeof document === 'undefined') return;

    lockCount = 0;
    releaseAll();

    const body = document.body;
    if (body.style.overflow === 'hidden') body.style.overflow = '';
    if (body.style.position === 'fixed') body.style.position = '';
    if (document.documentElement.style.overflow === 'hidden') {
        document.documentElement.style.overflow = '';
    }
}
