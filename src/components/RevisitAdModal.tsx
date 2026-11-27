import React from 'react';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { AppLogo } from './AppLogo';
import { AdSenseSlot } from './AdSenseSlot';
import { ADSENSE_SLOTS } from '../lib/adsense';
import { getAdCreative } from '../data/adCreatives';

interface RevisitAdModalProps {
  adSeed?: number;
  onComplete: () => void;
}

export const RevisitAdModal: React.FC<RevisitAdModalProps> = ({
  adSeed = 0,
  onComplete,
}) => {
  const creative = getAdCreative(adSeed);

  return (
    <div
      className="fixed inset-0 z-[75] flex flex-col bg-[#FFF8F3] text-[#1C1410]"
      role="dialog"
      aria-modal="true"
      aria-label="App Open Full Page Ad"
    >
      {/* Top Bar Right Above the Full-Page Ad with "Continue to app" */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#F3DDD0] bg-white px-4 sm:px-6">
        <div className="inline-flex items-center gap-2 min-w-0">
          <AppLogo size="sm" variant="on-light" />
          <span className="flex flex-col leading-none min-w-0">
            <span className="text-[14px] sm:text-[16px] font-bold text-[#1C1410] truncate leading-tight">
              Status Saver
            </span>
            <span className="text-[10px] font-normal text-[#7C5B47] truncate leading-none mt-1">
              Powered by VidSaver.in
            </span>
          </span>
        </div>

        <button
          type="button"
          onClick={onComplete}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs sm:text-sm font-bold hover:brightness-105 active:scale-95 transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Continue to app</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* Full-Page Ad Showcase Body — rotates creative & refreshes AdSense on each revisit */}
      <div className="relative flex flex-1 flex-col overflow-hidden">
        <AdSenseSlot
          slotId={ADSENSE_SLOTS.interstitial}
          refreshKey={`revisit_${adSeed}`}
          format="auto"
          minHeightClass="flex-1 min-h-full"
          fallback={
            <a
              href={creative.url}
              target="_blank"
              rel="noopener noreferrer"
              className="relative flex flex-1 flex-col justify-between overflow-hidden"
            >
              {/* Full-bleed atmospheric background visual */}
              <img
                src={creative.heroImage}
                alt="vidsaver.in"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover"
              />
              {/* Measured dark-to-saffron editorial scrim for crisp contrast */}
              <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/45 to-[#1C100A]/95" />

              {/* Top Ad tag */}
              <div className="relative z-10 flex items-center justify-between px-5 pt-4">
                <span className="rounded-md bg-black/55 px-2.5 py-1 text-[11px] font-bold tracking-wider uppercase text-white backdrop-blur-xs">
                  {creative.badge}
                </span>
              </div>

              {/* Bottom Full-Page Brand Spotlight Card */}
              <div className="relative z-10 mx-auto w-full max-w-md px-5 pb-8 sm:pb-12 text-center space-y-5">
                <div className="inline-flex items-center justify-center rounded-2xl bg-white px-5 py-3 shadow-xl">
                  <img
                    src="/assets/aistudio/Vidsaver_logo_c04caae7.JPG"
                    alt="VidSaver"
                    referrerPolicy="no-referrer"
                    className="h-10 sm:h-12 w-auto object-contain"
                  />
                </div>

                <div className="space-y-2 text-white">
                  <h2 className="text-2xl sm:text-3xl font-bold leading-tight drop-shadow-xs">
                    {creative.headline}
                  </h2>
                  <p className="text-sm text-white/85 leading-relaxed">
                    {creative.subtitle}
                  </p>
                </div>

                <div className="pt-1">
                  <span className="inline-flex w-full sm:w-auto min-w-[220px] items-center justify-center gap-2 min-h-[48px] px-7 rounded-full bg-gradient-to-r from-[#FF7A18] to-[#EA580C] text-white text-sm sm:text-base font-bold shadow-xl">
                    <span>{creative.cta} · vidsaver.in</span>
                    <ExternalLink className="h-4 w-4" />
                  </span>
                </div>
              </div>
            </a>
          }
        />
      </div>
    </div>
  );
};
