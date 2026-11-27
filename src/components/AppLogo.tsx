import React from 'react';

interface AppLogoProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'on-saffron' | 'on-light';
}

export const AppLogo: React.FC<AppLogoProps> = ({
  size = 'sm',
  variant = 'on-saffron',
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
    <img
      src="/status-saver-logo.png"
      alt="Status Saver"
      width={512}
      height={512}
      decoding="async"
      draggable={false}
      className={`${dimensions} ${frameClass} shrink-0 object-cover select-none`}
    />
  );
};
