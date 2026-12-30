import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Clapperboard,
  Copy,
  ExternalLink,
  FolderOpen,
  Images,
  Info,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Send,
  Share2,
  ShieldCheck,
  Sticker,
  X,
} from 'lucide-react';
import { StatusItem, TabKey } from './types';
import {
  getAllSavedStatusIds,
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
import { VidSaverLogo } from './components/VidSaverLogo';
import { LaunchSplash } from './components/LaunchSplash';
import { StatusCard } from './components/StatusCard';
import { StatusViewerModal } from './components/StatusViewerModal';
import { AboutUsModal } from './components/AboutUsModal';
import { ContactUsModal } from './components/ContactUsModal';
import { NotificationsModal } from './components/NotificationsModal';
import { LanguagePicker } from './components/LanguagePicker';
import { ExitAdModal } from './components/ExitAdModal';
import { RevisitAdModal } from './components/RevisitAdModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AdSenseSlot } from './components/AdSenseSlot';
import { ADSENSE_SLOTS, ensureAdSenseScriptLoaded } from './lib/adsense';
import { getAdCreative } from './data/adCreatives';
import { getTodayFestival } from './data/festivals';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useLanguage } from './i18n/LanguageContext';
import { getContactCopy } from './i18n/contactTopics';
import {
  playActionConfirmSound,
  playMenuCloseSound,
  playMenuOpenSound,
} from './lib/uiSounds';

const PULL_THRESHOLD = 62;
const MAX_PULL_DISTANCE = 108;
const TAB_SWIPE_THRESHOLD = 52;
const REVISIT_AWAY_MS = 2_500;
const LAUNCH_AD_GRACE_MS = 3_500;
const FULL_AD_COOLDOWN_MS = 25_000;
const MIN_AD_GAP_MS = 4_000;
const STATUS_VIEWS_PER_FULL_AD = 4;
const MAX_LIVE_INFEED_ADSENSE = 5;
const TAB_ORDER: TabKey[] = ['images', 'videos', 'stickers'];

function getLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function App() {
  const { langCode, t, format } = useLanguage();
  const contactCopy = getContactCopy(langCode);
  const tRef = useRef(t);
  tRef.current = t;
  const [showSplash, setShowSplash] = useState(true);
  const [galleryMounted, setGalleryMounted] = useState(false);

  // Defer mounting heavy StatusCard thumbnails until 4-layer splash logo settles (~1.65s)
  // so 100% of CPU/GPU goes to buttery-smooth startup animation, while gallery is pre-warmed before 3s exit!
  useEffect(() => {
    if (!showSplash) {
      setGalleryMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setGalleryMounted(true), 1650);
    return () => window.clearTimeout(timer);
  }, [showSplash]);
  const [activeTab, setActiveTab] = useState<TabKey>(() => {
    if (typeof window === 'undefined') return 'images';
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param === 'images' || param === 'videos' || param === 'stickers') return param;
    return 'images';
  });
  const [tabSlideDir, setTabSlideDir] = useState<'none' | 'left' | 'right'>('none');
  const [gridCols, setGridCols] = useState<number>(() => {
    if (typeof window === 'undefined') return 2;
    if (window.innerWidth >= 768) return 4;
    if (window.innerWidth >= 640) return 3;
    return 2;
  });
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [viewedStatuses, setViewedStatuses] = useState<StatusItem[]>(() => {
    if (typeof window === 'undefined') return [];
    return readNativeAndroidStatuses() ?? [];
  });
  const [waFolderHandle, setWaFolderHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [hasPermission, setHasPermission] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const bridge = window.AndroidStatusBridge;
    return Boolean(
      bridge && typeof bridge.hasFolderPermission === 'function' && bridge.hasFolderPermission()
    );
  });
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  // Ultra-smooth zero-re-render GPU pull-to-refresh + 3-pane ViewPager horizontal swipe
  const [isRefreshing, setIsRefreshing] = useState(false);
  const viewportWidthRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerWidth : 390
  );
  const tabSwipeXRef = useRef<number>(0);
  const pullDistanceRef = useRef<number>(0);
  const pagerTrackRef = useRef<HTMLDivElement | null>(null);
  const tabIndicatorRef = useRef<HTMLDivElement | null>(null);
  const pullWrapRef = useRef<HTMLDivElement | null>(null);
  const pullPillRef = useRef<HTMLDivElement | null>(null);
  const pullSpinnerRef = useRef<SVGSVGElement | null>(null);
  const pullLabelRef = useRef<HTMLSpanElement | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartTimeRef = useRef<number>(0);
  const gestureAxisRef = useRef<'none' | 'pull' | 'tab'>('none');
  const isPullingRef = useRef(false);
  const dragRafRef = useRef<number | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [showLanguagePicker, setShowLanguagePicker] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showContactUs, setShowContactUs] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showShareAppModal, setShowShareAppModal] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [showFullPageAd, setShowFullPageAd] = useState(false);
  const [isNativeAdOpen, setIsNativeAdOpen] = useState(false);
  const [exitedScreen, setExitedScreen] = useState(false);
  const [adSeed, setAdSeed] = useState<number>(0);
  const todayFestival = useMemo(() => getTodayFestival(), []);
  const [festivalDismissed, setFestivalDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return sessionStorage.getItem('festival_banner_dismissed') === getLocalDateKey();
    } catch {
      return false;
    }
  });
  const [nativeBannerVisible, setNativeBannerVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const bridge = window.AndroidStatusBridge;
    return Boolean(
      window.__nativeAdMobBannerLoaded ||
        (bridge && typeof bridge.hasNativeBannerAd === 'function' && bridge.hasNativeBannerAd())
    );
  });

  useEffect(() => {
    const syncNativeBanner = () => {
      const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
      const loaded = Boolean(
        window.__nativeAdMobBannerLoaded ||
          (bridge && typeof bridge.hasNativeBannerAd === 'function' && bridge.hasNativeBannerAd())
      );
      setNativeBannerVisible(loaded);
    };

    const handleNativeBannerEvent = (event: Event) => {
      const custom = event as CustomEvent<{ loaded?: boolean }>;
      setNativeBannerVisible(Boolean(custom.detail?.loaded));
    };

    syncNativeBanner();
    window.addEventListener('native-admob-banner', handleNativeBannerEvent);
    return () => {
      window.removeEventListener('native-admob-banner', handleNativeBannerEvent);
    };
  }, []);

  const rotateScreenAds = useCallback(() => {
    setAdSeed((prev) => prev + 1);
  }, []);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const stickyHeaderRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const isNativeApk = Boolean(
    typeof window !== 'undefined' && window.AndroidStatusBridge?.requestFolderPermission
  );
  const lastLiveSignatureRef = useRef<string>(
    viewedStatuses.map((i) => `${i.id}:${i.createdAt}:${i.size}`).join('|')
  );
  const appOpenedAtRef = useRef<number>(Date.now());
  const hiddenAtRef = useRef<number>(0);
  const lastFullAdAtRef = useRef<number>(0);
  const lastAdClosedAtRef = useRef<number>(0);
  const lastActivityAtRef = useRef<number>(Date.now());
  const statusViewsRef = useRef<number>(0);
  const isPickingWebFolderRef = useRef<boolean>(false);
  const isShowingNativeAdRef = useRef<boolean>(false);
  const pendingWebPostShareAdRef = useRef<boolean>(false);
  const isOnline = useOnlineStatus();

  // Hide native bottom banner cleanly while splash or any modal dialog is active
  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
    bridge?.setBottomBannerSuppressed?.(
      showSplash ||
        showPermissionPrompt ||
        showFullPageAd ||
        showExitModal ||
        showAbout ||
        showContactUs ||
        showNotifications ||
        showLanguagePicker ||
        showShareAppModal ||
        exitedScreen
    );
  }, [
    showSplash,
    showPermissionPrompt,
    showFullPageAd,
    showExitModal,
    showAbout,
    showContactUs,
    showNotifications,
    showLanguagePicker,
    showShareAppModal,
    exitedScreen,
  ]);

  const triggerFullPageAd = useCallback(
    (options?: { bypassLaunchGrace?: boolean; bypassCooldown?: boolean }): boolean => {
      const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
      if (
        isShowingNativeAdRef.current &&
        bridge &&
        typeof bridge.isInterstitialShowing === 'function' &&
        !bridge.isInterstitialShowing()
      ) {
        isShowingNativeAdRef.current = false;
      }
      if (backStateRef.current.showFullPageAd || isShowingNativeAdRef.current) return false;
      const now = Date.now();
      // Never double-fire back-to-back within 3.5s of closing the previous ad
      if (lastAdClosedAtRef.current > 0 && now - lastAdClosedAtRef.current < MIN_AD_GAP_MS) {
        return false;
      }
      if (!options?.bypassLaunchGrace && now - appOpenedAtRef.current < LAUNCH_AD_GRACE_MS) {
        return false;
      }
      if (
        !options?.bypassCooldown &&
        lastFullAdAtRef.current > 0 &&
        now - lastFullAdAtRef.current < FULL_AD_COOLDOWN_MS
      ) {
        return false;
      }
      hiddenAtRef.current = 0;
      lastFullAdAtRef.current = now;
      lastActivityAtRef.current = now;
      setAdSeed((prev) => prev + 1);

      // Immediately silence & pause any playing status video/audio BEFORE the ad appears (zero background sound!)
      if (typeof document !== 'undefined') {
        document.querySelectorAll<HTMLMediaElement>('video, audio').forEach((media) => {
          try {
            media.pause();
          } catch {
            // ignore
          }
        });
      }

      // Show real native Google AdMob Interstitial Ad in Android APK when preloaded & ready
      if (bridge && typeof bridge.showInterstitialAd === 'function') {
        if (bridge.showInterstitialAd()) {
          isShowingNativeAdRef.current = true;
          setIsNativeAdOpen(true);
          hiddenAtRef.current = 0;
          return true;
        }
      }

      backStateRef.current.showFullPageAd = true;
      setShowFullPageAd(true);
      return true;
    },
    []
  );

  // Trigger full-page ad reliably after every 4 photos viewed/swiped (never skipped by cooldown on fast swipes!)
  const recordStatusView = useCallback((): boolean => {
    statusViewsRef.current += 1;
    if (statusViewsRef.current >= STATUS_VIEWS_PER_FULL_AD) {
      if (triggerFullPageAd({ bypassLaunchGrace: true, bypassCooldown: true })) {
        statusViewsRef.current = 0;
        return true;
      }
      return false;
    }
    return false;
  }, [triggerFullPageAd]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const applyLiveStatuses = useCallback((nextItems: StatusItem[]) => {
    const signature = nextItems.map((i) => `${i.id}:${i.createdAt}:${i.size}`).join('|');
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
      const [storedIds, savedHandle] = await Promise.all([
        getAllSavedStatusIds(),
        getWhatsAppFolderHandle(),
      ]);
      if (!active) return;
      setSavedIds(storedIds);
      if (savedHandle) {
        setWaFolderHandle(savedHandle);
      }
      const synced = await syncRealtimeStatuses(savedHandle, false);
      if (!active) return;
      const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
      const nativeAlreadyAllowed = Boolean(
        bridge && typeof bridge.hasFolderPermission === 'function' && bridge.hasFolderPermission()
      );
      const nativeAutoPicking = Boolean(
        bridge && typeof bridge.isFolderPickerOpen === 'function'
      );
      if (!synced && !nativeAlreadyAllowed) {
        // On Android APK v1.3.3+, MainActivity launches "Use this folder" directly upfront;
        // avoid flashing a duplicate modal behind the native system picker.
        if (!nativeAutoPicking) {
          setShowPermissionPrompt(true);
        }
      } else {
        setShowPermissionPrompt(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [syncRealtimeStatuses]);

  // Load Google AdSense script right after the 3s launch splash settles (0ms splash impact, full hybrid ad fill!)
  useEffect(() => {
    if (showSplash) return;
    ensureAdSenseScriptLoaded();
  }, [showSplash]);

  // Real-time background listener: syncs on WhatsApp return & native push event (zero redundant scans!)
  useEffect(() => {
    const refreshLiveStatuses = () => {
      if (document.visibilityState !== 'visible') return;
      // Inside Android APK, MainActivity.onResume already pushes fresh statuses cleanly once
      if (typeof window !== 'undefined' && window.AndroidStatusBridge) return;
      void syncRealtimeStatuses(waFolderHandle, false);
    };

    const handleNativePush = (event: Event) => {
      const custom = event as CustomEvent<NativeWhatsAppStatusPayload[] | undefined>;
      isPickingWebFolderRef.current = false;
      hiddenAtRef.current = 0;
      setHasPermission(true);
      setShowPermissionPrompt(false);
      if (Array.isArray(custom.detail)) {
        applyLiveStatuses(normalizeNativeStatuses(custom.detail));
      } else {
        const latestNative = readNativeAndroidStatuses();
        if (latestNative !== null) {
          applyLiveStatuses(latestNative);
        } else {
          void syncRealtimeStatuses(waFolderHandle, false);
        }
      }
    };

    const handleNativePermissionResult = (event: Event) => {
      const custom = event as CustomEvent<{ granted?: boolean; reason?: string }>;
      isPickingWebFolderRef.current = false;
      hiddenAtRef.current = 0;
      if (custom.detail?.granted) {
        setHasPermission(true);
        setShowPermissionPrompt(false);
        showToast(tRef.current.toastFolderConnected);
        return;
      }
      const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
      const stillHasPermission = Boolean(
        bridge && typeof bridge.hasFolderPermission === 'function' && bridge.hasFolderPermission()
      );
      if (custom.detail?.reason === 'wrong_folder') {
        showToast(tRef.current.toastTapUseFolder);
      }
      if (!stillHasPermission) {
        setHasPermission(false);
        setShowPermissionPrompt(true);
      }
    };

    document.addEventListener('visibilitychange', refreshLiveStatuses);
    window.addEventListener('whatsapp-statuses-updated', handleNativePush);
    window.addEventListener('whatsapp-folder-permission-result', handleNativePermissionResult);

    return () => {
      document.removeEventListener('visibilitychange', refreshLiveStatuses);
      window.removeEventListener('whatsapp-statuses-updated', handleNativePush);
      window.removeEventListener('whatsapp-folder-permission-result', handleNativePermissionResult);
    };
  }, [waFolderHandle, syncRealtimeStatuses, applyLiveStatuses, showToast]);

  // Track responsive grid columns + viewport width ref for inline ads and swipe threshold
  useEffect(() => {
    const updateCols = () => {
      viewportWidthRef.current = window.innerWidth;
      if (window.innerWidth >= 768) setGridCols(4);
      else if (window.innerWidth >= 640) setGridCols(3);
      else setGridCols(2);
    };
    window.addEventListener('resize', updateCols);
    return () => window.removeEventListener('resize', updateCols);
  }, []);

  // Revisit Ad (2s+ away), Post-Share/Repost Ad (immediate), & 30s Idle Inactivity Ad
  useEffect(() => {
    window.__onNativeInterstitialClosed = () => {
      const now = Date.now();
      isShowingNativeAdRef.current = false;
      setIsNativeAdOpen(false);
      hiddenAtRef.current = 0;
      lastFullAdAtRef.current = now;
      lastAdClosedAtRef.current = now;
      lastActivityAtRef.current = now;
      window.dispatchEvent(new Event('native-ad-closed'));
    };

    // If native AdMob interstitial fails to display, seamlessly open web full-page ad so NO ad is ever lost
    window.__onNativeInterstitialFailed = () => {
      isShowingNativeAdRef.current = false;
      setIsNativeAdOpen(false);
      hiddenAtRef.current = 0;
      lastActivityAtRef.current = Date.now();
      backStateRef.current.showFullPageAd = true;
      setShowFullPageAd(true);
    };

    // Post-share / post-repost ad: fires after user puts/shares status in WhatsApp & returns (Play-safe 60s cooldown)
    window.__onPostShareReturn = () => {
      const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
      if (
        isShowingNativeAdRef.current &&
        bridge &&
        typeof bridge.isInterstitialShowing === 'function' &&
        !bridge.isInterstitialShowing()
      ) {
        isShowingNativeAdRef.current = false;
        setIsNativeAdOpen(false);
      }
      if (isShowingNativeAdRef.current) return;
      hiddenAtRef.current = 0;
      lastActivityAtRef.current = Date.now();
      triggerFullPageAd({ bypassLaunchGrace: true });
    };

    let nativeVisibilityRevisitTimer: number | null = null;

    // Instant Revisit Ad: fires right when user goes outside the app (>= 2.5s) and returns (still protected by MIN_AD_GAP_MS!)
    window.__onAppRevisit = (awayMs: number) => {
      if (nativeVisibilityRevisitTimer !== null) {
        window.clearTimeout(nativeVisibilityRevisitTimer);
        nativeVisibilityRevisitTimer = null;
      }
      const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
      if (
        isShowingNativeAdRef.current &&
        bridge &&
        typeof bridge.isInterstitialShowing === 'function' &&
        !bridge.isInterstitialShowing()
      ) {
        isShowingNativeAdRef.current = false;
        setIsNativeAdOpen(false);
      }
      if (isShowingNativeAdRef.current) return;
      hiddenAtRef.current = 0;
      lastActivityAtRef.current = Date.now();
      if (Date.now() - appOpenedAtRef.current < LAUNCH_AD_GRACE_MS) return;
      if (awayMs >= REVISIT_AWAY_MS && !showSplash && !showPermissionPrompt) {
        triggerFullPageAd({ bypassCooldown: true });
      }
    };

    const handleVisibilityRevisit = () => {
      if (document.visibilityState === 'hidden') {
        document.querySelectorAll<HTMLMediaElement>('video, audio').forEach((media) => {
          try {
            media.pause();
          } catch {
            // ignore
          }
        });
      }

      const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
      if (bridge) {
        if (document.visibilityState === 'hidden') {
          const nativeAdShowing =
            isShowingNativeAdRef.current ||
            (typeof bridge.isInterstitialShowing === 'function' && bridge.isInterstitialShowing());
          const nativePickerOpen =
            typeof bridge.isFolderPickerOpen === 'function' && bridge.isFolderPickerOpen();
          if (!nativeAdShowing && !nativePickerOpen && !isPickingWebFolderRef.current) {
            hiddenAtRef.current = Date.now();
          }
        } else if (document.visibilityState === 'visible') {
          const now = Date.now();
          lastActivityAtRef.current = now;
          if (isShowingNativeAdRef.current) {
            isShowingNativeAdRef.current = false;
            setIsNativeAdOpen(false);
            hiddenAtRef.current = 0;
            lastFullAdAtRef.current = now;
            lastAdClosedAtRef.current = now;
            window.dispatchEvent(new Event('native-ad-closed'));
            return;
          }
          if (hiddenAtRef.current > 0) {
            const awayMs = now - hiddenAtRef.current;
            hiddenAtRef.current = 0;
            if (awayMs >= REVISIT_AWAY_MS && !showSplash && !showPermissionPrompt) {
              if (nativeVisibilityRevisitTimer !== null) {
                window.clearTimeout(nativeVisibilityRevisitTimer);
              }
              // Short 320ms yield so native __onPostShareReturn / __onAppRevisit / __onNativeInterstitialClosed fires first with 0 double ads
              nativeVisibilityRevisitTimer = window.setTimeout(() => {
                nativeVisibilityRevisitTimer = null;
                const liveBridge = window.AndroidStatusBridge;
                const pickerOpen = Boolean(
                  liveBridge &&
                    typeof liveBridge.isFolderPickerOpen === 'function' &&
                    liveBridge.isFolderPickerOpen()
                );
                if (
                  pickerOpen ||
                  isShowingNativeAdRef.current ||
                  backStateRef.current.showFullPageAd ||
                  backStateRef.current.showPermissionPrompt
                ) {
                  return;
                }
                if (Date.now() - appOpenedAtRef.current < LAUNCH_AD_GRACE_MS) return;
                triggerFullPageAd({ bypassCooldown: true });
              }, 320);
            }
          }
        }
        return;
      }

      if (document.visibilityState === 'hidden') {
        if (!isPickingWebFolderRef.current && !isShowingNativeAdRef.current) {
          hiddenAtRef.current = Date.now();
        }
      } else if (document.visibilityState === 'visible') {
        lastActivityAtRef.current = Date.now();
        if (pendingWebPostShareAdRef.current) {
          pendingWebPostShareAdRef.current = false;
          hiddenAtRef.current = 0;
          triggerFullPageAd({ bypassLaunchGrace: true, bypassCooldown: true });
          return;
        }
        if (isPickingWebFolderRef.current || isShowingNativeAdRef.current) {
          isPickingWebFolderRef.current = false;
          isShowingNativeAdRef.current = false;
          hiddenAtRef.current = 0;
          return;
        }
        if (hiddenAtRef.current > 0) {
          const awayMs = Date.now() - hiddenAtRef.current;
          hiddenAtRef.current = 0;
          if (Date.now() - appOpenedAtRef.current < LAUNCH_AD_GRACE_MS) {
            return;
          }
          if (awayMs >= REVISIT_AWAY_MS && !showSplash && !showPermissionPrompt) {
            triggerFullPageAd({ bypassCooldown: true });
          }
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityRevisit);
    return () => {
      if (nativeVisibilityRevisitTimer !== null) {
        window.clearTimeout(nativeVisibilityRevisitTimer);
        nativeVisibilityRevisitTimer = null;
      }
      delete window.__onNativeInterstitialClosed;
      delete window.__onNativeInterstitialFailed;
      delete window.__onPostShareReturn;
      delete window.__onAppRevisit;
      document.removeEventListener('visibilitychange', handleVisibilityRevisit);
    };
  }, [showSplash, showPermissionPrompt, triggerFullPageAd]);

  // Keep fresh state snapshot for Android hardware/gesture Back & browser Back
  const backStateRef = useRef({
    showSplash,
    showFullPageAd,
    isNativeAdOpen,
    viewerIndex,
    menuOpen,
    showLanguagePicker,
    showAbout,
    showContactUs,
    showNotifications,
    showShareAppModal,
    showPermissionPrompt,
    showExitModal,
    activeTab,
  });
  backStateRef.current = {
    showSplash,
    showFullPageAd,
    isNativeAdOpen,
    viewerIndex,
    menuOpen,
    showLanguagePicker,
    showAbout,
    showContactUs,
    showNotifications,
    showShareAppModal,
    showPermissionPrompt,
    showExitModal,
    activeTab,
  };

  // Bulletproof Back handler: locks Back completely during splash/ads and closes viewer/modals step-by-step
  useEffect(() => {
    const handleAppBack = (): boolean => {
      const s = backStateRef.current;
      const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
      const nativeAdShowing = Boolean(
        isShowingNativeAdRef.current ||
          (bridge && typeof bridge.isInterstitialShowing === 'function' && bridge.isInterstitialShowing())
      );
      // While splash or full-page 5s ad is active, completely block Back so it never jumps to statuses
      if (s.showSplash || s.showFullPageAd || s.isNativeAdOpen || nativeAdShowing) {
        return true;
      }
      if (s.viewerIndex !== null) {
        setViewerIndex(null);
        rotateScreenAds();
        return true;
      }
      if (s.showLanguagePicker) {
        setShowLanguagePicker(false);
        return true;
      }
      if (s.menuOpen) {
        setMenuOpen(false);
        return true;
      }
      if (s.showShareAppModal) {
        setShowShareAppModal(false);
        return true;
      }
      if (s.showNotifications) {
        setShowNotifications(false);
        return true;
      }
      if (s.showContactUs) {
        setShowContactUs(false);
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
      window.history.pushState({ statusSaverGuard: true }, '');
      handleAppBack();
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
      isPickingWebFolderRef.current = true;
      hiddenAtRef.current = 0;
      setShowPermissionPrompt(false);
      bridge.requestFolderPermission();
      return;
    }

    // 2. If a directory handle was already stored, re-request read permission in 1 tap
    if (waFolderHandle) {
      const synced = await syncFromHandle(waFolderHandle, true);
      if (synced) {
        showToast(tRef.current.toastStatusesUpdated);
        return;
      }
    }

    // 3. File System Directory Picker where supported
    if (supportsAutoFolderAccess()) {
      isPickingWebFolderRef.current = true;
      hiddenAtRef.current = 0;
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
            ? format(tRef.current.toastStatusesLoaded, { count: scanned.length })
            : tRef.current.toastFolderConnectedPull
        );
        return;
      }
    }

    // 4. Mobile browser fallback multi-file picker
    setShowPermissionPrompt(false);
    isPickingWebFolderRef.current = true;
    hiddenAtRef.current = 0;
    fileInputRef.current?.click();
  }, [waFolderHandle, syncFromHandle, applyLiveStatuses, showToast]);

  const switchTab = useCallback(
    (nextTab: TabKey) => {
      const prevIdx = TAB_ORDER.indexOf(activeTab);
      const nextIdx = TAB_ORDER.indexOf(nextTab);
      if (prevIdx !== nextIdx) {
        setTabSlideDir(nextIdx > prevIdx ? 'right' : 'left');
      }
      setActiveTab(nextTab);
      setViewerIndex(null);
      if (window.scrollY > 0) window.scrollTo(0, 0);
    },
    [activeTab]
  );

  // Lightweight DOM transform helpers — ONLY active during touch drag so idle scrolling uses 0 GPU layers!
  const applyPagerTransform = useCallback(
    (swipeX: number, dragging: boolean, tabIdx: number, instantReset = false) => {
      const track = pagerTrackRef.current;
      const vw = Math.max(320, viewportWidthRef.current);
      if (track) {
        if (dragging && swipeX !== 0) {
          track.style.transition = 'none';
          track.style.transform = `translate3d(${(swipeX * 0.78).toFixed(1)}px, 0, 0)`;
          track.style.opacity = String(Math.max(0.82, 1 - Math.abs(swipeX) / (vw * 2.8)));
        } else if (instantReset) {
          // Clear drag transform instantly BEFORE incoming tab animation starts (zero opposing-transform stutter!)
          track.style.transition = 'none';
          track.style.transform = '';
          track.style.opacity = '';
        } else {
          track.style.transition =
            'transform 260ms cubic-bezier(0.16, 1, 0.3, 1), opacity 210ms ease-out';
          track.style.transform = '';
          track.style.opacity = '';
        }
      }
      const indicator = tabIndicatorRef.current;
      if (indicator) {
        const isRtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
        const dirSign = isRtl ? -1 : 1;
        indicator.style.transition = dragging
          ? 'none'
          : 'transform 280ms cubic-bezier(0.16, 1, 0.3, 1)';
        indicator.style.transform = `translate3d(${dirSign * (tabIdx - (swipeX * dirSign) / vw) * 100}%, 0, 0)`;
      }
    },
    []
  );

  const applyPullTransform = useCallback((dist: number, pulling: boolean, refreshing: boolean) => {
    const wrap = pullWrapRef.current;
    if (wrap) {
      const targetY = refreshing ? 52 : dist;
      if (targetY > 0) {
        wrap.style.transition = pulling
          ? 'none'
          : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)';
        wrap.style.transform = `translate3d(0, ${targetY}px, 0)`;
      } else {
        wrap.style.transition = pulling
          ? 'none'
          : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)';
        wrap.style.transform = '';
      }
    }
    const pill = pullPillRef.current;
    if (pill) {
      const opacity = refreshing ? 1 : Math.min(1, dist / (PULL_THRESHOLD * 0.85));
      const translateY = refreshing ? 4 : Math.max(-28, dist * 0.45 - 24);
      const scale = refreshing ? 1 : Math.min(1, 0.8 + (dist / MAX_PULL_DISTANCE) * 0.22);
      pill.style.transition = pulling
        ? 'none'
        : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out';
      pill.style.opacity = String(opacity);
      pill.style.transform = `translate3d(0, ${translateY}px, 0) scale(${scale})`;
    }
    const spinner = pullSpinnerRef.current;
    if (spinner && !refreshing) {
      spinner.style.transform = `rotate(${Math.round(dist * 4)}deg)`;
    }
    const label = pullLabelRef.current;
    if (label && !refreshing) {
      label.textContent =
        dist >= PULL_THRESHOLD
          ? tRef.current.releaseToRefresh
          : tRef.current.pullToRefresh;
    }
  }, []);

  // Keep tab indicator & pull state cleanly synced without locking GPU layers at rest
  useEffect(() => {
    tabSwipeXRef.current = 0;
    applyPagerTransform(0, false, TAB_ORDER.indexOf(activeTab));
  }, [activeTab, applyPagerTransform]);

  useEffect(() => {
    if (!isRefreshing) {
      pullDistanceRef.current = 0;
    }
    applyPullTransform(isRefreshing ? PULL_THRESHOLD : 0, false, isRefreshing);
  }, [isRefreshing, applyPullTransform]);

  const handlePullRefresh = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const synced = await syncRealtimeStatuses(waFolderHandle, true);
      if (synced || hasPermission) {
        showToast(tRef.current.toastStatusesRefreshed);
      } else {
        await handleRequestFolderPermission();
      }
    } finally {
      window.setTimeout(() => {
        pullDistanceRef.current = 0;
        setIsRefreshing(false);
      }, 480);
    }
  }, [isRefreshing, syncRealtimeStatuses, waFolderHandle, hasPermission, showToast, handleRequestFolderPermission]);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (
        showSplash ||
        exitedScreen ||
        viewerIndex !== null ||
        menuOpen ||
        showNotifications ||
        showAbout ||
        showContactUs ||
        showLanguagePicker ||
        showShareAppModal ||
        showExitModal ||
        showPermissionPrompt ||
        showFullPageAd
      ) {
        return;
      }
      if (e.touches.length === 1) {
        touchStartYRef.current = e.touches[0].clientY;
        touchStartXRef.current = e.touches[0].clientX;
        touchStartTimeRef.current = Date.now();
        gestureAxisRef.current = 'none';
        isPullingRef.current = true;
      }
    },
    [
      showSplash,
      exitedScreen,
      viewerIndex,
      menuOpen,
      showNotifications,
      showAbout,
      showContactUs,
      showLanguagePicker,
      showShareAppModal,
      showExitModal,
      showPermissionPrompt,
      showFullPageAd,
    ]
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
      if (gestureAxisRef.current === 'none' && (absX > 9 || absY > 9)) {
        if (absX > absY * 1.15) {
          gestureAxisRef.current = 'tab';
        } else if (deltaY > 0 && window.scrollY <= 1 && !isRefreshing) {
          gestureAxisRef.current = 'pull';
        } else {
          // Normal vertical page scroll — release gesture tracking immediately for native 60/120fps scroll
          isPullingRef.current = false;
          return;
        }
      }

      if (gestureAxisRef.current === 'tab') {
        const currentIdx = TAB_ORDER.indexOf(activeTab);
        const pushingEdge =
          (deltaX > 0 && currentIdx === 0) ||
          (deltaX < 0 && currentIdx === TAB_ORDER.length - 1);
        const maxDrag = Math.max(260, viewportWidthRef.current * 0.92);
        const nextX = pushingEdge
          ? Math.round(deltaX * 0.22)
          : Math.max(-maxDrag, Math.min(maxDrag, Math.round(deltaX)));
        tabSwipeXRef.current = nextX;
        if (dragRafRef.current === null) {
          dragRafRef.current = window.requestAnimationFrame(() => {
            dragRafRef.current = null;
            if (gestureAxisRef.current === 'tab') {
              applyPagerTransform(tabSwipeXRef.current, true, TAB_ORDER.indexOf(activeTab));
            }
          });
        }
        return;
      }

      if (gestureAxisRef.current === 'pull' && !isRefreshing) {
        if (deltaY > 6 && window.scrollY <= 1) {
          const elastic = Math.round(MAX_PULL_DISTANCE * (1 - Math.exp(-deltaY / 135)));
          pullDistanceRef.current = elastic;
        } else if (deltaY <= 0 && pullDistanceRef.current !== 0) {
          pullDistanceRef.current = 0;
        } else {
          return;
        }
        if (dragRafRef.current === null) {
          dragRafRef.current = window.requestAnimationFrame(() => {
            dragRafRef.current = null;
            if (gestureAxisRef.current === 'pull') {
              applyPullTransform(pullDistanceRef.current, true, false);
            }
          });
        }
      }
    },
    [activeTab, isRefreshing, applyPagerTransform, applyPullTransform]
  );

  const handleTouchEnd = useCallback(() => {
    if (!isPullingRef.current) return;
    if (dragRafRef.current !== null) {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    const axis = gestureAxisRef.current;
    const elapsedMs = Math.max(1, Date.now() - touchStartTimeRef.current);
    isPullingRef.current = false;
    gestureAxisRef.current = 'none';
    touchStartYRef.current = null;
    touchStartXRef.current = null;

    if (axis === 'tab') {
      const currentIdx = TAB_ORDER.indexOf(activeTab);
      const swipeX = tabSwipeXRef.current;
      tabSwipeXRef.current = 0;
      const velocity = swipeX / elapsedMs;
      const distanceThreshold = Math.max(TAB_SWIPE_THRESHOLD, viewportWidthRef.current * 0.18);
      const goNext =
        (swipeX <= -distanceThreshold || (velocity < -0.32 && swipeX < -24)) &&
        currentIdx < TAB_ORDER.length - 1;
      const goPrev =
        (swipeX >= distanceThreshold || (velocity > 0.32 && swipeX > 24)) &&
        currentIdx > 0;

      if (goNext) {
        const nextIdx = currentIdx + 1;
        applyPagerTransform(0, false, nextIdx, true);
        setTabSlideDir('right');
        setActiveTab(TAB_ORDER[nextIdx]);
        setViewerIndex(null);
        if (window.scrollY > 0) window.scrollTo(0, 0);
      } else if (goPrev) {
        const prevIdx = currentIdx - 1;
        applyPagerTransform(0, false, prevIdx, true);
        setTabSlideDir('left');
        setActiveTab(TAB_ORDER[prevIdx]);
        setViewerIndex(null);
        if (window.scrollY > 0) window.scrollTo(0, 0);
      } else {
        applyPagerTransform(0, false, currentIdx);
      }
      return;
    }

    if (axis === 'pull') {
      if (pullDistanceRef.current >= PULL_THRESHOLD) {
        pullDistanceRef.current = PULL_THRESHOLD;
        applyPullTransform(PULL_THRESHOLD, false, true);
        void handlePullRefresh();
      } else {
        pullDistanceRef.current = 0;
        applyPullTransform(0, false, false);
      }
    }
  }, [activeTab, applyPagerTransform, applyPullTransform, handlePullRefresh]);

  const handleFilesSelected = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;
      const scanned = scanFolderFileList(files);
      if (scanned.length === 0) {
        showToast(tRef.current.toastNoStatusesFound);
      } else {
        setHasPermission(true);
        setViewedStatuses((prev) => {
          const map = new Map<string, StatusItem>();
          for (const item of scanned) map.set(item.id, item);
          for (const item of prev) {
            if (!map.has(item.id)) map.set(item.id, item);
          }
          const merged = Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
          lastLiveSignatureRef.current = merged.map((i) => `${i.id}:${i.createdAt}:${i.size}`).join('|');
          return merged;
        });
        showToast(format(tRef.current.toastStatusesLoaded, { count: scanned.length }));
      }
      e.target.value = '';
    },
    [showToast, format]
  );

  const savedIdSet = useMemo(() => new Set(savedIds), [savedIds]);

  // Pre-compute all 3 tabs so the 3-pane ViewPager glides smoothly with ZERO sudden jump
  const itemsByTab = useMemo<Record<TabKey, StatusItem[]>>(
    () => ({
      images: viewedStatuses.filter((i) => i.kind === 'image'),
      videos: viewedStatuses.filter((i) => i.kind === 'video'),
      stickers: viewedStatuses.filter((i) => i.kind === 'sticker'),
    }),
    [viewedStatuses]
  );

  const itemsByTabRef = useRef(itemsByTab);
  itemsByTabRef.current = itemsByTab;

  // Stable callback so React.memo(StatusCard) skips unnecessary re-renders during scroll/tab updates
  const handleOpenStatusCard = useCallback(
    (item: StatusItem) => {
      const targetTab: TabKey =
        item.kind === 'video' ? 'videos' : item.kind === 'sticker' ? 'stickers' : 'images';
      const idx = itemsByTabRef.current[targetTab].findIndex((x) => x.id === item.id);
      setActiveTab(targetTab);
      rotateScreenAds();
      setViewerIndex(idx >= 0 ? idx : 0);
      // Opening any status card also counts toward the 5-status full-page ad rule
      recordStatusView();
    },
    [rotateScreenAds, recordStatusView]
  );

  const activeTabIndex = TAB_ORDER.indexOf(activeTab);
  const activeItems = itemsByTab[activeTab];

  const chunksByTab = useMemo(() => {
    const twoRowSize = gridCols * 2;
    const buildChunks = (list: StatusItem[]) => {
      const chunks: { items: StatusItem[]; startIndex: number }[] = [];
      for (let i = 0; i < list.length; i += twoRowSize) {
        chunks.push({
          items: list.slice(i, i + twoRowSize),
          startIndex: i,
        });
      }
      return chunks;
    };
    return {
      images: buildChunks(itemsByTab.images),
      videos: buildChunks(itemsByTab.videos),
      stickers: buildChunks(itemsByTab.stickers),
    };
  }, [itemsByTab, gridCols]);

  // Progressive chunked rendering (6 chunks = 24 statuses initially, +6 chunks smoothly ahead of scroll)
  // Clean horizontal ad strip right after every 2 rows with ZERO layout jump!
  const [visibleChunks, setVisibleChunks] = useState<number>(6);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const totalActiveChunks = chunksByTab[activeTab].length;

  useEffect(() => {
    setVisibleChunks(6);
  }, [activeTab]);

  useEffect(() => {
    if (visibleChunks >= totalActiveChunks) return;
    const node = loadMoreSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisibleChunks(totalActiveChunks);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleChunks((prev) => Math.min(totalActiveChunks, prev + 6));
        }
      },
      { rootMargin: '900px 0px' }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [visibleChunks, totalActiveChunks, activeTab, galleryMounted]);

  const handleSaveToGallery = useCallback(
    async (item: StatusItem) => {
      setSavingId(item.id);
      try {
        const { blob, filename } = await saveItemToGallery(item);
        const hasNativeSave = Boolean(
          typeof window !== 'undefined' && window.AndroidStatusBridge?.saveStatusToGallery
        );
        const storageBlob = hasNativeSave ? new Blob([], { type: item.mimeType }) : blob;
        const savedCopy: StatusItem = {
          ...item,
          name: filename,
          size: blob.size || item.size,
          savedAt: Date.now(),
          savedToGallery: true,
        };
        await putSavedStatus(savedCopy, storageBlob);
        setSavedIds((prev) => (prev.includes(savedCopy.id) ? prev : [savedCopy.id, ...prev]));
        showToast(format(tRef.current.toastSavedPrefix, { name: filename }));
        // Show Play-safe full-page ad after saving status (strictly respects 60s cooldown so ads never spam!)
        window.setTimeout(() => {
          triggerFullPageAd({ bypassLaunchGrace: true });
        }, 420);
      } catch {
        showToast(tRef.current.toastSaveFailed);
      } finally {
        setSavingId(null);
      }
    },
    [showToast, format, triggerFullPageAd]
  );

  const handleShare = useCallback(
    async (item: StatusItem) => {
      try {
        const isNativeApk = Boolean(
          typeof window !== 'undefined' && window.AndroidStatusBridge?.shareStatus
        );
        const status = await shareItemMedia(item, 'share');
        showToast(
          status === 'shared' ? tRef.current.toastShareOpened : tRef.current.toastSavedReadyShare
        );
        // NEVER interrupt with an ad while WhatsApp / Share Sheet is opening!
        // In Android APK, MainActivity.onResume triggers __onPostShareReturn strictly AFTER user returns.
        if (!isNativeApk && status === 'shared') {
          if (document.visibilityState === 'visible') {
            window.setTimeout(() => {
              triggerFullPageAd({ bypassLaunchGrace: true });
            }, 300);
          } else {
            pendingWebPostShareAdRef.current = true;
          }
        }
      } catch {
        showToast(tRef.current.toastShareFailed);
      }
    },
    [showToast, triggerFullPageAd]
  );

  const handleReshare = useCallback(
    async (item: StatusItem) => {
      try {
        const isNativeApk = Boolean(
          typeof window !== 'undefined' && window.AndroidStatusBridge?.shareStatus
        );
        const status = await shareItemMedia(item, 'reshare');
        showToast(
          status === 'shared'
            ? tRef.current.toastRepostInstruction
            : tRef.current.toastSavedReadyRepost
        );
        // NEVER interrupt with an ad while WhatsApp Status composer is opening!
        // In Android APK, MainActivity.onResume triggers __onPostShareReturn strictly AFTER status is shared & user returns.
        if (!isNativeApk && status === 'shared') {
          if (document.visibilityState === 'visible') {
            window.setTimeout(() => {
              triggerFullPageAd({ bypassLaunchGrace: true });
            }, 300);
          } else {
            pendingWebPostShareAdRef.current = true;
          }
        }
      } catch {
        showToast(tRef.current.toastRepostFailed);
      }
    },
    [showToast, triggerFullPageAd]
  );

  const playStoreUrl = 'https://play.google.com/store/apps/details?id=com.vidsaver.statussaver';
  const appShareUrl = isNativeApk ? playStoreUrl : 'https://status.vidsaver.in';
  const appShareMessage = `${t.shareAppMessage}\n\n${appShareUrl}`;

  const handleShareApp = useCallback(async () => {
    setMenuOpen(false);

    // 1. Native Android Share Sheet (Google Play Store compliant link sharing)
    const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
    if (bridge && typeof bridge.shareAppLink === 'function') {
      const launched = bridge.shareAppLink('Status Saver', appShareMessage);
      if (launched) return;
    }

    // 2. Mobile Browser Web Share Sheet
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Status Saver',
          text: tRef.current.shareAppMessage,
          url: appShareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }

    // 4. Always show rich Share App Options dialog (WhatsApp, Telegram, Facebook, Email, Copy Link)
    setShowShareAppModal(true);
  }, [appShareMessage]);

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
    { key: 'images', label: t.tabImages, Icon: Images },
    { key: 'videos', label: t.tabVideos, Icon: Clapperboard },
    { key: 'stickers', label: t.tabStickers, Icon: Sticker },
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
          Powered By Bharat Tools
        </p>
        <p className="mt-2 text-sm text-white/85">
          {t.reopenSubtitle}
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
          {t.reopenAppBtn}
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
      onTouchCancel={handleTouchEnd}
    >
      {/* Hidden multi-file picker for loading WhatsApp status media on mobile web */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,.webp"
        onChange={handleFilesSelected}
        className="hidden"
      />
      {/* Hidden folder picker (webkitdirectory) for selecting the .Statuses folder on web browsers */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        onChange={handleFilesSelected}
        className="hidden"
      />

      {/* Bhagwa Launch Splash with WhatsApp Status Logo */}
      {showSplash && <LaunchSplash onComplete={() => setShowSplash(false)} />}

      {/* Unified Solid Bhagwa #EA580C Branding Bar + Tabs — 100% Seamless with Top Phone Strip */}
      <div ref={stickyHeaderRef} className="sticky top-0 z-30 bg-[#EA580C] shadow-sm">
        <header className="bg-[#EA580C] text-white pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex min-h-[68px] py-2 max-w-6xl items-center justify-between gap-2 sm:gap-4 px-3 sm:px-5">
            {/* Zone 1: Prominent Status Saver Logo + Bigger Title + Uncut Powered By Bharat Tools */}
            <button
              type="button"
              onClick={() => setActiveTab('images')}
              className="inline-flex min-w-0 shrink-0 items-center gap-2.5 sm:gap-3 cursor-pointer text-left"
            >
              <AppLogo size="sm" variant="on-saffron" />
              <span className="flex flex-col justify-center">
                <span className="text-[19px] sm:text-[22px] font-extrabold tracking-wide text-white leading-[1.2] whitespace-nowrap">
                  Status Saver
                </span>
                <span className="text-[11px] sm:text-[12px] font-medium text-white/95 leading-[1.35] mt-0.5 whitespace-nowrap">
                  Powered By Bharat Tools
                </span>
              </span>
            </button>

            {/* Zone 2: Desktop Category Tabs (Images · Videos · Stickers) */}
            <nav
              aria-label="Status categories"
              className="hidden md:flex items-center gap-5 text-[13.5px] font-bold tracking-normal"
            >
              {tabs.map(({ key, label, Icon }) => {
                const active = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => switchTab(key)}
                    className={`relative inline-flex items-center gap-1.5 py-3.5 px-2 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-white opacity-100'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />
                    <span className="leading-[1.5] py-0.5">{label}</span>
                    {active && (
                      <span className="absolute inset-x-1 bottom-0 h-[3px] rounded-t-full bg-white shadow-[0_-1px_8px_rgba(255,255,255,0.75)]" />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: PWA Install + Sleek Circular '文A' Language Icon + Sleek Circular Animated 3-Lines Menu */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <PWAInstallButton />

              <LanguagePicker
                open={showLanguagePicker}
                onOpenChange={(next) => {
                  setShowLanguagePicker(next);
                  if (next) setMenuOpen(false);
                }}
              />

              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setShowLanguagePicker(false);
                    setMenuOpen((wasOpen) => {
                      if (wasOpen) {
                        playMenuCloseSound();
                      } else {
                        playMenuOpenSound();
                      }
                      return !wasOpen;
                    });
                  }}
                  aria-label={t.moreOptions}
                  aria-expanded={menuOpen}
                  className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-white text-[#C2410C] shadow-sm ring-1 ring-black/5 hover:bg-[#FFF7ED] active:scale-90 transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer ${
                    menuOpen ? 'scale-105 ring-2 ring-white/70 shadow-md' : 'scale-100'
                  }`}
                >
                  {/* Sleek Animated 3 Horizontal Lines smoothly morphing into centered X */}
                  <span className="relative flex h-[11px] w-[14px] flex-col items-center justify-between" aria-hidden="true">
                    <span
                      className={`block h-[2px] w-full rounded-full bg-[#C2410C] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] origin-center ${
                        menuOpen ? 'translate-y-[4.5px] rotate-45' : ''
                      }`}
                    />
                    <span
                      className={`block h-[2px] w-full rounded-full bg-[#C2410C] transition-all duration-200 ease-out ${
                        menuOpen ? 'opacity-0 scale-x-0' : 'opacity-100 scale-x-100'
                      }`}
                    />
                    <span
                      className={`block h-[2px] w-full rounded-full bg-[#C2410C] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] origin-center ${
                        menuOpen ? '-translate-y-[4.5px] -rotate-45' : ''
                      }`}
                    />
                  </span>
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="animate-popover-bloom absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl bg-white text-[#1C1410] shadow-2xl border border-[#F5DFCE] py-1.5 z-40"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        playActionConfirmSound();
                        handleShareApp();
                      }}
                      style={{ animationDelay: '20ms' }}
                      className="animate-menu-item flex w-full items-center gap-2.5 px-4 py-2 text-left text-[13.5px] font-semibold hover:bg-[#FFF5EC] active:scale-[0.98] transition-all cursor-pointer"
                    >
                      <Share2 className="h-4 w-4 text-[#EA580C] shrink-0" />
                      <span className="leading-[1.5] py-0.5 overflow-x-clip whitespace-nowrap text-ellipsis">{t.menuShareApp}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        playActionConfirmSound();
                        setMenuOpen(false);
                        setShowNotifications(true);
                      }}
                      style={{ animationDelay: '45ms' }}
                      className="animate-menu-item flex w-full items-center gap-2.5 px-4 py-2 text-left text-[13.5px] font-semibold hover:bg-[#FFF5EC] active:scale-[0.98] transition-all cursor-pointer"
                    >
                      <Bell className="h-4 w-4 text-[#EA580C] shrink-0" />
                      <span className="leading-[1.5] py-0.5 overflow-x-clip whitespace-nowrap text-ellipsis">
                        {langCode === 'mr'
                          ? 'नोटिफिकेशन्स'
                          : langCode === 'hi'
                            ? 'नोटिफिकेशन'
                            : 'Notifications'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        playActionConfirmSound();
                        setMenuOpen(false);
                        setShowContactUs(true);
                      }}
                      style={{ animationDelay: '70ms' }}
                      className="animate-menu-item flex w-full items-center gap-2.5 px-4 py-2 text-left text-[13.5px] font-semibold hover:bg-[#FFF5EC] active:scale-[0.98] transition-all cursor-pointer"
                    >
                      <Mail className="h-4 w-4 text-[#EA580C] shrink-0" />
                      <span className="leading-[1.5] py-0.5 overflow-x-clip whitespace-nowrap text-ellipsis">{contactCopy.menuLabel}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        playActionConfirmSound();
                        setMenuOpen(false);
                        setShowAbout(true);
                      }}
                      style={{ animationDelay: '95ms' }}
                      className="animate-menu-item flex w-full items-center gap-2.5 px-4 py-2 text-left text-[13.5px] font-semibold hover:bg-[#FFF5EC] active:scale-[0.98] transition-all cursor-pointer"
                    >
                      <Info className="h-4 w-4 text-[#EA580C] shrink-0" />
                      <span className="leading-[1.5] py-0.5 overflow-x-clip whitespace-nowrap text-ellipsis">{t.menuAboutUs}</span>
                    </button>

                    <div className="my-1 border-t border-[#F5E6DA]" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        playActionConfirmSound();
                        setMenuOpen(false);
                        rotateScreenAds();
                        setShowExitModal(true);
                      }}
                      style={{ animationDelay: '125ms' }}
                      className="animate-menu-item flex w-full items-center gap-2.5 px-4 py-2 text-left text-[13.5px] font-semibold text-[#C2410C] hover:bg-[#FFF5EC] active:scale-[0.98] transition-all cursor-pointer"
                    >
                      <LogOut className="h-4 w-4 shrink-0" />
                      <span className="leading-[1.5] py-0.5 overflow-x-clip whitespace-nowrap text-ellipsis">{t.menuExitApp}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Mobile Styled Category Bar (Images · Videos · Stickers) — Sleek Icons & Unclipped Multi-Script Labels */}
        <div className="md:hidden relative bg-[#EA580C] text-white">
          <div className="grid grid-cols-3">
            {tabs.map(({ key, label, Icon }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => switchTab(key)}
                  className={`relative flex items-center justify-center min-h-[46px] px-1 transition-colors duration-200 whitespace-nowrap cursor-pointer ${
                    active ? 'text-white' : 'text-white/80'
                  }`}
                >
                  <span
                    className={`inline-flex max-w-full items-center gap-1.5 rounded-xl px-2.5 py-1 transition-all duration-200 ${
                      active ? 'bg-white/18 shadow-2xs scale-[1.02]' : ''
                    }`}
                  >
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 ${
                        active ? 'stroke-[2.3] drop-shadow-xs' : 'stroke-[1.9]'
                      }`}
                    />
                    <span className="text-[13px] font-bold tracking-normal leading-[1.45] py-0.5 overflow-x-clip whitespace-nowrap text-ellipsis">
                      {label}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {/* Continuously Gliding White Active Tab Indicator */}
          <div
            ref={tabIndicatorRef}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 w-1/3 px-4 will-change-transform"
            style={{
              transform: `translate3d(${activeTabIndex * 100}%, 0, 0)`,
              transition: 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <div className="h-[3.5px] w-full rounded-t-full bg-white shadow-[0_-1px_8px_rgba(255,255,255,0.85)]" />
          </div>
        </div>
      </div>

      {/* Silky GPU-Accelerated Pull-to-Refresh Indicator + True 3-Pane ViewPager */}
      <div className="relative flex-1 flex flex-col overflow-x-hidden touch-pan-y">
        {/* Smooth Floating Refresh Pill */}
        <div
          ref={pullPillRef}
          aria-hidden={!isRefreshing}
          className="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center pt-2.5 will-change-transform"
          style={{
            opacity: isRefreshing ? 1 : 0,
            transform: isRefreshing
              ? 'translate3d(0, 4px, 0) scale(1)'
              : 'translate3d(0, -24px, 0) scale(0.8)',
            transition:
              'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out',
          }}
        >
          <div className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#EA580C] shadow-lg border border-[#F5D4BC]">
            <Loader2
              ref={pullSpinnerRef}
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`}
            />
            <span ref={pullLabelRef}>
              {isRefreshing ? t.loadingStatuses : t.pullToRefresh}
            </span>
          </div>
        </div>

        {/* Vertical Pull-to-Refresh Wrapper — ZERO idle GPU transform so Android WebView scrolls at locked 60fps with ZERO white tiles! */}
        <div ref={pullWrapRef} className="flex-1 w-full">
          {/* Active Tab Content Container (clean 100%-width flow — eliminates 300%-width GPU memory blowup & half-white strips!) */}
          <div ref={pagerTrackRef} className="w-full">
            {(() => {
              const tabKey = activeTab;
              const tabItems = itemsByTab[tabKey];
              const tabChunks = chunksByTab[tabKey];
              const emptyTitle =
                tabKey === 'images'
                  ? t.emptyImagesTitle
                  : tabKey === 'videos'
                    ? t.emptyVideosTitle
                    : t.emptyStickersTitle;
              const emptySubtitle =
                tabKey === 'stickers'
                  ? t.emptyStickersSubtitle
                  : t.emptyMediaSubtitle;
              const EmptyIcon =
                tabKey === 'images' ? Images : tabKey === 'videos' ? Clapperboard : Sticker;

              const slideAnimClass =
                tabSlideDir === 'right'
                  ? 'animate-tab-slide-right'
                  : tabSlideDir === 'left'
                    ? 'animate-tab-slide-left'
                    : 'animate-tab-enter';

              return (
                <main key={tabKey} className={`w-full min-h-[65vh] ${slideAnimClass}`}>
                  <div className="mx-auto w-full max-w-6xl px-1.5 sm:px-3 py-2 sm:py-3 pb-[72px]">
                    {/* Automatic Festival Greeting Card on Indian & Maharashtra Festival Days */}
                    {todayFestival && !festivalDismissed && galleryMounted && (
                      <div
                        className={`relative mb-3 overflow-hidden rounded-2xl bg-gradient-to-r ${todayFestival.gradientClass} px-4 py-3.5 text-center text-white shadow-md ring-1 ring-amber-300/45`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setFestivalDismissed(true);
                            try {
                              sessionStorage.setItem(
                                'festival_banner_dismissed',
                                getLocalDateKey()
                              );
                            } catch {
                              // ignore
                            }
                          }}
                          aria-label="Dismiss greeting"
                          className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/25 text-white/90 hover:bg-black/40 transition-colors cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <p className="text-[11px] font-bold tracking-wider text-amber-200">
                          {todayFestival.badge}
                        </p>
                        <h2 className="mt-1 text-base sm:text-lg font-extrabold leading-snug">
                          {todayFestival.headline}
                        </h2>
                        <p className="mt-0.5 text-xs sm:text-sm font-medium text-amber-100">
                          {todayFestival.wishMarathi}
                        </p>
                      </div>
                    )}

                    {!galleryMounted ? (
                      <div className="min-h-[60vh]" aria-hidden="true" />
                    ) : tabItems.length === 0 ? (
                      hasPermission ? (
                        <div className="mx-auto mt-10 sm:mt-16 max-w-md rounded-3xl border border-[#F5D4BC] bg-white p-6 text-center shadow-xs">
                          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF3E8] text-[#EA580C]">
                            <EmptyIcon className="h-7 w-7" />
                          </div>
                          <h2 className="mt-4 text-lg font-bold text-[#1C1410]">
                            {emptyTitle}
                          </h2>
                          <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[#6B5446]">
                            {emptySubtitle}
                          </p>
                        </div>
                      ) : (
                        <div className="mx-auto mt-6 sm:mt-12 max-w-md rounded-3xl border border-[#F5D4BC] bg-white p-5 sm:p-6 text-center shadow-xs">
                          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF3E8] text-[#EA580C]">
                            <FolderOpen className="h-7 w-7" />
                          </div>

                          <h2 className="mt-4 text-lg font-bold text-[#1C1410]">
                            {t.permissionTitle}
                          </h2>

                          <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[#6B5446]">
                            {t.permissionCardDesc}
                          </p>

                          {/* Clear step-by-step path guide for Website visitors so new users immediately know where .Statuses is */}
                          {!isNativeApk && (
                            <div className="mt-3.5 rounded-2xl border border-[#F5DFCE] bg-[#FFFBF7] p-3 text-left space-y-1.5">
                              <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#C2410C]">
                                WhatsApp .Statuses Folder Path
                              </div>
                              <p className="text-[11.5px] font-semibold text-[#3B261A] leading-relaxed break-words">
                                Internal Storage → Android → media → com.whatsapp → WhatsApp → Media → <span className="text-[#EA580C] font-extrabold">.Statuses</span>
                              </p>
                              <p className="text-[11px] text-[#7C6354] leading-snug">
                                Tip: Enable &ldquo;Show hidden files&rdquo; in file picker menu if <span className="font-bold">.Statuses</span> is hidden.
                              </p>
                            </div>
                          )}

                          <div className="mt-3.5 flex items-start gap-2.5 rounded-2xl bg-[#FFF7ED] border border-[#F5D4BC] px-3.5 py-3 text-left">
                            <Lock className="h-4 w-4 shrink-0 text-[#EA580C] mt-0.5" />
                            <p className="text-[11.5px] leading-relaxed text-[#5C4A3F] font-medium">
                              <strong className="text-[#1C1410]">{t.privacyTitle}</strong> {t.privacyCardDesc}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={handleRequestFolderPermission}
                            className="mt-4 inline-flex w-full items-center justify-center gap-2 min-h-[46px] rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] px-5 text-sm font-bold text-white shadow-sm hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer"
                          >
                            <ShieldCheck className="h-4 w-4 shrink-0" />
                            <span>{t.useThisFolderBtn}</span>
                          </button>

                          {!isNativeApk && !supportsAutoFolderAccess() && (
                            <button
                              type="button"
                              onClick={() => {
                                isPickingWebFolderRef.current = true;
                                hiddenAtRef.current = 0;
                                folderInputRef.current?.click();
                              }}
                              className="mt-2.5 inline-flex w-full items-center justify-center gap-2 min-h-[42px] rounded-xl border border-[#F5D4BC] bg-[#FFF8F3] px-4 text-xs font-bold text-[#C2410C] hover:bg-[#FFEDD5] active:scale-[0.99] transition-all cursor-pointer"
                            >
                              <FolderOpen className="h-4 w-4 shrink-0" />
                              <span>Choose Entire .Statuses Folder</span>
                            </button>
                          )}
                        </div>
                      )
                    ) : (
                      <div className="space-y-2">
                        {tabChunks.slice(0, visibleChunks).map((chunk, chunkIdx) => {
                          const showInlineAd =
                            chunk.items.length >= 2 || chunkIdx < tabChunks.length - 1;
                          const inlineAd = getAdCreative(chunkIdx + 1);

                          return (
                            <React.Fragment key={`${tabKey}_chunk_${chunkIdx}`}>
                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 sm:gap-2">
                                {chunk.items.map((item) => (
                                  <StatusCard
                                    key={item.id}
                                    item={item}
                                    isSaved={savedIdSet.has(item.id)}
                                    eager={chunkIdx === 0}
                                    onOpen={handleOpenStatusCard}
                                  />
                                ))}
                              </div>

                              {/* Full-width 2-Line Inline Horizontal Ad Strip — scrolls natively in document flow with 0 overlay jank */}
                              {showInlineAd && (() => {
                                const fallbackStrip = (
                                  <a
                                    href={inlineAd.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => {
                                      if (!isOnline) e.preventDefault();
                                    }}
                                    className="flex h-[60px] items-center justify-between gap-3 px-3.5 sm:px-4 bg-white hover:bg-[#FFF9F4] transition-colors"
                                  >
                                    <div className="flex items-center gap-3 min-w-0">
                                      <VidSaverLogo className="h-9" />
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#1C1410] truncate">
                                          <span className="truncate">{inlineAd.headline}</span>
                                          <span className="text-[10px] font-semibold text-[#C2410C] shrink-0">
                                            · Ad
                                          </span>
                                        </div>
                                        <p className="text-[11.5px] text-[#6B5446] truncate">
                                          {inlineAd.subtitle}
                                        </p>
                                      </div>
                                    </div>

                                    <span className="inline-flex items-center gap-1 min-h-[34px] px-3.5 rounded-lg bg-[#EA580C] text-white text-xs font-bold whitespace-nowrap shrink-0">
                                      <span>{inlineAd.cta}</span>
                                      {isOnline && <ExternalLink className="h-3 w-3" />}
                                    </span>
                                  </a>
                                );
                                // Cap live in-feed AdSense iframes to max 3 per tab so deep scrolling NEVER OOM-crashes Android WebView!
                                const mountLiveInfeedAd = !showSplash && chunkIdx < MAX_LIVE_INFEED_ADSENSE;
                                return (
                                  <div className="h-[60px] overflow-hidden rounded-xl border border-[#F5D4BC] bg-white shadow-2xs">
                                    {mountLiveInfeedAd ? (
                                      <AdSenseSlot
                                        slotId={ADSENSE_SLOTS.infeed}
                                        refreshKey={`infeed_${tabKey}_${chunkIdx}`}
                                        format="horizontal"
                                        fixedHeightPx={60}
                                        minHeightClass="h-[60px]"
                                        fallback={fallbackStrip}
                                      />
                                    ) : (
                                      fallbackStrip
                                    )}
                                  </div>
                                );
                              })()}
                            </React.Fragment>
                          );
                        })}

                        {visibleChunks < tabChunks.length && (
                          <div ref={loadMoreSentinelRef} className="h-12 w-full" aria-hidden="true" />
                        )}
                      </div>
                    )}
                  </div>
                </main>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Fixed Exact 60px Bottom Banner Ad Strip — hidden automatically when native Google AdMob Banner is active */}
      {!nativeBannerVisible && (() => {
        const bottomAd = getAdCreative(0);
        const bottomFallback = (
          <a
            href={bottomAd.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (!isOnline) e.preventDefault();
            }}
            className="flex h-[60px] items-center justify-between gap-3 px-3.5 sm:px-5 bg-white hover:bg-[#FFF9F4] transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <VidSaverLogo className="h-9" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#1C1410] truncate">
                  <span className="truncate">{bottomAd.headline}</span>
                  <span className="text-[10px] font-semibold text-[#C2410C] shrink-0">
                    · Ad
                  </span>
                </div>
                <p className="text-[11.5px] text-[#6B5446] truncate">
                  {bottomAd.subtitle}
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1 min-h-[34px] px-3.5 rounded-lg bg-[#EA580C] text-white text-xs font-bold whitespace-nowrap shrink-0">
              <span>{bottomAd.cta}</span>
              {isOnline && <ExternalLink className="h-3 w-3" />}
            </span>
          </a>
        );
        return (
          <div className="fixed bottom-0 inset-x-0 z-30 h-[60px] border-t border-[#F5D4BC] bg-white shadow-[0_-2px_10px_rgba(234,88,12,0.08)]">
            <div className="mx-auto max-w-6xl h-full">
              {showSplash ? (
                bottomFallback
              ) : (
                <AdSenseSlot
                  slotId={ADSENSE_SLOTS.bottom}
                  refreshKey="bottom_fixed"
                  format="horizontal"
                  fixedHeightPx={60}
                  minHeightClass="h-[60px]"
                  fallback={bottomFallback}
                />
              )}
            </div>
          </div>
        );
      })()}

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

      {/* One-Time WhatsApp Folder Permission Prompt on First Launch (with clear Privacy Notice) */}
      {!showSplash && showPermissionPrompt && !hasPermission && viewedStatuses.length === 0 && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wa-folder-permission-title"
        >
          <div className="w-full max-w-sm overflow-hidden rounded-3xl bg-white text-[#1C1410] shadow-2xl border border-[#F5DFCE]">
            <div className="bg-[#EA580C] px-5 py-5 text-white text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20">
                <ShieldCheck className="h-6 w-6 text-white" />
              </div>
              <h2 id="wa-folder-permission-title" className="mt-3 text-lg font-bold">
                {t.permissionTitle}
              </h2>
              <p className="mt-1 text-xs text-white/95">
                {t.permissionModalDesc}
              </p>
            </div>

            <div className="p-5">
              <div className="mb-4 flex items-start gap-2.5 rounded-2xl bg-[#FFF7ED] border border-[#F5D4BC] px-3.5 py-3 text-left">
                <Lock className="h-4 w-4 shrink-0 text-[#EA580C] mt-0.5" />
                <p className="text-xs leading-relaxed text-[#5C4A3F] font-medium">
                  <strong className="text-[#1C1410]">{t.privacyTitle}</strong> {t.privacyModalDesc}
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowPermissionPrompt(false)}
                  className="flex-1 min-h-[44px] rounded-xl border border-[#E7CFC0] bg-[#FFF8F3] text-[#5C4A3F] text-sm font-bold hover:bg-[#FFEDD5] transition-colors cursor-pointer"
                >
                  {t.laterBtn}
                </button>
                <button
                  type="button"
                  onClick={handleRequestFolderPermission}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#EA580C] text-white text-sm font-bold hover:bg-[#C2410C] transition-colors cursor-pointer"
                >
                  {t.useThisFolderBtn}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Share App Options Sheet (fallback on desktop/browsers without native share sheet) */}
      {showShareAppModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-app-sheet-title"
          onClick={() => setShowShareAppModal(false)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-3xl bg-white text-[#1C1410] shadow-2xl border border-[#F5DFCE]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#EA580C] px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <Share2 className="h-5 w-5" />
                <h2 id="share-app-sheet-title" className="text-base font-bold">
                  {t.shareAppTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowShareAppModal(false)}
                aria-label={t.closeAbout}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 grid grid-cols-2 gap-2.5">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(appShareMessage)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowShareAppModal(false)}
                className="flex items-center gap-2.5 rounded-2xl border border-[#DCFCE7] bg-[#F0FDF4] px-3.5 py-3 text-sm font-bold text-[#15803D] hover:bg-[#DCFCE7] transition-colors"
              >
                <MessageCircle className="h-5 w-5 shrink-0" />
                <span>WhatsApp</span>
              </a>

              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(appShareUrl)}&text=${encodeURIComponent(t.shareAppMessage)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowShareAppModal(false)}
                className="flex items-center gap-2.5 rounded-2xl border border-[#DBEAFE] bg-[#EFF6FF] px-3.5 py-3 text-sm font-bold text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors"
              >
                <Send className="h-5 w-5 shrink-0" />
                <span>Telegram</span>
              </a>

              <a
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(appShareUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowShareAppModal(false)}
                className="flex items-center gap-2.5 rounded-2xl border border-[#E0E7FF] bg-[#EEF2FF] px-3.5 py-3 text-sm font-bold text-[#3730A3] hover:bg-[#E0E7FF] transition-colors"
              >
                <ExternalLink className="h-5 w-5 shrink-0" />
                <span>Facebook</span>
              </a>

              <button
                type="button"
                onClick={() => {
                  setShowShareAppModal(false);
                  const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
                  if (bridge && typeof bridge.openEmailComposer === 'function') {
                    bridge.openEmailComposer('', 'Status Saver App', appShareMessage);
                  } else {
                    window.location.href = `mailto:?subject=${encodeURIComponent('Status Saver App')}&body=${encodeURIComponent(appShareMessage)}`;
                  }
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-[#F5D4BC] bg-[#FFF7ED] px-3.5 py-3 text-sm font-bold text-[#C2410C] hover:bg-[#FFEDD5] transition-colors cursor-pointer"
              >
                <Mail className="h-5 w-5 shrink-0" />
                <span>Email</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  let copied = false;
                  try {
                    await navigator.clipboard.writeText(appShareUrl);
                    copied = true;
                  } catch {
                    try {
                      const ta = document.createElement('textarea');
                      ta.value = appShareUrl;
                      ta.setAttribute('readonly', 'true');
                      ta.style.position = 'fixed';
                      ta.style.opacity = '0';
                      document.body.appendChild(ta);
                      ta.select();
                      copied = document.execCommand('copy');
                      document.body.removeChild(ta);
                    } catch {
                      copied = false;
                    }
                  }
                  if (copied) {
                    showToast(t.toastLinkCopied);
                  }
                  setShowShareAppModal(false);
                }}
                className="col-span-2 flex items-center justify-center gap-2 rounded-2xl border border-[#F5D4BC] bg-[#FFF8F3] px-4 py-3 text-sm font-bold text-[#C2410C] hover:bg-[#FFEDD5] transition-colors cursor-pointer"
              >
                <Copy className="h-4 w-4" />
                <span>{t.copyAppLink}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Viewer + Smooth 60-120fps 3-Slide Swipe + 5-Swipe Ad */}
      {viewerIndex !== null && (
        <StatusViewerModal
          items={activeItems}
          activeIndex={viewerIndex}
          adSeed={adSeed}
          savedIds={savedIdSet}
          savingId={savingId}
          isFullPageAdOpen={showFullPageAd || isNativeAdOpen}
          nativeBannerVisible={nativeBannerVisible}
          onClose={() => {
            setViewerIndex(null);
            rotateScreenAds();
          }}
          onNavigate={(nextIdx) => setViewerIndex(nextIdx)}
          onSwipeStep={recordStatusView}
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
          onNotify={showToast}
        />
      )}

      {/* Contact Us Modal (Sponsorship, Branding, Business & Support on bharattools777@gmail.com) */}
      {showContactUs && (
        <ContactUsModal
          onClose={() => setShowContactUs(false)}
          onNotify={showToast}
        />
      )}

      {/* Smart Notifications & Festival Wishes Modal */}
      {showNotifications && (
        <NotificationsModal
          onClose={() => setShowNotifications(false)}
          onNotify={showToast}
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

      {/* Full-Page 5s Countdown Ad — strictly unskippable during 5s and auto-opens the next photo once done */}
      {showFullPageAd && (
        <RevisitAdModal
          adSeed={adSeed}
          durationSeconds={5}
          autoCloseWhenReady={viewerIndex !== null}
          onComplete={() => {
            const now = Date.now();
            lastAdClosedAtRef.current = now;
            lastActivityAtRef.current = now;
            backStateRef.current.showFullPageAd = false;
            setShowFullPageAd(false);
            rotateScreenAds();
          }}
        />
      )}
    </div>
  );
}
