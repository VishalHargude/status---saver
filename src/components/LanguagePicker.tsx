import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Languages, Search, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  playActionConfirmSound,
  playMenuCloseSound,
  playMenuOpenSound,
} from '../lib/uiSounds';

interface LanguagePickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const LanguagePicker: React.FC<LanguagePickerProps> = ({ open, onOpenChange }) => {
  const { language, languages, setLanguage, t } = useLanguage();
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);

    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (wrapperRef.current && target && !wrapperRef.current.contains(target)) {
        playMenuCloseSound();
        onOpenChange(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playMenuCloseSound();
        onOpenChange(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onOpenChange]);

  const filteredLanguages = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return languages;
    return languages.filter((item) => {
      return (
        item.nativeName.toLowerCase().includes(q) ||
        item.englishName.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.shortCode.toLowerCase().includes(q) ||
        item.searchTerms.toLowerCase().includes(q)
      );
    });
  }, [languages, query]);

  const handleToggle = () => {
    if (open) {
      playMenuCloseSound();
      onOpenChange(false);
    } else {
      playMenuOpenSound();
      onOpenChange(true);
    }
  };

  return (
    <div className="relative" ref={wrapperRef}>
      {/* Sleek Bhavishyadarshan-style Circular '文A' Language Icon Button with Sound & Spring Animation */}
      <button
        type="button"
        onClick={handleToggle}
        aria-label={t.languageTitle}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={`${t.menuLanguage}: ${language.nativeName}`}
        className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-white text-[#C2410C] shadow-sm ring-1 ring-black/5 hover:bg-[#FFF7ED] active:scale-90 transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer ${
          open ? 'scale-105 ring-2 ring-white/70 shadow-md' : 'scale-100'
        }`}
      >
        <Languages
          className={`h-[16px] w-[16px] sm:h-[18px] sm:w-[18px] stroke-[2.15] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            open ? 'rotate-[-10deg] scale-110' : 'rotate-0 scale-100'
          }`}
        />
      </button>

      {/* Searchable Language Picker anchored directly inside the Language Icon */}
      {open && (
        <>
          {/* Subtle dim backdrop on mobile for crystal clarity & easy dismiss */}
          <div
            aria-hidden="true"
            onClick={() => {
              playMenuCloseSound();
              onOpenChange(false);
            }}
            className="fixed inset-0 z-40 bg-black/35 sm:bg-transparent"
          />

          <div
            role="dialog"
            aria-label={t.languageTitle}
            className="animate-popover-bloom fixed left-3 right-3 top-[66px] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-76 z-50 overflow-hidden rounded-2xl bg-white text-[#1C1410] shadow-2xl border border-[#F5DFCE] flex flex-col max-h-[70vh] sm:max-h-[430px]"
          >
            {/* Header + Built-in Search Input */}
            <div className="bg-[#FFF8F3] border-b border-[#F5E6DA] p-3 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Languages className="h-4 w-4 text-[#EA580C] shrink-0 stroke-[2.2]" />
                  <span className="native-script-text text-[13px] font-bold text-[#1C1410] py-0.5 overflow-x-clip whitespace-nowrap text-ellipsis">
                    {t.languageTitle}
                  </span>
                  <span className="text-[10.5px] font-bold text-[#C2410C] bg-[#FFEDD5] px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                    {languages.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playMenuCloseSound();
                    onOpenChange(false);
                  }}
                  aria-label={t.closeAbout}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[#6B5446] hover:bg-[#FFEDD5] hover:text-[#1C1410] active:scale-90 transition-all cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9A7B68]" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.languageSearchPlaceholder}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="native-script-text w-full h-9.5 rounded-xl border border-[#F3D5BE] bg-white pl-9 pr-9 text-[12.5px] text-[#1C1410] placeholder:text-[#9A7B68] focus:border-[#EA580C] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/20"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-5.5 w-5.5 items-center justify-center rounded-full text-[#9A7B68] hover:bg-[#FFF1E6] hover:text-[#1C1410] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable World Languages List — Generous Line Box so Indic/Global Top Matras Never Clip */}
            <div
              role="listbox"
              aria-label={t.languageTitle}
              className="overflow-y-auto overscroll-contain p-1.5 divide-y divide-[#FAF0E8]"
            >
              {filteredLanguages.length === 0 ? (
                <div className="native-script-text py-7 px-4 text-center text-xs font-medium text-[#7C6354]">
                  {t.languageNoResults}
                </div>
              ) : (
                filteredLanguages.map((item) => {
                  const isActive = item.code === language.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onClick={() => {
                        playActionConfirmSound();
                        setLanguage(item.code);
                        onOpenChange(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#FFF3E6] text-[#C2410C]'
                          : 'hover:bg-[#FFF9F4] text-[#1C1410]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="native-script-text text-[13.5px] font-semibold pt-1 pb-0.5 overflow-x-clip whitespace-nowrap text-ellipsis">
                          {item.nativeName}
                        </div>
                        <div className="text-[10.5px] font-medium text-[#7C6354] leading-[1.35] truncate">
                          {item.englishName}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                            isActive
                              ? 'bg-[#EA580C] text-white'
                              : 'bg-[#F8EFE7] text-[#7C6354]'
                          }`}
                        >
                          {item.shortCode}
                        </span>
                        {isActive && (
                          <Check className="h-4 w-4 text-[#EA580C] stroke-[2.8]" />
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
