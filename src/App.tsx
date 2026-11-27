import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clapperboard,
  ExternalLink,
  FolderOpen,
  Images,
  Info,
  Loader2,
  LogOut,
  MoreVertical,
  Share2,
  ShieldCheck,
  Sticker,
  WifiOff,
} from 'lucide-react';
import { StatusItem, TabKey } from './types';
import {
  getAllSavedStatuses,
  getWhatsAppFolderHandle,
  putSavedStatus,
  saveWhatsAppFolderHandle,
} from './lib/vaultDb';
import {
  NativeWhatsAppStatusPayload,
  normalizeNativeStatuses,
  pickWhatsAppStatusesFolder,
  readNativeAndroidStatuses,
  saveItemToGallery,
  scanFolderFileList,
  scanWhatsAppStatusesFolder,
  shareItemMedia,
  supportsAutoFolderAccess,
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

const PULL_THRESHOLD = 62;
const MAX_PULL_DISTANCE = 108;
const TAB_SWIPE_THRESHOLD = 52;
const IDLE_FULL_AD_MS = 30_000;
const LAUNCH_AD_GRACE_MS = 8_000;
const TAB_ORDER: TabKey[] = ['images', 'videos', 'stickers'];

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
  const [hasPermission, setHasPermission] = useState(false);
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  // Ultra-smooth GPU-composited pull-to-refresh + horizontal tab swipe gesture state
  const [pullDistance, setPullDistance] = useState(0);
  const [tabSwipeX, setTabSwipeX] = useState(0);
  const [isActivelyPulling, setIsActivelyPulling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const gestureAxisRef = useRef<'none' | 'pull' | 'tab'>('none');
  const isPullingRef = useRef(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [showFullPageAd, setShowFullPageAd] = useState(false);
  const [exitedScreen, setExitedScreen] = useState(false);
  const [adSeed, setAdSeed] = useState<number>(0);

  const rotateScreenAds = useCallback(() => {
    setAdSeed((prev) => prev + 1);
  }, []);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastLiveSignatureRef = useRef<string>('');
  const appOpenedAtRef = useRef<number>(Date.now());
  const hiddenAtRef = useRef<number>(0);
  const lastFullAdAtRef = useRef<number>(0);
  const isPickingWebFolderRef = useRef<boolean>(false);
  const isOnline = useOnlineStatus();

  const triggerFullPageAd = useCallback(() => {
    if (backStateRef.current.showFullPageAd) return;
    const now = Date.now();
    if (now - lastFullAdAtRef.current < 1200) return;
    lastFullAdAtRef.current = now;
    setAdSeed((prev) => prev + 1);
    setShowFullPageAd(true);
  }, []);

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
      if (!allowed) return false;
      setHasPermission(true);
      setShowPermissionPrompt(false);
      const scanned = await scanWhatsAppStatusesFolder(handle);
      applyLiveStatuses(scanned);
      return true;
    },
    [applyLiveStatuses]
  );

  const syncRealtimeStatuses = useCallback(
    async (handle: FileSystemDirectoryHandle | null, interactive = false) => {
      // 1. Native Android APK bridge (instant real-time .Statuses SAF reader)
      const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
      if (bridge) {
        if (typeof bridge.refreshStatuses === 'function') {
          bridge.refreshStatuses();
        }
        const nativeAllowed =
          typeof bridge.hasFolderPermission === 'function'
            ? bridge.hasFolderPermission()
            : true;
        setHasPermission(nativeAllowed);
        const nativeStatuses = readNativeAndroidStatuses();
        if (nativeStatuses !== null) {
          applyLiveStatuses(nativeStatuses);
          if (nativeAllowed) setShowPermissionPrompt(false);
          return nativeAllowed;
        }
      }

      // 2. Previously granted File System directory handle
      if (handle) {
        return await syncFromHandle(handle, interactive);
      }

      return false;
    },
    [applyLiveStatuses, syncFromHandle]
  );

  // Hydrate saved statuses + check WhatsApp .Statuses folder permission on launch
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
      const synced = await syncRealtimeStatuses(savedHandle, false);
      if (!active) return;
      if (!synced) {
        setShowPermissionPrompt(true);
      }
    })();
    ensureAdSenseScriptLoaded();
    return () => {
      active = false;
    };
  }, [syncRealtimeStatuses]);

  // Real-time background listener: syncs immediately on WhatsApp return, native push event, & every 2s
  useEffect(() => {
    const refreshLiveStatuses = () => {
      if (document.visibilityState === 'visible') {
        getAllSavedStatuses().then((items) => setSavedItems(items));
        void syncRealtimeStatuses(waFolderHandle, false);
      }
    };

    const handleNativePush = (event: Event) => {
      const custom = event as CustomEvent<NativeWhatsAppStatusPayload[]>;
      setHasPermission(true);
      setShowPermissionPrompt(false);
      if (Array.isArray(custom.detail)) {
        applyLiveStatuses(normalizeNativeStatuses(custom.detail));
      } else {
        void syncRealtimeStatuses(waFolderHandle, false);
      }
    };

    document.addEventListener('visibilitychange', refreshLiveStatuses);
    window.addEventListener('focus', refreshLiveStatuses);
    window.addEventListener('pageshow', refreshLiveStatuses);
    window.addEventListener('whatsapp-statuses-updated', handleNativePush);

    return () => {
      document.removeEventListener('visibilitychange', refreshLiveStatuses);
      window.removeEventListener('focus', refreshLiveStatuses);
      window.removeEventListener('pageshow', refreshLiveStatuses);
      window.removeEventListener('whatsapp-statuses-updated', handleNativePush);
    };
  }, [waFolderHandle, syncRealtimeStatuses, applyLiveStatuses]);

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

  // 2-Second Away Revisit Listener — never fires immediately on cold app launch
  useEffect(() => {
    window.__onAppRevisit = (awayMs: number) => {
      if (Date.now() - appOpenedAtRef.current < LAUNCH_AD_GRACE_MS) return;
      if (awayMs >= 2000 && !showSplash) {
        triggerFullPageAd();
      }
    };

    const handleVisibilityRevisit = () => {
      if (document.visibilityState === 'hidden') {
        if (!isPickingWebFolderRef.current) {
          hiddenAtRef.current = Date.now();
        }
      } else if (document.visibilityState === 'visible') {
        if (isPickingWebFolderRef.current) {
          isPickingWebFolderRef.current = false;
          hiddenAtRef.current = 0;
          return;
        }
        if (Date.now() - appOpenedAtRef.current < LAUNCH_AD_GRACE_MS) {
          hiddenAtRef.current = 0;
          return;
        }
        if (hiddenAtRef.current > 0 && !showSplash) {
          const awayMs = Date.now() - hiddenAtRef.current;
          hiddenAtRef.current = 0;
          if (awayMs >= 2000) {
            triggerFullPageAd();
          }
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityRevisit);
    return () => {
      delete window.__onAppRevisit;
      document.removeEventListener('visibilitychange', handleVisibilityRevisit);
    };
  }, [showSplash, triggerFullPageAd]);

  // 15-Second Inactivity Full-Page Ad: if user stays idle for >15s without interacting, show full-page ad
  useEffect(() => {
    if (showSplash || showFullPageAd || showExitModal || exitedScreen) return;

    let idleTimer: number | null = null;

    const scheduleIdleAd = () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        if (document.visibilityState !== 'visible') {
          scheduleIdleAd();
          return;
        }
        // Do not interrupt while user is actively watching a playing video
        const isVideoActivelyPlaying = Array.from(document.querySelectorAll('video')).some(
          (v) => !v.paused && !v.ended && v.readyState > 2
        );
        if (isVideoActivelyPlaying) {
          scheduleIdleAd();
          return;
        }
        triggerFullPageAd();
      }, IDLE_FULL_AD_MS);
    };

    const activityEvents: (keyof WindowEventMap)[] = [
      'touchstart',
      'touchmove',
      'pointerdown',
      'mousedown',
      'keydown',
      'scroll',
      'wheel',
      'click',
    ];

    scheduleIdleAd();
    for (const evt of activityEvents) {
      window.addEventListener(evt, scheduleIdleAd, { passive: true });
    }
    document.addEventListener('visibilitychange', scheduleIdleAd);

    return () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      for (const evt of activityEvents) {
        window.removeEventListener(evt, scheduleIdleAd);
      }
      document.removeEventListener('visibilitychange', scheduleIdleAd);
    };
  }, [showSplash, showFullPageAd, showExitModal, exitedScreen, triggerFullPageAd]);

  // Keep fresh state snapshot for Android hardware/gesture Back & browser Back
  const backStateRef = useRef({
    showFullPageAd,
    viewerIndex,
    menuOpen,
    showAbout,
    showPermissionPrompt,
    showExitModal,
    activeTab,
  });
  backStateRef.current = {
    showFullPageAd,
    viewerIndex,
    menuOpen,
    showAbout,
    showPermissionPrompt,
    showExitModal,
    activeTab,
  };

  // Bulletproof Back handler: closes viewer/modals step-by-step and NEVER directly exits app
  useEffect(() => {
    const handleAppBack = (): boolean => {
      const s = backStateRef.current;
      // While 5s full-page ad is active, keep user on the ad until they click "Continue to App"
      if (s.showFullPageAd) {
        return true;
      }
      if (s.viewerIndex !== null) {
        setViewerIndex(null);
        rotateScreenAds();
        return true;
      }
      if (s.menuOpen) {
        setMenuOpen(false);
        return true;
      }
      if (s.showAbout) {
        setShowAbout(false);
        return true;
      }
      if (s.showPermissionPrompt) {
        setShowPermissionPrompt(false);
        return true;
      }
      if (s.showExitModal) {
        setShowExitModal(false);
        return true;
      }
      if (s.activeTab !== 'images') {
        setActiveTab('images');
        return true;
      }
      rotateScreenAds();
      setShowExitModal(true);
      return true;
    };

    window.__handleAppBack = handleAppBack;
    window.history.pushState({ statusSaverGuard: true }, '');

    const handlePopState = () => {
      handleAppBack();
      window.history.pushState({ statusSaverGuard: true }, '');
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      delete window.__handleAppBack;
      window.removeEventListener('popstate', handlePopState);
    };
  }, [rotateScreenAds]);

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

  const handleRequestFolderPermission = useCallback(async () => {
    setMenuOpen(false);

    // 1. Native Android APK SAF permission (direct Android/media/com.whatsapp/WhatsApp/Media/.Statuses)
    const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
    if (bridge && typeof bridge.requestFolderPermission === 'function') {
      setShowPermissionPrompt(false);
      bridge.requestFolderPermission();
      return;
    }

    // 2. If a directory handle was already stored, re-request read permission in 1 tap
    if (waFolderHandle) {
      const synced = await syncFromHandle(waFolderHandle, true);
      if (synced) {
        showToast('WhatsApp statuses updated!');
        return;
      }
    }

    // 3. File System Directory Picker where supported
    if (supportsAutoFolderAccess()) {
      isPickingWebFolderRef.current = true;
      const picked = await pickWhatsAppStatusesFolder();
      isPickingWebFolderRef.current = false;
      if (picked) {
        setWaFolderHandle(picked);
        setHasPermission(true);
        setShowPermissionPrompt(false);
        await saveWhatsAppFolderHandle(picked);
        const scanned = await scanWhatsAppStatusesFolder(picked);
        applyLiveStatuses(scanned);
        showToast(
          scanned.length > 0
            ? `${scanned.length} WhatsApp statuses loaded!`
            : 'Folder connected — pull down to refresh after viewing statuses.'
        );
        return;
      }
    }

    // 4. Mobile browser fallback multi-file picker
    setShowPermissionPrompt(false);
    isPickingWebFolderRef.current = true;
    fileInputRef.current?.click();
  }, [waFolderHandle, syncFromHandle, applyLiveStatuses, showToast]);

  const handlePullRefresh = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const synced = await syncRealtimeStatuses(waFolderHandle, true);
      if (synced) {
        showToast('WhatsApp statuses refreshed!');
      } else {
        await handleRequestFolderPermission();
      }
    } finally {
      window.setTimeout(() => {
        setIsRefreshing(false);
        setPullDistance(0);
      }, 520);
    }
  }, [isRefreshing, syncRealtimeStatuses, waFolderHandle, showToast, handleRequestFolderPermission]);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (viewerIndex !== null || showAbout || showExitModal || showPermissionPrompt || showFullPageAd) {
        return;
      }
      if (e.touches.length === 1) {
        touchStartYRef.current = e.touches[0].clientY;
        touchStartXRef.current = e.touches[0].clientX;
        gestureAxisRef.current = 'none';
        isPullingRef.current = true;
      }
    },
    [viewerIndex, showAbout, showExitModal, showPermissionPrompt, showFullPageAd]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!isPullingRef.current || touchStartYRef.current === null || touchStartXRef.current === null) {
        return;
      }
      const t = e.touches[0];
      const deltaY = t.clientY - touchStartYRef.current;
      const deltaX = t.clientX - touchStartXRef.current;
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);

      // Lock axis cleanly on first deliberate drag movement
      if (gestureAxisRef.current === 'none' && (absX > 10 || absY > 10)) {
        if (absX > absY * 1.25) {
          gestureAxisRef.current = 'tab';
        } else if (deltaY > 0 && window.scrollY <= 1 && !isRefreshing) {
          gestureAxisRef.current = 'pull';
        } else {
          // Normal vertical page scroll — release gesture tracking immediately
          isPullingRef.current = false;
          return;
        }
      }

      if (gestureAxisRef.current === 'tab') {
        const currentIdx = TAB_ORDER.indexOf(activeTab);
        const pushingEdge =
          (deltaX > 0 && currentIdx === 0) ||
          (deltaX < 0 && currentIdx === TAB_ORDER.length - 1);
        const factor = pushingEdge ? 0.16 : 0.42;
        const clamped = Math.max(-96, Math.min(96, Math.round(deltaX * factor)));
        if (!isActivelyPulling) setIsActivelyPulling(true);
        setTabSwipeX(clamped);
        return;
      }

      if (gestureAxisRef.current === 'pull' && !isRefreshing) {
        if (deltaY > 6 && window.scrollY <= 1) {
          // Elastic rubber-band curve for silky-smooth pull-down motion
          const elastic = Math.round(MAX_PULL_DISTANCE * (1 - Math.exp(-deltaY / 135)));
          if (!isActivelyPulling) setIsActivelyPulling(true);
          setPullDistance(elastic);
        } else if (deltaY <= 0) {
          setPullDistance(0);
          setIsActivelyPulling(false);
        }
      }
    },
    [activeTab, isRefreshing, isActivelyPulling]
  );

  const handleTouchEnd = useCallback(() => {
    if (!isPullingRef.current) return;
    const axis = gestureAxisRef.current;
    isPullingRef.current = false;
    gestureAxisRef.current = 'none';
    touchStartYRef.current = null;
    touchStartXRef.current = null;
    setIsActivelyPulling(false);

    if (axis === 'tab') {
      const currentIdx = TAB_ORDER.indexOf(activeTab);
      // Swipe left -> next tab (Images -> Videos -> Stickers); swipe right -> prev tab
      if (tabSwipeX <= -TAB_SWIPE_THRESHOLD * 0.65 && currentIdx < TAB_ORDER.length - 1) {
        setActiveTab(TAB_ORDER[currentIdx + 1]);
        setViewerIndex(null);
        rotateScreenAds();
        window.scrollTo({ top: 0 });
      } else if (tabSwipeX >= TAB_SWIPE_THRESHOLD * 0.65 && currentIdx > 0) {
        setActiveTab(TAB_ORDER[currentIdx - 1]);
        setViewerIndex(null);
        rotateScreenAds();
        window.scrollTo({ top: 0 });
      }
      setTabSwipeX(0);
      return;
    }

    if (axis === 'pull') {
      if (pullDistance >= PULL_THRESHOLD) {
        setPullDistance(PULL_THRESHOLD);
        void handlePullRefresh();
      } else {
        setPullDistance(0);
      }
    }
  }, [activeTab, tabSwipeX, pullDistance, handlePullRefresh, rotateScreenAds]);

  const handleFilesSelected = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;
      const scanned = scanFolderFileList(files);
      if (scanned.length === 0) {
        showToast('No status images, videos, or stickers found.');
      } else {
        setHasPermission(true);
        setViewedStatuses((prev) => {
          const map = new Map<string, StatusItem>();
          for (const item of scanned) map.set(item.id, item);
          for (const item of prev) {
            if (!map.has(item.id)) map.set(item.id, item);
          }
          const merged = Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
          lastLiveSignatureRef.current = merged.map((i) => `${i.id}:${i.createdAt}`).join('|');
          return merged;
        });
        showToast(`${scanned.length} WhatsApp statuses loaded!`);
      }
      e.target.value = '';
    },
    [showToast]
  );

  const savedIdSet = useMemo(() => new Set(savedItems.map((item) => item.id)), [savedItems]);

  // Only show real WhatsApp statuses (no default/fake demo images, videos, or stickers)
  const activeItems = useMemo(() => {
    switch (activeTab) {
      case 'images':
        return viewedStatuses.filter((i) => i.kind === 'image');
      case 'videos':
        return viewedStatuses.filter((i) => i.kind === 'video');
      case 'stickers':
        return viewedStatuses.filter((i) => i.kind === 'sticker');
    }
  }, [activeTab, viewedStatuses]);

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
      try {
        const status = await shareItemMedia(item, 'share');
        showToast(
          status === 'shared' ? 'Share opened' : 'Saved to Gallery — ready to share!'
        );
        triggerFullPageAd();
      } catch {
        showToast('Could not open share right now.');
      }
    },
    [showToast, triggerFullPageAd]
  );

  const handleReshare = useCallback(
    async (item: StatusItem) => {
      try {
        const status = await shareItemMedia(item, 'reshare');
        showToast(
          status === 'shared'
            ? 'Select WhatsApp → My Status to repost!'
            : 'Saved to Gallery — open WhatsApp Status to post!'
        );
        triggerFullPageAd();
      } catch {
        showToast('Could not open WhatsApp repost right now.');
      }
    },
    [showToast, triggerFullPageAd]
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
  };

  const handleConfirmExit = () => {
    setShowExitModal(false);
    if (window.AndroidStatusBridge?.exitApp) {
      window.AndroidStatusBridge.exitApp();
      return;
    }
    setExitedScreen(true);
  };

  const tabs: {
    key: TabKey;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { key: 'images', label: 'Images', Icon: Images },
    { key: 'videos', label: 'Videos', Icon: Clapperboard },
    { key: 'stickers', label: 'Stickers', Icon: Sticker },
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
    <div
      className="min-h-screen flex flex-col bg-[#FFF8F3] text-[#1C1410]"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Hidden multi-file picker for loading WhatsApp status media on mobile */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,.webp"
        onChange={handleFilesSelected}
        className="hidden"
      />

      {/* Bhagwa Launch Splash with WhatsApp Status Logo */}
      {showSplash && <LaunchSplash onComplete={() => setShowSplash(false)} />}

      {/* Unified Solid Bhagwa #EA580C Branding Bar + Tabs — 100% Seamless with Top Phone Strip */}
      <div className="sticky top-0 z-30 bg-[#EA580C] shadow-sm">
        <header className="bg-[#EA580C] text-white pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between gap-4 px-3.5 sm:px-5">
            {/* Zone 1: Prominent Status Saver Logo + Bigger Title + Powered by VidSaver.in */}
            <button
              type="button"
              onClick={() => setActiveTab('images')}
              className="inline-flex min-w-0 items-center gap-3 cursor-pointer text-left"
            >
              <AppLogo size="sm" variant="on-saffron" />
              <span className="flex min-w-0 flex-col leading-none">
                <span className="truncate text-[20px] sm:text-[22px] font-extrabold tracking-wide text-white leading-tight">
                  Status Saver
                </span>
                <span className="text-[11px] sm:text-[12px] font-medium text-white/90 leading-none mt-1 truncate">
                  Powered by VidSaver.in
                </span>
              </span>
            </button>

            {/* Zone 2: Desktop Category Tabs (Images · Videos · Stickers) */}
            <nav
              aria-label="Status categories"
              className="hidden md:flex items-center gap-6 text-[15px] font-bold tracking-wide"
            >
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
                    className={`relative inline-flex items-center gap-2 py-4 px-2.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-white opacity-100'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    <Icon className={`h-5 w-5 shrink-0 ${active ? 'stroke-[2.4]' : 'stroke-[2]'}`} />
                    <span>{label}</span>
                    {active && (
                      <span className="absolute inset-x-1 bottom-0 h-[3.5px] rounded-t-full bg-white shadow-[0_-1px_8px_rgba(255,255,255,0.75)]" />
                    )}
                  </button>
                );
              })}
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
                    className="absolute right-0 mt-1.5 w-52 overflow-hidden rounded-2xl bg-white text-[#1C1410] shadow-xl border border-[#F5DFCE] py-1.5 z-40"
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

        {/* Mobile Styled Category Bar (Images · Videos · Stickers) — Unified Solid #EA580C */}
        <div className="md:hidden bg-[#EA580C] text-white">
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
                  className={`relative flex items-center justify-center min-h-[54px] px-1.5 transition-all whitespace-nowrap cursor-pointer ${
                    active ? 'text-white' : 'text-white/80'
                  }`}
                >
                  <span
                    className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 transition-all duration-200 ${
                      active ? 'bg-white/18 shadow-2xs scale-[1.03]' : ''
                    }`}
                  >
                    <Icon
                      className={`h-5 w-5 shrink-0 ${
                        active ? 'stroke-[2.4] drop-shadow-xs' : 'stroke-[2]'
                      }`}
                    />
                    <span className="text-[15px] font-bold tracking-wide leading-none">
                      {label}
                    </span>
                  </span>
                  {active && (
                    <span className="absolute inset-x-4 bottom-0 h-[3.5px] rounded-t-full bg-white shadow-[0_-1px_8px_rgba(255,255,255,0.8)]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Silky GPU-Accelerated Pull-to-Refresh Indicator + Content Track */}
      <div className="relative flex-1 flex flex-col overflow-x-clip">
        {/* Smooth Floating Refresh Pill */}
        <div
          aria-hidden={!isRefreshing && pullDistance === 0}
          className="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center pt-2.5 will-change-transform"
          style={{
            opacity: isRefreshing ? 1 : Math.min(1, pullDistance / (PULL_THRESHOLD * 0.85)),
            transform: `translate3d(0, ${
              isRefreshing ? 4 : Math.max(-28, pullDistance * 0.45 - 24)
            }px, 0) scale(${isRefreshing ? 1 : Math.min(1, 0.8 + (pullDistance / MAX_PULL_DISTANCE) * 0.22)})`,
            transition: isActivelyPulling
              ? 'none'
              : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out',
          }}
        >
          <div className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#EA580C] shadow-lg border border-[#F5D4BC]">
            <Loader2
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`}
              style={
                !isRefreshing
                  ? { transform: `rotate(${Math.round(pullDistance * 4)}deg)` }
                  : undefined
              }
            />
            <span>
              {isRefreshing
                ? 'Loading WhatsApp statuses...'
                : pullDistance >= PULL_THRESHOLD
                  ? 'Release to refresh'
                  : 'Pull down to refresh'}
            </span>
          </div>
        </div>

        {/* Main Gallery Grid — glides smoothly on pull-to-refresh AND horizontal tab swipe */}
        <main
          className="mx-auto w-full max-w-6xl flex-1 px-1.5 sm:px-3 py-2 sm:py-3 pb-16 will-change-transform"
          style={{
            transform: `translate3d(${tabSwipeX}px, ${isRefreshing ? 56 : pullDistance}px, 0)`,
            transition: isActivelyPulling
              ? 'none'
              : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
        {activeItems.length === 0 ? (
          <div className="mx-auto mt-8 sm:mt-14 max-w-md rounded-3xl border border-[#F5D4BC] bg-white p-6 text-center shadow-xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF3E8] text-[#EA580C]">
              <FolderOpen className="h-7 w-7" />
            </div>

            <h2 className="mt-4 text-lg font-bold text-[#1C1410]">
              {hasPermission
                ? 'Pull Down to Load New Statuses'
                : 'Allow WhatsApp Folder Access'}
            </h2>

            <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[#6B5446]">
              {hasPermission
                ? 'View any status in WhatsApp, then swipe down from top of screen to see it here instantly.'
                : 'Grant one-time folder permission so your viewed WhatsApp photos, videos, and stickers load automatically.'}
            </p>

            <button
              type="button"
              onClick={handleRequestFolderPermission}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 min-h-[46px] rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] px-5 text-sm font-bold text-white shadow-sm hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Allow Folder Permission</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {itemChunks.map((chunk, chunkIdx) => {
              // Show Google AdSense inline ad strip cleanly inside Images & Videos feeds
              const showInlineAd =
                chunk.items.length >= 2 || chunkIdx < itemChunks.length - 1;
              const inlineAd = getAdCreative(adSeed + chunkIdx + 1);

              return (
                <React.Fragment key={`${activeTab}_chunk_${chunkIdx}`}>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 sm:gap-2">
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

                  {/* Full-width Google AdSense Inline Ad Strip across Images & Videos */}
                  {showInlineAd && (
                    <div className="overflow-hidden rounded-xl border border-[#F5D4BC] bg-white shadow-2xs">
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
        )}
        </main>
      </div>

      {/* Fixed Bottom Banner Ad Strip — refreshes automatically on every screen change */}
      {(() => {
        const bottomAd = getAdCreative(adSeed);
        return (
          <div className="fixed bottom-0 inset-x-0 z-30 border-t border-[#F5D4BC] bg-white pb-safe shadow-[0_-2px_10px_rgba(234,88,12,0.08)]">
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

      {/* Compact Toast — z-[90] so Save/Share confirmations ALWAYS show above Fullscreen Viewer */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 right-3 left-3 sm:left-auto sm:max-w-sm z-[90] flex items-center gap-2 rounded-xl bg-[#1C1410] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xl border border-[#EA580C]/40"
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EA580C] text-white">
            <Check className="h-3 w-3 stroke-[3]" />
          </span>
          <span className="truncate">{toast}</span>
        </div>
      )}

      {/* One-Time WhatsApp Folder Permission Prompt on First Launch */}
      {!showSplash && showPermissionPrompt && !hasPermission && viewedStatuses.length === 0 && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wa-folder-permission-title"
        >
          <div className="w-full max-w-sm overflow-hidden rounded-3xl bg-white text-[#1C1410] shadow-2xl border border-[#F5DFCE]">
            <div className="bg-gradient-to-r from-[#D9480F] via-[#EA580C] to-[#F97316] px-5 py-5 text-white text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20">
                <ShieldCheck className="h-6 w-6 text-white" />
              </div>
              <h2 id="wa-folder-permission-title" className="mt-3 text-lg font-bold">
                Allow WhatsApp Folder Access
              </h2>
              <p className="mt-1 text-xs text-white/90">
                Required once to automatically show viewed WhatsApp statuses
              </p>
            </div>

            <div className="p-5">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowPermissionPrompt(false)}
                  className="flex-1 min-h-[44px] rounded-xl border border-[#E7CFC0] bg-[#FFF8F3] text-[#5C4A3F] text-sm font-bold hover:bg-[#FFEDD5] transition-colors cursor-pointer"
                >
                  Later
                </button>
                <button
                  type="button"
                  onClick={handleRequestFolderPermission}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#EA580C] text-white text-sm font-bold hover:bg-[#C2410C] transition-colors cursor-pointer"
                >
                  Allow
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Viewer + Smooth 3-Slide Swipe + 5-Scroll Ad */}
      {viewerIndex !== null && (
        <StatusViewerModal
          items={activeItems}
          activeIndex={viewerIndex}
          adSeed={adSeed}
          savedIds={savedIdSet}
          savingId={savingId}
          isFullPageAdOpen={showFullPageAd}
          onClose={() => {
            setViewerIndex(null);
            rotateScreenAds();
          }}
          onNavigate={(nextIdx) => setViewerIndex(nextIdx)}
          onTriggerFullPageAd={triggerFullPageAd}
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

      {/* Full-Page 5s Circular Countdown Ad (5 scrolls · 2s revisit · status share/reshare) */}
      {showFullPageAd && (
        <RevisitAdModal
          adSeed={adSeed}
          durationSeconds={5}
          onComplete={() => {
            setShowFullPageAd(false);
            rotateScreenAds();
          }}
        />
      )}
    </div>
  );
}
