/**
 * Sweet, zero-latency Web Audio API UI sound effects for Status Saver.
 * Runs 100% offline with zero network assets and instant playback on Android WebView & PWA.
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedCtx) {
    try {
      sharedCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {
      // Ignore if browser blocks resume
    });
  }
  return sharedCtx;
}

function scheduleTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  startOffset: number,
  duration: number,
  peakGain: number,
  type: OscillatorType = 'sine'
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Sweet, airy ascending chime when the (+) action menu blooms open.
 */
export function playMenuOpenSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    // Soft popping fundamental + warm sparkle triad (C5 -> E5 -> G5)
    scheduleTone(ctx, 490, 560, 0, 0.085, 0.13, 'sine');
    scheduleTone(ctx, 659.25, 680, 0.045, 0.11, 0.12, 'triangle');
    scheduleTone(ctx, 783.99, 880, 0.09, 0.14, 0.11, 'sine');
  } catch {
    // Ignore audio errors
  }
}

/**
 * Sweet, gentle descending tuck sound when the (+) action menu folds back inside.
 */
export function playMenuCloseSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    // Smooth downward cushion (G5 -> D5 -> C5)
    scheduleTone(ctx, 740, 620, 0, 0.075, 0.11, 'sine');
    scheduleTone(ctx, 560, 440, 0.045, 0.11, 0.12, 'triangle');
  } catch {
    // Ignore audio errors
  }
}

/**
 * Crisp sweet confirmation chime when tapping Save / Share / Repost.
 */
export function playActionConfirmSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    scheduleTone(ctx, 660, 880, 0, 0.09, 0.1, 'sine');
    scheduleTone(ctx, 987.77, 1046.5, 0.055, 0.12, 0.08, 'sine');
  } catch {
    // Ignore audio errors
  }
}
