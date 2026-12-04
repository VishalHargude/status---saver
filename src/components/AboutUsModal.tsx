import React from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Share2,
  X,
} from 'lucide-react';
import { AppLogo } from './AppLogo';

interface AboutUsModalProps {
  onClose: () => void;
  onShareApp: () => void;
}

export const AboutUsModal: React.FC<AboutUsModalProps> = ({
  onClose,
  onShareApp,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-us-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm overflow-hidden rounded-3xl bg-white text-[#1C1410] shadow-2xl border border-[#F5DFCE]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Bhagwa Saffron Top Banner */}
        <div className="relative bg-gradient-to-br from-[#C2410C] via-[#EA580C] to-[#F97316] px-6 pt-6 pb-7 text-center text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close About Us"
            className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="mx-auto inline-flex rounded-[18px] bg-white/15 p-1 ring-1 ring-white/30 shadow-lg">
            <AppLogo size="md" variant="on-saffron" />
          </div>
          <h2 id="about-us-title" className="mt-3 text-lg font-bold tracking-wide leading-snug">
            Status Saver
          </h2>
          <p className="mt-1 text-[11px] font-normal tracking-wide text-white/90">
            Powered By Bharat Tools
          </p>
        </div>

        {/* Clean About Details */}
        <div className="p-5 space-y-4">
          <div className="flex justify-center">
            <img
              src="/assets/aistudio/Vidsaver_logo_c04caae7.JPG"
              alt="VidSaver"
              referrerPolicy="no-referrer"
              className="h-8 w-auto object-contain"
            />
          </div>

          <p className="text-sm leading-relaxed text-[#5C4A3F] text-center">
            Fast, lightweight WhatsApp Status &amp; Sticker Saver that automatically saves your favorite photos, videos, and stickers directly to your phone gallery.
          </p>

          <div className="space-y-2 border-y border-[#F5E6DA] py-3.5 text-xs sm:text-sm text-[#3B261A]">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#EA580C]" />
              <span>Instant save for Images, Videos &amp; Stickers</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#EA580C]" />
              <span>One-tap Share, Reshare &amp; Gallery Download</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#EA580C]" />
              <span>100% private &amp; offline on your device</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onShareApp}
              className="flex flex-1 items-center justify-center gap-2 min-h-[42px] rounded-xl bg-[#EA580C] text-white text-xs sm:text-sm font-bold hover:bg-[#C2410C] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Share2 className="h-4 w-4" />
              <span>Share App</span>
            </button>

            <a
              href="https://vidsaver.in"
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-1 items-center justify-center gap-1.5 min-h-[42px] rounded-xl border border-[#F5D4BC] bg-[#FFF8F3] text-[#C2410C] text-xs sm:text-sm font-bold hover:bg-[#FFEDD5] transition-colors whitespace-nowrap"
            >
              <span>vidsaver.in</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
