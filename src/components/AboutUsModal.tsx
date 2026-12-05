import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Mail,
  Share2,
  X,
} from 'lucide-react';
import { AppLogo } from './AppLogo';
import { useLanguage } from '../i18n/LanguageContext';

interface AboutUsModalProps {
  onClose: () => void;
  onShareApp: () => void;
  onNotify?: (msg: string) => void;
}

const SUPPORT_EMAIL = 'bharattools777@gmail.com';

export const AboutUsModal: React.FC<AboutUsModalProps> = ({
  onClose,
  onShareApp,
  onNotify,
}) => {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      onNotify?.(t.emailCopiedToast);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify?.(SUPPORT_EMAIL);
    }
  };

  const openSupportEmail = () => {
    const subject = 'Status Saver — Branding / Support Inquiry (Bharat Tools)';
    const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
    if (bridge && typeof bridge.openEmailComposer === 'function') {
      const ok = bridge.openEmailComposer(SUPPORT_EMAIL, subject, '');
      if (ok) return;
    }
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-us-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-3xl bg-white text-[#1C1410] shadow-2xl border border-[#F5DFCE]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Bhagwa Saffron Top Banner */}
        <div className="relative bg-gradient-to-br from-[#C2410C] via-[#EA580C] to-[#F97316] px-6 pt-6 pb-6 text-center text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeAbout}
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

        {/* Clean About & Contact Details */}
        <div className="p-5 space-y-4">
          <p className="text-sm leading-relaxed text-[#5C4A3F] text-center">
            {t.aboutDescription}
          </p>

          <div className="space-y-2 border-y border-[#F5E6DA] py-3.5 text-xs sm:text-sm text-[#3B261A]">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#EA580C]" />
              <span>{t.aboutFeature1}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#EA580C]" />
              <span>{t.aboutFeature2}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#EA580C]" />
              <span>{t.aboutFeature3}</span>
            </div>
          </div>

          {/* Contact Us & Branding Support Card */}
          <div className="rounded-2xl border border-[#F5D4BC] bg-[#FFF8F3] p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#C2410C]">
              <Mail className="h-4 w-4 shrink-0 text-[#EA580C]" />
              <span>{t.contactTitle}</span>
            </div>
            <p className="text-xs leading-relaxed text-[#5C4A3F]">
              {t.contactDescription}
            </p>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-[#F5DFCE] px-3 py-2">
              <button
                type="button"
                onClick={openSupportEmail}
                className="text-left text-xs sm:text-[13px] font-bold text-[#EA580C] hover:underline truncate cursor-pointer"
              >
                {SUPPORT_EMAIL}
              </button>
              <button
                type="button"
                onClick={handleCopyEmail}
                className="inline-flex items-center gap-1 rounded-lg bg-[#FFF3E6] px-2.5 py-1.5 text-[11px] font-bold text-[#C2410C] hover:bg-[#FFEDD5] transition-colors shrink-0 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{t.copyEmailBtn}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={onShareApp}
              className="flex flex-1 items-center justify-center gap-2 min-h-[42px] rounded-xl bg-[#EA580C] text-white text-xs sm:text-sm font-bold hover:bg-[#C2410C] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Share2 className="h-4 w-4" />
              <span>{t.menuShareApp}</span>
            </button>

            <button
              type="button"
              onClick={openSupportEmail}
              className="flex flex-1 items-center justify-center gap-1.5 min-h-[42px] rounded-xl border border-[#F5D4BC] bg-[#FFF8F3] text-[#C2410C] text-xs sm:text-sm font-bold hover:bg-[#FFEDD5] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>{t.contactEmailBtn}</span>
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>

          {/* Google Play Store Compliance: Privacy Policy, Terms & Independent Disclaimer */}
          <div className="pt-2 border-t border-[#F5E6DA] text-center space-y-1.5">
            <div className="flex items-center justify-center gap-3 text-[11.5px] font-bold text-[#EA580C]">
              <a
                href="/privacy-policy.html"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline"
              >
                Privacy Policy
              </a>
              <span className="text-[#D4B5A0]">•</span>
              <a
                href="/terms.html"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline"
              >
                Terms &amp; Conditions
              </a>
            </div>
            <p className="text-[10.5px] leading-relaxed text-[#7A6457]">
              Independent utility by Bharat Tools. Not affiliated with WhatsApp LLC or Meta. Please get owner permission before saving or reposting media.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
