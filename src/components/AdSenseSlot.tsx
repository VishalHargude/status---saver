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
 * Reliable, scroll-friendly Google AdSense <ins class="adsbygoogle"> unit (ca-pub-9124179274908260).
 * - Uses IntersectionObserver so off-screen strips only push ads when scrolled into view.
 * - Never unmounts the container on refreshKey changes (prevents permanent ref-null deadlocks).
 * - Keeps <ins> at opacity-100 so Google AdSense Active View never skips rendering,
 *   while showing the clean VidSaver fallback behind it until filled.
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
      { rootMargin: '220px 0px' }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [hasPublisher, hasExplicitSlot]);

  useEffect(() => {
    if (!hasPublisher || !hasExplicitSlot) {
      setAdStatus('unfilled');
      return;
    }
    if (!inView) return;

    setAdStatus('loading');
    ensureAdSenseScriptLoaded();

    let cancelled = false;
    let rafId = 0;
    let retryTimer = 0;
    let observer: MutationObserver | null = null;
    let safetyTimer = 0;

    const mountAndPush = (attempt = 0) => {
      if (cancelled) return;
      const el = insRef.current;
      if (!el) {
        if (attempt < 10) {
          rafId = window.requestAnimationFrame(() => mountAndPush(attempt + 1));
        }
        return;
      }

      if (el.offsetWidth <= 0 && attempt < 10) {
        rafId = window.requestAnimationFrame(() => mountAndPush(attempt + 1));
        return;
      }

      const checkStatus = () => {
        if (cancelled || !el) return;
        const status = el.getAttribute('data-ad-status');
        const hasFilledIframe = Boolean(el.querySelector('iframe[src], iframe[id^="aswift"]'));
        if (status === 'filled' || (hasFilledIframe && el.offsetHeight >= 40)) {
          setAdStatus('filled');
        } else if (status === 'unfilled') {
          setAdStatus('unfilled');
        }
      };

      observer = new MutationObserver(checkStatus);
      observer.observe(el, {
        attributes: true,
        childList: true,
        subtree: true,
        attributeFilter: ['data-ad-status', 'style'],
      });

      const alreadyPushed = el.getAttribute('data-adsbygoogle-status');
      if (!alreadyPushed) {
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch {
          if (attempt < 3) {
            retryTimer = window.setTimeout(() => mountAndPush(attempt + 1), 600);
            return;
          }
          setAdStatus('unfilled');
          return;
        }
      } else {
        checkStatus();
      }

      safetyTimer = window.setTimeout(() => {
        if (cancelled) return;
        const status = el.getAttribute('data-ad-status');
        const hasFilledIframe = Boolean(el.querySelector('iframe[src], iframe[id^="aswift"]'));
        if (status === 'filled' || (hasFilledIframe && el.offsetHeight >= 40)) {
          setAdStatus('filled');
        } else {
          setAdStatus('unfilled');
        }
      }, 10000);
    };

    mountAndPush(0);

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (retryTimer) window.clearTimeout(retryTimer);
      if (observer) observer.disconnect();
      if (safetyTimer) window.clearTimeout(safetyTimer);
    };
  }, [hasPublisher, hasExplicitSlot, inView, slotId, refreshKey]);

  if (!hasPublisher || !hasExplicitSlot) {
    return <>{fallback}</>;
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden ${minHeightClass} ${className}`}
    >
      {adStatus !== 'filled' && <div className="relative z-0 w-full">{fallback}</div>}
      {inView && adStatus !== 'unfilled' && (
        <ins
          key={`${slotId}_${String(refreshKey)}`}
          ref={insRef}
          className={`adsbygoogle block w-full ${
            adStatus === 'filled' ? 'relative z-10' : 'absolute inset-0 z-10'
          }`}
          style={{ display: 'block', width: '100%', minHeight: '60px' }}
          data-ad-client={ADSENSE_CLIENT}
          data-ad-slot={slotId}
          data-ad-format={format}
          data-full-width-responsive="true"
        />
      )}
    </div>
  );
};
