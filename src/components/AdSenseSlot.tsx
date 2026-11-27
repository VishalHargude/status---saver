import React, { useEffect, useRef, useState } from 'react';
import {
  ADSENSE_CLIENT,
  ensureAdSenseScriptLoaded,
  isAdSenseConfigured,
} from '../lib/adsense';

interface AdSenseSlotProps {
  slotId: string;
  refreshKey?: string | number;
  format?: 'auto' | 'horizontal' | 'rectangle';
  className?: string;
  minHeightClass?: string;
  fallback: React.ReactNode;
}

/**
 * Renders a genuine Google AdSense <ins class="adsbygoogle"> unit whenever
 * VITE_ADSENSE_CLIENT and slotId are configured, and refreshes cleanly whenever
 * refreshKey changes (screen switch, tab change, status swipe, modal reopen).
 * Automatically falls back to the rotating vidsaver.in house ad if unfilled.
 */
export const AdSenseSlot: React.FC<AdSenseSlotProps> = ({
  slotId,
  refreshKey = 'default',
  format = 'auto',
  className = '',
  minHeightClass = 'min-h-[50px]',
  fallback,
}) => {
  const configured = isAdSenseConfigured(slotId);
  const insRef = useRef<HTMLModElement | null>(null);
  const [unfilled, setUnfilled] = useState(false);

  useEffect(() => {
    setUnfilled(false);
    if (!configured) return;
    ensureAdSenseScriptLoaded();

    const el = insRef.current;
    if (!el) return;

    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      setUnfilled(true);
      return;
    }

    const observer = new MutationObserver(() => {
      const status = el.getAttribute('data-ad-status');
      if (status === 'unfilled') {
        setUnfilled(true);
      }
    });
    observer.observe(el, { attributes: true, attributeFilter: ['data-ad-status'] });

    const safetyTimer = window.setTimeout(() => {
      if (el.getAttribute('data-ad-status') === 'unfilled') {
        setUnfilled(true);
      }
    }, 3500);

    return () => {
      observer.disconnect();
      window.clearTimeout(safetyTimer);
    };
  }, [configured, slotId, refreshKey]);

  if (!configured || unfilled) {
    return <>{fallback}</>;
  }

  return (
    <div className={`w-full overflow-hidden ${minHeightClass} ${className}`}>
      <ins
        key={`${slotId}_${String(refreshKey)}`}
        ref={insRef}
        className="adsbygoogle block w-full"
        style={{ display: 'block' }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={slotId}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </div>
  );
};
