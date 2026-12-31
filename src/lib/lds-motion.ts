/**
 * LDS §32 마이크로인터랙션 공용 SDK(window.LDSMotion)에 대한 타입 있는 접근자.
 *
 * 애니메이션 CSS/JS 는 서비스 저장소에 복제하지 않고, lets 저장소의 공용 SDK
 * (https://pyw31337.github.io/lets-sdk/sdk/lds-motion.js)만 호출한다(§29 계약).
 * React 컴포넌트에서는 SDK 자동 훅(data-lds-heart 등) 대신 이 API 를 직접 부른다.
 *   - 좋아요 버튼은 React 가 클릭 직후 aria-pressed 를 먼저 갱신하므로 SDK 의
 *     자동 훅이 "끄는 클릭"으로 오인할 수 있어, 켜는 클릭에서 직접 heartBurst 를 호출한다.
 *   - 모달은 지연 로딩(동적 import) 뒤 커밋되므로 nextPaint() 로 한 프레임 기다린 뒤
 *     expandInPlace 의 FLIP 측정이 새 모달 위치를 잡게 한다.
 */
export interface LdsMotionApi {
    heartBurst?: (
        anchor: Element | null,
        opts?: { target?: Element | string | null; size?: number; color?: string; x?: number; y?: number }
    ) => unknown;
    expandInPlace?: (
        source: Element | null,
        updateFn: () => unknown,
        opts?: { target?: Element | string | null; duration?: number }
    ) => Promise<unknown>;
    flip?: LdsMotionApi['expandInPlace'];
    shake?: (el: Element | null, opts?: { invalid?: boolean }) => unknown;
    rollNumber?: (
        el: Element | null,
        to: number | string,
        opts?: { decimals?: number; prefix?: string; suffix?: string; format?: (v: number) => string; duration?: number }
    ) => unknown;
    skeleton?: (el: Element | null, opts?: { rows?: number; title?: boolean; avatar?: boolean; block?: boolean; label?: string }) => unknown;
    bindPull?: (el: Element | null, opts?: { threshold?: number; onRefresh?: () => void; content?: Element | null }) => unknown;
    setButtonLoading?: (btn: Element | null, on: boolean, opts?: { disable?: boolean }) => unknown;
    setButtonDone?: ((btn: Element | null, opts?: { resetAfter?: number; label?: string }) => unknown) & {
        reset?: (btn: Element | null) => void;
    };
    blurImages?: (root?: Element | Document | null) => unknown;
    refresh?: (root?: Element | Document | null) => unknown;
    readonly reducedMotion?: boolean;
}

export function getLdsMotion(): LdsMotionApi | null {
    if (typeof window === 'undefined') return null;
    const api = (window as unknown as { LDSMotion?: LdsMotionApi }).LDSMotion;
    return api ?? null;
}

/** 두 프레임 뒤에 resolve — React 커밋(모달 마운트) 뒤에 FLIP 대상을 재는 데 쓴다. */
export function nextPaint(): Promise<void> {
    return new Promise((resolve) => {
        if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
            resolve();
            return;
        }
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
    });
}

/**
 * 09 체크로 끝내기 — 버튼이 스스로 체크 아이콘을 바꾸는 React 버튼용.
 * SDK setButtonDone 이 체크 아이콘을 하나 더 넣으면 아이콘이 겹치므로, SDK 가 넣은 아이콘만 지우고
 * 클래스(.lds-btn-done)·리셋 타이머는 그대로 SDK 에 맡긴다.
 */
export function setButtonDoneNoIcon(btn: Element | null, opts?: { resetAfter?: number }): void {
    const M = getLdsMotion();
    if (!btn || !M?.setButtonDone) return;
    M.setButtonDone(btn, opts);
    const extra = btn.querySelector(':scope > .lds-btn-done__ic');
    if (extra) extra.remove();
}
