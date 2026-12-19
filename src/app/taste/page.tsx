import type { Metadata } from 'next';
import TastePageClient from './TastePageClient';

export const metadata: Metadata = {
  title: '내 취향 — Culture Flow',
  description: '좋아요한 전시·공연·축제의 장르·지역·요금대·실내/야외·평일/주말·관람연령을 겹쳐 만든 취향 분석과 맞춤 추천.',
};

export default function TastePage() {
  return <TastePageClient />;
}
