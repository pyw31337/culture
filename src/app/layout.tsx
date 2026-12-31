import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Noto_Sans_KR } from "next/font/google";
import "./globals.css";
import Script from 'next/script';
import ProgressBarProvider from "@/components/ProgressBarProvider";
import ErrorBoundary from "@/components/ErrorBoundary";
import InstallApp from "@/components/InstallApp";
import ScrollToTop from "@/components/ScrollToTop";
import ScrollLockReset from "@/components/ScrollLockReset";
import LetsAuthLoader from "@/components/LetsAuthLoader";
import LdsPullRefresh from "@/components/LdsPullRefresh";
import VersionUpdateBanner from "@/components/VersionUpdateBanner";
import { getDataBuildInfo } from "@/lib/performance-data";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const notoSansKr = Noto_Sans_KR({
  variable: "--font-noto-sans-kr",
  subsets: ["latin"],
  weight: ["300", "400", "500", "700", "800"],
});

const gaMeasurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || 'G-5GWFPEPEW5';
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://pyw31337.github.io/culture/"),
  title: "컬처플로우 · 전국 문화 정보 통합 검색",
  description: "공연·전시·행사까지 전국 모든 문화 정보를 한눈에 확인하고 찾아봅니다.",
  openGraph: {
    title: "컬처플로우 · 전국 문화 정보 통합 검색",
    siteName: "컬처플로우",
    url: "https://pyw31337.github.io/culture/",
    description: "공연·전시·행사까지 전국 모든 문화 정보를 한눈에 확인하고 찾아봅니다.",
    images: [
      {
        url: "og-1200x630.png",
        width: 1200,
        height: 630,
        alt: "Culture Flow Preview",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "컬처플로우 · 전국 문화 정보 통합 검색",
    description: "공연·전시·행사까지 전국 모든 문화 정보를 한눈에 확인하고 찾아봅니다.",
    images: ["og-1200x630.png"],
  },
  icons: {
    icon: [
      { url: '/culture/favicon-32.png', type: 'image/png', sizes: '32x32' },
      { url: '/culture/favicon-16.png', type: 'image/png', sizes: '16x16' },
      { url: '/culture/favicon.svg', type: 'image/svg+xml' },
      { url: '/culture/favicon.ico', sizes: 'any' },
    ],
    apple: '/culture/apple-touch-icon.png?v=20261207',
  },
  manifest: '/culture/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Culture Flow',
  },
  formatDetection: {
    telephone: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const buildInfo = getDataBuildInfo();

  return (
    <html lang="ko" suppressHydrationWarning data-lets-app="culture">
      <head>
        <link rel="stylesheet" href="https://pyw31337.github.io/lets-sdk/sdk/lds-tokens.css?v=5.9.0" />
        {/* Preload LDS base/common (imported inside @layer lds in globals.css). Keeping the common link element here also prevents lets-auth.js from re-injecting an unlayered stylesheet. */}
        <link rel="preload" as="style" href="https://pyw31337.github.io/lets-sdk/sdk/lds-base.css?v=5.9.0" />
        <link rel="preload" as="style" href="https://pyw31337.github.io/lets-sdk/sdk/lds-common.css?v=20261220a" />
        <Script id="lds-motion-sdk" src="https://pyw31337.github.io/lets-sdk/sdk/lds-motion.js?v=5.9.0" strategy="beforeInteractive" />
        <link rel="preconnect" href="https://wsrv.nl" crossOrigin="" />
        <link rel="dns-prefetch" href="//wsrv.nl" />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${notoSansKr.variable} antialiased`}
      >
        {/* 렛츠 통합 계정·활동 SDK — 로그인·마이페이지·최근 본·좋아요·댓글·알림·다크모드.
            이 SDK는 붙는 자리에 로그인·검색 버튼을 먼저 그려 넣어서, 하이드레이션
            전에 실행되면 React #418(하이드레이션 실패)을 낸다. 컴포넌트의 effect에서
            붙여 하이드레이션이 끝난 뒤에 실행되게 한다. */}
        <LetsAuthLoader />
        <LdsPullRefresh />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var localTheme = localStorage.getItem('theme');
                  // 컬처플로우의 기본 테마는 라이트(useUserPreferences 기본값과 동일).
                  // 'dark'를 직접 고른 경우에만 어둡게 — 첫 페인트 전에 적용해
                  // 404·상세처럼 설정 훅을 마운트하지 않는 화면도 같은 테마로 보이게 한다.
                  if (localTheme === 'dark') {
                    document.documentElement.classList.add('dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
        {gaMeasurementId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`}
              strategy="lazyOnload"
            />
            <Script id="google-analytics" strategy="lazyOnload">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());

                gtag('config', '${gaMeasurementId}');
              `}
            </Script>
          </>
        )}
        <ProgressBarProvider>
          <ErrorBoundary>
            {children}
            <ScrollLockReset />
            <InstallApp />
            <VersionUpdateBanner
              currentVersion={buildInfo?.version ?? null}
              currentGeneratedAt={buildInfo?.generatedAt ?? null}
            />
            <ScrollToTop />
          </ErrorBoundary>
        </ProgressBarProvider>
      </body>
    </html>
  );
}
