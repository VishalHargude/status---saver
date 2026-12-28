import React from 'react';
import { ExternalLink, LogOut, RotateCcw } from 'lucide-react';
import { AdSenseSlot } from './AdSenseSlot';
import { VidSaverLogo } from './VidSaverLogo';
import { ADSENSE_SLOTS } from '../lib/adsense';
import { getAdCreative } from '../data/adCreatives';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useLanguage } from '../i18n/LanguageContext';

interface ExitAdModalProps {
  adSeed?: number;
  onStay: () => void;
  onExit: () => void;
}

export const ExitAdModal: React.FC<ExitAdModalProps> = ({
  adSeed = 0,
  onStay,
  onExit,
}) => {
  const { t } = useLanguage();
  const isOnline = useOnlineStatus();
  const creative = getAdCreative(adSeed + 2);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-dialog-title"
    >
      <div className="w-full max-w-sm overflow-hidden rounded-3xl bg-white text-[#1C1410] shadow-2xl border border-[#FED7AA]">
        {/* Google Medium Rectangle Ad Slot (exact 300×250 standard) inside Exit Box */}
        <div className="border-b border-[#F8DAC0] bg-[#FFF8F3]">
          <AdSenseSlot
            slotId={ADSENSE_SLOTS.exit}
            refreshKey={`exit_${adSeed}`}
            format="rectangle"
            fixedWidthPx={300}
            fixedHeightPx={250}
            minHeightClass="h-[250px]"
            fallback={
              <a
                href={creative.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (!isOnline) e.preventDefault();
                }}
                className="flex min-h-[250px] flex-col justify-between bg-white p-4 hover:bg-[#FFF9F4] transition-colors"
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-[#C2410C]">
                  <span>{creative.badge}</span>
                  {isOnline && <ExternalLink className="h-3.5 w-3.5" />}
                </div>
                <div className="my-3 flex flex-col items-center text-center gap-2.5">
                  <VidSaverLogo className="h-12" />
                  <div>
                    <p className="text-base font-bold text-[#1C1410]">{creative.headline}</p>
                    <p className="mt-1 text-xs text-[#6B5446] leading-relaxed">
                      {creative.subtitle}
                    </p>
                  </div>
                </div>
                <span className="inline-flex w-full items-center justify-center gap-1.5 min-h-[38px] rounded-xl bg-[#EA580C] text-white text-xs font-bold">
                  <span>{creative.cta}</span>
                  {isOnline && <ExternalLink className="h-3.5 w-3.5" />}
                </span>
              </a>
            }
          />
        </div>

        {/* Exit Prompt & Actions */}
        <div className="p-5 text-center">
          <h2 id="exit-dialog-title" className="text-lg font-bold text-[#1C1410]">
            {t.exitTitle}
          </h2>
          <p className="mt-1 text-xs font-medium text-[#6B5446]">
            {t.exitSubtitle}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onStay}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-[#EA580C] text-white text-sm font-bold hover:bg-[#C2410C] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t.stayBtn}</span>
            </button>

            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl border border-[#E7CFC0] bg-[#FFF8F3] text-[#5C4A3F] text-sm font-bold hover:bg-[#FFEDD5] transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>{t.exitBtn}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
