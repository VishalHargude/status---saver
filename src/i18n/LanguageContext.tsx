import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { LanguageMeta, SUPPORTED_LANGUAGES, TranslationDict } from './types';
import { LOCALES_SOUTH_ASIA } from './localesSouthAsia';
import { LOCALES_GLOBAL_WEST } from './localesGlobalWest';
import { LOCALES_GLOBAL_EAST } from './localesGlobalEast';

const ALL_TRANSLATIONS: Record<string, TranslationDict> = {
  ...LOCALES_SOUTH_ASIA,
  ...LOCALES_GLOBAL_WEST,
  ...LOCALES_GLOBAL_EAST,
};

const STORAGE_KEY = 'status_saver_lang_v1';

function resolveInitialLanguage(): string {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && ALL_TRANSLATIONS[saved]) {
      return saved;
    }
  } catch {
    // Ignore storage access restrictions
  }

  try {
    const browserLangs = navigator.languages?.length
      ? navigator.languages
      : [navigator.language || 'en'];
    for (const raw of browserLangs) {
      if (!raw) continue;
      const normalized = raw.trim();
      if (ALL_TRANSLATIONS[normalized]) return normalized;
      const lower = normalized.toLowerCase();
      if (lower.startsWith('zh-tw') || lower.startsWith('zh-hk') || lower.startsWith('zh-hant')) {
        return 'zh-TW';
      }
      if (lower.startsWith('zh')) return 'zh-CN';
      if (lower.startsWith('tl')) return 'fil';
      if (lower.startsWith('iw')) return 'he';
      const base = lower.split('-')[0];
      if (ALL_TRANSLATIONS[base]) return base;
    }
  } catch {
    // Ignore navigator access error
  }
  return 'en';
}

export interface LanguageContextValue {
  langCode: string;
  language: LanguageMeta;
  languages: LanguageMeta[];
  setLanguage: (code: string) => void;
  t: TranslationDict;
  format: (template: string, params: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [langCode, setLangCode] = useState<string>(resolveInitialLanguage);

  const language = useMemo(
    () => SUPPORTED_LANGUAGES.find((l) => l.code === langCode) || SUPPORTED_LANGUAGES[0],
    [langCode]
  );

  const setLanguage = useCallback((code: string) => {
    if (!ALL_TRANSLATIONS[code]) return;
    setLangCode(code);
    try {
      window.localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = language.code;
    document.documentElement.dir = language.dir;
  }, [language.code, language.dir]);

  const format = useCallback(
    (template: string, params: Record<string, string | number>) => {
      return template.replace(/\{(\w+)\}/g, (_, key: string) =>
        params[key] !== undefined ? String(params[key]) : `{${key}}`
      );
    },
    []
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      langCode: language.code,
      language,
      languages: SUPPORTED_LANGUAGES,
      setLanguage,
      t: ALL_TRANSLATIONS[language.code] || ALL_TRANSLATIONS.en,
      format,
    }),
    [language, setLanguage, format]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
