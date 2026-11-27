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

const VALID_PUBLISHER_REGEX = /^ca-pub-\d{10,20}$/;

/**
 * Renders a live Google AdSense <ins class="adsbygoogle"> unit using ca-pub-9124179274908260
 * (with explicit data-ad-slot when configured, or responsive Auto Ad placement).
 * Seamlessly shows the fallback banner underneath while AdSense loads or if unfilled/offline,
 * and reveals the live Google AdSense unit the instant Google fills the slot.
 */
export const AdSenseSlot: React.FC<AdSenseSlotProps> = ({
  slotId,
  refreshKey = 'default',
  format = 'auto',
  className = '',
  minHeightClass = 'min-h-[50px]',
  fallback,
}) => {
  const hasPublisher =
    VALID_PUBLISHER_REGEX.test(ADSENSE_CLIENT) && !ADSENSE_CLIENT.includes('XXXX');
  const hasExplicitSlot = isAdSenseConfigured(slotId);
  const insRef = useRef<HTMLModElement | null>(null);
  const [adStatus, setAdStatus] = useState<'loading' | 'filled' | 'unfilled'>('loading');

  useEffect(() => {
    setAdStatus('loading');
    if (!hasPublisher) {
      setAdStatus('unfilled');
      return;
    }

    ensureAdSenseScriptLoaded();

    // Only push manual <ins> unit when a numeric ad slot ID is configured (required by AdSense API);
    // Google Auto Ads still runs automatically across the whole page via adsbygoogle.js?client=ca-pub-...
    if (!hasExplicitSlot) {
      setAdStatus('unfilled');
      return;
    }

    const el = insRef.current;
    if (!el) return;

    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      setAdStatus('unfilled');
      return;
    }

    const checkStatus = () => {
      const status = el.getAttribute('data-ad-status');
      if (status === 'filled') {
        setAdStatus('filled');
      } else if (status === 'unfilled') {
        setAdStatus('unfilled');
      }
    };

    const observer = new MutationObserver(checkStatus);
    observer.observe(el, { attributes: true, attributeFilter: ['data-ad-status'] });

    const safetyTimer = window.setTimeout(() => {
      if (el.getAttribute('data-ad-status') !== 'filled') {
        setAdStatus('unfilled');
      }
    }, 3500);

    return () => {
      observer.disconnect();
      window.clearTimeout(safetyTimer);
    };
  }, [hasPublisher, hasExplicitSlot, slotId, refreshKey]);

  if (!hasPublisher || !hasExplicitSlot || adStatus === 'unfilled') {
    return <>{fallback}</>;
  }

  return (
    <div className={`relative w-full overflow-hidden ${minHeightClass} ${className}`}>
      {adStatus === 'loading' && <div className="w-full">{fallback}</div>}
      <ins
        key={`${slotId}_${String(refreshKey)}`}
        ref={insRef}
        className={`adsbygoogle block w-full ${adStatus === 'filled' ? '' : 'absolute inset-0 opacity-0 pointer-events-none'}`}
        style={{ display: 'block' }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={slotId}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </div>
  );
};
