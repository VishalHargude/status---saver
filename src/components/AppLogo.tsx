import React, { useState } from 'react';

interface AppLogoProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'on-saffron' | 'on-light';
  animated?: boolean;
}

export const AppLogo: React.FC<AppLogoProps> = ({
  size = 'sm',
  variant = 'on-saffron',
  animated = true,
}) => {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const gradId = React.useId();

  const dimensions =
    size === 'lg'
      ? 'h-24 w-24 rounded-[26px]'
      : size === 'md'
        ? 'h-14 w-14 rounded-2xl'
        : 'h-12 w-12 rounded-[14px]';

  const frameClass =
    variant === 'on-saffron'
      ? 'ring-1.5 ring-white/45 shadow-sm'
      : 'ring-1 ring-[#EA580C]/25 shadow-xs';

  return (
    <span
      className={`relative inline-flex ${dimensions} ${frameClass} ${
        animated ? 'app-logo-alive' : ''
      } shrink-0 overflow-hidden select-none bg-[#EA580C] transition-transform duration-200 active:scale-90`}
    >
      {/* Guaranteed 100% offline inline vector icon — never breaks or shows alt text */}
      <svg
        viewBox="0 0 512 512"
        aria-hidden="true"
        className="h-full w-full"
        fill="none"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF9214" />
            <stop offset="55%" stopColor="#EA580C" />
            <stop offset="100%" stopColor="#C23A06" />
          </linearGradient>
        </defs>
        <rect width="512" height="512" fill={`url(#${gradId})`} />
        <circle
          cx="256"
          cy="256"
          r="184"
          stroke="#FFD0A6"
          strokeOpacity="0.72"
          strokeWidth="18"
          strokeDasharray="235 34 150 34 235 34"
          strokeLinecap="round"
        />
        <path
          d="M256 108c-82 0-148 64-148 144 0 28 8 54 22 76l-18 68 72-18c22 12 46 18 72 18 82 0 148-64 148-144s-66-144-148-144Z"
          fill="#FFFFFF"
        />
        <path
          d="M256 176v104m0 0-42-42m42 42 42-42"
          stroke="#EA580C"
          strokeWidth="28"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M188 308v10c0 12 10 22 22 22h92c12 0 22-10 22-22v-10"
          stroke="#EA580C"
          strokeWidth="24"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {!imgFailed && (
        <img
          src="/status-saver-logo.png"
          alt=""
          width={512}
          height={512}
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-150 ${
            imgLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {animated && (
        <span
          aria-hidden="true"
          className="app-logo-sheen pointer-events-none absolute inset-y-0 left-0 w-[55%] bg-gradient-to-r from-transparent via-white/55 to-transparent"
        />
      )}
    </span>
  );
};
