import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { LangProvider } from '@/components/LangProvider';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: '廣東麻雀計分 | HK Mahjong Scorer',
  description: 'Bilingual Hong Kong Mahjong score calculator (三番起糊 · 中文/EN)',
};

export const viewport: Viewport = {
  themeColor: '#022c22',
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-HK"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans">
        <LangProvider>
          <div className="min-h-screen bg-emerald-950 text-zinc-100">
            {children}
          </div>
        </LangProvider>
      </body>
    </html>
  );
}