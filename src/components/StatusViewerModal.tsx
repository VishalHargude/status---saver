import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  MoveHorizontal,
  Pause,
  Play,
  Send,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { StatusItem } from '../types';
import { formatDuration } from '../lib/gallerySaver';
import { playActionConfirmSound } from '../lib/uiSounds';
import { AppLogo } from './AppLogo';
import { VidSaverLogo } from './VidSaverLogo';
import { AdSenseSlot } from './AdSenseSlot';
import { ADSENSE_SLOTS } from '../lib/adsense';
import { getAdCreative } from '../data/adCreatives';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useLanguage } from '../i18n/LanguageContext';

interface StatusViewerModalProps {
  items: StatusItem[];
  activeIndex: number;
  adSeed?: number;
  savedIds: Set<string>;
  savingId: string | null;
  isFullPageAdOpen: boolean;
  nativeBannerVisible?: boolean;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
  onSwipeStep: () => boolean;
  onSave: (item: StatusItem) => void;
  onShare: (item: StatusItem) => void;
  onReshare: (item: StatusItem) => void;
}

type ViewerSlide =
  | { kind: 'status'; id: string; item: StatusItem; statusIndex: number }
  | { kind: 'ad'; id: string; adIndex: number };

const AD_EVERY_N_STATUSES = 3;
const SLIDE_GAP_PX = 16;
const SWIPE_ANIM_MS = 260;
const MIN_ZOOM = 1;
const FULL_DOUBLE_TAP_ZOOM = 2.8;
const MAX_ZOOM = 4;
const SWIPE_HINT_KEY = 'status_saver_swipe_hint_seen_v1';

function clampZoom(val: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(val.toFixed(2))));
}

function getTouchDistance(t1: React.Touch, t2: React.Touch): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

