import React from 'react';

/**
 * 카드 로딩 뼈대 — LDS §32-6 `.lds-skeleton` 계열(공용 SDK CSS)을 쓴다.
 * 실제 카드(3:4 포스터 + 하단 제목·메타 + 우상단 하트)와 같은 자리를 잡아 CLS 를 막는다.
 */
export default function SkeletonCard() {
    return (
        <div
            className="relative aspect-[3/4] rounded-[15px] overflow-hidden bg-gray-200 dark:bg-gray-900"
            aria-busy="true"
            aria-label="불러오는 중"
        >
            <span className="lds-skeleton lds-skeleton--img absolute inset-0" style={{ height: '100%', borderRadius: '15px' }} aria-hidden="true" />
            <div className="absolute inset-x-0 bottom-0 p-4 pb-8 pointer-events-none">
                <span className="lds-skeleton" style={{ display: 'block', width: '48px', height: '20px', borderRadius: '999px', marginBottom: '8px' }} aria-hidden="true" />
                <span className="lds-skeleton lds-skeleton--title" style={{ display: 'block', width: '75%', height: '24px', marginBottom: '8px' }} aria-hidden="true" />
                <span className="lds-skeleton lds-skeleton--title" style={{ display: 'block', width: '50%', height: '24px', marginBottom: '12px' }} aria-hidden="true" />
                <span className="lds-skeleton lds-skeleton--text" style={{ display: 'block', width: '33%', height: '16px' }} aria-hidden="true" />
            </div>
            <span className="lds-skeleton lds-skeleton--avatar absolute top-3 right-3" style={{ width: '32px', height: '32px' }} aria-hidden="true" />
        </div>
    );
}
