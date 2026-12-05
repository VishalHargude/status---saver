import React from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useLanguage } from '../i18n/LanguageContext';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const { t } = useLanguage();

  if (isInstalled || !isInstallable) return null;

  return (
    <button
      type="button"
      onClick={() => void install()}
      className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 sm:px-3.5 rounded-xl bg-white text-[#C2410C] text-xs sm:text-sm font-bold shadow-xs hover:bg-[#FFF7ED] active:scale-95 transition-all whitespace-nowrap shrink-0 cursor-pointer"
    >
      <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
      <span>{t.installApp}</span>
    </button>
  );
};