const SponsoredSlideCard: React.FC<{
  adIndex: number;
  adSeed: number;
  isOnline: boolean;
  isNativeActive?: boolean;
  cardRef?: React.RefObject<HTMLDivElement | null>;
}> = ({ adIndex, adSeed, isOnline, isNativeActive = false, cardRef }) => {
  const creative = getAdCreative(adSeed + adIndex);
  const [heroLoaded, setHeroLoaded] = useState(false);
  const [heroFailed, setHeroFailed] = useState(false);

  useEffect(() => {
    setHeroLoaded(false);
    setHeroFailed(false);
  }, [creative.heroImage]);

  return (
    <div className="flex h-full w-full items-center justify-center bg-[#0C0C0C] px-3 py-2.5 sm:px-6 sm:py-4 overflow-hidden">
      <div
        ref={cardRef}
        className="relative flex h-full w-full max-w-md flex-col overflow-hidden rounded-2xl bg-[#181512] border border-white/10 shadow-2xl"
      >
        {isNativeActive ? (
          <div className="h-full w-full bg-[#181512]" aria-hidden="true" />
        ) : (
        <AdSenseSlot
          slotId={ADSENSE_SLOTS.interstitial}
          refreshKey={`viewer_slide_ad_${adSeed}_${adIndex}`}
          format="auto"
          minHeightClass="flex-1 h-full"
          fallback={
            <a
              href={creative.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (!isOnline) e.preventDefault();
              }}
              className="flex h-full w-full flex-col justify-between overflow-hidden"
            >
              {/* Top Media Area (matches full-screen native story ad layout cleanly) */}
              <div className="relative flex-1 min-h-[180px] w-full overflow-hidden bg-gradient-to-br from-[#C2410C] via-[#7C2D12] to-[#1C100A]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-16 -right-16 h-60 w-60 rounded-full bg-[radial-gradient(circle,rgba(255,160,72,0.42)_0%,rgba(255,160,72,0)_70%)]"
                />
                {isOnline && !heroFailed && (
                  <img
                    src={creative.heroImage}
                    alt=""
                    draggable={false}
                    referrerPolicy="no-referrer"
                    onLoad={() => setHeroLoaded(true)}
                    onError={() => setHeroFailed(true)}
                    className={`h-full w-full object-cover transition-opacity duration-300 ${
                      heroLoaded ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25" />
                <span className="absolute top-3 left-3 rounded-md bg-black/60 px-2.5 py-1 text-[11px] font-bold tracking-wider uppercase text-white/95 backdrop-blur-xs">
                  {creative.badge}
                </span>
              </div>

              {/* Bottom Native Ad Info Card + Full-Width CTA */}
              <div className="shrink-0 bg-[#1B1815] p-4 sm:p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-md overflow-hidden">
                    <VidSaverLogo compact className="h-full w-full" />
                  </div>
                  <div className="min-w-0 flex-1 text-left">
                    <p className="text-[15px] sm:text-base font-extrabold text-white leading-snug line-clamp-2">
                      {creative.headline}
                    </p>
                    <p className="mt-0.5 text-xs text-white/70 leading-relaxed line-clamp-2">
                      {creative.subtitle}
                    </p>
                  </div>
                </div>

                <span className="inline-flex w-full items-center justify-center gap-2 min-h-[48px] rounded-full bg-gradient-to-r from-[#FF7A18] to-[#EA580C] text-white text-sm font-extrabold uppercase tracking-wide shadow-lg">
                  <span>{creative.cta}</span>
                  {isOnline && <ExternalLink className="h-4 w-4" />}
                </span>
              </div>
            </a>
          }
        />
        )}
      </div>
    </div>
  );
};

export const StatusViewerModal: React.FC<StatusViewerModalProps> = ({
  items,
  activeIndex,
  adSeed = 0,
  savedIds,
  savingId,
  isFullPageAdOpen,
  nativeBannerVisible = false,
  onClose,
  onNavigate,
  onSave,
  onShare,
  onReshare,
}) => {
  const { t } = useLanguage();
  const isOnline = useOnlineStatus();

  // Build seamless carousel inserting a full-screen Sponsored ad slide after every 3 statuses
  // (matches competitor Status Saver UX — swiping fast can NEVER skip past an ad slide!)
  const viewerSlides = useMemo<ViewerSlide[]>(() => {
    const out: ViewerSlide[] = [];
    let adIdx = 0;
    for (let i = 0; i < items.length; i += 1) {
      out.push({ kind: 'status', id: items[i].id, item: items[i], statusIndex: i });
      if ((i + 1) % AD_EVERY_N_STATUSES === 0 && i < items.length - 1) {
        out.push({ kind: 'ad', id: `__sponsored_ad_${adIdx}`, adIndex: adIdx });
        adIdx += 1;
      }
    }
    return out;
  }, [items]);

  const statusToSlideIndex = useCallback(
    (statusIdx: number): number => {
      const found = viewerSlides.findIndex(
        (s) => s.kind === 'status' && s.statusIndex === statusIdx
      );
      return found >= 0 ? found : 0;
    },
    [viewerSlides]
  );

  const [slideIndex, setSlideIndex] = useState<number>(() => statusToSlideIndex(activeIndex));
  const lastReportedStatusRef = useRef<number>(activeIndex);

  // Sync ONLY if parent changes activeIndex externally (never clobber user resting on an ad slide!)
  useEffect(() => {
    if (activeIndex !== lastReportedStatusRef.current) {
      lastReportedStatusRef.current = activeIndex;
      setSlideIndex(statusToSlideIndex(activeIndex));
    }
  }, [activeIndex, statusToSlideIndex]);

  const clampedSlideIndex = Math.min(Math.max(0, slideIndex), Math.max(0, viewerSlides.length - 1));
  const currentSlide = viewerSlides[clampedSlideIndex];
  const prevSlide = clampedSlideIndex > 0 ? viewerSlides[clampedSlideIndex - 1] : null;
  const nextSlide =
    clampedSlideIndex < viewerSlides.length - 1 ? viewerSlides[clampedSlideIndex + 1] : null;

  const currentStatusItem = currentSlide?.kind === 'status' ? currentSlide.item : null;

  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [videoElapsed, setVideoElapsed] = useState<number>(0);
  const [loadedFullIds, setLoadedFullIds] = useState<Set<string>>(() => new Set());
  const markFullLoaded = useCallback((id: string) => {
    setLoadedFullIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      if (next.size > 40) {
        const first = next.values().next().value;
        if (first !== undefined) next.delete(first);
      }
      return next;
    });
  }, []);

  const [zoom, setZoom] = useState<number>(1);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [showSwipeHint, setShowSwipeHint] = useState<boolean>(() => {
    if (items.length <= 1) return false;
    try {
      return localStorage.getItem(SWIPE_HINT_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const sponsoredCardRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [nativeViewerAdTick, setNativeViewerAdTick] = useState<number>(0);
  const [showingNativeOverlay, setShowingNativeOverlay] = useState<boolean>(false);
  const zoomImgRef = useRef<HTMLDivElement | null>(null);
  const dragXRef = useRef<number>(0);
  const zoomRef = useRef<number>(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRafRef = useRef<number | null>(null);
  const pendingZoomFrameRef = useRef<{ z: number; x: number; y: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isAnimatingRef = useRef<boolean>(false);
  const swipeTimerRef = useRef<number | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    startPanX: number;
    startPanY: number;
    startMidX: number;
    startMidY: number;
  } | null>(null);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
    time: number;
    axis: 'none' | 'x' | 'y';
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const lastTouchZoomAtRef = useRef<number>(0);

  // Hide phone top system status bar icons while viewing media + ensure native ad overlay is always cleaned up
  useEffect(() => {
    window.AndroidStatusBridge?.setFullscreenMode?.(true);
    return () => {
      if (swipeTimerRef.current) window.clearTimeout(swipeTimerRef.current);
      if (zoomRafRef.current !== null) window.cancelAnimationFrame(zoomRafRef.current);
      window.AndroidStatusBridge?.hideNativeViewerAd?.();
      window.AndroidStatusBridge?.setFullscreenMode?.(false);
    };
  }, []);

  // Re-check native AdMob NativeAd overlay whenever a new ad finishes loading on Android
  useEffect(() => {
    const onNativeViewerAd = () => {
      setNativeViewerAdTick((v) => v + 1);
    };
    window.addEventListener('native-admob-viewer', onNativeViewerAd);
    return () => window.removeEventListener('native-admob-viewer', onNativeViewerAd);
  }, []);

  const wasPlayingBeforePauseRef = useRef<boolean>(false);

  const applyTrackX = useCallback((x: number, animate: boolean, durationMs = SWIPE_ANIM_MS) => {
    dragXRef.current = x;
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = animate
      ? `transform ${durationMs}ms cubic-bezier(0.16, 1, 0.3, 1)`
      : 'none';
    el.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
  }, []);

  useEffect(() => {
    if (isFullPageAdOpen) {
      if (swipeTimerRef.current) {
        window.clearTimeout(swipeTimerRef.current);
        swipeTimerRef.current = null;
      }
      isAnimatingRef.current = false;
      dragStartRef.current = null;
      pinchRef.current = null;
      setIsDragging(false);
      applyTrackX(0, false);
    }

    const vid = videoRef.current;
    if (!vid) return;
    if (isFullPageAdOpen) {
      wasPlayingBeforePauseRef.current = !vid.paused && !vid.ended;
      vid.pause();
    } else if (wasPlayingBeforePauseRef.current && document.visibilityState === 'visible') {
      wasPlayingBeforePauseRef.current = false;
      vid.play().catch(() => {});
    }
  }, [isFullPageAdOpen, applyTrackX]);

  useEffect(() => {
    const handleVisibility = () => {
      const vid = videoRef.current;
      if (!vid) return;
      if (document.visibilityState === 'hidden') {
        wasPlayingBeforePauseRef.current = !vid.paused && !vid.ended;
        vid.pause();
      } else if (
        document.visibilityState === 'visible' &&
        !isFullPageAdOpen &&
        wasPlayingBeforePauseRef.current
      ) {
        wasPlayingBeforePauseRef.current = false;
        vid.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isFullPageAdOpen]);

  const dismissSwipeHint = useCallback(() => {
    setShowSwipeHint(false);
    try {
      localStorage.setItem(SWIPE_HINT_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!showSwipeHint) return;
    try {
      localStorage.setItem(SWIPE_HINT_KEY, '1');
    } catch {
      // ignore
    }
    const timer = window.setTimeout(() => setShowSwipeHint(false), 2600);
    return () => window.clearTimeout(timer);
  }, [showSwipeHint]);

  const applyZoomTransform = useCallback(
    (z: number, x: number, y: number, animate: boolean, durationMs = 240) => {
      if (zoomRafRef.current !== null) {
        window.cancelAnimationFrame(zoomRafRef.current);
        zoomRafRef.current = null;
      }
      pendingZoomFrameRef.current = null;
      zoomRef.current = z;
      panRef.current = { x, y };
      const el = zoomImgRef.current;
      if (!el) return;
      el.style.transition = animate
        ? `transform ${durationMs}ms cubic-bezier(0.16, 1, 0.3, 1)`
        : 'none';
      el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${z.toFixed(4)})`;
    },
    []
  );

  const scheduleLiveZoomTransform = useCallback((z: number, x: number, y: number) => {
    zoomRef.current = z;
    panRef.current = { x, y };
    pendingZoomFrameRef.current = { z, x, y };
    if (zoomRafRef.current !== null) return;
    zoomRafRef.current = window.requestAnimationFrame(() => {
      zoomRafRef.current = null;
      const frame = pendingZoomFrameRef.current;
      const el = zoomImgRef.current;
      if (!frame || !el) return;
      el.style.transition = 'none';
      el.style.transform = `translate3d(${frame.x.toFixed(2)}px, ${frame.y.toFixed(2)}px, 0) scale(${frame.z.toFixed(4)})`;
    });
  }, []);

  const resetZoom = useCallback(
    (animate = false) => {
      applyZoomTransform(1, 0, 0, animate, 220);
      setZoom(1);
    },
    [applyZoomTransform]
  );

  useLayoutEffect(() => {
    applyTrackX(0, false);
    applyZoomTransform(1, 0, 0, false);
    setZoom(1);
    pinchRef.current = null;
    dragStartRef.current = null;
    isAnimatingRef.current = false;
  }, [clampedSlideIndex, applyTrackX, applyZoomTransform]);

  const animateToSlide = useCallback(
    (direction: 'next' | 'prev', durationMs = SWIPE_ANIM_MS) => {
      if (isAnimatingRef.current || isFullPageAdOpen) return;
      const targetSlideIdx = direction === 'next' ? clampedSlideIndex + 1 : clampedSlideIndex - 1;
      if (targetSlideIdx < 0 || targetSlideIdx >= viewerSlides.length) {
        applyTrackX(0, true, 220);
        return;
      }

      const stageW = stageRef.current?.clientWidth || window.innerWidth;
      const targetOffset =
        direction === 'next' ? -(stageW + SLIDE_GAP_PX) : stageW + SLIDE_GAP_PX;

      isAnimatingRef.current = true;
      window.AndroidStatusBridge?.hideNativeViewerAd?.();
      setShowingNativeOverlay(false);
      dismissSwipeHint();
      setIsDragging(false);
      applyTrackX(targetOffset, true, durationMs);

      let completed = false;
      const el = trackRef.current;

      const finishSwap = () => {
        if (completed) return;
        completed = true;
        if (swipeTimerRef.current) {
          window.clearTimeout(swipeTimerRef.current);
          swipeTimerRef.current = null;
        }
        el?.removeEventListener('transitionend', handleTransitionEnd);
        setVideoElapsed(0);
        setIsPlaying(true);
        resetZoom(false);
        setSlideIndex(targetSlideIdx);
        const dest = viewerSlides[targetSlideIdx];
        if (dest?.kind === 'status') {
          lastReportedStatusRef.current = dest.statusIndex;
          onNavigate(dest.statusIndex);
        }
      };

      const handleTransitionEnd = (ev: TransitionEvent) => {
        if (ev.target === el && ev.propertyName === 'transform') {
          finishSwap();
        }
      };

      el?.addEventListener('transitionend', handleTransitionEnd);
      if (swipeTimerRef.current) window.clearTimeout(swipeTimerRef.current);
      swipeTimerRef.current = window.setTimeout(finishSwap, durationMs + 45);
    },
    [clampedSlideIndex, viewerSlides, isFullPageAdOpen, dismissSwipeHint, applyTrackX, resetZoom, onNavigate]
  );

  // Fallback timer for non-real video items
  useEffect(() => {
    if (
      !currentStatusItem ||
      currentStatusItem.kind !== 'video' ||
      currentStatusItem.isRealVideo ||
      isFullPageAdOpen ||
      !isPlaying
    ) {
      return;
    }
    const total = currentStatusItem.durationSec || 15;
    const timer = window.setInterval(() => {
      setVideoElapsed((prev) => (prev + 0.25 >= total ? 0 : prev + 0.25));
    }, 250);
    return () => window.clearInterval(timer);
  }, [currentStatusItem, isFullPageAdOpen, isPlaying]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (isFullPageAdOpen) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') animateToSlide('prev');
      if (e.key === 'ArrowRight') animateToSlide('next');
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isFullPageAdOpen, animateToSlide, onClose]);

  const currentAdIndex = currentSlide?.kind === 'ad' ? currentSlide.adIndex : -1;
  const shouldHostNativeViewerAd = Boolean(
    currentSlide?.kind === 'ad' && !isFullPageAdOpen && !isDragging
  );

  // Sync native Android AdMob NativeAdView overlay strictly to the active Sponsored card slot
  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
    if (!shouldHostNativeViewerAd || !bridge?.showNativeViewerAd || currentAdIndex < 0) {
      bridge?.hideNativeViewerAd?.();
      setShowingNativeOverlay(false);
      return;
    }

    let rafId: number | null = null;
    const syncBounds = () => {
      const cardEl = sponsoredCardRef.current;
      if (!cardEl || isAnimatingRef.current) {
        bridge.hideNativeViewerAd?.();
        setShowingNativeOverlay(false);
        return;
      }
      const rect = cardEl.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 100) return;
      const shown = bridge.showNativeViewerAd?.(
        rect.left,
        rect.top,
        rect.width,
        rect.height,
        window.innerWidth,
        window.innerHeight,
        currentAdIndex
      );
      setShowingNativeOverlay(Boolean(shown));
    };

    rafId = window.requestAnimationFrame(syncBounds);
    const settleTimer = window.setTimeout(syncBounds, 220);
    window.addEventListener('resize', syncBounds);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', syncBounds);
    };
  }, [shouldHostNativeViewerAd, currentAdIndex, nativeViewerAdTick]);

  // Immediately hide native overlay during horizontal slide animations so it never overlaps adjacent photos
  useEffect(() => {
    if (isDragging) {
      window.AndroidStatusBridge?.hideNativeViewerAd?.();
      setShowingNativeOverlay(false);
    }
  }, [isDragging]);

  if (!currentSlide) return null;

  const isAdSlide = currentSlide.kind === 'ad';
  const isSaved = currentStatusItem ? savedIds.has(currentStatusItem.id) : false;
  const isSaving = currentStatusItem ? savingId === currentStatusItem.id : false;
  const isVideo = currentStatusItem?.kind === 'video';
  const canZoom = Boolean(currentStatusItem && !isVideo);
  const videoTotal = currentStatusItem?.durationSec || 15;
  const videoPct = Math.min(100, (videoElapsed / videoTotal) * 100);
  const viewerBottomAd = getAdCreative(adSeed + 1);

  const progressTotal = Math.min(viewerSlides.length, 24);
  const progressActive =
    viewerSlides.length <= 24
      ? clampedSlideIndex
      : Math.floor((clampedSlideIndex / Math.max(1, viewerSlides.length - 1)) * 23);

  const clampPan = (x: number, y: number, currentZoom: number) => {
    if (currentZoom <= 1.001) return { x: 0, y: 0 };
    const rect = stageRef.current?.getBoundingClientRect();
    const stageW = rect?.width ?? window.innerWidth;
    const stageH = rect?.height ?? window.innerHeight;
    const maxX = Math.max(0, (stageW * (currentZoom - 1)) / 2);
    const maxY = Math.max(0, (stageH * (currentZoom - 1)) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const handleZoomStep = (delta: number) => {
    if (!canZoom || isFullPageAdOpen) return;
    const next = clampZoom(zoomRef.current + delta);
    const clamped = next <= 1 ? { x: 0, y: 0 } : clampPan(panRef.current.x, panRef.current.y, next);
    applyZoomTransform(next, clamped.x, clamped.y, true, 220);
    setZoom(next);
  };

  const toggleDoubleTapZoomAt = (clientX?: number, clientY?: number) => {
    if (!canZoom || isFullPageAdOpen) return;
    setIsDragging(false);
    applyTrackX(0, false);
    if (zoomRef.current > 1.05) {
      resetZoom(true);
      return;
    }
    const targetZoom = FULL_DOUBLE_TAP_ZOOM;
    const rect = stageRef.current?.getBoundingClientRect();
    if (rect && clientX !== undefined && clientY !== undefined) {
      const offsetX = (rect.left + rect.width / 2 - clientX) * (targetZoom - 1);
      const offsetY = (rect.top + rect.height / 2 - clientY) * (targetZoom - 1);
      const clamped = clampPan(offsetX, offsetY, targetZoom);
      applyZoomTransform(targetZoom, clamped.x, clamped.y, true, 260);
    } else {
      applyZoomTransform(targetZoom, 0, 0, true, 260);
    }
    setZoom(targetZoom);
  };

  const handleDesktopDoubleClick = (e: React.MouseEvent) => {
    if (Date.now() - lastTouchZoomAtRef.current < 550) return;
    toggleDoubleTapZoomAt(e.clientX, e.clientY);
  };

  const computeDampedDrag = (rawDx: number): number => {
    if (rawDx > 0 && !prevSlide) return rawDx * 0.24;
    if (rawDx < 0 && !nextSlide) return rawDx * 0.24;
    return rawDx;
  };

  const finishHorizontalGesture = (finalDx: number, elapsedMs: number) => {
    const stageW = stageRef.current?.clientWidth || window.innerWidth;
    const velocity = Math.abs(finalDx) / Math.max(1, elapsedMs);
    const threshold = Math.min(60, stageW * 0.14);
    const remainingRatio = Math.max(0.2, 1 - Math.abs(finalDx) / Math.max(240, stageW));
    const glideMs = Math.round(
      Math.max(165, Math.min(265, (velocity > 0.6 ? 185 : 255) * (0.5 + remainingRatio * 0.5)))
    );

    if ((finalDx <= -threshold || (finalDx <= -18 && velocity > 0.22)) && nextSlide) {
      animateToSlide('next', glideMs);
    } else if ((finalDx >= threshold || (finalDx >= 18 && velocity > 0.22)) && prevSlide) {
      animateToSlide('prev', glideMs);
    } else {
      applyTrackX(0, true, 230);
      if (currentSlide?.kind === 'ad') {
        setNativeViewerAdTick((v) => v + 1);
      }
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isFullPageAdOpen || isAnimatingRef.current) return;

    if (canZoom && e.touches.length === 2) {
      const rect = stageRef.current?.getBoundingClientRect();
      const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - cx;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - cy;

      pinchRef.current = {
        startDist: Math.max(10, getTouchDistance(e.touches[0], e.touches[1])),
        startZoom: zoomRef.current,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
        startMidX: midX,
        startMidY: midY,
      };
      dragStartRef.current = null;
      applyTrackX(0, false);
      if (zoomImgRef.current) zoomImgRef.current.style.transition = 'none';
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      const now = Date.now();
      const dt = now - lastTapRef.current.time;
      const dist = Math.hypot(t.clientX - lastTapRef.current.x, t.clientY - lastTapRef.current.y);

      if (canZoom && dt > 30 && dt < 320 && dist < 44) {
        lastTapRef.current = { time: 0, x: 0, y: 0 };
        lastTouchZoomAtRef.current = now;
        dragStartRef.current = null;
        toggleDoubleTapZoomAt(t.clientX, t.clientY);
        return;
      }
      lastTapRef.current = { time: now, x: t.clientX, y: t.clientY };

      applyTrackX(0, false);
      if (zoomImgRef.current) zoomImgRef.current.style.transition = 'none';
      dragStartRef.current = {
        x: t.clientX,
        y: t.clientY,
        panX: panRef.current.x,
        panY: panRef.current.y,
        time: now,
        axis: 'none',
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (isFullPageAdOpen || isAnimatingRef.current) return;

    if (canZoom && e.touches.length === 2 && pinchRef.current) {
      const p = pinchRef.current;
      const dist = Math.max(10, getTouchDistance(e.touches[0], e.touches[1]));
      const rawZoom = (dist / p.startDist) * p.startZoom;

      let liveZoom = rawZoom;
      if (rawZoom < MIN_ZOOM) {
        liveZoom = Math.max(0.84, MIN_ZOOM - (MIN_ZOOM - rawZoom) * 0.25);
      } else if (rawZoom > MAX_ZOOM) {
        liveZoom = Math.min(MAX_ZOOM + 0.65, MAX_ZOOM + (rawZoom - MAX_ZOOM) * 0.22);
      }

      const rect = stageRef.current?.getBoundingClientRect();
      const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - cx;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - cy;

      const scaleChange = liveZoom / p.startZoom;
      const nextPanX = midX - (p.startMidX - p.startPanX) * scaleChange;
      const nextPanY = midY - (p.startMidY - p.startPanY) * scaleChange;

      if (liveZoom <= 1.001) {
        scheduleLiveZoomTransform(liveZoom, nextPanX * 0.25, nextPanY * 0.25);
      } else {
        const clamped = clampPan(nextPanX, nextPanY, liveZoom);
        scheduleLiveZoomTransform(liveZoom, clamped.x, clamped.y);
      }
      return;
    }

    if (e.touches.length === 1 && dragStartRef.current) {
      const t = e.touches[0];
      const dx = t.clientX - dragStartRef.current.x;
      const dy = t.clientY - dragStartRef.current.y;

      if (zoomRef.current > 1.01 && canZoom) {
        const clamped = clampPan(
          dragStartRef.current.panX + dx,
          dragStartRef.current.panY + dy,
          zoomRef.current
        );
        scheduleLiveZoomTransform(zoomRef.current, clamped.x, clamped.y);
        return;
      }

      if (viewerSlides.length > 1) {
        if (dragStartRef.current.axis === 'none' && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
          dragStartRef.current.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
          if (dragStartRef.current.axis === 'x') {
            window.AndroidStatusBridge?.hideNativeViewerAd?.();
            setShowingNativeOverlay(false);
          }
        }
        if (dragStartRef.current.axis === 'x') {
          applyTrackX(computeDampedDrag(dx), false);
        }
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (pinchRef.current && e.touches.length === 1) {
      pinchRef.current = null;
      const t = e.touches[0];
      dragStartRef.current = {
        x: t.clientX,
        y: t.clientY,
        panX: panRef.current.x,
        panY: panRef.current.y,
        time: Date.now(),
        axis: 'none',
      };
      return;
    }

    const wasPinching = pinchRef.current !== null;
    pinchRef.current = null;
    if (isDragging) setIsDragging(false);

    if (wasPinching || zoomRef.current !== 1) {
      if (zoomRef.current <= 1.03) {
        applyZoomTransform(1, 0, 0, true, 220);
        setZoom(1);
      } else if (zoomRef.current > MAX_ZOOM) {
        const clamped = clampPan(panRef.current.x, panRef.current.y, MAX_ZOOM);
        applyZoomTransform(MAX_ZOOM, clamped.x, clamped.y, true, 220);
        setZoom(MAX_ZOOM);
      } else {
        const clamped = clampPan(panRef.current.x, panRef.current.y, zoomRef.current);
        if (
          Math.abs(clamped.x - panRef.current.x) > 0.5 ||
          Math.abs(clamped.y - panRef.current.y) > 0.5
        ) {
          applyZoomTransform(zoomRef.current, clamped.x, clamped.y, true, 180);
        }
        setZoom(Number(zoomRef.current.toFixed(2)));
      }
    }

    if (
      !wasPinching &&
      zoomRef.current <= 1.01 &&
      dragStartRef.current &&
      dragStartRef.current.axis === 'x'
    ) {
      const elapsed = Date.now() - dragStartRef.current.time;
      finishHorizontalGesture(dragXRef.current, elapsed);
    } else if (dragXRef.current !== 0) {
      applyTrackX(0, true);
    }
    dragStartRef.current = null;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (isFullPageAdOpen || isAnimatingRef.current || e.button !== 0) return;
    applyTrackX(0, false);
    if (zoomImgRef.current) zoomImgRef.current.style.transition = 'none';
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: panRef.current.x,
      panY: panRef.current.y,
      time: Date.now(),
      axis: 'none',
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !dragStartRef.current || isFullPageAdOpen || isAnimatingRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;

    if (zoomRef.current > 1.01 && canZoom) {
      const clamped = clampPan(
        dragStartRef.current.panX + dx,
        dragStartRef.current.panY + dy,
        zoomRef.current
      );
      scheduleLiveZoomTransform(zoomRef.current, clamped.x, clamped.y);
    } else if (viewerSlides.length > 1) {
      if (dragStartRef.current.axis === 'none' && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
        dragStartRef.current.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      }
      if (dragStartRef.current.axis === 'x') {
        applyTrackX(computeDampedDrag(dx), false);
      }
    }
  };

  const handleMouseUpOrLeave = () => {
    if (!isDragging) return;
    setIsDragging(false);
    if (zoomRef.current <= 1.01 && dragStartRef.current && dragStartRef.current.axis === 'x') {
      const elapsed = Date.now() - dragStartRef.current.time;
      finishHorizontalGesture(dragXRef.current, elapsed);
    } else if (dragXRef.current !== 0) {
      applyTrackX(0, true);
    }
    dragStartRef.current = null;
  };

  const handleWheelZoom = (e: React.WheelEvent) => {
    if (!canZoom || isFullPageAdOpen) return;
    handleZoomStep(e.deltaY < 0 ? 0.35 : -0.35);
  };

  const renderSlide = (slideEntry: ViewerSlide, isCenter: boolean) => {
    if (slideEntry.kind === 'ad') {
      return (
        <SponsoredSlideCard
          adIndex={slideEntry.adIndex}
          adSeed={adSeed}
          isOnline={isOnline}
          isNativeActive={isCenter && showingNativeOverlay}
          cardRef={isCenter ? sponsoredCardRef : undefined}
        />
      );
    }

    const slide = slideEntry.item;
    const slideIsSticker = slide.kind === 'sticker';
    const slideIsVideo = slide.kind === 'video';

    if (slideIsSticker) {
      return (
        <div
          onDoubleClick={isCenter ? handleDesktopDoubleClick : undefined}
          className={`relative flex h-full w-full items-center justify-center bg-[#FFF8F1] overflow-hidden ${
            isCenter && zoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
          }`}
        >
          <div
            ref={isCenter ? zoomImgRef : undefined}
            className="relative flex h-full w-full items-center justify-center origin-center"
            style={{ backfaceVisibility: 'hidden' }}
          >
            <img
              src={slide.previewUrl}
              alt=""
              draggable={false}
              loading="eager"
              decoding="async"
              fetchPriority={isCenter ? 'high' : 'auto'}
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain p-6 sm:p-10"
            />
          </div>
        </div>
      );
    }

    if (slide.isRealVideo) {
      if (!isCenter) {
        return (
          <div className="relative flex h-full w-full items-center justify-center bg-black overflow-hidden">
            {slide.thumbUrl ? (
              <img
                src={slide.thumbUrl}
                alt=""
                draggable={false}
                loading="eager"
                decoding="sync"
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="h-full w-full bg-black" />
            )}
            <span className="pointer-events-none absolute flex h-14 w-14 items-center justify-center rounded-full bg-black/55 text-white border border-white/40">
              <Play className="h-6 w-6 fill-current translate-x-0.5" />
            </span>
          </div>
        );
      }

      return (
        <div className="flex h-full w-full items-center justify-center bg-black overflow-hidden">
          <video
            ref={videoRef}
            key={slide.id}
            src={slide.previewUrl}
            poster={slide.thumbUrl}
            controls
            autoPlay={!isFullPageAdOpen}
            playsInline
            preload="auto"
            className="h-full w-full bg-black object-contain"
          />
        </div>
      );
    }

    const displayUrl = slide.previewUrl;
    const hasDistinctThumb = Boolean(slide.thumbUrl && slide.thumbUrl !== displayUrl);
    const fullReady = !hasDistinctThumb || loadedFullIds.has(slide.id);

    return (
      <div
        onDoubleClick={isCenter && !slideIsVideo ? handleDesktopDoubleClick : undefined}
        className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-black ${
          isCenter && !slideIsVideo
            ? zoom > 1.01
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-zoom-in'
            : ''
        }`}
      >
        <div
          ref={isCenter && !slideIsVideo ? zoomImgRef : undefined}
          className="relative flex h-full w-full items-center justify-center origin-center"
          style={{ backfaceVisibility: 'hidden' }}
        >
          {hasDistinctThumb && !fullReady && (
            <img
              src={slide.thumbUrl}
              alt=""
              draggable={false}
              loading="eager"
              decoding="sync"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            />
          )}
          <img
            src={displayUrl}
            alt=""
            draggable={false}
            loading="eager"
            decoding="async"
            fetchPriority={isCenter ? 'high' : 'auto'}
            referrerPolicy="no-referrer"
            onLoad={() => markFullLoaded(slide.id)}
            onError={() => markFullLoaded(slide.id)}
            className={`relative z-[1] h-full w-full object-contain ${
              fullReady ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </div>

        {isCenter && slideIsVideo && !isFullPageAdOpen && (
          <div
            className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-10 pb-4"
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Pause video' : 'Play video'}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EA580C] text-white hover:bg-[#F97316] transition-colors cursor-pointer shrink-0"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current translate-x-0.5" />
                )}
              </button>
              <div className="flex-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/25">
                  <div
                    className="h-full rounded-full bg-[#FF7A18] transition-all duration-200"
                    style={{ width: `${videoPct}%` }}
                  />
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-white/80 tabular-nums">
                  <span>{formatDuration(videoElapsed)}</span>
                  <span>{formatDuration(videoTotal)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Status Preview"
    >
      {/* Top Story Progress Segments (exact clean style seen in competitor video) */}
      {viewerSlides.length > 1 && (
        <div
          aria-hidden="true"
          className={`flex items-center gap-1 px-3 pt-[max(6px,env(safe-area-inset-top))] pb-1.5 shrink-0 ${
            isAdSlide ? 'bg-[#0C0C0C]' : 'bg-[#EA580C]'
          }`}
        >
          {Array.from({ length: progressTotal }).map((_, i) => (
            <span
              key={i}
              className={`h-[3px] flex-1 rounded-full transition-colors duration-200 ${
                i < progressActive
                  ? 'bg-white/70'
                  : i === progressActive
                    ? 'bg-white'
                    : 'bg-white/28'
              }`}
            />
          ))}
        </div>
      )}

      {/* Clean Header — switches smoothly to "Sponsored" on inline ad slides */}
      <div
        className={`flex min-h-[58px] py-1.5 items-center justify-between gap-2 sm:gap-3 px-3 sm:px-5 shrink-0 ${
          isAdSlide ? 'bg-[#0C0C0C]' : 'bg-[#EA580C]'
        }`}
      >
        {isAdSlide ? (
          <div className="inline-flex min-w-0 items-center gap-2">
            <span className="text-[16px] font-bold tracking-wide text-white/95">
              Sponsored
            </span>
          </div>
        ) : (
          <div className="inline-flex min-w-0 shrink-0 items-center gap-2.5 sm:gap-3">
            <AppLogo size="sm" variant="on-saffron" />
            <span className="flex flex-col justify-center">
              <span className="text-[18px] sm:text-[21px] font-extrabold tracking-wide text-white leading-[1.2] whitespace-nowrap">
                Status Saver
              </span>
              <span className="text-[11px] sm:text-[12px] font-medium text-white/95 leading-[1.3] mt-0.5 whitespace-nowrap">
                Powered By Bharat Tools
              </span>
            </span>
          </div>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {!isAdSlide && currentSlide.kind === 'status' && (
            <span className="text-xs font-bold text-white/95 tabular-nums mr-1">
              {currentSlide.statusIndex + 1}/{items.length}
            </span>
          )}

          {canZoom && !isFullPageAdOpen && (
            <div className="hidden sm:flex items-center gap-1 mr-0.5">
              <button
                type="button"
                onClick={() => handleZoomStep(-0.5)}
                disabled={zoom <= MIN_ZOOM}
                aria-label={t.zoomOut}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleZoomStep(0.5)}
                disabled={zoom >= MAX_ZOOM}
                aria-label={t.zoomIn}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label={t.closePreview}
            className={`flex h-9 w-9 items-center justify-center rounded-full text-white active:scale-95 transition-all cursor-pointer ${
              isAdSlide ? 'bg-white/15 hover:bg-white/25' : 'bg-white/20 hover:bg-white/30'
            }`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Smooth Horizontal Swipe Stage (Statuses + Inline Full-Screen Sponsored Ad Slides) */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden bg-black">
        <div
          ref={stageRef}
          className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black touch-none"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUpOrLeave}
          onMouseLeave={handleMouseUpOrLeave}
          onWheel={handleWheelZoom}
        >
          <div
            ref={trackRef}
            className={`relative h-full w-full will-change-transform ${
              showSwipeHint && !isDragging && zoom === 1 ? 'animate-swipe-nudge' : ''
            }`}
            style={{
              transform: 'translate3d(0, 0, 0)',
              backfaceVisibility: 'hidden',
            }}
          >
            {[
              prevSlide ? { slide: prevSlide, offset: -1 as const } : null,
              { slide: currentSlide, offset: 0 as const },
              nextSlide ? { slide: nextSlide, offset: 1 as const } : null,
            ]
              .filter(
                (entry): entry is { slide: ViewerSlide; offset: -1 | 0 | 1 } => entry !== null
              )
              .map(({ slide, offset }) => (
                <div
                  key={slide.id}
                  className="absolute inset-0 h-full w-full"
                  style={{
                    transform:
                      offset === -1
                        ? `translate3d(calc(-100% - ${SLIDE_GAP_PX}px), 0, 0)`
                        : offset === 1
                          ? `translate3d(calc(100% + ${SLIDE_GAP_PX}px), 0, 0)`
                          : 'translate3d(0, 0, 0)',
                    backfaceVisibility: 'hidden',
                  }}
                >
                  {renderSlide(slide, offset === 0)}
                </div>
              ))}
          </div>

          {/* One-time Swipe Discovery Hint */}
          {showSwipeHint && !isFullPageAdOpen && viewerSlides.length > 1 && !isAdSlide && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full bg-black/75 px-4 py-1.5 text-xs font-semibold text-white border border-white/15">
              <MoveHorizontal className="h-4 w-4 text-[#FF8A1F]" />
              <span>{t.swipeHint}</span>
            </div>
          )}
        </div>
      </div>

      {/* Clean Prev / Next Navigation Bar beneath Sponsored Ad Slide (outside NativeAdView — zero overlap!) */}
      {isAdSlide && !isFullPageAdOpen && (
        <div className="shrink-0 bg-[#0C0C0C] px-3.5 py-2.5 sm:px-6 border-t border-white/10">
          <div className="mx-auto flex max-w-md items-center justify-between gap-3">
            <button
              type="button"
              disabled={!prevSlide}
              onClick={() => animateToSlide('prev')}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-white/12 px-4 text-sm font-bold text-white hover:bg-white/20 disabled:opacity-35 active:scale-95 transition-all cursor-pointer"
            >
              <ChevronLeft className="h-4.5 w-4.5" />
              <span>Prev</span>
            </button>

            <button
              type="button"
              disabled={!nextSlide}
              onClick={() => animateToSlide('next')}
              className="inline-flex flex-1 min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-white px-5 text-sm font-extrabold text-[#1C1410] hover:bg-[#FFF7ED] disabled:opacity-35 active:scale-[0.98] transition-all cursor-pointer"
            >
              <span>Next Status</span>
              <ChevronRight className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>
      )}

      {/* 1-Tap Persistent Bottom Action Dock (Save pill + Share + Repost) right above Bottom Banner Ad */}
      {!isAdSlide && currentStatusItem && !isFullPageAdOpen && (
        <div className="shrink-0 bg-black px-3.5 py-2.5 sm:px-6 border-t border-white/10">
          <div className="mx-auto flex max-w-lg items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                playActionConfirmSound();
                onSave(currentStatusItem);
              }}
              className="flex flex-1 min-h-[48px] items-center justify-center gap-2 rounded-full bg-white px-5 text-[#1C1410] text-sm sm:text-[15px] font-extrabold shadow-md hover:bg-[#FFF7ED] active:scale-[0.98] disabled:opacity-70 transition-all cursor-pointer whitespace-nowrap"
            >
              {isSaved ? (
                <Check className="h-4.5 w-4.5 stroke-[3] text-[#EA580C]" />
              ) : (
                <Download className="h-4.5 w-4.5 stroke-[2.5] text-[#EA580C]" />
              )}
              <span className={isSaved ? 'text-[#EA580C]' : 'text-[#1C1410]'}>
                {isSaved ? t.savedBtn : t.saveBtn}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                playActionConfirmSound();
                onShare(currentStatusItem);
              }}
              className="flex min-w-[64px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-white/95 hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
            >
              <Share2 className="h-5 w-5" />
              <span className="text-[11px] font-semibold leading-tight whitespace-nowrap">
                {t.shareBtn}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                playActionConfirmSound();
                onReshare(currentStatusItem);
              }}
              className="flex min-w-[64px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-white/95 hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
            >
              <Send className="h-5 w-5 -translate-x-0.5" />
              <span className="text-[11px] font-semibold leading-tight whitespace-nowrap">
                {t.repostStatusBtn}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Persistent Exact 60px Bottom Banner Strip — reserves exact slot for native AdMob Banner in APK */}
      {nativeBannerVisible ? (
        <div className="h-[60px] shrink-0 bg-[#FFF8F3] border-t border-[#F5D4BC]" aria-hidden="true" />
      ) : (
        <div className="h-[60px] shrink-0 border-t border-[#F5D4BC] bg-white">
          <div className="mx-auto max-w-7xl h-full">
            <AdSenseSlot
              slotId={ADSENSE_SLOTS.bottom}
              refreshKey="viewer_bottom_fixed"
              format="horizontal"
              fixedHeightPx={60}
              minHeightClass="h-[60px]"
              fallback={
                <a
                  href={viewerBottomAd.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (!isOnline) e.preventDefault();
                  }}
                  className="flex h-[60px] items-center justify-between gap-3 px-3.5 sm:px-6 bg-white hover:bg-[#FFF9F4] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <VidSaverLogo className="h-9" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#1C1410] truncate">
                        <span className="truncate">{viewerBottomAd.headline}</span>
                        <span className="text-[10px] font-semibold text-[#C2410C] shrink-0">· Ad</span>
                      </div>
                      <p className="text-[11.5px] text-[#6B5446] truncate">
                        {viewerBottomAd.subtitle}
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1 min-h-[34px] px-3.5 rounded-lg bg-[#EA580C] text-white text-xs font-bold whitespace-nowrap shrink-0">
                    <span>{viewerBottomAd.cta}</span>
                    {isOnline && <ExternalLink className="h-3 w-3" />}
                  </span>
                </a>
              }
            />
          </div>
        </div>
      )}
    </div>
  );
};
