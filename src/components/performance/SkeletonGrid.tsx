import React from 'react';
import { clsx } from 'clsx';
import SkeletonCard from './SkeletonCard';

// Skeleton Loading Component for List View — LDS §32-6 `.lds-skeleton` 계열(공용 SDK CSS)
const SkeletonListItem = () => (
    <div
        className="flex gap-4 p-4 rounded-xl bg-gray-900/50 light:bg-white/50 border border-gray-800 light:border-gray-200"
        aria-busy="true"
        aria-label="불러오는 중"
    >
        <span className="lds-skeleton" style={{ display: 'block', width: '96px', height: '128px', borderRadius: '10px', flex: '0 0 auto' }} aria-hidden="true" />
        <div className="flex-1 flex flex-col justify-center gap-3">
            <span className="lds-skeleton" style={{ display: 'block', width: '64px', height: '16px', borderRadius: '999px' }} aria-hidden="true" />
            <span className="lds-skeleton lds-skeleton--title" style={{ display: 'block', width: '75%', height: '20px' }} aria-hidden="true" />
            <span className="lds-skeleton lds-skeleton--text" style={{ display: 'block', width: '50%', height: '16px' }} aria-hidden="true" />
            <span className="lds-skeleton lds-skeleton--text" style={{ display: 'block', width: '25%', height: '16px', marginTop: '8px' }} aria-hidden="true" />
        </div>
    </div>
);

// Skeleton Grid for multiple cards
export default function SkeletonGrid({ count = 8, isListMode = false }: { count?: number; isListMode?: boolean }) {
    return (
        <div className={clsx(
            "grid gap-4 sm:gap-6",
            isListMode
                ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
                : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5"
        )}>
            {Array.from({ length: count }).map((_, i) => (
                isListMode ? <SkeletonListItem key={i} /> : <SkeletonCard key={i} />
            ))}
        </div>
    );
}
