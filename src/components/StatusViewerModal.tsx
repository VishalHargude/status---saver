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
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
  onSave: (item: StatusItem) => void;
  onShare: (item: StatusItem) => void;
  onReshare: (item: StatusItem) => void;
}

const AD_DURATION_SECONDS = 5;
const ITEMS_PER_AD = 4;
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
  onClose,
  onNavigate,
  onSave,
  onShare,
  onReshare,
}) => {
  const item = items[activeIndex];

  // Open photo/video immediately; show 5s interstitial ad only after every 4 right-swipes
  const [adActive, setAdActive] = useState<boolean>(false);
  const [adSecondsLeft, setAdSecondsLeft] = useState<number>(AD_DURATION_SECONDS);
  const [viewerAdTick, setViewerAdTick] = useState<number>(0);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [videoElapsed, setVideoElapsed] = useState<number>(0);

  // Zoom & Pan state for images and stickers
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [swipeOffsetX, setSwipeOffsetX] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // One-time swipe discovery cue (shown only once when user first opens any media)
  const [showSwipeHint, setShowSwipeHint] = useState<boolean>(() => {
    if (items.length <= 1) return false;
    try {
      return localStorage.getItem(SWIPE_HINT_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const stepsSinceLastAdRef = useRef<number>(0);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const lastTapTimeRef = useRef<number>(0);

  const dismissSwipeHint = useCallback(() => {
    setShowSwipeHint(false);
    try {
      localStorage.setItem(SWIPE_HINT_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  // Mark one-time swipe hint seen and auto-fade after ~2.6s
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
    setSwipeOffsetX(0);
  }, []);

  const goToIndex = useCallback(
    (nextIndex: number, _countTowardsAd: boolean) => {
      if (nextIndex < 0 || nextIndex >= items.length) return;

      dismissSwipeHint();
      setViewerAdTick((t) => t + 1);
      setMenuOpen(false);
      setVideoElapsed(0);
      setIsPlaying(true);
      resetZoom();
      onNavigate(nextIndex);
    },
    [items.length, onNavigate, resetZoom, dismissSwipeHint]
  );

  const goNextRight = useCallback(() => {
    if (items.length <= 1) return;
    const nextIdx = (activeIndex + 1) % items.length;
    goToIndex(nextIdx, true);
  }, [activeIndex, items.length, goToIndex]);

  const goPrevLeft = useCallback(() => {
    if (activeIndex <= 0) return;
    goToIndex(activeIndex - 1, false);
  }, [activeIndex, goToIndex]);

  // 5-second Interstitial Ad countdown (runs only after every 4 right-swipes)
  useEffect(() => {
    if (!adActive) return;

    const interval = window.setInterval(() => {
      setAdSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          setAdActive(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [adActive]);

  // Video status playback timer (pauses if user opens + action menu)
  useEffect(() => {
    if (!item || item.kind !== 'video' || item.isRealVideo || adActive || menuOpen || !isPlaying) {
      return;
    }
    const total = item.durationSec || 15;
    const timer = window.setInterval(() => {
      setVideoElapsed((prev) => (prev + 0.25 >= total ? 0 : prev + 0.25));
    }, 250);
    return () => window.clearInterval(timer);
  }, [item, adActive, menuOpen, isPlaying]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (adActive) return;
      if (e.key === 'ArrowLeft') goPrevLeft();
      if (e.key === 'ArrowRight') goNextRight();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [adActive, goPrevLeft, goNextRight, onClose]);

  if (!item) return null;

  const isSaved = savedIds.has(item.id);
  const isSaving = savingId === item.id;
  const isSticker = item.kind === 'sticker';
  const isVideo = item.kind === 'video';
  const canZoom = !isVideo;
  const adProgressPct = ((AD_DURATION_SECONDS - adSecondsLeft) / AD_DURATION_SECONDS) * 100;
  const videoTotal = item.durationSec || 15;
  const videoPct = Math.min(100, (videoElapsed / videoTotal) * 100);
  const viewerBottomAd = getAdCreative(adSeed + viewerAdTick + 1);
  const viewerInterstitialAd = getAdCreative(adSeed + viewerAdTick + 3);

  // Strict mathematical pan clamping based on actual full-screen stage size
  // Guarantees edges & corners NEVER expose empty gaps at any zoom level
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
    if (!canZoom || adActive) return;
    setZoom((prev) => {
      const next = clampZoom(prev + delta);
      if (next <= 1) setPan({ x: 0, y: 0 });
      else setPan((p) => clampPan(p.x, p.y, next));
      return next;
    });
  };

  const handleToggleDoubleTapZoom = () => {
    if (!canZoom || adActive) return;
    if (zoom > 1.05) {
      resetZoom();
    } else {
      setZoom(2.2);
      setPan({ x: 0, y: 0 });
    }
  };

  // Touch handlers: 2-finger pinch zoom + 1-finger pan (when zoomed) OR horizontal swipe (when 1x)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (adActive) return;

    if (canZoom && e.touches.length === 2) {
      pinchStartDistRef.current = getTouchDistance(e.touches[0], e.touches[1]);
      pinchStartZoomRef.current = zoom;
      dragStartRef.current = null;
      setSwipeOffsetX(0);
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      // Double-tap zoom on photo/sticker
      const now = Date.now();
      if (canZoom && now - lastTapTimeRef.current < 280) {
        lastTapTimeRef.current = 0;
        handleToggleDoubleTapZoom();
        return;
      }
      lastTapTimeRef.current = now;

      setIsDragging(true);
      dragStartRef.current = {
        x: t.clientX,
        y: t.clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (adActive) return;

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
      } else if (items.length > 1) {
        setSwipeOffsetX(dx);
      }
    }
  };

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null;
    setIsDragging(false);

    if (zoom <= 1.01 && dragStartRef.current) {
      if (swipeOffsetX <= -48) {
        goNextRight();
      } else if (swipeOffsetX >= 48) {
        goPrevLeft();
      }
    }
    dragStartRef.current = null;
    setSwipeOffsetX(0);
  };

  // Mouse handlers (desktop swipe when 1x, drag pan when zoomed, wheel zoom)
  const handleMouseDown = (e: React.MouseEvent) => {
    if (adActive || e.button !== 0) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !dragStartRef.current || adActive) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;

    if (zoom > 1.01 && canZoom) {
      setPan(clampPan(dragStartRef.current.panX + dx, dragStartRef.current.panY + dy, zoom));
    } else if (items.length > 1) {
      setSwipeOffsetX(dx);
    }
  };

  const handleMouseUpOrLeave = () => {
    if (!isDragging) return;
    setIsDragging(false);
    if (zoom <= 1.01 && dragStartRef.current) {
      if (swipeOffsetX <= -55) {
        goNextRight();
      } else if (swipeOffsetX >= 55) {
        goPrevLeft();
      }
    }
    dragStartRef.current = null;
    setSwipeOffsetX(0);
  };

  const handleWheelZoom = (e: React.WheelEvent) => {
    if (!canZoom || adActive) return;
    const step = e.deltaY < 0 ? 0.3 : -0.3;
    handleZoomStep(step);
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

          {/* Clean Zoom Out / Zoom In controls for Images & Stickers */}
          {canZoom && !adActive && (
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

      {/* True Full-Screen Edge-to-Edge Media Stage — Zero margins, zero exposed corners on zoom */}
      <div
        ref={stageRef}
        className="relative flex flex-1 min-h-0 w-full items-center justify-center overflow-hidden bg-black touch-none"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUpOrLeave}
        onMouseLeave={handleMouseUpOrLeave}
        onWheel={handleWheelZoom}
      >
        <div
          className={`relative h-full w-full flex items-center justify-center overflow-hidden ${
            showSwipeHint && !isDragging && zoom === 1 ? 'animate-swipe-nudge' : ''
          }`}
          style={{
            transform:
              zoom > 1.01
                ? undefined
                : `translate3d(${swipeOffsetX}px, 0, 0)`,
            transition: isDragging ? 'none' : 'transform 220ms ease-out',
          }}
        >
          {isSticker ? (
            <div
              onDoubleClick={handleToggleDoubleTapZoom}
              className={`relative flex h-full w-full items-center justify-center bg-[#FFF8F1] overflow-hidden ${
                zoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
              }`}
            >
              <img
                src={item.previewUrl}
                alt=""
                draggable={false}
                referrerPolicy="no-referrer"
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transition: isDragging ? 'none' : 'transform 180ms ease-out',
                }}
                className="h-full w-full object-contain p-6 sm:p-10 origin-center will-change-transform"
              />
            </div>
          ) : item.isRealVideo ? (
            <div className="flex h-full w-full items-center justify-center bg-black p-2 sm:p-4">
              <video
                key={item.id}
                src={item.previewUrl}
                poster={item.thumbUrl}
                controls
                autoPlay={!adActive}
                playsInline
                preload="auto"
                className="max-h-full max-w-full rounded-lg bg-black object-contain"
              />
            </div>
          ) : (
            <div
              onDoubleClick={!isVideo ? handleToggleDoubleTapZoom : undefined}
              className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-black p-2 sm:p-4 ${
                !isVideo
                  ? zoom > 1.01
                    ? 'cursor-grab active:cursor-grabbing'
                    : 'cursor-zoom-in'
                  : ''
              }`}
            >
              <img
                src={item.previewUrl}
                alt="WhatsApp Status"
                draggable={false}
                decoding="async"
                referrerPolicy="no-referrer"
                style={
                  !isVideo
                    ? {
                        transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                        transition: isDragging ? 'none' : 'transform 160ms ease-out',
                      }
                    : undefined
                }
                className="max-h-full max-w-full object-contain origin-center will-change-transform"
              />

              {isVideo && !adActive && (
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
          )}
        </div>

        {/* One-time Swipe Discovery Hint — lets user know once that they can swipe sideways */}
        {showSwipeHint && !adActive && items.length > 1 && (
          <div className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-xs font-semibold text-white border border-white/15 backdrop-blur-xs">
            <MoveHorizontal className="h-4 w-4 text-[#FF8A1F]" />
            <span>Swipe left or right</span>
          </div>
        )}

        {/* 5-Second Interstitial Ad — Shown only after every 4 right-swipes */}
        {adActive && (
          <div
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            <div className="w-full max-w-xs sm:max-w-sm overflow-hidden rounded-2xl bg-white text-[#1C1410] shadow-2xl border border-[#FED7AA]">
              <div className="flex items-center justify-between bg-gradient-to-r from-[#EA580C] to-[#F97316] px-4 py-2.5 text-white">
                <span className="text-[11px] font-bold tracking-wider uppercase">
                  Sponsored Ad
                </span>
                <span className="text-xs font-bold tabular-nums">
                  {adSecondsLeft}s
                </span>
              </div>

              <div className="p-4">
                <AdSenseSlot
                  slotId={ADSENSE_SLOTS.interstitial}
                  refreshKey={`viewer_interstitial_${adSeed}_${viewerAdTick}`}
                  format="rectangle"
                  minHeightClass="min-h-[160px]"
                  fallback={
                    <a
                      href={viewerInterstitialAd.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-xl bg-white border border-[#F5E1D3] p-4 text-center space-y-2.5 hover:border-[#EA580C] transition-colors"
                    >
                      <img
                        src="/assets/aistudio/Vidsaver_logo_c04caae7.JPG"
                        alt="VidSaver"
                        referrerPolicy="no-referrer"
                        className="mx-auto h-11 w-auto object-contain"
                      />
                      <div className="space-y-1">
                        <p className="text-xs font-bold text-[#EA580C] inline-flex items-center gap-1">
                          <span>{viewerInterstitialAd.headline}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </p>
                        <p className="text-xs leading-relaxed text-[#6B5446]">
                          {viewerInterstitialAd.subtitle}
                        </p>
                      </div>
                    </a>
                  }
                />

                <div className="pt-3 text-center">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#FDE6D2]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#EA580C] to-[#FF8A1F] transition-all duration-1000 ease-linear"
                      style={{ width: `${adProgressPct}%` }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] font-semibold text-[#C2410C] tabular-nums">
                    Opening in {adSecondsLeft}s...
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Clean Spherical 3D (+) Button — Save / Share / Reshare */}
        {!adActive && (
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

            {/* Spherical 3D (+) Button — Zero outer side shadow */}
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

      {/* Persistent Bottom Ad Strip — refreshes cleanly on every status screen change */}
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
