import React from 'react';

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
      } shrink-0 overflow-hidden select-none transition-transform duration-200 active:scale-90`}
    >
      <img
        src="/status-saver-logo.png"
        alt="Status Saver"
        width={512}
        height={512}
        decoding="async"
        draggable={false}
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover"
      />
      {animated && (
        <span
          aria-hidden="true"
          className="app-logo-sheen pointer-events-none absolute inset-y-0 left-0 w-[55%] bg-gradient-to-r from-transparent via-white/55 to-transparent"
        />
      )}
    </span>
  );
};
