'use client';

interface SkeletonCardProps {
    variant?: 'card' | 'list';
}

/**
 * Skeleton Loading component for performance cards/list items.
 * LDS §32-6 뼈대 먼저 보이기 — 공용 SDK 의 `.lds-skeleton` 계열 클래스를 쓴다.
 */
export default function SkeletonCard({ variant = 'card' }: SkeletonCardProps) {
    if (variant === 'list') {
        return (
            <div className="flex items-center gap-4 p-4 bg-white dark:bg-gray-800 rounded-2xl shadow-sm overflow-hidden" aria-busy="true" aria-label="불러오는 중">
                <span className="lds-skeleton" style={{ display: 'block', width: '80px', height: '80px', borderRadius: '12px', flex: '0 0 auto' }} aria-hidden="true" />
                <div className="flex-1 space-y-3">
                    <span className="lds-skeleton lds-skeleton--title" style={{ display: 'block', width: '75%', height: '20px' }} aria-hidden="true" />
                    <span className="lds-skeleton lds-skeleton--text" style={{ display: 'block', width: '50%', height: '16px' }} aria-hidden="true" />
                    <div className="flex gap-3">
                        <span className="lds-skeleton lds-skeleton--text" style={{ display: 'block', width: '64px', height: '12px' }} aria-hidden="true" />
                        <span className="lds-skeleton lds-skeleton--text" style={{ display: 'block', width: '80px', height: '12px' }} aria-hidden="true" />
                    </div>
                </div>
            </div>
        );
    }

    // Card variant (Thumbnail grid)
    return (
        <div className="relative bg-white dark:bg-gray-800 rounded-2xl shadow-lg overflow-hidden" aria-busy="true" aria-label="불러오는 중">
            <span className="lds-skeleton lds-skeleton--img relative block aspect-[3/4]" style={{ height: 'auto', borderRadius: '0' }} aria-hidden="true" />
            <div className="p-4 space-y-3">
                <span className="lds-skeleton lds-skeleton--title" style={{ display: 'block', width: '80%', height: '20px' }} aria-hidden="true" />
                <span className="lds-skeleton lds-skeleton--text" style={{ display: 'block', width: '60%', height: '16px' }} aria-hidden="true" />
                <div className="flex justify-between items-center pt-2">
                    <span className="lds-skeleton lds-skeleton--text" style={{ display: 'block', width: '64px', height: '16px' }} aria-hidden="true" />
                    <span className="lds-skeleton" style={{ display: 'block', width: '80px', height: '24px', borderRadius: '999px' }} aria-hidden="true" />
                </div>
            </div>
        </div>
    );
}

// Grid wrapper component for multiple skeleton cards
export function SkeletonGrid({ count = 6, variant = 'card' }: { count?: number; variant?: 'card' | 'list' }) {
    return (
        <div className={variant === 'card'
            ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4"
            : "space-y-3"
        }>
            {Array.from({ length: count }).map((_, i) => (
                <SkeletonCard key={i} variant={variant} />
            ))}
        </div>
    );
}
