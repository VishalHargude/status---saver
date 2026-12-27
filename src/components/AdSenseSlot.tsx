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
  /** Locks the exact pixel height (e.g. 60 for horizontal banners, 250 for 300x250 exit box) so ads never distort into huge white boxes */
  fixedHeightPx?: number;
  /** Optional fixed width in px (e.g. 300 for 300x250 Medium Rectangle) */
  fixedWidthPx?: number;
  className?: string;
  minHeightClass?: string;
  fallback: React.ReactNode;
}

const VALID_PUBLISHER_REGEX = /^ca-pub-\d{10,20}$/;

/**
 * Pixel-locked, zero-white-flash Google AdSense <ins class="adsbygoogle"> component.
 * - ONLY hides fallback when Google explicitly sets data-ad-status="filled" (prevents blank white empty iframes!).
 * - Supports strict fixed dimensions (60px horizontal strip, 300x250 medium rectangle) so ad shapes stay crisp.
 * - Uses IntersectionObserver so off-screen strips never impact scroll FPS.
 */
export const AdSenseSlot: React.FC<AdSenseSlotProps> = ({
  slotId,
  refreshKey = 'default',
  format = 'horizontal',
  fixedHeightPx,
  fixedWidthPx,
  className = '',
  minHeightClass = 'h-[60px]',
  fallback,
}) => {
  const hasPublisher =
    VALID_PUBLISHER_REGEX.test(ADSENSE_CLIENT) && !ADSENSE_CLIENT.includes('XXXX');
  const hasExplicitSlot = isAdSenseConfigured(slotId);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const insRef = useRef<HTMLModElement | null>(null);
  const [inView, setInView] = useState(false);
  const [adStatus, setAdStatus] = useState<'loading' | 'filled' | 'unfilled'>('loading');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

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
    let dwellTimer: number | null = null;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        if (visible) {
          if (dwellTimer === null) {
            dwellTimer = window.setTimeout(() => {
              dwellTimer = null;
              setInView(true);
              io.disconnect();
            }, 180);
          }
        } else if (dwellTimer !== null) {
          window.clearTimeout(dwellTimer);
          dwellTimer = null;
        }
      },
      { rootMargin: '120px 0px' }
    );
    io.observe(node);
    return () => {
      if (dwellTimer !== null) window.clearTimeout(dwellTimer);
      io.disconnect();
    };
  }, [hasPublisher, hasExplicitSlot]);

  useEffect(() => {
    if (!hasPublisher || !hasExplicitSlot || !isOnline) {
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
        if (attempt < 8) {
          rafId = window.requestAnimationFrame(() => mountAndPush(attempt + 1));
        }
        return;
      }

      if (el.offsetWidth <= 0 && attempt < 8) {
        rafId = window.requestAnimationFrame(() => mountAndPush(attempt + 1));
        return;
      }

      const checkStatus = () => {
        if (cancelled || !el) return;
        const status = el.getAttribute('data-ad-status');
        if (status === 'filled') {
          setAdStatus('filled');
        } else if (status === 'unfilled') {
          setAdStatus('unfilled');
        }
      };

      observer = new MutationObserver(checkStatus);
      observer.observe(el, {
        attributes: true,
        attributeFilter: ['data-ad-status'],
      });

      const alreadyPushed = el.getAttribute('data-adsbygoogle-status');
      if (!alreadyPushed) {
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch {
          if (attempt < 2) {
            retryTimer = window.setTimeout(() => mountAndPush(attempt + 1), 700);
            return;
          }
          setAdStatus('unfilled');
          return;
        }
      } else {
        checkStatus();
      }

      // If Google hasn't explicitly marked data-ad-status="filled" within 9s, cleanly unmount <ins>
      safetyTimer = window.setTimeout(() => {
        if (cancelled) return;
        if (el.getAttribute('data-ad-status') === 'filled') {
          setAdStatus('filled');
        } else {
          setAdStatus('unfilled');
        }
      }, 9000);
    };

    mountAndPush(0);

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (retryTimer) window.clearTimeout(retryTimer);
      if (observer) observer.disconnect();
      if (safetyTimer) window.clearTimeout(safetyTimer);
    };
  }, [hasPublisher, hasExplicitSlot, isOnline, inView, slotId, refreshKey]);

  if (!hasPublisher || !hasExplicitSlot || !isOnline) {
    return <>{fallback}</>;
  }

  const isFixedSize = Boolean(fixedHeightPx);
  const insStyle: React.CSSProperties = isFixedSize
    ? {
        display: fixedWidthPx ? 'inline-block' : 'block',
        width: fixedWidthPx ? `${fixedWidthPx}px` : '100%',
        height: `${fixedHeightPx}px`,
        maxHeight: `${fixedHeightPx}px`,
        overflow: 'hidden',
      }
    : {
        display: 'block',
        width: '100%',
        height: '100%',
      };

  return (
    <div
      ref={containerRef}
      style={
        fixedHeightPx
          ? { height: `${fixedHeightPx}px`, maxHeight: `${fixedHeightPx}px` }
          : undefined
      }
      className={`relative w-full overflow-hidden ${minHeightClass} ${className}`}
    >
      {/* Clean fallback stays visible on top (z-10) until Google EXPLICITLY sets data-ad-status="filled" — ZERO white blank strip! */}
      {adStatus !== 'filled' && (
        <div className="relative z-10 flex h-full w-full flex-col">{fallback}</div>
      )}

      {inView && adStatus !== 'unfilled' && (
        <div
          className={
            adStatus === 'filled'
              ? 'relative z-20 flex h-full w-full items-center justify-center overflow-hidden'
              : 'pointer-events-none absolute inset-0 z-0 flex h-full w-full items-center justify-center overflow-hidden'
          }
        >
          <ins
            key={`${slotId}_${String(refreshKey)}`}
            ref={insRef}
            className="adsbygoogle"
            style={insStyle}
            data-ad-client={ADSENSE_CLIENT}
            data-ad-slot={slotId}
            {...(!fixedWidthPx
              ? {
                  'data-ad-format': format,
                  'data-full-width-responsive': isFixedSize ? 'false' : 'true',
                }
              : {})}
          />
        </div>
      )}
    </div>
  );
};
