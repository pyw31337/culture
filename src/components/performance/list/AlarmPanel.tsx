import React, { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { clsx } from 'clsx';
import SectionInfoPopover from '../SectionInfoPopover';
import { getLdsMotion } from '@/lib/lds-motion';

interface AlarmPanelProps {
    isOpen: boolean;
    onClose: () => void;
    keywordInput: string;
    onKeywordInputChange: (val: string) => void;
    onAddKeyword: (val: string) => void;
    savedKeywords: string[];
    onRemoveKeyword: (val: string) => void;
}

/**
 * 키워드 알림 팝오버 — 헤더 종 아이콘에 붙는 작은 팝오버.
 *
 * 이전 형태(헤더 아래 전폭 패널, max-h 500px)는 열릴 때 히어로를 밀어내고
 * 화면 1/4을 차지해 첫 화면을 가렸다. 이제는 종 아이콘 아래에 겹쳐 뜨는
 * 작은 팝오버라 히어로를 밀어내지 않고, 바깥을 누르면 닫힌다.
 * (닫기는 부모가 종 아이콘 토글·X 버튼으로 처리하고, 이 패널은
 *  Escape/바깥 클릭 시 onClose를 부르는 투명 백드롭을 함께 둔다.)
 *
 * 전달 방식 — 솔직한 안내: 이 서비스는 브라우저 푸시 알림을 보내지
 * 않는다. 키워드는 이 기기(브라우저)에만 저장되고, 키워드와 맞는
 * 콘텐츠는 홈의 '키워드 콘텐츠' 섹션에서 모아 볼 수 있다.
 * 그 설명은 화면에 직접 쓰지 않고 (i) 정보 마크 뒤에 둔다.
 */
export const AlarmPanel = ({
    isOpen,
    onClose,
    keywordInput,
    onKeywordInputChange,
    onAddKeyword,
    savedKeywords,
    onRemoveKeyword
}: AlarmPanelProps) => {
    const [notice, setNotice] = useState<string | null>(null);

    // 등록/삭제 안내 문구는 잠깐만 보여주고 사라진다.
    useEffect(() => {
        if (!notice) return;
        const timer = window.setTimeout(() => setNotice(null), 5000);
        return () => window.clearTimeout(timer);
    }, [notice]);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const form = e.currentTarget as HTMLFormElement;
        const input = form.querySelector('input');
        const keyword = keywordInput.trim();
        /* 04 흔들어 알리기 — 빈 입력·중복 키워드는 입력칸을 흔든다 */
        if (!keyword) {
            if (input) { input.setAttribute('aria-invalid', 'true'); getLdsMotion()?.shake?.(input); }
            return;
        }
        if (savedKeywords.includes(keyword)) {
            if (input) { input.setAttribute('aria-invalid', 'true'); getLdsMotion()?.shake?.(input); }
            setNotice(`‘${keyword}’ 키워드는 이미 등록되어 있어요.`);
        } else {
            if (input) input.removeAttribute('aria-invalid');
            onAddKeyword(keyword);
            setNotice(`‘${keyword}’ 키워드를 등록했어요. 홈의 키워드 콘텐츠에서 모아 볼 수 있어요.`);
        }
        onKeywordInputChange('');
    };

    const handleRemove = (keyword: string) => {
        onRemoveKeyword(keyword);
        setNotice(`‘${keyword}’ 키워드를 삭제했어요.`);
    };

    if (!isOpen) return null;

    return (
        <>
            {/* 바깥 클릭 닫기용 투명 백드롭 — 패널보다 아래, 헤더보다 위 */}
            <div
                className="fixed inset-0 z-40 cursor-default"
                onClick={onClose}
                aria-hidden="true"
            />
            <div
                role="dialog"
                aria-label="키워드 알림"
                className="absolute right-0 top-[calc(100%+10px)] z-50 w-[min(22rem,calc(100vw-2rem))] overflow-x-clip rounded-2xl border border-purple-500/20 bg-[#1a0b2e]/98 shadow-2xl backdrop-blur-3xl animate-in fade-in zoom-in-95 duration-200 light:border-black/5 light:bg-white/98"
            >
                <div className="p-5">
                    <div className="mb-3 flex items-center justify-between">
                        <h3 className="flex items-center gap-2 align-middle text-base font-extrabold leading-none text-white light:text-black">
                            <Bell size={18} className="shrink-0 align-middle text-purple-400 light:text-purple-600" />
                            <span className="align-middle leading-none text-purple-100 light:text-gray-800">키워드 알림</span>
                            <SectionInfoPopover
                                title="키워드 알림 안내"
                                description={
                                    <>
                                        <p>키워드를 등록하면 홈의 ‘키워드 콘텐츠’에서 그 키워드와 맞는 공연·전시를 모아 볼 수 있어요.</p>
                                        <p className="mt-2">브라우저 푸시 알림은 보내지 않아요. 키워드는 이 기기(브라우저)에만 저장되고, 다른 기기나 계정으로는 이어지지 않아요.</p>
                                    </>
                                }
                            />
                        </h3>
                        <button
                            onClick={onClose}
                            aria-label="키워드 알림 닫기"
                            className="touch-44 touch-44-sm p-1 rounded-full text-gray-500 hover:text-white light:hover:text-black hover:bg-white/10 light:hover:bg-black/10 transition-colors"
                        >
                            <X size={18} />
                        </button>
                    </div>
                    <form onSubmit={handleSubmit} className="mb-3 flex gap-2">
                        <input
                            type="text"
                            value={keywordInput}
                            onChange={(e) => onKeywordInputChange(e.target.value)}
                            placeholder="키워드 추가 (예: 아이유)"
                            aria-label="알림 키워드 입력"
                            className="alarm-keyword-input flex-1 min-w-0 bg-gray-900/80 light:bg-gray-100 border border-white/10 light:border-black/10 rounded-lg px-3 py-2 text-base text-white light:text-black focus:outline-none focus:border-purple-500/50 transition-colors"
                        />
                        <button
                            type="submit"
                            disabled={!keywordInput.trim()}
                            className="shrink-0 bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-extrabold hover:bg-purple-500 disabled:opacity-50 transition-all"
                        >
                            추가
                        </button>
                    </form>
                    {notice && (
                        <p role="status" className="mb-3 rounded-lg bg-purple-500/15 px-3 py-2 text-xs font-semibold leading-relaxed text-purple-200 light:bg-purple-50 light:text-purple-700">
                            {notice}
                        </p>
                    )}
                    {/* Keyword List */}
                    <div className="space-y-2">
                        <label className="text-xs font-extrabold text-gray-500 uppercase tracking-wider">등록된 키워드</label>
                        {savedKeywords.length === 0 ? (
                            <div className="text-center py-6 text-gray-500 bg-gray-800/30 rounded-xl border border-dashed border-white/5 text-xs">
                                키워드를 등록해보세요.
                            </div>
                        ) : (
                            <div className="flex flex-wrap gap-2 max-h-[120px] overflow-x-hidden overflow-y-auto custom-scrollbar">
                                {savedKeywords.map(k => (
                                    <div key={k} className="flex max-w-full min-w-0 items-center gap-2 bg-gray-800 light:bg-white text-white light:text-black pl-3 pr-2 py-2 rounded-full border border-gray-700 light:border-gray-300 hover:border-purple-500/30 transition-all">
                                        <span className="min-w-0 break-all align-middle text-xs font-semibold leading-none">{k}</span>
                                        <button
                                            onClick={() => handleRemove(k)}
                                            aria-label={`‘${k}’ 키워드 삭제`}
                                            className="touch-44 touch-44-sm inline-flex shrink-0 items-center justify-center self-center align-middle p-0.5 rounded-full text-gray-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                                        >
                                            <X size={12} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </>
    );
};
export default AlarmPanel;
