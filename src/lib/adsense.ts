declare global {
  interface Window {
    adsbygoogle?: Record<string, unknown>[];
  }
}

export const ADSENSE_CLIENT = (
  import.meta.env.VITE_ADSENSE_CLIENT || 'ca-pub-9124179274908260'
).trim();

export const ADSENSE_SLOTS = {
  bottom: (import.meta.env.VITE_ADSENSE_SLOT_BOTTOM || '7752946948').trim(),
  infeed: (import.meta.env.VITE_ADSENSE_SLOT_INFEED || '7752946948').trim(),
  interstitial: (import.meta.env.VITE_ADSENSE_SLOT_INTERSTITIAL || '7752946948').trim(),
  exit: (import.meta.env.VITE_ADSENSE_SLOT_EXIT || '7752946948').trim(),
};

export function isAdSenseConfigured(slotId?: string): boolean {
  const validClient =
    /^ca-pub-\d{10,20}$/.test(ADSENSE_CLIENT) && !ADSENSE_CLIENT.includes('XXXX');
  const validSlot = Boolean(slotId && /^\d{6,20}$/.test(slotId));
  return validClient && validSlot;
}

let scriptInjected = false;

export function ensureAdSenseScriptLoaded(): void {
  if (scriptInjected || typeof document === 'undefined') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (!/^ca-pub-\d{10,20}$/.test(ADSENSE_CLIENT)) return;

  scriptInjected = true;

  if (!document.querySelector('meta[name="google-adsense-account"]')) {
    const meta = document.createElement('meta');
    meta.name = 'google-adsense-account';
    meta.content = ADSENSE_CLIENT;
    document.head.appendChild(meta);
  }

  const existingScript = document.querySelector(
    'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'
  );
  if (!existingScript) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADSENSE_CLIENT)}`;
    script.crossOrigin = 'anonymous';
    script.onerror = () => {
      scriptInjected = false;
      script.remove();
    };
    document.head.appendChild(script);
  }
}
