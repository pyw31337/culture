'use client';

import { clsx } from 'clsx';
import type { DiscoveryContextId } from '@/types';
import type { DateFilterId, PriceFilterId } from '@/lib/constants';
import { useHorizontalDragScroll } from '@/hooks/useHorizontalDragScroll';

interface FilterChipBarProps {
    activeDiscoveryContext: DiscoveryContextId;
    onDiscoveryContextChange: (next: DiscoveryContextId) => void;
    selectedDate: DateFilterId | null;
    onDateChange: (next: DateFilterId | null) => void;
    selectedPrice: PriceFilterId | null;
    onPriceChange: (next: PriceFilterId | null) => void;
    className?: string;
}

type UnifiedFilterChip =
    | { kind: 'date'; id: DateFilterId; label: string }
    | { kind: 'context'; id: DiscoveryContextId; label: string }
    | { kind: 'price'; id: PriceFilterId; label: string };

const unifiedChips: UnifiedFilterChip[] = [
    { kind: 'context', id: 'ending_soon', label: '곧 종료' },
    { kind: 'date', id: 'today', label: '오늘' },
    { kind: 'date', id: 'this-week', label: '이번주' },
    { kind: 'date', id: 'weekend', label: '이번주말' },
    { kind: 'context', id: 'indoor', label: '실내' },
    { kind: 'context', id: 'with_kids', label: '아이와' },
    { kind: 'price', id: 'free', label: '무료' },
];

export default function FilterChipBar({
    activeDiscoveryContext,
    onDiscoveryContextChange,
    selectedDate,
    onDateChange,
    selectedPrice,
    onPriceChange,
    className,
}: FilterChipBarProps) {
    const { ref, isDragging, dragHandlers } = useHorizontalDragScroll<HTMLDivElement>();

    const handleChipClick = (chip: UnifiedFilterChip) => {
        if (chip.kind === 'date') {
            onDiscoveryContextChange('all');
            onPriceChange(null);
            onDateChange(selectedDate === chip.id ? null : chip.id);
            return;
        }

        if (chip.kind === 'price') {
            onDiscoveryContextChange('all');
            onDateChange(null);
            onPriceChange(selectedPrice === chip.id ? null : chip.id);
            return;
        }

        onDateChange(null);
        onPriceChange(null);
        onDiscoveryContextChange(activeDiscoveryContext === chip.id ? 'all' : chip.id);
    };

    const isChipActive = (chip: UnifiedFilterChip) => {
        if (chip.kind === 'date') return selectedDate === chip.id;
        if (chip.kind === 'price') return selectedPrice === chip.id;
        return activeDiscoveryContext === chip.id;
    };

    return (
        <div
            ref={ref}
            {...dragHandlers}
            style={{ touchAction: 'pan-x pan-y' }}
            className={clsx(
                'flex max-w-full flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain whitespace-nowrap scrollbar-hide select-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden',
                isDragging ? 'cursor-grabbing' : 'cursor-grab',
                className
            )}
        >
            {unifiedChips.map((chip) => {
                const active = isChipActive(chip);
                return (
                    <button
                        key={`${chip.kind}-${chip.id}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleChipClick(chip)}
                        className={clsx(
                            'touch-44 inline-flex min-h-[30px] shrink-0 items-center justify-center rounded-full border px-4 py-2 text-xs font-extrabold leading-none transition sm:text-xs',
                            active
                                ? 'border-slate-950 bg-slate-950 text-white shadow-lg shadow-slate-900/10 dark:border-white dark:bg-white dark:text-slate-950'
                                : 'border-slate-200 bg-white/90 text-slate-600 hover:border-sky-300 hover:text-sky-700 dark:border-white/10 dark:bg-white/7 dark:text-slate-200 dark:hover:border-sky-300/40 dark:hover:text-white'
                        )}
                    >
                        {chip.label}
                    </button>
                );
            })}
        </div>
    );
}
