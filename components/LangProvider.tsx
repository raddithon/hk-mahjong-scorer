'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { dict, LANG_STORAGE_KEY, type Lang } from '@/lib/i18n';

type Dict = (typeof dict)[Lang];
type StoredLang = Lang | '' | 'loading';

interface LangContextValue {
  lang: Lang;
  hasChosenLang: boolean;
  isReady: boolean;
  t: Dict;
  setLang: (next: Lang) => void;
  toggleLang: () => void;
}

const LangContext = createContext<LangContextValue | null>(null);

const listeners = new Set<() => void>();
let memoryLang: Lang | null = null;

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === LANG_STORAGE_KEY || event.key === null) {
      memoryLang = null;
      callback();
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', handleStorage);
  };
}

function getClientSnapshot(): StoredLang {
  if (memoryLang) return memoryLang;
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'zh-HK' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage access errors (e.g., restricted private mode)
  }
  return '';
}

function getServerSnapshot(): StoredLang {
  return 'loading';
}

export function LangProvider({ children }: { children: ReactNode }) {
  const storedLang = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot
  );

  const isReady = storedLang !== 'loading';
  const hasChosenLang = storedLang === 'zh-HK' || storedLang === 'en';
  const lang: Lang = hasChosenLang ? storedLang : 'zh-HK';

  useEffect(() => {
    if (isReady) {
      document.documentElement.lang = lang;
    }
  }, [isReady, lang]);

  const setLang = useCallback((next: Lang) => {
    memoryLang = next;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors
    }
    notifyListeners();
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'zh-HK' ? 'en' : 'zh-HK');
  }, [lang, setLang]);

  const value = useMemo<LangContextValue>(
    () => ({
      lang,
      hasChosenLang,
      isReady,
      t: dict[lang],
      setLang,
      toggleLang,
    }),
    [lang, hasChosenLang, isReady, setLang, toggleLang]
  );

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  const context = useContext(LangContext);
  if (!context) {
    throw new Error('useLang must be used inside LangProvider');
  }
  return context;
}

export function LangToggle() {
  const { lang, toggleLang } = useLang();

  return (
    <button
      type="button"
      onClick={toggleLang}
      aria-label={lang === 'zh-HK' ? 'Switch to English' : '切換至繁體中文'}
      className="inline-flex items-center gap-1 rounded-full border border-emerald-700 bg-emerald-900/80 px-3.5 py-1.5 text-sm font-semibold text-emerald-100 shadow-sm transition hover:bg-emerald-800 active:scale-95"
    >
      <span className={lang === 'zh-HK' ? 'text-amber-300' : 'text-emerald-300/60'}>
        中
      </span>
      <span className="opacity-40">/</span>
      <span className={lang === 'en' ? 'text-amber-300' : 'text-emerald-300/60'}>
        EN
      </span>
    </button>
  );
}