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
  const { t } = useLanguage();
  const item = items[activeIndex];
  const prevItem = activeIndex > 0 ? items[activeIndex - 1] : null;
  const nextItem = activeIndex < items.length - 1 ? items[activeIndex + 1] : null;

  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [videoElapsed, setVideoElapsed] = useState<number>(0);
  const [loadedFullIds, setLoadedFullIds] = useState<Set<string>>(() => new Set());
  const markFullLoaded = useCallback((id: string) => {
    setLoadedFullIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      // Keep Set compact so long viewing sessions stay tiny in memory
      if (next.size > 40) {
        const first = next.values().next().value;
        if (first !== undefined) next.delete(first);
      }
      return next;
    });
  }, []);

  // Zoom UI state (synced ONLY on gesture start/end or button tap — NEVER per-frame during pinch/pan!)
  const [zoom, setZoom] = useState<number>(1);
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
  const zoomImgRef = useRef<HTMLDivElement | null>(null);
  const dragXRef = useRef<number>(0);
  const zoomRef = useRef<number>(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRafRef = useRef<number | null>(null);
  const pendingZoomFrameRef = useRef<{ z: number; x: number; y: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isAnimatingRef = useRef<boolean>(false);
  const swipeTimerRef = useRef<number | null>(null);
  const pendingSlideIndexRef = useRef<number | null>(null);
  const wasAdOpenRef = useRef<boolean>(isFullPageAdOpen);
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

  // Hide phone top system status bar icons while viewing image/video (branding position stays fixed!)
  useEffect(() => {
    window.AndroidStatusBridge?.setFullscreenMode?.(true);
    return () => {
      if (swipeTimerRef.current) window.clearTimeout(swipeTimerRef.current);
      if (zoomRafRef.current !== null) window.cancelAnimationFrame(zoomRafRef.current);
      window.AndroidStatusBridge?.setFullscreenMode?.(false);
    };
  }, []);

  const wasPlayingBeforePauseRef = useRef<boolean>(false);

  // Pause/resume active <video>, lock swipes immediately when ad opens, and auto-open pending slide after ad closes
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
      setMenuOpen(false);
      applyTrackX(0, false);
    } else if (wasAdOpenRef.current && pendingSlideIndexRef.current !== null) {
      const nextIdx = pendingSlideIndexRef.current;
      pendingSlideIndexRef.current = null;
      onNavigate(nextIdx);
    }
    wasAdOpenRef.current = isFullPageAdOpen;

    const vid = videoRef.current;
    if (!vid) return;
    if (isFullPageAdOpen) {
      wasPlayingBeforePauseRef.current = !vid.paused && !vid.ended;
      vid.pause();
    } else if (wasPlayingBeforePauseRef.current && document.visibilityState === 'visible') {
      wasPlayingBeforePauseRef.current = false;
      vid.play().catch(() => {
        // Ignore autoplay restriction if user paused manually
      });
    }
  }, [isFullPageAdOpen, onNavigate]); // applyTrackX is stable via useCallback([])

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

  const applyTrackX = useCallback((x: number, animate: boolean, durationMs = SWIPE_ANIM_MS) => {
    dragXRef.current = x;
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = animate
      ? `transform ${durationMs}ms cubic-bezier(0.16, 1, 0.3, 1)`
      : 'none';
    el.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
  }, []);

  // Pure GPU direct-DOM transform for 60/120fps silky pinch-zoom & pan — ZERO React re-renders per frame!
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

  // Batch high-frequency touchmove zoom/pan updates to exact display vsync via requestAnimationFrame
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

  // Reset track AND zoom synchronously AFTER React swaps activeIndex slide and BEFORE browser paint — ZERO 1-frame glitch!
  useLayoutEffect(() => {
    applyTrackX(0, false);
    applyZoomTransform(1, 0, 0, false);
    setZoom(1);
    pinchRef.current = null;
    dragStartRef.current = null;
    isAnimatingRef.current = false;
  }, [activeIndex, applyTrackX, applyZoomTransform]);

  // Smoothly animate the 3-slide carousel track to prev/next via GPU transform, then swap activeIndex with ZERO flash/jump
  const animateToSlide = useCallback(
    (direction: 'next' | 'prev', durationMs = SWIPE_ANIM_MS) => {
      if (isAnimatingRef.current || isFullPageAdOpen || pendingSlideIndexRef.current !== null) return;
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
        resetZoom(false);
        // Check synchronously BEFORE committing next slide so fast swiping can NEVER skip past the 4-photo ad!
        if (onSwipeStep()) {
          pendingSlideIndexRef.current = targetIndex;
          isAnimatingRef.current = false;
          applyTrackX(0, false);
          return;
        }
        onNavigate(targetIndex);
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
      if (isFullPageAdOpen || pendingSlideIndexRef.current !== null) return;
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
    const next = clampZoom(zoomRef.current + delta);
    const clamped = next <= 1 ? { x: 0, y: 0 } : clampPan(panRef.current.x, panRef.current.y, next);
    applyZoomTransform(next, clamped.x, clamped.y, true, 220);
    setZoom(next);
  };

  // Double-tap full zoom-in (focused toward tap point) <-> second double-tap full zoom-out to 1x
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
    // Prevent mobile synthetic dblclick from immediately undoing touch double-tap zoom
    if (Date.now() - lastTouchZoomAtRef.current < 550) return;
    toggleDoubleTapZoomAt(e.clientX, e.clientY);
  };

  const computeDampedDrag = (rawDx: number): number => {
    if (rawDx > 0 && !prevItem) return rawDx * 0.24;
    if (rawDx < 0 && !nextItem) return rawDx * 0.24;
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

    if ((finalDx <= -threshold || (finalDx <= -18 && velocity > 0.22)) && nextItem) {
      animateToSlide('next', glideMs);
    } else if ((finalDx >= threshold || (finalDx >= 18 && velocity > 0.22)) && prevItem) {
      animateToSlide('prev', glideMs);
    } else {
      applyTrackX(0, true, 230);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isFullPageAdOpen || isAnimatingRef.current || pendingSlideIndexRef.current !== null) return;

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
      // Cancel any ongoing CSS transition immediately so live pinch tracks at 120fps with zero lag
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
    if (isFullPageAdOpen || isAnimatingRef.current || pendingSlideIndexRef.current !== null) return;

    if (canZoom && e.touches.length === 2 && pinchRef.current) {
      const p = pinchRef.current;
      const dist = Math.max(10, getTouchDistance(e.touches[0], e.touches[1]));
      const rawZoom = (dist / p.startDist) * p.startZoom;

      // Soft native rubber-band elasticity past min/max bounds (snaps back smoothly on release)
      let liveZoom = rawZoom;
      if (rawZoom < MIN_ZOOM) {
        liveZoom = MIN_ZOOM - (MIN_ZOOM - rawZoom) * 0.25;
        liveZoom = Math.max(0.84, liveZoom);
      } else if (rawZoom > MAX_ZOOM) {
        liveZoom = MAX_ZOOM + (rawZoom - MAX_ZOOM) * 0.22;
        liveZoom = Math.min(MAX_ZOOM + 0.65, liveZoom);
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

  const handleTouchEnd = (e: React.TouchEvent) => {
    // Seamless 2-to-1 finger handoff while zoomed: keep panning smoothly with the remaining finger (ZERO jump!)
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
        const needsClamp =
          Math.abs(clamped.x - panRef.current.x) > 0.5 ||
          Math.abs(clamped.y - panRef.current.y) > 0.5;
        if (needsClamp) {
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
    if (isFullPageAdOpen || isAnimatingRef.current || pendingSlideIndexRef.current !== null || e.button !== 0) return;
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
    if (!isDragging || !dragStartRef.current || isFullPageAdOpen || isAnimatingRef.current || pendingSlideIndexRef.current !== null) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;

    if (zoomRef.current > 1.01 && canZoom) {
      const clamped = clampPan(
        dragStartRef.current.panX + dx,
        dragStartRef.current.panY + dy,
        zoomRef.current
      );
      scheduleLiveZoomTransform(zoomRef.current, clamped.x, clamped.y);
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
    const step = e.deltaY < 0 ? 0.35 : -0.35;
    handleZoomStep(step);
  };

  // Every slide (center AND prev/next) uses identical full-bleed `h-full w-full object-contain`
  // so incoming videos & photos ALWAYS match exact full-screen size with ZERO shrink/jump!
  const renderSlide = (slide: StatusItem, isCenter: boolean) => {
    const slideIsSticker = slide.kind === 'sticker';
    const slideIsVideo = slide.kind === 'video';

    if (slideIsSticker) {
      const stickerSrc = slide.previewUrl;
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
              src={stickerSrc}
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

    // UNIFIED ZERO-FLICKER IMAGE SLIDE: render 100% untouched original WhatsApp bytes (slide.previewUrl)
    // so clarity & colors match WhatsApp pixel-for-pixel even when zoomed 4x!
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
          {/* Temporary instant placeholder ONLY while original HD photo finishes decoding */}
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
          {/* 100% Original WhatsApp HD Image Layer */}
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
          {/* Sliding 3-panel carousel track — direct subpixel GPU ref transform (zero re-renders on swipe!) */}
          <div
            ref={trackRef}
            className={`relative h-full w-full will-change-transform ${
              showSwipeHint && !isDragging && zoom === 1
                ? 'animate-swipe-nudge'
                : ''
            }`}
            style={{
              transform: 'translate3d(0, 0, 0)',
              backfaceVisibility: 'hidden',
            }}
          >
            {/* STABLE key={slide.id} (NO prev_/curr_/next_ prefix!): React keeps the exact painted DOM node alive across swipes = ZERO FLICKER! */}
            {[
              prevItem ? { slide: prevItem, offset: -1 as const } : null,
              { slide: item, offset: 0 as const },
              nextItem ? { slide: nextItem, offset: 1 as const } : null,
            ]
              .filter((entry): entry is { slide: StatusItem; offset: -1 | 0 | 1 } => entry !== null)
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
          {showSwipeHint && !isFullPageAdOpen && items.length > 1 && (
            <div className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full bg-black/75 px-4 py-2 text-xs font-semibold text-white border border-white/15">
              <MoveHorizontal className="h-4 w-4 text-[#FF8A1F]" />
              <span>{t.swipeHint}</span>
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
                  {isSaved ? t.savedBtn : t.saveBtn}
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
                  {t.shareBtn}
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
                  {t.repostStatusBtn}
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
