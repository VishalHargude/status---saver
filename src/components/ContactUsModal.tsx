import React, { useState } from 'react';
import {
  Briefcase,
  Check,
  Copy,
  ExternalLink,
  Headphones,
  Mail,
  Megaphone,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { getContactCopy } from '../i18n/contactTopics';
import { playActionConfirmSound } from '../lib/uiSounds';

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
  const [selectedTopicIdx, setSelectedTopicIdx] = useState<number>(0);
  const [messageText, setMessageText] = useState<string>('');

  const topics = [
    {
      Icon: Megaphone,
      title: copy.sponsorshipTitle,
      desc: copy.sponsorshipDesc,
      subject: 'Sponsorship & Promotion Inquiry — Status Saver (Bharat Tools)',
    },
    {
      Icon: ShieldAlert,
      title: copy.brandingTitle,
      desc: copy.brandingDesc,
      subject: 'Branding / Copyright Concern — Status Saver (Bharat Tools)',
    },
    {
      Icon: Briefcase,
      title: copy.businessTitle,
      desc: copy.businessDesc,
      subject: 'Business & Partnership Inquiry — Status Saver (Bharat Tools)',
    },
    {
      Icon: Headphones,
      title: copy.supportTitle,
      desc: copy.supportDesc,
      subject: 'App Support & Feedback — Status Saver (Bharat Tools)',
    },
  ];

  const activeTopic = topics[selectedTopicIdx] || topics[0];

  const handleCopyEmail = async () => {
    playActionConfirmSound();
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      onNotify?.(t.emailCopiedToast);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify?.(CONTACT_EMAIL);
    }
  };

  const launchEmail = (subject: string, body = '') => {
    playActionConfirmSound();
    const cleanBody = body.trim();
    const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;

    // 1. Native Android APK bridge -> opens Gmail / Email app directly (100% reliable on Android 10-15!)
    if (bridge && typeof bridge.openEmailComposer === 'function') {
      const ok = bridge.openEmailComposer(CONTACT_EMAIL, subject, cleanBody);
      if (ok) return;
    }

    // 2. Web / PWA -> standard mailto: link
    const mailtoUrl = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}${
      cleanBody ? `&body=${encodeURIComponent(cleanBody)}` : ''
    }`;
    window.location.href = mailtoUrl;
  };

  const gmailWebUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    CONTACT_EMAIL
  )}&su=${encodeURIComponent(activeTopic.subject)}${
    messageText.trim() ? `&body=${encodeURIComponent(messageText.trim())}` : ''
  }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4"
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

        <div className="p-4 sm:p-5 space-y-3">
          {/* Direct Email Banner — Tap email to compose OR Copy in 1 tap */}
          <div className="rounded-2xl border border-[#F5D4BC] bg-[#FFF8F3] p-3 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#C2410C]">
              {copy.directEmailLabel}
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-[#F5DFCE] px-3 py-2">
              <button
                type="button"
                onClick={() => launchEmail(activeTopic.subject, messageText)}
                className="text-left text-xs sm:text-[13px] font-extrabold text-[#EA580C] hover:underline truncate cursor-pointer"
              >
                {CONTACT_EMAIL}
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

          {/* Selectable Query Categories (Highlight + Pre-fill Subject) */}
          <div className="space-y-1.5">
            {topics.map(({ Icon, title, desc, subject }, idx) => {
              const selected = idx === selectedTopicIdx;
              return (
                <button
                  key={subject}
                  type="button"
                  onClick={() => {
                    playActionConfirmSound();
                    setSelectedTopicIdx(idx);
                  }}
                  className={`flex w-full items-start gap-2.5 rounded-2xl border p-2.5 text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-[#EA580C] bg-[#FFF7ED] shadow-2xs'
                      : 'border-[#F5E6DA] bg-white hover:border-[#FDBA74] hover:bg-[#FFFBF7]'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      selected
                        ? 'bg-[#EA580C] text-white'
                        : 'bg-[#FFF3E6] text-[#EA580C]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-[13px] font-bold text-[#1C1410] leading-snug">
                        {title}
                      </span>
                      {selected && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#EA580C] stroke-[2.8]" />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#6B5446]">
                      {desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Optional Quick Message Input */}
          <div>
            <textarea
              rows={2}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder={`${activeTopic.title}...`}
              className="w-full rounded-xl border border-[#F3D5BE] bg-[#FFFBF7] px-3 py-2 text-xs text-[#1C1410] placeholder:text-[#9A7B68] focus:border-[#EA580C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/20 resize-none"
            />
          </div>

          {/* Dual Guaranteed Send Actions: Native Email App + Gmail Web Fallback */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => launchEmail(activeTopic.subject, messageText)}
              className="flex flex-1 items-center justify-center gap-2 min-h-[44px] rounded-xl bg-[#EA580C] px-3 text-white text-xs sm:text-sm font-bold hover:bg-[#C2410C] active:scale-[0.98] transition-all shadow-xs cursor-pointer"
            >
              <Send className="h-4 w-4 shrink-0" />
              <span>{t.contactEmailBtn}</span>
            </button>

            <a
              href={gmailWebUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => playActionConfirmSound()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl border border-[#F5D4BC] bg-[#FFF8F3] px-3.5 text-[#C2410C] text-xs font-bold hover:bg-[#FFEDD5] active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              <span>Gmail</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <p className="text-[11px] text-center text-[#7C6354] leading-relaxed">
            {copy.responseNote}
          </p>
        </div>
      </div>
    </div>
  );
};
