import type { Metadata } from 'next';
import MyPageView from '@/components/MyPageView';

export const metadata: Metadata = {
    title: '마이페이지 — Culture Flow',
    description: '좋아요한 콘텐츠·공연장과 그 공연장의 공연, 좋아요로 분석한 내 취향과 맞춤 추천을 한곳에서 봅니다.',
};

export default function MyPage() {
    return <MyPageView />;
}
