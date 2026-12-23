'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useLang } from '@/components/LangProvider';
import type { Lang } from '@/lib/i18n';

export default function LanguageGatePage() {
  const router = useRouter();
  const { hasChosenLang, isReady, setLang } = useLang();

  useEffect(() => {
    if (isReady && hasChosenLang) {
      router.replace('/setup');
    }
  }, [isReady, hasChosenLang, router]);

  function handleSelect(nextLang: Lang) {
    setLang(nextLang);
    router.replace('/setup');
  }

  if (!isReady || hasChosenLang) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm text-emerald-200/80">Loading...</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="mb-10 text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-amber-300/80 bg-zinc-50 text-3xl font-bold text-red-600 shadow-lg">
          中
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-white">
          廣東麻雀計分
        </h1>
        <p className="mt-1 text-lg font-medium text-emerald-200">
          HK Mahjong Scorer
        </p>
        <p className="mt-4 inline-flex items-center rounded-full border border-emerald-700 bg-emerald-900/70 px-3 py-1 text-xs font-medium text-amber-300">
          三番起糊 · Min 3 Faan
        </p>
      </div>

      <p className="mb-4 text-center text-sm text-emerald-200/90">
        選擇語言 / Choose Language
      </p>

      <div className="grid gap-4">
        <button
          type="button"
          onClick={() => handleSelect('zh-HK')}
          className="flex flex-col items-center rounded-2xl border border-emerald-700 bg-emerald-900/80 px-6 py-6 text-center shadow-md transition hover:border-amber-300 hover:bg-emerald-800/90 active:scale-[0.98]"
        >
          <span className="text-2xl font-bold text-white">繁體中文</span>
          <span className="mt-1 text-sm text-emerald-200">
            廣東麻雀 · 東南西北 · 出銃／自摸
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelect('en')}
          className="flex flex-col items-center rounded-2xl border border-emerald-700 bg-emerald-900/80 px-6 py-6 text-center shadow-md transition hover:border-amber-300 hover:bg-emerald-800/90 active:scale-[0.98]"
        >
          <span className="text-2xl font-bold text-white">English</span>
          <span className="mt-1 text-sm text-emerald-200">
            HK Mahjong · East/South/West/North · Discard/Self-Draw
          </span>
        </button>
      </div>
    </main>
  );
}