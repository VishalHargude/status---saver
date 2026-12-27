import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { AppLogo } from './AppLogo';
import { AdSenseSlot } from './AdSenseSlot';
import { ADSENSE_SLOTS } from '../lib/adsense';
import { getAdCreative } from '../data/adCreatives';
import { useLanguage } from '../i18n/LanguageContext';

interface RevisitAdModalProps {
  adSeed?: number;
  durationSeconds?: number;
  autoCloseWhenReady?: boolean;
  onComplete: () => void;
}

const DEFAULT_DURATION_MS = 5000;
const RING_RADIUS = 17;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const RevisitAdModal: React.FC<RevisitAdModalProps> = ({
  adSeed = 0,
  durationSeconds = 5,
  autoCloseWhenReady = false,
  onComplete,
}) => {
  const { t } = useLanguage();
  const totalMs = Math.max(1000, durationSeconds * 1000 || DEFAULT_DURATION_MS);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const lastTickRef = useRef<number>(Date.now());
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const didAutoCloseRef = useRef<boolean>(false);

  // Smoothly count down 5 seconds ONLY while the user is actively viewing the app screen
  useEffect(() => {
    setElapsedMs(0);
    lastTickRef.current = Date.now();

    const interval = window.setInterval(() => {
      const now = Date.now();
      const delta = Math.min(120, Math.max(0, now - lastTickRef.current));
      lastTickRef.current = now;

      if (document.visibilityState !== 'visible') return;

      setElapsedMs((prev) => {
        const next = prev + delta;
        if (next >= totalMs) {
          window.clearInterval(interval);
          return totalMs;
        }
        return next;
      });
    }, 33);

    const handleVisibility = () => {
      lastTickRef.current = Date.now();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [totalMs, adSeed]);

  useEffect(() => {
    didAutoCloseRef.current = false;
  }, [totalMs, adSeed]);

  const remainingMs = Math.max(0, totalMs - elapsedMs);
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const isReady = remainingMs <= 0;
  const progress = Math.min(1, elapsedMs / totalMs);
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progress);

  useEffect(() => {
    if (!autoCloseWhenReady || !isReady || didAutoCloseRef.current) return;
    if (document.visibilityState !== 'visible') return;
    const timer = window.setTimeout(() => {
      if (!didAutoCloseRef.current && document.visibilityState === 'visible') {
        didAutoCloseRef.current = true;
        onCompleteRef.current();
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [autoCloseWhenReady, isReady]);

  const creative = getAdCreative(adSeed);

  return (
    <div
      className="fixed inset-0 z-[75] flex flex-col bg-[#FFF8F3] text-[#1C1410] select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Full Page Sponsored Ad"
    >
      {/* Unified Bhagwa #EA580C Branding Header matching top phone strip seamlessly */}
      <div className="flex min-h-[68px] py-2 shrink-0 items-center justify-between gap-2 sm:gap-3 bg-[#EA580C] text-white px-3 sm:px-6 pt-[env(safe-area-inset-top)]">
        <div className="inline-flex items-center gap-2.5 sm:gap-3 min-w-0 shrink-0">
          <AppLogo size="sm" variant="on-saffron" />
          <span className="flex flex-col justify-center">
            <span className="text-[19px] sm:text-[22px] font-extrabold tracking-wide text-white whitespace-nowrap leading-[1.2]">
              Status Saver
            </span>
            <span className="text-[11px] sm:text-[12px] font-medium text-white/95 whitespace-nowrap leading-[1.35] mt-0.5">
              Powered By Bharat Tools
            </span>
          </span>
        </div>

        {isReady ? (
          <button
            type="button"
            onClick={onComplete}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full bg-white text-[#C2410C] text-xs sm:text-sm font-extrabold shadow-md hover:bg-[#FFF7ED] active:scale-95 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{t.continueToApp}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <div
            className="inline-flex items-center gap-2 shrink-0"
            aria-live="polite"
            aria-label={`Continue to app in ${secondsLeft} seconds`}
          >
            {/* Bhagwa Style 5-Second Circular Ring with Orbiting Spin + Progress Fill */}
            <div className="relative flex h-12 w-12 items-center justify-center">
              <svg
                viewBox="0 0 44 44"
                className="absolute inset-0 h-12 w-12 animate-spin"
                style={{ animationDuration: '1.5s' }}
                aria-hidden="true"
              >
                <circle
                  cx="22"
                  cy="22"
                  r="20.5"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  strokeDasharray="28 102"
                  strokeLinecap="round"
                  opacity="0.9"
                />
              </svg>

              <svg
                viewBox="0 0 44 44"
                className="h-10 w-10 -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="22"
                  cy="22"
                  r={RING_RADIUS}
                  fill="rgba(255,255,255,0.16)"
                  stroke="rgba(255,255,255,0.35)"
                  strokeWidth="3.5"
                />
                <circle
                  cx="22"
                  cy="22"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={strokeDashoffset}
                />
              </svg>

              <span className="absolute inset-0 flex items-center justify-center text-[16px] font-extrabold text-white tabular-nums">
                {secondsLeft}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Full-Page Ad Showcase Body */}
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
              <img
                src={creative.heroImage}
                alt="vidsaver.in"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/45 to-[#1C100A]/95" />

              <div className="relative z-10 flex items-center justify-between px-5 pt-4">
                <span className="rounded-md bg-black/55 px-2.5 py-1 text-[11px] font-bold tracking-wider uppercase text-white">
                  {creative.badge}
                </span>
              </div>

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
