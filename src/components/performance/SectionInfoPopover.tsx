'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Info, X } from 'lucide-react';
import { clsx } from 'clsx';

interface SectionInfoPopoverProps {
    title: string;
    description: string | ReactNode;
    className?: string;
}

export default function SectionInfoPopover({ title, description, className }: SectionInfoPopoverProps) {
    const [isOpen, setIsOpen] = useState(false);
    const wrapperRef = useRef<HTMLDivElement>(null);
    // 닫힘 지연 타이머: mouseleave 때 바로 닫으면 버튼-말풍선 사이 12px 틈에서 깜빡인다.
    const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);
    const openNow = () => { if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; } setIsOpen(true); };
    const closeSoon = () => { if (closeTimer.current) clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => setIsOpen(false), 150); };

    useEffect(() => {
        if (!isOpen) return;

        const handleClickOutside = (event: MouseEvent) => {
            if (!wrapperRef.current?.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };

        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setIsOpen(false);
        };

        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleEscape);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleEscape);
        };
    }, [isOpen]);

    return (
        <div
            ref={wrapperRef}
            className={clsx('relative inline-flex shrink-0 items-center self-center align-middle after:absolute after:left-0 after:top-full after:h-3 after:w-full after:content-[\'\']', className)}
            // hover는 실제 마우스 포인터에만 연다. 터치는 click 토글(탭)이 맡는다.
            // (터치 탭 뒤에 따라오는 에뮬레이션 mouseenter가 click 토글과 겹쳐
            //  바로 닫히는 것을 막는다.)
            onPointerEnter={(event) => { if (event.pointerType === 'mouse') openNow(); }}
            onPointerLeave={(event) => { if (event.pointerType === 'mouse') closeSoon(); }}
        >
            <button
                type="button"
                onClick={() => { if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; } setIsOpen((prev) => !prev); }}
                className="touch-44 touch-44-sm inline-flex h-7 w-7 shrink-0 items-center justify-center self-center align-middle rounded-full border border-white/12 bg-white/8 text-slate-300 transition hover:border-sky-300/35 hover:text-white light:border-slate-200 light:bg-white light:text-slate-500 light:hover:border-sky-300 light:hover:text-sky-700"
                aria-label={`${title} 설명 보기`}
                title={`${title} 설명 보기`}
            >
                <Info className="h-3.5 w-3.5" />
            </button>

            {isOpen && (
                <div className="absolute left-0 top-[calc(100%+0.75rem)] z-40 w-[min(22rem,calc(100vw-2rem))] rounded-3xl border border-white/12 bg-[#07111f]/96 p-4 text-left text-white shadow-[0_20px_50px_rgba(0,0,0,0.35)] light:border-slate-200 light:bg-white light:text-slate-900">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-xs font-extrabold uppercase tracking-[0.24em] text-sky-300 light:text-sky-700">Section Note</p>
                            <h3 className="mt-1 text-sm font-extrabold tracking-tight">{title}</h3>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsOpen(false)}
                            className="rounded-full p-1 text-slate-400 transition hover:bg-white/10 hover:text-white light:hover:bg-slate-100 light:hover:text-slate-900"
                            aria-label="설명 닫기"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>
                    <div className="mt-3 text-sm leading-6 text-slate-300 light:text-slate-600">{description}</div>
                </div>
            )}
        </div>
    );
}
