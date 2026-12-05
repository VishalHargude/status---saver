import React, { useState } from 'react';
import {
  Briefcase,
  Check,
  Copy,
  ExternalLink,
  Headphones,
  Mail,
  Megaphone,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { getContactCopy } from '../i18n/contactTopics';

interface ContactUsModalProps {
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

const CONTACT_EMAIL = 'bharattools777@gmail.com';

export const ContactUsModal: React.FC<ContactUsModalProps> = ({
  onClose,
  onNotify,
}) => {
  const { langCode, t } = useLanguage();
  const copy = getContactCopy(langCode);
  const [copied, setCopied] = useState(false);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      onNotify?.(t.emailCopiedToast);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify?.(CONTACT_EMAIL);
    }
  };

  const topics = [
    {
      Icon: Megaphone,
      title: copy.sponsorshipTitle,
      desc: copy.sponsorshipDesc,
      subject: 'Sponsorship & Promotion Inquiry — Status Saver',
    },
    {
      Icon: ShieldAlert,
      title: copy.brandingTitle,
      desc: copy.brandingDesc,
      subject: 'Branding / Copyright Concern — Status Saver',
    },
    {
      Icon: Briefcase,
      title: copy.businessTitle,
      desc: copy.businessDesc,
      subject: 'Business & Partnership Inquiry — Status Saver',
    },
    {
      Icon: Headphones,
      title: copy.supportTitle,
      desc: copy.supportDesc,
      subject: 'App Support & Feedback — Status Saver',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-us-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-3xl bg-white text-[#1C1410] shadow-2xl border border-[#F5DFCE]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Bhagwa Header */}
        <div className="relative bg-gradient-to-br from-[#C2410C] via-[#EA580C] to-[#F97316] px-5 pt-5 pb-5 text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeAbout}
            className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3 pr-10">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/20 ring-1 ring-white/30">
              <Mail className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <h2 id="contact-us-title" className="text-lg font-extrabold leading-tight">
                {copy.menuLabel}
              </h2>
              <p className="mt-0.5 text-xs font-medium text-white/90">
                {copy.subtitle}
              </p>
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          {/* Direct Email Banner */}
          <div className="rounded-2xl border border-[#F5D4BC] bg-[#FFF8F3] p-3.5 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#C2410C]">
              {copy.directEmailLabel}
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-[#F5DFCE] px-3 py-2">
              <a
                href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Contact Query — Status Saver (Bharat Tools)')}`}
                className="text-xs sm:text-[13px] font-extrabold text-[#EA580C] hover:underline truncate"
              >
                {CONTACT_EMAIL}
              </a>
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

          {/* Clickable Query Categories (Pre-fills Email Subject) */}
          <div className="space-y-2">
            {topics.map(({ Icon, title, desc, subject }) => (
              <a
                key={subject}
                href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`}
                className="flex items-start gap-3 rounded-2xl border border-[#F5E6DA] bg-white p-3 hover:border-[#FDBA74] hover:bg-[#FFFBF7] transition-colors"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF3E6] text-[#EA580C]">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-[13px] font-bold text-[#1C1410]">
                      {title}
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#C2410C]/70" />
                  </div>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-[#6B5446]">
                    {desc}
                  </p>
                </div>
              </a>
            ))}
          </div>

          <p className="text-[11px] text-center text-[#7C6354] leading-relaxed">
            {copy.responseNote}
          </p>

          <a
            href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Contact Query — Status Saver (Bharat Tools)')}`}
            className="flex w-full items-center justify-center gap-2 min-h-[44px] rounded-xl bg-[#EA580C] text-white text-sm font-bold hover:bg-[#C2410C] transition-colors shadow-xs"
          >
            <Mail className="h-4 w-4" />
            <span>{t.contactEmailBtn}</span>
          </a>
        </div>
      </div>
    </div>
  );
};
