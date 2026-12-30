import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DXICA",
  description: "Turn any search into a page you can style.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600;700&family=Instrument+Serif&family=Space+Mono:wght@400;700&family=Anton&family=Caveat:wght@400;700&display=swap"
          rel="stylesheet"
        />
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body data-hover="zoom">{children}</body>
    </html>
  );
}
