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
 * Lightweight, scroll-friendly Google AdSense <ins class="adsbygoogle"> unit (ca-pub-9124179274908260).
 * Uses IntersectionObserver so off-screen strips never run adsbygoogle.push() until scrolled near view,
 * keeping mobile scrolling 100% lag-free while showing the VidSaver banner cleanly whenever unfilled/offline.
 */
export const AdSenseSlot: React.FC<AdSenseSlotProps> = ({
  slotId,
  refreshKey = 'default',
  format = 'auto',
  className = '',
  minHeightClass = 'min-h-[60px]',
  fallback,
}) => {
  const hasPublisher =
    VALID_PUBLISHER_REGEX.test(ADSENSE_CLIENT) && !ADSENSE_CLIENT.includes('XXXX');
  const hasExplicitSlot = isAdSenseConfigured(slotId);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const insRef = useRef<HTMLModElement | null>(null);
  const [inView, setInView] = useState(false);
  const [adStatus, setAdStatus] = useState<'loading' | 'filled' | 'unfilled'>('loading');

  useEffect(() => {
    if (!hasPublisher || !hasExplicitSlot) {
      setAdStatus('unfilled');
      return;
    }
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: '160px 0px' }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [hasPublisher, hasExplicitSlot, slotId, refreshKey]);

  useEffect(() => {
    if (!hasPublisher || !hasExplicitSlot) {
      setAdStatus('unfilled');
      return;
    }
    if (!inView) return;

    setAdStatus('loading');
    ensureAdSenseScriptLoaded();

    const el = insRef.current;
    if (!el) return;

    let cancelled = false;
    let rafId = 0;

    const pushAd = (attempt = 0) => {
      if (cancelled || !el) return;
      if (el.offsetWidth <= 0 && attempt < 6) {
        rafId = window.requestAnimationFrame(() => pushAd(attempt + 1));
        return;
      }
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        setAdStatus('unfilled');
      }
    };

    pushAd(0);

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
    }, 4500);

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.clearTimeout(safetyTimer);
    };
  }, [hasPublisher, hasExplicitSlot, inView, slotId, refreshKey]);

  if (!hasPublisher || !hasExplicitSlot || adStatus === 'unfilled') {
    return <>{fallback}</>;
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden ${minHeightClass} ${className}`}
    >
      {adStatus !== 'filled' && <div className="w-full">{fallback}</div>}
      {inView && (
        <ins
          key={`${slotId}_${String(refreshKey)}`}
          ref={insRef}
          className={`adsbygoogle block w-full ${
            adStatus === 'filled' ? '' : 'absolute inset-0 opacity-0 pointer-events-none'
          }`}
          style={{ display: 'block', width: '100%' }}
          data-ad-client={ADSENSE_CLIENT}
          data-ad-slot={slotId}
          data-ad-format={format}
          data-full-width-responsive="true"
        />
      )}
    </div>
  );
};
