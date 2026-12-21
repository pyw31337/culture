'use client';

import { Performance } from '@/types';
import Portal from './ui/Portal';
import { useEffect } from 'react';
import ContentDetailView from './ContentDetailView';
import { lockBodyScroll } from '@/lib/body-scroll-lock';

interface SharedDetailModalProps {
    performance: Performance;
    allPerformances?: Performance[];
    onClose: () => void;
    isLiked?: boolean;
    onToggleLike?: (id: string) => void;
}

export default function SharedDetailModal({ performance: p, allPerformances = [], onClose, isLiked, onToggleLike }: SharedDetailModalProps) {
    // Close on Escape
    useEffect(() => {
        const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [onClose]);

    // Lock body scroll without losing the list position behind the modal.
    // 참조 카운트 잠금 + freeze: 목록 오버레이 잠금과 겹쳐도 순서에 상관없이
    // 마지막 하나가 풀릴 때 원래 위치와 스크롤로 정확히 돌아간다.
    useEffect(() => {
        return lockBodyScroll(true);
    }, []);

    return (
        <Portal>
            <div
                data-cf-modal-backdrop
                className="lds-bd is-in fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden p-4 text-white dark:text-gray-950"
                style={{ zIndex: 9999, backgroundColor: 'var(--lds-scrim, rgba(0, 0, 0, .5))' }}
                onClick={onClose}
            >
                <div
                    className="absolute inset-0 pointer-events-none opacity-60"
                    style={{
                        backgroundImage:
                            'radial-gradient(circle at 78% 16%, rgba(45, 212, 191, 0.16), transparent 26%), radial-gradient(circle at 88% 32%, rgba(96, 165, 250, 0.16), transparent 28%), radial-gradient(circle at 72% 72%, rgba(232, 121, 249, 0.14), transparent 30%), linear-gradient(105deg, transparent 20%, rgba(34, 211, 238, 0.08) 38%, rgba(168, 85, 247, 0.10) 52%, rgba(236, 72, 153, 0.08) 66%, transparent 82%)',
                    }}
                />

                <div
                    className="relative w-full max-w-[1000px] z-[100]"
                    onClick={(e) => e.stopPropagation()}
                >
                    <ContentDetailView performance={p} allPerformances={allPerformances} mode="modal" onClose={onClose} isLiked={isLiked} onToggleLike={onToggleLike} />
                </div>
            </div>
        </Portal>
    );
}
