import React, { useState } from 'react';

interface VidSaverLogoProps {
  className?: string;
  compact?: boolean;
}

export const VidSaverLogo: React.FC<VidSaverLogoProps> = ({
  className = 'h-9',
  compact = false,
}) => {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ${className}`}>
      {/* Guaranteed 100% offline inline brand mark — never shows broken image, clipped text, or alt text */}
      {(!loaded || failed) && (
        <span className="inline-flex h-full items-center gap-1.5 select-none">
          <svg
            viewBox="0 0 36 36"
            aria-hidden="true"
            className={compact ? 'h-full w-full shrink-0' : 'h-[88%] w-auto shrink-0'}
            fill="none"
          >
            <rect width="36" height="36" rx="9" fill="#EA580C" />
            <path
              d="M9 11l6.2 14L20 11"
              stroke="#FFFFFF"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M24 12v11m0 0-3.5-3.5M24 23l3.5-3.5"
              stroke="#FFFFFF"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {!compact && (
            <span className="font-extrabold tracking-tight text-[#1C1410] leading-none text-[14px]">
              Vid<span className="text-[#EA580C]">Saver</span>
            </span>
          )}
        </span>
      )}

      {!failed && (
        <img
          src="/assets/aistudio/Vidsaver_logo_c04caae7.JPG"
          alt=""
          referrerPolicy="no-referrer"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`h-full w-auto object-contain ${loaded ? 'opacity-100' : 'opacity-0 absolute inset-0'}`}
        />
      )}
    </span>
  );
};
