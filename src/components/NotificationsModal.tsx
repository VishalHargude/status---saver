import React, { useEffect, useState } from 'react';
import { Bell, BellRing, Sparkles, X } from 'lucide-react';
import { getTodayOrUpcomingFestival } from '../data/festivals';
import { useLanguage } from '../i18n/LanguageContext';

interface NotificationsModalProps {
  onClose: () => void;
  onNotify: (msg: string) => void;
}

interface NativeNotifPrefs {
  granted: boolean;
  unseenEnabled: boolean;
  festivalEnabled: boolean;
}

const LOCAL_PREFS_KEY = 'status_saver_notif_prefs_v1';

function readInitialPrefs(): NativeNotifPrefs {
  if (typeof window !== 'undefined') {
    const bridge = window.AndroidStatusBridge;
    if (bridge && typeof bridge.getNotificationPrefsJson === 'function') {
      try {
        const parsed = JSON.parse(bridge.getNotificationPrefsJson() || '{}');
        return {
          granted: Boolean(parsed.granted),
          unseenEnabled: parsed.unseenEnabled !== false,
          festivalEnabled: parsed.festivalEnabled !== false,
        };
      } catch {
        // fallback below
      }
    }
    try {
      const raw = localStorage.getItem(LOCAL_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          granted: typeof Notification !== 'undefined' && Notification.permission === 'granted',
          unseenEnabled: parsed.unseenEnabled !== false,
          festivalEnabled: parsed.festivalEnabled !== false,
        };
      }
    } catch {
      // ignore
    }
  }
  return {
    granted:
      typeof window !== 'undefined' &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted',
    unseenEnabled: true,
    festivalEnabled: true,
  };
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({ onClose, onNotify }) => {
  const { langCode } = useLanguage();
  const isMr = langCode === 'mr';
  const isHi = langCode === 'hi';
  const [prefs, setPrefs] = useState<NativeNotifPrefs>(() => readInitialPrefs());
  const isNative = Boolean(
    typeof window !== 'undefined' && window.AndroidStatusBridge?.setNotificationPrefs
  );
  const previewFestival = getTodayOrUpcomingFestival();

  useEffect(() => {
    const handleNativePrefs = (event: Event) => {
      const custom = event as CustomEvent<Partial<NativeNotifPrefs>>;
      if (!custom.detail) return;
      setPrefs((prev) => ({
        granted: typeof custom.detail.granted === 'boolean' ? custom.detail.granted : prev.granted,
        unseenEnabled:
          typeof custom.detail.unseenEnabled === 'boolean'
            ? custom.detail.unseenEnabled
            : prev.unseenEnabled,
        festivalEnabled:
          typeof custom.detail.festivalEnabled === 'boolean'
            ? custom.detail.festivalEnabled
            : prev.festivalEnabled,
      }));
    };

    window.addEventListener('native-notification-prefs', handleNativePrefs);
    return () => window.removeEventListener('native-notification-prefs', handleNativePrefs);
  }, []);

  const persistPrefs = (nextUnseen: boolean, nextFestival: boolean) => {
    setPrefs((prev) => ({ ...prev, unseenEnabled: nextUnseen, festivalEnabled: nextFestival }));
    const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
    if (bridge && typeof bridge.setNotificationPrefs === 'function') {
      bridge.setNotificationPrefs(nextUnseen, nextFestival);
    }
    try {
      localStorage.setItem(
        LOCAL_PREFS_KEY,
        JSON.stringify({ unseenEnabled: nextUnseen, festivalEnabled: nextFestival })
      );
    } catch {
      // ignore
    }
  };

  const handleRequestPermission = async () => {
    const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
    if (bridge && typeof bridge.requestNotificationPermission === 'function') {
      bridge.requestNotificationPermission();
      return;
    }
    if (typeof Notification !== 'undefined' && typeof Notification.requestPermission === 'function') {
      try {
        const res = await Notification.requestPermission();
        setPrefs((prev) => ({ ...prev, granted: res === 'granted' }));
        onNotify(
          res === 'granted'
            ? isMr
              ? 'नोटिफिकेशन्स सुरू झाले आहेत!'
              : 'Notifications enabled!'
            : isMr
              ? 'ब्राउझर सेटिंग्जमधून नोटिफिकेशन्स सुरू करा.'
              : 'Enable notifications in browser settings.'
        );
      } catch {
        // ignore
      }
    }
  };

  const handlePreview = (kind: 'status' | 'festival') => {
    const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
    if (bridge && typeof bridge.sendPreviewNotification === 'function') {
      if (!prefs.granted) {
        bridge.requestNotificationPermission?.();
        return;
      }
      const sent = bridge.sendPreviewNotification(kind);
      if (sent) {
        onNotify(
          kind === 'festival'
            ? isMr
              ? 'सणाच्या शुभेच्छांचे नोटिफिकेशन पाठवले आहे — वर चेक करा!'
              : 'Festival greeting notification sent — check your shade!'
            : isMr
              ? "Don't Miss Status नोटिफिकेशन पाठवले आहे — वर चेक करा!"
              : "Don't Miss Status alert sent — check your notification shade!"
        );
      }
      return;
    }

    onNotify(
      isMr
        ? 'Android अ‍ॅपमध्ये हे नोटिफिकेशन थेट फोनच्या नोटिफिकेशन बारमध्ये दिसेल!'
        : 'Install the Android app to receive live phone notifications!'
    );
  };

  const heading = isMr ? 'नोटिफिकेशन्स व शुभेच्छा' : isHi ? 'नोटिफिकेशन और शुभकामनाएँ' : 'Smart Notifications';
  const subheading = isMr
    ? 'न पाहिलेले स्टेटस अलर्ट आणि सुंदर सणांच्या शुभेच्छा'
    : isHi
      ? 'अनदेखे स्टेटस अलर्ट और सुंदर त्योहार शुभकामनाएँ'
      : 'Unseen status reminders & festive greetings';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-[#F5D4BC] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Bhagwa Header */}
        <div className="relative bg-gradient-to-r from-[#EA580C] to-[#C2410C] px-5 py-4 text-white">
          <div className="flex items-center gap-3 pr-8">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/20">
              <BellRing className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-extrabold leading-tight">{heading}</h2>
              <p className="mt-0.5 text-xs text-white/90">{subheading}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Permission banner when disabled */}
          {!prefs.granted && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#9A3412]">
                  {isMr ? 'नोटिफिकेशन्स बंद आहेत' : 'Notifications are turned off'}
                </p>
                <p className="mt-0.5 text-[11px] text-[#7C2D12]">
                  {isMr
                    ? 'न पाहिलेले स्टेटस व सणांच्या शुभेच्छांसाठी परवानगी द्या.'
                    : 'Allow alerts for unseen statuses & festival wishes.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRequestPermission}
                className="shrink-0 rounded-xl bg-[#EA580C] px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#C2410C] active:scale-95 transition-all cursor-pointer"
              >
                {isMr ? 'सुरू करा' : 'Allow'}
              </button>
            </div>
          )}

          {/* Toggle 1: Don't Miss Status Alerts */}
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-[#F5E2D3] bg-[#FFFBF7] p-3.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FFEDD5] text-[#EA580C]">
                <Bell className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#1C1410]">
                  {isMr ? "Don't Miss Status अलर्ट्स" : "Don't Miss Status Alerts"}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#6B5446]">
                  {isMr
                    ? 'तुम्ही न पाहिलेल्या स्टेटसची संख्या आणि फोटो प्रिव्ह्यू २४ तासांत गायब होण्याआधी कळेल.'
                    : 'Get exact count & preview of unseen statuses before they vanish in 24 hours.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.unseenEnabled}
              onClick={() => persistPrefs(!prefs.unseenEnabled, prefs.festivalEnabled)}
              className={`relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                prefs.unseenEnabled ? 'bg-[#EA580C]' : 'bg-[#D6C7BC]'
              }`}
            >
              <span
                className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow-xs transition-transform ${
                  prefs.unseenEnabled ? 'translate-x-5.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Toggle 2: Festival Wishes */}
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-[#F5E2D3] bg-[#FFFBF7] p-3.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#D97706]">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#1C1410]">
                  {isMr ? 'सणांच्या सुंदर शुभेच्छा' : 'Festival Wishes & Cards'}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#6B5446]">
                  {isMr
                    ? 'दिवाळी, गुढीपाडवा, गणेशोत्सव, होळी, शिवजयंती व सर्व सणांना सुंदर शुभेच्छा कार्ड मिळेल.'
                    : 'Receive festive greeting cards on Diwali, Gudhi Padwa, Ganesh Chaturthi, Holi & more.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.festivalEnabled}
              onClick={() => persistPrefs(prefs.unseenEnabled, !prefs.festivalEnabled)}
              className={`relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                prefs.festivalEnabled ? 'bg-[#EA580C]' : 'bg-[#D6C7BC]'
              }`}
            >
              <span
                className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow-xs transition-transform ${
                  prefs.festivalEnabled ? 'translate-x-5.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Mini preview of upcoming festival greeting card */}
          <div
            className={`rounded-2xl bg-gradient-to-r ${previewFestival.gradientClass} p-3.5 text-center text-white shadow-sm ring-1 ring-amber-300/40`}
          >
            <p className="text-[10px] font-bold tracking-wider text-amber-200">
              {previewFestival.badge}
            </p>
            <p className="mt-1 text-sm font-extrabold">{previewFestival.headline}</p>
            <p className="mt-0.5 text-[11px] text-amber-100/95">{previewFestival.wishMarathi}</p>
          </div>

          {/* Instant Test / Preview Buttons (Native APK) */}
          {isNative && (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handlePreview('status')}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#F5D4BC] bg-[#FFF7ED] px-3 py-2.5 text-xs font-bold text-[#C2410C] hover:bg-[#FFEDD5] active:scale-[0.98] transition-all cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5 shrink-0" />
                <span>{isMr ? 'स्टेटस अलर्ट पहा' : 'Test Status Alert'}</span>
              </button>
              <button
                type="button"
                onClick={() => handlePreview('festival')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#EA580C] px-3 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#C2410C] active:scale-[0.98] transition-all cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>{isMr ? 'शुभेच्छा कार्ड पहा' : 'Preview Wish Card'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
