import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import en from './locales/en.json';
import de from './locales/de.json';
import tr from './locales/tr.json';
import fr from './locales/fr.json';
import es from './locales/es.json';
import it from './locales/it.json';
import ar from './locales/ar.json';
import { OTHER_LOCALES } from './otherLocales.ts';
import { detectBrowserLanguage, getLanguageMeta, SUPPORTED_LANGUAGES } from './languages.ts';

const CORE_LOCALES: Record<string, Record<string, string>> = {
  en,
  de,
  tr,
  fr,
  es,
  it,
  ar,
  ...OTHER_LOCALES,
};

interface I18nContextValue {
  language: string;
  translationLanguage: string;
  autoDetectLang: boolean;
  timeFormat: '12h' | '24h';
  isRtl: boolean;
  setLanguage: (code: string) => void;
  setTranslationLanguage: (code: string) => void;
  setAutoDetectLang: (enabled: boolean) => void;
  setTimeFormat: (fmt: '12h' | '24h') => void;
  resetToDeviceLanguage: () => string;
  t: (key: string, fallback?: string) => string;
  formatDate: (date: Date | number) => string;
  formatTime: (date: Date | number) => string;
  formatDateTime: (date: Date | number) => string;
  formatNumber: (num: number) => string;
  formatCurrency: (amount: number, currency?: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const STORAGE_LANG_KEY = 'vynex_app_lang';
const STORAGE_TRANS_KEY = 'vynex_trans_lang';
const STORAGE_AUTO_KEY = 'vynex_auto_lang';
const STORAGE_CLOCK_KEY = 'vynex_clock_fmt';

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [autoDetectLang, setAutoDetectLangState] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_AUTO_KEY);
    return saved === null ? true : saved === 'true';
  });

  const [language, setLanguageState] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
      return saved;
    }
    return detectBrowserLanguage();
  });

  const [translationLanguage, setTranslationLanguageState] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_TRANS_KEY);
    if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
      return saved;
    }
    return detectBrowserLanguage();
  });

  const [timeFormat, setTimeFormatState] = useState<'12h' | '24h'>(() => {
    return localStorage.getItem(STORAGE_CLOCK_KEY) === '12h' ? '12h' : '24h';
  });

  const meta = useMemo(() => getLanguageMeta(language), [language]);
  const isRtl = meta.rtl;

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  }, [language, isRtl]);

  const setLanguage = (code: string) => {
    if (!SUPPORTED_LANGUAGES.some((l) => l.code === code)) return;
    setLanguageState(code);
    localStorage.setItem(STORAGE_LANG_KEY, code);
  };

  const setTranslationLanguage = (code: string) => {
    if (!SUPPORTED_LANGUAGES.some((l) => l.code === code)) return;
    setTranslationLanguageState(code);
    localStorage.setItem(STORAGE_TRANS_KEY, code);
  };

  const setAutoDetectLang = (enabled: boolean) => {
    setAutoDetectLangState(enabled);
    localStorage.setItem(STORAGE_AUTO_KEY, String(enabled));
    if (enabled) {
      const detected = detectBrowserLanguage();
      setLanguage(detected);
    }
  };

  const setTimeFormat = (fmt: '12h' | '24h') => {
    setTimeFormatState(fmt);
    localStorage.setItem(STORAGE_CLOCK_KEY, fmt);
  };

  const resetToDeviceLanguage = () => {
    const detected = detectBrowserLanguage();
    setLanguage(detected);
    setTranslationLanguage(detected);
    return detected;
  };

  const t = (key: string, fallback?: string): string => {
    const dict = CORE_LOCALES[language];
    if (dict && dict[key]) return dict[key];
    const enDict = en as Record<string, string>;
    if (enDict[key]) return enDict[key];
    return fallback || key;
  };

  const formatDate = (date: Date | number): string => {
    const d = typeof date === 'number' ? new Date(date) : date;
    return new Intl.DateTimeFormat(language, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(d);
  };

  const formatTime = (date: Date | number): string => {
    const d = typeof date === 'number' ? new Date(date) : date;
    return new Intl.DateTimeFormat(language, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: timeFormat === '12h',
    }).format(d);
  };

  const formatDateTime = (date: Date | number): string => {
    const d = typeof date === 'number' ? new Date(date) : date;
    return new Intl.DateTimeFormat(language, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: timeFormat === '12h',
    }).format(d);
  };

  const formatNumber = (num: number): string => {
    return new Intl.NumberFormat(language).format(num);
  };

  const formatCurrency = (amount: number, currency = 'USD'): string => {
    return new Intl.NumberFormat(language, { style: 'currency', currency }).format(amount);
  };

  return (
    <I18nContext.Provider
      value={{
        language,
        translationLanguage,
        autoDetectLang,
        timeFormat,
        isRtl,
        setLanguage,
        setTranslationLanguage,
        setAutoDetectLang,
        setTimeFormat,
        resetToDeviceLanguage,
        t,
        formatDate,
        formatTime,
        formatDateTime,
        formatNumber,
        formatCurrency,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
