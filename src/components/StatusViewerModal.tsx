import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  MoveHorizontal,
  Pause,
  Play,
  Plus,
  Repeat2,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { StatusItem } from '../types';
import { formatDuration } from '../lib/gallerySaver';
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
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
  onTriggerFullPageAd: () => void;
  onSave: (item: StatusItem) => void;
  onShare: (item: StatusItem) => void;
  onReshare: (item: StatusItem) => void;
}

const SWIPES_PER_FULL_AD = 5;
const SLIDE_GAP_PX = 16;
const SWIPE_ANIM_MS = 260;
const MIN_ZOOM = 1;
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
  onClose,
  onNavigate,
  onTriggerFullPageAd,
  onSave,
  onShare,
  onReshare,
}) => {
  const item = items[activeIndex];
  const prevItem = activeIndex > 0 ? items[activeIndex - 1] : null;
  const nextItem = activeIndex < items.length - 1 ? items[activeIndex + 1] : null;

  const [viewerAdTick, setViewerAdTick] = useState<number>(0);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [videoElapsed, setVideoElapsed] = useState<number>(0);

  // Zoom, Pan & Smooth 3-Slide Carousel state
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragX, setDragX] = useState<number>(0);
  const [trackTransition, setTrackTransition] = useState<boolean>(false);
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const swipesSinceAdRef = useRef<number>(0);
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
  const lastTapTimeRef = useRef<number>(0);

  // Hide phone top system status bar icons while viewing image/video, restore cleanly on close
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
        // Ignore autoplay restriction if user paused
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

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Smoothly animate the 3-slide carousel track to prev/next, then swap activeIndex with zero flicker
  const animateToSlide = useCallback(
    (direction: 'next' | 'prev') => {
      if (isAnimatingRef.current || isFullPageAdOpen) return;
      const targetIndex = direction === 'next' ? activeIndex + 1 : activeIndex - 1;
      if (targetIndex < 0 || targetIndex >= items.length) {
        setTrackTransition(true);
        setDragX(0);
        return;
      }

      const stageW = stageRef.current?.clientWidth || window.innerWidth;
      const targetOffset = direction === 'next' ? -(stageW + SLIDE_GAP_PX) : stageW + SLIDE_GAP_PX;

      isAnimatingRef.current = true;
      dismissSwipeHint();
      setIsDragging(false);
      setTrackTransition(true);
      setDragX(targetOffset);

      if (swipeTimerRef.current) window.clearTimeout(swipeTimerRef.current);
      swipeTimerRef.current = window.setTimeout(() => {
        setTrackTransition(false);
        setDragX(0);
        setViewerAdTick((t) => t + 1);
        setMenuOpen(false);
        setVideoElapsed(0);
        setIsPlaying(true);
        resetZoom();
        onNavigate(targetIndex);
        isAnimatingRef.current = false;

        // Trigger full-page ad after every 5 scrolls/swipes
        swipesSinceAdRef.current += 1;
        if (swipesSinceAdRef.current >= SWIPES_PER_FULL_AD) {
          swipesSinceAdRef.current = 0;
          onTriggerFullPageAd();
        }
      }, SWIPE_ANIM_MS);
    },
    [activeIndex, items.length, isFullPageAdOpen, dismissSwipeHint, resetZoom, onNavigate, onTriggerFullPageAd]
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
  const viewerBottomAd = getAdCreative(adSeed + viewerAdTick + 1);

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

  const handleToggleDoubleTapZoom = () => {
    if (!canZoom || isFullPageAdOpen) return;
    if (zoom > 1.05) {
      resetZoom();
    } else {
      setZoom(2.2);
      setPan({ x: 0, y: 0 });
    }
  };

  // Apply gentle rubber-band damping at first/last edges
  const computeDampedDrag = (rawDx: number): number => {
    if (rawDx > 0 && !prevItem) return rawDx * 0.25;
    if (rawDx < 0 && !nextItem) return rawDx * 0.25;
    return rawDx;
  };

  const finishHorizontalGesture = (finalDx: number, elapsedMs: number) => {
    const stageW = stageRef.current?.clientWidth || window.innerWidth;
    const velocity = Math.abs(finalDx) / Math.max(1, elapsedMs);
    const threshold = Math.min(84, stageW * 0.2);

    if ((finalDx <= -threshold || (finalDx <= -28 && velocity > 0.35)) && nextItem) {
      animateToSlide('next');
    } else if ((finalDx >= threshold || (finalDx >= 28 && velocity > 0.35)) && prevItem) {
      animateToSlide('prev');
    } else {
      setTrackTransition(true);
      setDragX(0);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isFullPageAdOpen || isAnimatingRef.current) return;

    if (canZoom && e.touches.length === 2) {
      pinchStartDistRef.current = getTouchDistance(e.touches[0], e.touches[1]);
      pinchStartZoomRef.current = zoom;
      dragStartRef.current = null;
      setTrackTransition(false);
      setDragX(0);
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      const now = Date.now();
      if (canZoom && now - lastTapTimeRef.current < 280) {
        lastTapTimeRef.current = 0;
        handleToggleDoubleTapZoom();
        return;
      }
      lastTapTimeRef.current = now;

      setTrackTransition(false);
      setIsDragging(true);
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
        setPan(clampPan(dragStartRef.current.panX + dx, dragStartRef.current.panY + dy, zoom));
        return;
      }

      if (items.length > 1) {
        if (dragStartRef.current.axis === 'none' && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
          dragStartRef.current.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
        }
        if (dragStartRef.current.axis === 'x') {
          setDragX(computeDampedDrag(dx));
        }
      }
    }
  };

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null;
    setIsDragging(false);

    if (zoom <= 1.01 && dragStartRef.current && dragStartRef.current.axis === 'x') {
      const elapsed = Date.now() - dragStartRef.current.time;
      finishHorizontalGesture(dragX, elapsed);
    } else if (dragX !== 0) {
      setTrackTransition(true);
      setDragX(0);
    }
    dragStartRef.current = null;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (isFullPageAdOpen || isAnimatingRef.current || e.button !== 0) return;
    setTrackTransition(false);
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
        setDragX(computeDampedDrag(dx));
      }
    }
  };

  const handleMouseUpOrLeave = () => {
    if (!isDragging) return;
    setIsDragging(false);
    if (zoom <= 1.01 && dragStartRef.current && dragStartRef.current.axis === 'x') {
      const elapsed = Date.now() - dragStartRef.current.time;
      finishHorizontalGesture(dragX, elapsed);
    } else if (dragX !== 0) {
      setTrackTransition(true);
      setDragX(0);
    }
    dragStartRef.current = null;
  };

  const handleWheelZoom = (e: React.WheelEvent) => {
    if (!canZoom || isFullPageAdOpen) return;
    const step = e.deltaY < 0 ? 0.3 : -0.3;
    handleZoomStep(step);
  };

  // Renders either an off-center preview slide (lightweight poster) or the active interactive center slide
  const renderSlide = (slide: StatusItem, isCenter: boolean) => {
    const slideIsSticker = slide.kind === 'sticker';
    const slideIsVideo = slide.kind === 'video';

    if (slideIsSticker) {
      return (
        <div
          onDoubleClick={isCenter ? handleToggleDoubleTapZoom : undefined}
          className={`relative flex h-full w-full items-center justify-center bg-[#FFF8F1] overflow-hidden ${
            isCenter && zoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
          }`}
        >
          <img
            src={slide.previewUrl}
            alt=""
            draggable={false}
            decoding="async"
            referrerPolicy="no-referrer"
            style={
              isCenter
                ? {
                    transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                    transition: isDragging ? 'none' : 'transform 180ms ease-out',
                  }
                : undefined
            }
            className="h-full w-full object-contain p-6 sm:p-10 origin-center will-change-transform"
          />
        </div>
      );
    }

    if (slide.isRealVideo) {
      if (!isCenter) {
        return (
          <div className="relative flex h-full w-full items-center justify-center bg-black p-2 sm:p-4">
            {slide.thumbUrl ? (
              <img
                src={slide.thumbUrl}
                alt=""
                draggable={false}
                decoding="async"
                className="max-h-full max-w-full rounded-lg object-contain"
              />
            ) : (
              <div className="h-full w-full bg-[#140D09]" />
            )}
            <span className="pointer-events-none absolute flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white border border-white/40">
              <Play className="h-5 w-5 fill-current translate-x-0.5" />
            </span>
          </div>
        );
      }

      return (
        <div className="flex h-full w-full items-center justify-center bg-black p-2 sm:p-4">
          <video
            ref={videoRef}
            key={slide.id}
            src={slide.previewUrl}
            poster={slide.thumbUrl}
            controls
            autoPlay={!isFullPageAdOpen}
            playsInline
            preload="auto"
            className="max-h-full max-w-full rounded-lg bg-black object-contain"
          />
        </div>
      );
    }

    return (
      <div
        onDoubleClick={isCenter && !slideIsVideo ? handleToggleDoubleTapZoom : undefined}
        className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-black p-2 sm:p-4 ${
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
          decoding="async"
          referrerPolicy="no-referrer"
          style={
            isCenter && !slideIsVideo
              ? {
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transition: isDragging ? 'none' : 'transform 160ms ease-out',
                }
              : undefined
          }
          className="max-h-full max-w-full object-contain origin-center will-change-transform"
        />

        {isCenter && slideIsVideo && !isFullPageAdOpen && (
          <div
            className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-10 pb-4 pr-20"
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Pause video' : 'Play video'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EA580C] text-white hover:bg-[#F97316] transition-colors cursor-pointer shrink-0"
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
      className="fixed inset-0 z-50 flex flex-col bg-[#140D09] text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Status Preview"
    >
      {/* Permanent Bhagwa Saffron App Name Header Bar — Always Visible on Top */}
      <div className="flex h-13 items-center justify-between gap-3 bg-gradient-to-r from-[#D9480F] via-[#EA580C] to-[#F97316] px-3 sm:px-5 shrink-0 shadow-sm">
        <div className="inline-flex min-w-0 items-center gap-2.5">
          <AppLogo size="sm" variant="on-saffron" />
          <span className="flex min-w-0 flex-col leading-none">
            <span className="truncate text-[15px] sm:text-[17px] font-bold tracking-wide text-white leading-tight">
              Status Saver
            </span>
            <span className="text-[10px] font-normal text-white/85 leading-none mt-1 truncate">
              Powered by VidSaver.in
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-bold text-white/90 tabular-nums mr-1">
            {activeIndex + 1}/{items.length}
          </span>

          {canZoom && !isFullPageAdOpen && (
            <div className="flex items-center gap-1 mr-0.5">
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
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Smooth 3-Slide Horizontal Swipe Stage */}
      <div
        ref={stageRef}
        className="relative flex flex-1 min-h-0 w-full items-center justify-center overflow-hidden bg-black touch-none"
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
        {/* Sliding 3-panel carousel track */}
        <div
          className={`relative h-full w-full will-change-transform ${
            showSwipeHint && !isDragging && !trackTransition && zoom === 1
              ? 'animate-swipe-nudge'
              : ''
          }`}
          style={{
            transform:
              zoom > 1.01
                ? 'translate3d(0, 0, 0)'
                : `translate3d(${dragX}px, 0, 0)`,
            transition: trackTransition
              ? `transform ${SWIPE_ANIM_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
              : 'none',
          }}
        >
          {/* Previous Slide (smoothly glides in when swiping right) */}
          {prevItem && (
            <div
              key={`prev_${prevItem.id}`}
              className="absolute inset-0 h-full w-full"
              style={{ transform: `translate3d(calc(-100% - ${SLIDE_GAP_PX}px), 0, 0)` }}
            >
              {renderSlide(prevItem, false)}
            </div>
          )}

          {/* Active Center Slide */}
          <div
            key={`curr_${item.id}`}
            className="absolute inset-0 h-full w-full"
            style={{ transform: 'translate3d(0, 0, 0)' }}
          >
            {renderSlide(item, true)}
          </div>

          {/* Next Slide (smoothly glides in when swiping left) */}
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
          <div className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-xs font-semibold text-white border border-white/15">
            <MoveHorizontal className="h-4 w-4 text-[#FF8A1F]" />
            <span>Swipe left or right</span>
          </div>
        )}

        {/* Spherical 3D (+) Button — Save / Share / Reshare */}
        {!isFullPageAdOpen && (
          <div
            className="absolute bottom-4 right-4 sm:right-7 z-30 flex flex-col items-end gap-2.5"
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            {menuOpen && (
              <div className="flex flex-col items-end gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => onSave(item)}
                  className="inline-flex items-center gap-2.5 min-h-[40px] pl-3.5 pr-2 rounded-full bg-white text-[#1C1410] border border-[#FED7AA] hover:bg-[#FFF7ED] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                >
                  <span className="text-xs sm:text-sm font-bold text-[#C2410C]">
                    {isSaved ? 'Saved' : 'Save'}
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_28%,#FFB066_0%,#F26314_56%,#B83B08_100%)] text-white shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.45),inset_0_-1.5px_3px_rgba(124,45,18,0.45)]">
                    {isSaved ? (
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onShare(item)}
                  className="inline-flex items-center gap-2.5 min-h-[40px] pl-3.5 pr-2 rounded-full bg-white text-[#1C1410] border border-[#FED7AA] hover:bg-[#FFF7ED] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                >
                  <span className="text-xs sm:text-sm font-bold text-[#1C1410]">
                    Share
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_28%,#FFB066_0%,#F26314_56%,#B83B08_100%)] text-white shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.45),inset_0_-1.5px_3px_rgba(124,45,18,0.45)]">
                    <Share2 className="h-3.5 w-3.5" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onReshare(item)}
                  className="inline-flex items-center gap-2.5 min-h-[40px] pl-3.5 pr-2 rounded-full bg-white text-[#1C1410] border border-[#FED7AA] hover:bg-[#FFF7ED] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                >
                  <span className="text-xs sm:text-sm font-bold text-[#1C1410]">
                    Reshare / My Status
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_28%,#FFB066_0%,#EA580C_56%,#9A3412_100%)] text-white shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.45),inset_0_-1.5px_3px_rgba(124,45,18,0.45)]">
                    <Repeat2 className="h-3.5 w-3.5" />
                  </span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label={menuOpen ? 'Hide actions' : 'Open Save, Share, Reshare'}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_28%,#FFB066_0%,#F26314_56%,#B83B08_100%)] text-white shadow-[inset_0_2.5px_4px_rgba(255,255,255,0.5),inset_0_-3px_5px_rgba(124,45,18,0.5)] hover:brightness-105 active:scale-95 transition-transform cursor-pointer"
            >
              <Plus
                className={`h-6 w-6 stroke-[2.8] transition-transform duration-200 ${
                  menuOpen ? 'rotate-45' : 'rotate-0'
                }`}
              />
            </button>
          </div>
        )}
      </div>

      {/* Persistent Bottom Ad Strip */}
      <div className="shrink-0 border-t border-[#F5D4BC] bg-white pb-safe">
        <div className="mx-auto max-w-7xl">
          <AdSenseSlot
            slotId={ADSENSE_SLOTS.bottom}
            refreshKey={`viewer_bottom_${adSeed}_${viewerAdTick}_${activeIndex}`}
            format="horizontal"
            minHeightClass="min-h-[48px]"
            fallback={
              <a
                href={viewerBottomAd.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-12 items-center justify-between gap-3 px-3.5 sm:px-6 bg-white hover:bg-[#FFF9F4] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="/assets/aistudio/Vidsaver_logo_c04caae7.JPG"
                    alt="VidSaver"
                    referrerPolicy="no-referrer"
                    className="h-7 sm:h-8 w-auto shrink-0 object-contain"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C1410] truncate">
                      <span className="truncate">{viewerBottomAd.headline}</span>
                      <span className="text-[10px] font-semibold text-[#C2410C] shrink-0">· Ad</span>
                    </div>
                    <p className="text-[11px] text-[#6B5446] truncate">
                      {viewerBottomAd.subtitle}
                    </p>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1 min-h-[30px] px-3 rounded-lg bg-[#EA580C] text-white text-xs font-bold whitespace-nowrap shrink-0">
                  <span>{viewerBottomAd.cta}</span>
                  <ExternalLink className="h-3 w-3" />
                </span>
              </a>
            }
          />
        </div>
      </div>
    </div>
  );
};
