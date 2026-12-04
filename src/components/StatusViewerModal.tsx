import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  MoveHorizontal,
  Pause,
  Play,
  Plus,
  Send,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { StatusItem } from '../types';
import { formatDuration } from '../lib/gallerySaver';
import {
  playActionConfirmSound,
  playMenuCloseSound,
  playMenuOpenSound,
} from '../lib/uiSounds';
import { AppLogo } from './AppLogo';
import { AdSenseSlot } from './AdSenseSlot';
import { ADSENSE_SLOTS } from '../lib/adsense';
import { getAdCreative } from '../data/adCreatives';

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
  onSwipeStep: () => void;
  onSave: (item: StatusItem) => void;
  onShare: (item: StatusItem) => void;
  onReshare: (item: StatusItem) => void;
}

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
  onSwipeStep,
  onSave,
  onShare,
  onReshare,
}) => {
  const item = items[activeIndex];
  const prevItem = activeIndex > 0 ? items[activeIndex - 1] : null;
  const nextItem = activeIndex < items.length - 1 ? items[activeIndex + 1] : null;

  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [videoElapsed, setVideoElapsed] = useState<number>(0);

  // Zoom, Pan & Zero-Re-Render 60-120fps 3-Slide Carousel state
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // One-time swipe discovery hint
  const [showSwipeHint, setShowSwipeHint] = useState<boolean>(() => {
    if (items.length <= 1) return false;
    try {
      return localStorage.getItem(SWIPE_HINT_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragXRef = useRef<number>(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isAnimatingRef = useRef<boolean>(false);
  const swipeTimerRef = useRef<number | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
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

  // Hide phone top system status bar icons while viewing image/video (branding position stays fixed!)
  useEffect(() => {
    window.AndroidStatusBridge?.setFullscreenMode?.(true);
    return () => {
      if (swipeTimerRef.current) window.clearTimeout(swipeTimerRef.current);
      window.AndroidStatusBridge?.setFullscreenMode?.(false);
    };
  }, []);

  // Pause/resume active <video> automatically when a full-page ad opens/closes
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isFullPageAdOpen) {
      vid.pause();
    } else if (vid.paused) {
      vid.play().catch(() => {
        // Ignore autoplay restriction if user paused manually
      });
    }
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

  const applyTrackX = useCallback((x: number, animate: boolean, durationMs = SWIPE_ANIM_MS) => {
    dragXRef.current = x;
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = animate
      ? `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
      : 'none';
    el.style.transform = `translate3d(${x}px, 0, 0)`;
  }, []);

  // Reset track to 0 synchronously AFTER React swaps activeIndex slide and BEFORE browser paint — ZERO 1-frame flash!
  useLayoutEffect(() => {
    applyTrackX(0, false);
    isAnimatingRef.current = false;
  }, [activeIndex, applyTrackX]);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Smoothly animate the 3-slide carousel track to prev/next via GPU transform, then swap activeIndex with ZERO flash/jump
  const animateToSlide = useCallback(
    (direction: 'next' | 'prev', durationMs = SWIPE_ANIM_MS) => {
      if (isAnimatingRef.current || isFullPageAdOpen) return;
      const targetIndex = direction === 'next' ? activeIndex + 1 : activeIndex - 1;
      if (targetIndex < 0 || targetIndex >= items.length) {
        applyTrackX(0, true, 220);
        return;
      }

      const stageW = stageRef.current?.clientWidth || window.innerWidth;
      const targetOffset = direction === 'next' ? -(stageW + SLIDE_GAP_PX) : stageW + SLIDE_GAP_PX;

      isAnimatingRef.current = true;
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
        setMenuOpen(false);
        setVideoElapsed(0);
        setIsPlaying(true);
        resetZoom();
        onNavigate(targetIndex);
        // Fire 5-status view counter right after slide commits cleanly
        window.requestAnimationFrame(() => {
          onSwipeStep();
        });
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
    [activeIndex, items.length, isFullPageAdOpen, dismissSwipeHint, applyTrackX, resetZoom, onNavigate, onSwipeStep]
  );

  // Fallback timer for non-real video items
  useEffect(() => {
    if (!item || item.kind !== 'video' || item.isRealVideo || isFullPageAdOpen || menuOpen || !isPlaying) {
      return;
    }
    const total = item.durationSec || 15;
    const timer = window.setInterval(() => {
      setVideoElapsed((prev) => (prev + 0.25 >= total ? 0 : prev + 0.25));
    }, 250);
    return () => window.clearInterval(timer);
  }, [item, isFullPageAdOpen, menuOpen, isPlaying]);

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

  if (!item) return null;

  const isSaved = savedIds.has(item.id);
  const isSaving = savingId === item.id;
  const isVideo = item.kind === 'video';
  const canZoom = !isVideo;
  const videoTotal = item.durationSec || 15;
  const videoPct = Math.min(100, (videoElapsed / videoTotal) * 100);
  const viewerBottomAd = getAdCreative(adSeed + 1);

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
    setZoom((prev) => {
      const next = clampZoom(prev + delta);
      if (next <= 1) setPan({ x: 0, y: 0 });
      else setPan((p) => clampPan(p.x, p.y, next));
      return next;
    });
  };

  // Double-tap full zoom-in (focused toward tap point) <-> second double-tap full zoom-out to 1x
  const toggleDoubleTapZoomAt = (clientX?: number, clientY?: number) => {
    if (!canZoom || isFullPageAdOpen) return;
    setIsDragging(false);
    applyTrackX(0, false);
    if (zoom > 1.05) {
      resetZoom();
      return;
    }
    const targetZoom = FULL_DOUBLE_TAP_ZOOM;
    const rect = stageRef.current?.getBoundingClientRect();
    if (rect && clientX !== undefined && clientY !== undefined) {
      const offsetX = (rect.left + rect.width / 2 - clientX) * (targetZoom - 1);
      const offsetY = (rect.top + rect.height / 2 - clientY) * (targetZoom - 1);
      setZoom(targetZoom);
      setPan(clampPan(offsetX, offsetY, targetZoom));
    } else {
      setZoom(targetZoom);
      setPan({ x: 0, y: 0 });
    }
  };

  const handleDesktopDoubleClick = (e: React.MouseEvent) => {
    // Prevent mobile synthetic dblclick from immediately undoing touch double-tap zoom
    if (Date.now() - lastTouchZoomAtRef.current < 550) return;
    toggleDoubleTapZoomAt(e.clientX, e.clientY);
  };

  const computeDampedDrag = (rawDx: number): number => {
    if (rawDx > 0 && !prevItem) return Math.round(rawDx * 0.25);
    if (rawDx < 0 && !nextItem) return Math.round(rawDx * 0.25);
    return Math.round(rawDx);
  };

  const finishHorizontalGesture = (finalDx: number, elapsedMs: number) => {
    const stageW = stageRef.current?.clientWidth || window.innerWidth;
    const velocity = Math.abs(finalDx) / Math.max(1, elapsedMs);
    const threshold = Math.min(68, stageW * 0.16);
    const remainingRatio = Math.max(0.25, 1 - Math.abs(finalDx) / Math.max(240, stageW));
    const glideMs = Math.round(
      Math.max(170, Math.min(265, (velocity > 0.65 ? 190 : 260) * (0.55 + remainingRatio * 0.45)))
    );

    if ((finalDx <= -threshold || (finalDx <= -22 && velocity > 0.28)) && nextItem) {
      animateToSlide('next', glideMs);
    } else if ((finalDx >= threshold || (finalDx >= 22 && velocity > 0.28)) && prevItem) {
      animateToSlide('prev', glideMs);
    } else {
      applyTrackX(0, true, 220);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isFullPageAdOpen || isAnimatingRef.current) return;

    if (canZoom && e.touches.length === 2) {
      pinchStartDistRef.current = getTouchDistance(e.touches[0], e.touches[1]);
      pinchStartZoomRef.current = zoom;
      dragStartRef.current = null;
      applyTrackX(0, false);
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
      dragStartRef.current = {
        x: t.clientX,
        y: t.clientY,
        panX: pan.x,
        panY: pan.y,
        time: now,
        axis: 'none',
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (isFullPageAdOpen || isAnimatingRef.current) return;

    if (canZoom && e.touches.length === 2 && pinchStartDistRef.current) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      const nextZoom = clampZoom((dist / pinchStartDistRef.current) * pinchStartZoomRef.current);
      setZoom(nextZoom);
      setPan((p) => (nextZoom <= 1.001 ? { x: 0, y: 0 } : clampPan(p.x, p.y, nextZoom)));
      return;
    }

    if (e.touches.length === 1 && dragStartRef.current) {
      const t = e.touches[0];
      const dx = t.clientX - dragStartRef.current.x;
      const dy = t.clientY - dragStartRef.current.y;

      if (zoom > 1.01 && canZoom) {
        setIsDragging(true);
        setPan(clampPan(dragStartRef.current.panX + dx, dragStartRef.current.panY + dy, zoom));
        return;
      }

      if (items.length > 1) {
        if (dragStartRef.current.axis === 'none' && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
          dragStartRef.current.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
        }
        if (dragStartRef.current.axis === 'x') {
          // Pure GPU DOM transform — ZERO React re-renders per frame for 60-120fps silky swipe!
          applyTrackX(computeDampedDrag(dx), false);
        }
      }
    }
  };

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null;
    if (isDragging) setIsDragging(false);

    if (zoom <= 1.01 && dragStartRef.current && dragStartRef.current.axis === 'x') {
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
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
      time: Date.now(),
      axis: 'none',
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !dragStartRef.current || isFullPageAdOpen || isAnimatingRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;

    if (zoom > 1.01 && canZoom) {
      setPan(clampPan(dragStartRef.current.panX + dx, dragStartRef.current.panY + dy, zoom));
    } else if (items.length > 1) {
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
    if (zoom <= 1.01 && dragStartRef.current && dragStartRef.current.axis === 'x') {
      const elapsed = Date.now() - dragStartRef.current.time;
      finishHorizontalGesture(dragXRef.current, elapsed);
    } else if (dragXRef.current !== 0) {
      applyTrackX(0, true);
    }
    dragStartRef.current = null;
  };

  const handleWheelZoom = (e: React.WheelEvent) => {
    if (!canZoom || isFullPageAdOpen) return;
    const step = e.deltaY < 0 ? 0.35 : -0.35;
    handleZoomStep(step);
  };

  // Every slide (center AND prev/next) uses identical full-bleed `h-full w-full object-contain`
  // so incoming videos & photos ALWAYS match exact full-screen size with ZERO shrink/jump!
  const renderSlide = (slide: StatusItem, isCenter: boolean) => {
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
          <img
            src={slide.previewUrl}
            alt=""
            draggable={false}
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            style={
              isCenter
                ? {
                    transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                    transition: isDragging ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                    backfaceVisibility: 'hidden',
                  }
                : { backfaceVisibility: 'hidden' }
            }
            className="h-full w-full object-contain p-6 sm:p-10 origin-center will-change-transform"
          />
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
                decoding="async"
                style={{ backfaceVisibility: 'hidden' }}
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
        <img
          src={slide.previewUrl}
          alt=""
          draggable={false}
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
          style={
            isCenter && !slideIsVideo
              ? {
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transition: isDragging ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                  backfaceVisibility: 'hidden',
                }
              : { backfaceVisibility: 'hidden' }
          }
          className="h-full w-full object-contain origin-center will-change-transform"
        />

        {isCenter && slideIsVideo && !isFullPageAdOpen && (
          <div
            className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-10 pb-4 pr-24"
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
      {/* Fixed, Prominent Unified Bhagwa Branding Header — Exact #EA580C matching top phone strip */}
      <div className="flex min-h-[68px] py-2 items-center justify-between gap-2 sm:gap-3 bg-[#EA580C] px-3 sm:px-5 shrink-0 pt-[env(safe-area-inset-top)]">
        <div className="inline-flex min-w-0 shrink-0 items-center gap-2.5 sm:gap-3">
          <AppLogo size="sm" variant="on-saffron" />
          <span className="flex flex-col justify-center">
            <span className="text-[19px] sm:text-[22px] font-extrabold tracking-wide text-white leading-[1.2] whitespace-nowrap">
              Status Saver
            </span>
            <span className="text-[11px] sm:text-[12px] font-medium text-white/95 leading-[1.35] mt-0.5 whitespace-nowrap">
              Powered By Bharat Tools
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs font-bold text-white/95 tabular-nums mr-1">
            {activeIndex + 1}/{items.length}
          </span>

          {canZoom && !isFullPageAdOpen && (
            <div className="hidden sm:flex items-center gap-1 mr-0.5">
              <button
                type="button"
                onClick={() => handleZoomStep(-0.5)}
                disabled={zoom <= MIN_ZOOM}
                aria-label="Zoom out"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleZoomStep(0.5)}
                disabled={zoom >= MAX_ZOOM}
                aria-label="Zoom in"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 active:scale-95 transition-all cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Smooth 3-Slide Horizontal Swipe Stage (touch gestures isolated cleanly from FAB overlay!) */}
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
          {/* Sliding 3-panel carousel track — direct GPU ref transform (zero re-renders on swipe!) */}
          <div
            ref={trackRef}
            className={`relative h-full w-full will-change-transform ${
              showSwipeHint && !isDragging && zoom === 1
                ? 'animate-swipe-nudge'
                : ''
            }`}
            style={{
              transform: 'translate3d(0, 0, 0)',
            }}
          >
            {prevItem && (
              <div
                key={`prev_${prevItem.id}`}
                className="absolute inset-0 h-full w-full"
                style={{ transform: `translate3d(calc(-100% - ${SLIDE_GAP_PX}px), 0, 0)` }}
              >
                {renderSlide(prevItem, false)}
              </div>
            )}

            <div
              key={`curr_${item.id}`}
              className="absolute inset-0 h-full w-full"
              style={{ transform: 'translate3d(0, 0, 0)' }}
            >
              {renderSlide(item, true)}
            </div>

            {nextItem && (
              <div
                key={`next_${nextItem.id}`}
                className="absolute inset-0 h-full w-full"
                style={{ transform: `translate3d(calc(100% + ${SLIDE_GAP_PX}px), 0, 0)` }}
              >
                {renderSlide(nextItem, false)}
              </div>
            )}
          </div>

          {/* One-time Swipe Discovery Hint */}
          {showSwipeHint && !isFullPageAdOpen && items.length > 1 && (
            <div className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full bg-black/75 px-4 py-2 text-xs font-semibold text-white border border-white/15">
              <MoveHorizontal className="h-4 w-4 text-[#FF8A1F]" />
              <span>Swipe left or right</span>
            </div>
          )}
        </div>

        {/* Animated (+) Action FAB Overlay — Sibling OUTSIDE stageRef so every tap works 100% reliably */}
        {!isFullPageAdOpen && (
          <div className="pointer-events-none absolute bottom-5 right-4 sm:right-7 z-40 flex flex-col items-end gap-3">
            {/* Staggered Spring In/Out Action Stack */}
            <div className="flex flex-col items-end gap-2.5">
              {/* Save Button — emerges smoothly out of (+) and retracts smoothly back inside */}
              <button
                type="button"
                disabled={isSaving}
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => {
                  playActionConfirmSound();
                  setMenuOpen(false);
                  onSave(item);
                }}
                style={{
                  transform: menuOpen
                    ? 'translate3d(0, 0, 0) scale(1)'
                    : 'translate3d(0, 152px, 0) scale(0.35)',
                  opacity: menuOpen ? 1 : 0,
                  transitionTimingFunction: menuOpen
                    ? 'cubic-bezier(0.34, 1.56, 0.64, 1)'
                    : 'cubic-bezier(0.4, 0, 0.2, 1)',
                  transitionDelay: menuOpen ? '70ms' : '0ms',
                }}
                className={`${
                  menuOpen ? 'pointer-events-auto' : 'pointer-events-none'
                } inline-flex items-center gap-3 min-h-[46px] pl-4 pr-2.5 rounded-full bg-white text-[#1C1410] border border-[#FED7AA] shadow-lg hover:bg-[#FFF7ED] active:scale-95 transition-[transform,opacity] duration-300 cursor-pointer whitespace-nowrap will-change-transform`}
              >
                <span className="text-sm font-bold text-[#C2410C]">
                  {isSaved ? 'Saved' : 'Save'}
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_28%,#FFB066_0%,#F26314_56%,#B83B08_100%)] text-white shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.45),inset_0_-1.5px_3px_rgba(124,45,18,0.45)]">
                  {isSaved ? (
                    <Check className="h-4 w-4 stroke-[2.8]" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                </span>
              </button>

              {/* Share Button */}
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => {
                  playActionConfirmSound();
                  setMenuOpen(false);
                  onShare(item);
                }}
                style={{
                  transform: menuOpen
                    ? 'translate3d(0, 0, 0) scale(1)'
                    : 'translate3d(0, 100px, 0) scale(0.35)',
                  opacity: menuOpen ? 1 : 0,
                  transitionTimingFunction: menuOpen
                    ? 'cubic-bezier(0.34, 1.56, 0.64, 1)'
                    : 'cubic-bezier(0.4, 0, 0.2, 1)',
                  transitionDelay: menuOpen ? '35ms' : '35ms',
                }}
                className={`${
                  menuOpen ? 'pointer-events-auto' : 'pointer-events-none'
                } inline-flex items-center gap-3 min-h-[46px] pl-4 pr-2.5 rounded-full bg-white text-[#1C1410] border border-[#FED7AA] shadow-lg hover:bg-[#FFF7ED] active:scale-95 transition-[transform,opacity] duration-300 cursor-pointer whitespace-nowrap will-change-transform`}
              >
                <span className="text-sm font-bold text-[#1C1410]">
                  Share
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_28%,#FFB066_0%,#F26314_56%,#B83B08_100%)] text-white shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.45),inset_0_-1.5px_3px_rgba(124,45,18,0.45)]">
                  <Share2 className="h-4 w-4" />
                </span>
              </button>

              {/* Repost / My Status Button with new crisp Send icon */}
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => {
                  playActionConfirmSound();
                  setMenuOpen(false);
                  onReshare(item);
                }}
                style={{
                  transform: menuOpen
                    ? 'translate3d(0, 0, 0) scale(1)'
                    : 'translate3d(0, 48px, 0) scale(0.35)',
                  opacity: menuOpen ? 1 : 0,
                  transitionTimingFunction: menuOpen
                    ? 'cubic-bezier(0.34, 1.56, 0.64, 1)'
                    : 'cubic-bezier(0.4, 0, 0.2, 1)',
                  transitionDelay: menuOpen ? '0ms' : '70ms',
                }}
                className={`${
                  menuOpen ? 'pointer-events-auto' : 'pointer-events-none'
                } inline-flex items-center gap-3 min-h-[46px] pl-4 pr-2.5 rounded-full bg-white text-[#1C1410] border border-[#FED7AA] shadow-lg hover:bg-[#FFF7ED] active:scale-95 transition-[transform,opacity] duration-300 cursor-pointer whitespace-nowrap will-change-transform`}
              >
                <span className="text-sm font-bold text-[#1C1410]">
                  Repost / Status
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_28%,#FFB066_0%,#EA580C_56%,#9A3412_100%)] text-white shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.45),inset_0_-1.5px_3px_rgba(124,45,18,0.45)]">
                  <Send className="h-4 w-4 -translate-x-0.5 translate-y-0.5" />
                </span>
              </button>
            </div>

            {/* Larger Prominent Spherical 3D (+) Toggle Button with Sweet Open/Close Sound */}
            <button
              type="button"
              onClick={() => {
                if (menuOpen) {
                  playMenuCloseSound();
                  setMenuOpen(false);
                } else {
                  playMenuOpenSound();
                  setMenuOpen(true);
                }
              }}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Hide actions' : 'Open Save, Share, Repost'}
              className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_28%,#FFB066_0%,#F26314_56%,#B83B08_100%)] text-white shadow-[0_6px_18px_rgba(234,88,12,0.45),inset_0_2.5px_4px_rgba(255,255,255,0.5),inset_0_-3px_5px_rgba(124,45,18,0.5)] hover:brightness-105 active:scale-92 transition-transform duration-200 cursor-pointer"
            >
              <Plus
                className={`h-7 w-7 stroke-[2.8] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                  menuOpen ? 'rotate-45 scale-110' : 'rotate-0 scale-100'
                }`}
              />
            </button>
          </div>
        )}
      </div>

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
                  className="flex h-[60px] items-center justify-between gap-3 px-3.5 sm:px-6 bg-white hover:bg-[#FFF9F4] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src="/assets/aistudio/Vidsaver_logo_c04caae7.JPG"
                      alt="VidSaver"
                      referrerPolicy="no-referrer"
                      className="h-9 w-auto shrink-0 object-contain"
                    />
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
                    <ExternalLink className="h-3 w-3" />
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
