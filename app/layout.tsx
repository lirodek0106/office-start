import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "첫출근 — 수도권 신입 사무직 채용",
  description: "처음 시작하는 커리어를 위한 서울·경기·인천 사무직 채용공고. 신입·경력무관 정규직과 전환형 인턴을 한곳에서 확인하세요.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased">{children}</body>
    </html>
  );
}
