import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SeasonalOverlay } from "@/components/ui/SeasonalOverlay";
import { InternalNoticeModal } from "@/components/ui/InternalNoticeModal";
import "katex/dist/katex.min.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Azuta — Nền tảng Giao bài tập & Thi trực tuyến",
  description: "Hệ thống quản lý lớp học, giao bài tập và thi trực tuyến sạch, không quảng cáo",
};

const themeInitScript = `(function(){try{if(localStorage.getItem("azota_theme")==="dark"){document.documentElement.classList.add("dark");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-900 antialiased dark:bg-[#091124] dark:text-slate-100">
        <div className="flex-1">{children}</div>
        <footer className="border-t border-slate-200/70 py-2.5 text-center text-[11px] font-medium text-slate-500 print:hidden dark:border-white/8 dark:text-slate-400">
          Web thuộc về THk10 THPT Chuyên Nguyễn Đình Chiểu
        </footer>
        <SeasonalOverlay />
        <InternalNoticeModal />
        <Analytics />
      </body>
    </html>
  );
}
