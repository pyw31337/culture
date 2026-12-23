'use client';

import React from 'react';
import { clsx } from 'clsx';
import { useHorizontalDragScroll } from '@/hooks/useHorizontalDragScroll';

interface HorizontalScrollProps {
    children: React.ReactNode;
    className?: string;
}

export const HorizontalScroll = ({ children, className }: HorizontalScrollProps) => {
    const { ref, isDragging, dragHandlers } = useHorizontalDragScroll<HTMLDivElement>();

    return (
        <div className={clsx("relative overflow-hidden", className)}>
            <div
                ref={ref}
                {...dragHandlers}
                className={clsx(
                    "flex w-full gap-2 overflow-x-auto overscroll-x-contain scrollbar-hide pb-2 pt-0.5 select-none",
                    isDragging ? "cursor-grabbing" : "cursor-grab"
                )}
                style={{ touchAction: 'pan-x pan-y' }}
            >
                {children}
            </div>
            <div className="absolute right-0 top-0 bottom-2 w-10 bg-gradient-to-l from-gray-900/35 light:from-white/60 to-transparent pointer-events-none" />
        </div>
    );
};
