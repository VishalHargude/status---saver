import React, { useEffect, useState } from 'react';
import { AppLogo } from './AppLogo';

interface LaunchSplashProps {
  onComplete: () => void;
}

export const LaunchSplash: React.FC<LaunchSplashProps> = ({ onComplete }) => {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 950);
    const doneTimer = window.setTimeout(() => onComplete(), 1250);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <div
      role="presentation"
      onClick={onComplete}
      className={`fixed inset-0 z-[70] flex flex-col items-center justify-center bg-gradient-to-br from-[#C2410C] via-[#EA580C] to-[#FF7A18] text-white transition-opacity duration-300 cursor-pointer ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center text-center px-6">
        <div className="rounded-[28px] p-1 bg-white/15 shadow-2xl ring-1 ring-white/30">
          <AppLogo size="lg" variant="on-saffron" />
        </div>
        <h1 className="mt-5 text-xl sm:text-2xl font-bold tracking-wide text-white">
          Status Saver
        </h1>
        <p className="mt-1.5 text-[11px] sm:text-xs font-normal tracking-wide text-white/85">
          Powered by VidSaver.in
        </p>
      </div>
    </div>
  );
};
