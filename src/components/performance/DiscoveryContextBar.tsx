'use client';

import React from 'react';
import { clsx } from 'clsx';
import type { DiscoveryContextId } from '@/types';
import { DISCOVERY_CONTEXTS } from '@/lib/discovery';
import { useHorizontalDragScroll } from '@/hooks/useHorizontalDragScroll';

interface DiscoveryContextBarProps {
    activeContext: DiscoveryContextId;
    onChange: (next: DiscoveryContextId) => void;
    className?: string;
}

export default function DiscoveryContextBar({
    activeContext,
    onChange,
    className,
}: DiscoveryContextBarProps) {
    const { ref, isDragging, dragHandlers } = useHorizontalDragScroll<HTMLDivElement>();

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
            {DISCOVERY_CONTEXTS.map((context) => {
                const active = context.id === activeContext;
                return (
                    <button
                        key={context.id}
                        type="button"
                        onClick={() => onChange(active ? 'all' : context.id)}
                        className={clsx(
                            'inline-flex min-h-[28px] shrink-0 items-center justify-center rounded-full px-3 py-2 text-xs font-bold leading-none transition whitespace-nowrap sm:text-xs',
                            active
                                ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-950'
                                : 'bg-white/85 text-slate-600 ring-1 ring-slate-200/90 hover:text-slate-950 dark:bg-white/8 dark:text-slate-300 dark:ring-white/10 dark:hover:text-white'
                        )}
                    >
                        {context.label}
                    </button>
                );
            })}
        </div>
    );
}
