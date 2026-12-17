import type { Metadata } from "next";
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
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
