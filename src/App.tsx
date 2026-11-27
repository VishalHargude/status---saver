import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Info,
  LogOut,
  MoreVertical,
  Share2,
  Smile,
  WifiOff,
} from 'lucide-react';
import { StatusItem, TabKey } from './types';
import { STATUS_IMAGES, STATUS_STICKERS, STATUS_VIDEOS } from './data/sampleStatuses';
import {
  getAllSavedStatuses,
  getWhatsAppFolderHandle,
  putSavedStatus,
} from './lib/vaultDb';
import {
  NativeWhatsAppStatusPayload,
  normalizeNativeStatuses,
  readNativeAndroidStatuses,
  saveItemToGallery,
  scanWhatsAppStatusesFolder,
  shareItemMedia,
  verifyReadPermission,
} from './lib/gallerySaver';
import { AppLogo } from './components/AppLogo';
import { LaunchSplash } from './components/LaunchSplash';
import { StatusCard } from './components/StatusCard';
import { StatusViewerModal } from './components/StatusViewerModal';
import { AboutUsModal } from './components/AboutUsModal';
import { ExitAdModal } from './components/ExitAdModal';
import { RevisitAdModal } from './components/RevisitAdModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AdSenseSlot } from './components/AdSenseSlot';
import { ADSENSE_SLOTS, ensureAdSenseScriptLoaded } from './lib/adsense';
import { getAdCreative } from './data/adCreatives';
import { useOnlineStatus } from './hooks/useOnlineStatus';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>(() => {
    if (typeof window === 'undefined') return 'images';
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param === 'images' || param === 'videos' || param === 'stickers') return param;
    return 'images';
  });
  const [gridCols, setGridCols] = useState<number>(() => {
    if (typeof window === 'undefined') return 2;
    if (window.innerWidth >= 768) return 4;
    if (window.innerWidth >= 640) return 3;
    return 2;
  });
  const [savedItems, setSavedItems] = useState<StatusItem[]>([]);
  const [viewedStatuses, setViewedStatuses] = useState<StatusItem[]>([]);
  const [waFolderHandle, setWaFolderHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [showRevisitAd, setShowRevisitAd] = useState(false);
  const [exitedScreen, setExitedScreen] = useState(false);
  const [adSeed, setAdSeed] = useState<number>(0);

  const rotateScreenAds = useCallback(() => {
    setAdSeed((prev) => prev + 1);
  }, []);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hiddenAtRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const lastLiveSignatureRef = useRef<string>('');
  const isOnline = useOnlineStatus();

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const applyLiveStatuses = useCallback((nextItems: StatusItem[]) => {
    const signature = nextItems.map((i) => `${i.id}:${i.createdAt}`).join('|');
    if (signature === lastLiveSignatureRef.current) return;
    lastLiveSignatureRef.current = signature;
    setViewedStatuses(nextItems);
  }, []);

  const syncFromHandle = useCallback(
    async (handle: FileSystemDirectoryHandle, interactive = false) => {
      const allowed = await verifyReadPermission(handle, interactive);
      if (!allowed) return;
      const scanned = await scanWhatsAppStatusesFolder(handle);
      applyLiveStatuses(scanned);
    },
    [applyLiveStatuses]
  );

  const syncRealtimeStatuses = useCallback(
    async (handle: FileSystemDirectoryHandle | null) => {
      // 1. Native Android APK bridge (instant real-time .Statuses reader)
      const nativeStatuses = readNativeAndroidStatuses();
      if (nativeStatuses !== null) {
        applyLiveStatuses(nativeStatuses);
        return;
      }
      // 2. Previously granted File System directory handle
      if (handle) {
        await syncFromHandle(handle, false);
      }
    },
    [applyLiveStatuses, syncFromHandle]
  );

  // Hydrate saved statuses + automatic real-time WhatsApp .Statuses source
  useEffect(() => {
    let active = true;
    (async () => {
      const [stored, savedHandle] = await Promise.all([
        getAllSavedStatuses(),
        getWhatsAppFolderHandle(),
      ]);
      if (!active) return;
      setSavedItems(stored);
      if (savedHandle) {
        setWaFolderHandle(savedHandle);
      }
      await syncRealtimeStatuses(savedHandle);
    })();
    ensureAdSenseScriptLoaded();
    return () => {
      active = false;
    };
  }, [syncRealtimeStatuses]);

  // Detect app revisit on reopen -> show full-page App Open Ad with "Continue to app"
  useEffect(() => {
    try {
      const hasVisitedBefore = localStorage.getItem('status_saver_visited_v1') === '1';
      if (hasVisitedBefore) {
        setShowRevisitAd(true);
      } else {
        localStorage.setItem('status_saver_visited_v1', '1');
      }
    } catch {
      // ignore storage restrictions
    }
  }, []);

  // Real-time background listener: syncs immediately on WhatsApp return, native push event, & every 2s
  useEffect(() => {
    const refreshLiveStatuses = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        if (hiddenAtRef.current && Date.now() - hiddenAtRef.current >= 5000) {
          rotateScreenAds();
          setShowRevisitAd(true);
        }
        hiddenAtRef.current = null;
        getAllSavedStatuses().then((items) => setSavedItems(items));
        void syncRealtimeStatuses(waFolderHandle);
      }
    };

    const handleNativePush = (event: Event) => {
      const custom = event as CustomEvent<NativeWhatsAppStatusPayload[]>;
      if (Array.isArray(custom.detail)) {
        applyLiveStatuses(normalizeNativeStatuses(custom.detail));
      } else {
        void syncRealtimeStatuses(waFolderHandle);
      }
    };

    document.addEventListener('visibilitychange', refreshLiveStatuses);
    window.addEventListener('focus', refreshLiveStatuses);
    window.addEventListener('pageshow', refreshLiveStatuses);
    window.addEventListener('whatsapp-statuses-updated', handleNativePush);

    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncRealtimeStatuses(waFolderHandle);
      }
    }, 2000);

    return () => {
      document.removeEventListener('visibilitychange', refreshLiveStatuses);
      window.removeEventListener('focus', refreshLiveStatuses);
      window.removeEventListener('pageshow', refreshLiveStatuses);
      window.removeEventListener('whatsapp-statuses-updated', handleNativePush);
      window.clearInterval(poll);
    };
  }, [waFolderHandle, syncRealtimeStatuses, applyLiveStatuses, rotateScreenAds]);

  // Track responsive grid columns so inline ads appear strictly after every 2 rows
  useEffect(() => {
    const updateCols = () => {
      if (window.innerWidth >= 768) setGridCols(4);
      else if (window.innerWidth >= 640) setGridCols(3);
      else setGridCols(2);
    };
    window.addEventListener('resize', updateCols);
    return () => window.removeEventListener('resize', updateCols);
  }, []);

  // Intercept Android / Browser Back button to display Exit Ad Confirmation Box
  useEffect(() => {
    window.history.pushState({ statusSaverGuard: true }, '');
    const handlePopState = () => {
      rotateScreenAds();
      setShowExitModal(true);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Close 3-dots dropdown on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const savedIdSet = useMemo(() => new Set(savedItems.map((item) => item.id)), [savedItems]);

  const activeItems = useMemo(() => {
    const liveImages = viewedStatuses.filter((i) => i.kind === 'image');
    const liveVideos = viewedStatuses.filter((i) => i.kind === 'video');
    const liveStickers = viewedStatuses.filter((i) => i.kind === 'sticker');
    const hasLinkedFolder = waFolderHandle !== null || viewedStatuses.length > 0;

    switch (activeTab) {
      case 'images':
        return hasLinkedFolder && liveImages.length > 0 ? liveImages : [...liveImages, ...STATUS_IMAGES];
      case 'videos':
        return hasLinkedFolder && liveVideos.length > 0 ? liveVideos : [...liveVideos, ...STATUS_VIDEOS];
      case 'stickers':
        return hasLinkedFolder && liveStickers.length > 0
          ? liveStickers
          : [...liveStickers, ...STATUS_STICKERS];
    }
  }, [activeTab, viewedStatuses, waFolderHandle]);

  const itemChunks = useMemo(() => {
    const twoRowSize = gridCols * 2;
    const chunks: { items: StatusItem[]; startIndex: number }[] = [];
    for (let i = 0; i < activeItems.length; i += twoRowSize) {
      chunks.push({
        items: activeItems.slice(i, i + twoRowSize),
        startIndex: i,
      });
    }
    return chunks;
  }, [activeItems, gridCols]);

  const handleSaveToGallery = useCallback(
    async (item: StatusItem) => {
      setSavingId(item.id);
      try {
        const { blob, filename } = await saveItemToGallery(item);
        const savedCopy: StatusItem = {
          ...item,
          name: filename,
          size: blob.size || item.size,
          savedAt: Date.now(),
          savedToGallery: true,
          blob,
        };
        await putSavedStatus(savedCopy, blob);
        setSavedItems((prev) => {
          const filtered = prev.filter((x) => x.id !== savedCopy.id);
          return [savedCopy, ...filtered];
        });
        showToast(`Saved: ${filename}`);
      } catch {
        showToast('Could not save right now.');
      } finally {
        setSavingId(null);
      }
    },
    [showToast]
  );

  const handleShare = useCallback(
    async (item: StatusItem) => {
      const status = await shareItemMedia(item, 'share');
      showToast(
        status === 'shared' ? 'Share opened' : 'Saved to Gallery — ready to share!'
      );
    },
    [showToast]
  );

  const handleReshare = useCallback(
    async (item: StatusItem) => {
      const status = await shareItemMedia(item, 'reshare');
      showToast(
        status === 'shared'
          ? 'Select WhatsApp → My Status to repost!'
          : 'Saved to Gallery — open WhatsApp Status to post!'
      );
    },
    [showToast]
  );

  const handleShareApp = useCallback(async () => {
    setMenuOpen(false);
    const shareUrl = window.location.href;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Status Saver',
          text: 'Save WhatsApp Status Images, Videos & Stickers straight to Gallery!',
          url: shareUrl,
        });
        return;
      } catch {
        // user cancelled
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('App link copied to share!');
    } catch {
      showToast('Share Status Saver with your friends!');
    }
  }, [showToast]);

  const handleStayInApp = () => {
    setShowExitModal(false);
    window.history.pushState({ statusSaverGuard: true }, '');
  };

  const handleConfirmExit = () => {
    setShowExitModal(false);
    setExitedScreen(true);
  };

  const tabs: {
    key: TabKey;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { key: 'images', label: 'Images', Icon: ImageIcon },
    { key: 'videos', label: 'Videos', Icon: Film },
    { key: 'stickers', label: 'Stickers', Icon: Smile },
  ];

  if (exitedScreen) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-[#C2410C] via-[#EA580C] to-[#F97316] text-white p-6 text-center">
        <div className="rounded-[28px] bg-white/15 p-1 ring-1 ring-white/30 shadow-2xl">
          <AppLogo size="lg" variant="on-saffron" />
        </div>
        <h1 className="mt-5 text-xl sm:text-2xl font-bold">
          Status Saver
        </h1>
        <p className="mt-0.5 text-[11px] font-medium tracking-wide text-white/80">
          Powered by VidSaver.in
        </p>
        <p className="mt-2 text-sm text-white/85">
          Reopen anytime to view and save new WhatsApp statuses.
        </p>
        <button
          type="button"
          onClick={() => {
            setExitedScreen(false);
            rotateScreenAds();
            setShowRevisitAd(true);
            window.history.pushState({ statusSaverGuard: true }, '');
          }}
          className="mt-6 min-h-[44px] px-6 rounded-xl bg-white text-[#C2410C] text-sm font-bold hover:bg-[#FFF7ED] transition-colors cursor-pointer shadow-lg"
        >
          Reopen App
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FFF8F3] text-[#1C1410]">
      {/* Bhagwa Launch Splash with WhatsApp Status Logo */}
      {showSplash && <LaunchSplash onComplete={() => setShowSplash(false)} />}

      {/* Compact Bhagwa Saffron Top App Bar */}
      <header className="sticky top-0 z-30 bg-gradient-to-r from-[#D9480F] via-[#EA580C] to-[#F97316] text-white shadow-sm">
        <div className="mx-auto flex h-13 max-w-6xl items-center justify-between gap-4 px-3 sm:px-5">
          {/* Zone 1: Compact Status Saver Logo + Title + Powered by VidSaver.in */}
          <button
            type="button"
            onClick={() => setActiveTab('images')}
            className="inline-flex min-w-0 items-center gap-2.5 cursor-pointer text-left"
          >
            <AppLogo size="sm" variant="on-saffron" />
            <span className="flex min-w-0 flex-col leading-none">
              <span className="truncate text-[15px] sm:text-[17px] font-bold tracking-wide text-white leading-tight">
                Status Saver
              </span>
              <span className="text-[10px] font-normal text-white/85 leading-none mt-1 truncate">
                Powered by VidSaver.in
              </span>
            </span>
          </button>

          {/* Zone 2: Desktop Category Tabs (Images · Videos · Stickers) */}
          <nav
            aria-label="Status categories"
            className="hidden md:flex items-center gap-7 text-sm font-semibold"
          >
            {tabs.map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActiveTab(key);
                  setViewerIndex(null);
                  rotateScreenAds();
                }}
                className={`relative inline-flex items-center gap-1.5 py-3.5 transition-opacity whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === key
                    ? 'text-white opacity-100'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
                {activeTab === key && (
                  <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full bg-white" />
                )}
              </button>
            ))}
          </nav>

          {/* Zone 3: PWA Install + Right-side 3-Dots Menu */}
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton />

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="More options"
                aria-expanded={menuOpen}
                className="flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                <MoreVertical className="h-5 w-5" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-48 overflow-hidden rounded-2xl bg-white text-[#1C1410] shadow-xl border border-[#F5DFCE] py-1.5 z-40"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleShareApp}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-semibold hover:bg-[#FFF5EC] transition-colors cursor-pointer"
                  >
                    <Share2 className="h-4 w-4 text-[#EA580C]" />
                    <span>Share App</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setShowAbout(true);
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-semibold hover:bg-[#FFF5EC] transition-colors cursor-pointer"
                  >
                    <Info className="h-4 w-4 text-[#EA580C]" />
                    <span>About Us</span>
                  </button>

                  <div className="my-1 border-t border-[#F5E6DA]" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      rotateScreenAds();
                      setShowExitModal(true);
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-semibold text-[#C2410C] hover:bg-[#FFF5EC] transition-colors cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Exit App</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Icon + Label Category Bar (Images · Videos · Stickers) */}
      <div className="md:hidden sticky top-13 z-20 bg-[#EA580C] text-white shadow-xs">
        <div className="grid grid-cols-3">
          {tabs.map(({ key, label, Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActiveTab(key);
                  setViewerIndex(null);
                  rotateScreenAds();
                }}
                className={`relative flex items-center justify-center gap-1.5 min-h-[42px] px-1 text-xs font-bold transition-opacity whitespace-nowrap cursor-pointer ${
                  active ? 'text-white opacity-100' : 'text-white/75'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
                {active && (
                  <span className="absolute inset-x-4 bottom-0 h-[3px] rounded-t-full bg-white" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Tight Gallery Grid with Full-Width Ad Strip after every 2 rows */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-1.5 sm:px-3 py-2 sm:py-3 pb-16">
        <div className="space-y-1.5">
          {itemChunks.map((chunk, chunkIdx) => {
            const showInlineAd =
              chunk.items.length > gridCols || chunkIdx < itemChunks.length - 1;
            const inlineAd = getAdCreative(adSeed + chunkIdx + 1);

            return (
              <React.Fragment key={`${activeTab}_chunk_${chunkIdx}`}>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1 sm:gap-1.5">
                  {chunk.items.map((item, offset) => (
                    <StatusCard
                      key={item.id}
                      item={item}
                      isSaved={savedIdSet.has(item.id)}
                      onOpen={() => {
                        rotateScreenAds();
                        setViewerIndex(chunk.startIndex + offset);
                      }}
                    />
                  ))}
                </div>

                {/* Full-width Inline Ad Strip after every 2 lines — refreshes on screen change */}
                {showInlineAd && (
                  <div className="overflow-hidden rounded-lg border border-[#F5D4BC] bg-white">
                    <AdSenseSlot
                      slotId={ADSENSE_SLOTS.infeed}
                      refreshKey={`infeed_${activeTab}_${chunkIdx}_${adSeed}`}
                      format="horizontal"
                      minHeightClass="min-h-[52px]"
                      fallback={
                        <a
                          href={inlineAd.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-[52px] items-center justify-between gap-3 px-3 sm:px-4 py-1.5 hover:bg-[#FFF9F4] transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src="/assets/aistudio/Vidsaver_logo_c04caae7.JPG"
                              alt="VidSaver"
                              referrerPolicy="no-referrer"
                              className="h-7 w-auto shrink-0 object-contain"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C1410] truncate">
                                <span className="truncate">{inlineAd.headline}</span>
                                <span className="text-[10px] font-semibold text-[#C2410C] shrink-0">
                                  · Ad
                                </span>
                              </div>
                              <p className="text-[11px] text-[#6B5446] truncate">
                                {inlineAd.subtitle}
                              </p>
                            </div>
                          </div>

                          <span className="inline-flex items-center gap-1 min-h-[30px] px-3 rounded-lg bg-[#EA580C] text-white text-xs font-bold whitespace-nowrap shrink-0">
                            <span>{inlineAd.cta}</span>
                            <ExternalLink className="h-3 w-3" />
                          </span>
                        </a>
                      }
                    />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </main>

      {/* Fixed Bottom Banner Ad Strip — refreshes automatically on every screen change */}
      {(() => {
        const bottomAd = getAdCreative(adSeed);
        return (
          <div className="fixed bottom-0 inset-x-0 z-30 border-t border-[#F5D4BC] bg-white/95 backdrop-blur-md pb-safe shadow-[0_-2px_10px_rgba(234,88,12,0.08)]">
            <div className="mx-auto max-w-6xl">
              <AdSenseSlot
                slotId={ADSENSE_SLOTS.bottom}
                refreshKey={`bottom_${activeTab}_${adSeed}`}
                format="horizontal"
                minHeightClass="min-h-[48px]"
                fallback={
                  <a
                    href={bottomAd.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-12 items-center justify-between gap-3 px-3.5 sm:px-5 bg-white hover:bg-[#FFF9F4] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src="/assets/aistudio/Vidsaver_logo_c04caae7.JPG"
                        alt="VidSaver"
                        referrerPolicy="no-referrer"
                        className="h-8 w-auto shrink-0 object-contain"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C1410] truncate">
                          <span className="truncate">{bottomAd.headline}</span>
                          <span className="text-[10px] font-semibold text-[#C2410C] shrink-0">
                            · Ad
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6B5446] truncate">
                          {bottomAd.subtitle}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 min-h-[32px] px-3 rounded-lg bg-[#EA580C] text-white text-xs font-bold whitespace-nowrap shrink-0">
                      <span>{bottomAd.cta}</span>
                      <ExternalLink className="h-3 w-3" />
                    </span>
                  </a>
                }
              />
            </div>
          </div>
        );
      })()}

      {/* Offline Indicator */}
      {!isOnline && (
        <div className="fixed bottom-16 left-3 z-40 flex items-center gap-1.5 rounded-lg bg-[#1C1410] px-3 py-1.5 text-xs font-semibold text-white shadow-md">
          <WifiOff className="h-3.5 w-3.5 text-[#FB923C]" />
          <span>Offline</span>
        </div>
      )}

      {/* Compact Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 right-3 left-3 sm:left-auto sm:max-w-sm z-50 flex items-center gap-2 rounded-xl bg-[#1C1410] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xl border border-[#EA580C]/40"
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EA580C] text-white">
            <Check className="h-3 w-3 stroke-[3]" />
          </span>
          <span className="truncate">{toast}</span>
        </div>
      )}

      {/* Fullscreen Viewer + Full-Screen Zoom + Rotating Ads */}
      {viewerIndex !== null && (
        <StatusViewerModal
          items={activeItems}
          activeIndex={viewerIndex}
          adSeed={adSeed}
          savedIds={savedIdSet}
          savingId={savingId}
          onClose={() => {
            setViewerIndex(null);
            rotateScreenAds();
          }}
          onNavigate={(nextIdx) => setViewerIndex(nextIdx)}
          onSave={handleSaveToGallery}
          onShare={handleShare}
          onReshare={handleReshare}
        />
      )}

      {/* About Us Modal */}
      {showAbout && (
        <AboutUsModal
          onClose={() => setShowAbout(false)}
          onShareApp={handleShareApp}
        />
      )}

      {/* Exit Confirmation Ad Dialog */}
      {showExitModal && (
        <ExitAdModal
          adSeed={adSeed}
          onStay={handleStayInApp}
          onExit={handleConfirmExit}
        />
      )}

      {/* Full-Page App Open / Revisit Ad with "Continue to app" bar at top */}
      {!showSplash && showRevisitAd && !showExitModal && (
        <RevisitAdModal
          adSeed={adSeed}
          onComplete={() => {
            setShowRevisitAd(false);
            rotateScreenAds();
          }}
        />
      )}
    </div>
  );
}
