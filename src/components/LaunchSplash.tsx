import React, { useCallback, useEffect, useRef, useState } from 'react';

interface LaunchSplashProps {
  onComplete: () => void;
}

type SplashPhase = 'assembling' | 'locked' | 'exiting';

export const LaunchSplash: React.FC<LaunchSplashProps> = ({ onComplete }) => {
  const [phase, setPhase] = useState<SplashPhase>('assembling');
  const [fastExit, setFastExit] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const completedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const finishSplash = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    clearTimers();
    onComplete();
  }, [clearTimers, onComplete]);

  useEffect(() => {
    // Pre-decode the high-res brand icon immediately so crossfade lock-in at 1180ms has zero flash
    const preloadImg = new Image();
    preloadImg.src = '/status-saver-logo.png';
    if (typeof preloadImg.decode === 'function') {
      preloadImg.decode().catch(() => {});
    }

    // 4 overlapping 3D layers settle by 1180ms -> lock + halo + diagonal sheen -> 2600ms zoom-out curtain exit -> 3000ms complete
    const lockTimer = window.setTimeout(() => setPhase('locked'), 1180);
    const exitTimer = window.setTimeout(() => setPhase('exiting'), 2600);
    const doneTimer = window.setTimeout(() => finishSplash(), 3000);
    timersRef.current = [lockTimer, exitTimer, doneTimer];

    return () => {
      clearTimers();
    };
  }, [clearTimers, finishSplash]);

  // Smooth 180ms zoom-out fade when user taps anywhere to skip early
  const handleTapSkip = useCallback(() => {
    if (completedRef.current || phase === 'exiting') return;
    clearTimers();
    setFastExit(true);
    setPhase('exiting');
    const skipDoneTimer = window.setTimeout(() => finishSplash(), 180);
    timersRef.current = [skipDoneTimer];
  }, [clearTimers, finishSplash, phase]);

  const isLockedOrExiting = phase === 'locked' || phase === 'exiting';
  const isExiting = phase === 'exiting';
  const exitDurationClass = fastExit ? 'duration-[180ms]' : 'duration-[400ms]';

  return (
    <div
      role="presentation"
      onClick={handleTapSkip}
      className={`fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#B33506] via-[#EA580C] to-[#FF7A18] text-white cursor-pointer select-none transition-opacity ease-out ${exitDurationClass} ${
        isExiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Breathing warm studio aura behind the assembling icon (pure radial-gradient, zero GPU blur cost) */}
      <div
        aria-hidden="true"
        className="splash-aura-glow pointer-events-none absolute h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(255,242,224,0.28)_0%,rgba(255,242,224,0.08)_46%,rgba(255,242,224,0)_74%)]"
      />

      {/* Cinematic zoom-out curtain stage on exit */}
      <div
        className={`relative flex flex-col items-center text-center px-6 transition-transform ease-[cubic-bezier(0.22,1,0.36,1)] ${exitDurationClass} ${
          isExiting ? 'scale-[1.08]' : 'scale-100'
        }`}
      >
        {/* 3D Perspective Stage for 4-Part Overlapping Spring Logo Assembly */}
        <div className="splash-stage-3d relative flex items-center justify-center">
          {/* Expanding radial light halo ring on final lock-in */}
          <div
            aria-hidden="true"
            className="splash-halo-ring pointer-events-none absolute h-[132px] w-[132px] sm:h-[144px] sm:w-[144px] rounded-[34px] border-2 border-[#FFF3E0]/75"
          />

          {/* Dedicated GPU-only soft ground shadow (pure radial-gradient, zero blur filter) */}
          <div
            aria-hidden="true"
            className="splash-ground-shadow pointer-events-none absolute -bottom-4 h-7 w-[118px] sm:w-[130px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(92,22,0,0.46)_0%,rgba(92,22,0,0.18)_52%,rgba(92,22,0,0)_76%)]"
          />

          {/* Assembling 4-Part Logo Lock Container */}
          <div className="splash-logo-lock relative h-[122px] w-[122px] sm:h-[134px] sm:w-[134px]">
            {/* PART 1 (Bottom Layer): Glossy Saffron Rounded-Square Base Tile */}
            <div className="splash-layer-1 absolute inset-0">
              <svg viewBox="0 0 200 200" className="h-full w-full">
                <defs>
                  <linearGradient id="ssBaseGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FF960A" />
                    <stop offset="52%" stopColor="#EA580C" />
                    <stop offset="100%" stopColor="#C23A04" />
                  </linearGradient>
                  <linearGradient id="ssBaseHighlight" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
                    <stop offset="46%" stopColor="#FFFFFF" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="ssBaseRim" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FFE8CC" stopOpacity="0.58" />
                    <stop offset="100%" stopColor="#8F2600" stopOpacity="0.35" />
                  </linearGradient>
                </defs>
                <rect x="4" y="4" width="192" height="192" rx="46" fill="url(#ssBaseGrad)" />
                <rect
                  x="5.5"
                  y="5.5"
                  width="189"
                  height="189"
                  rx="44.5"
                  fill="url(#ssBaseHighlight)"
                  stroke="url(#ssBaseRim)"
                  strokeWidth="2.4"
                />
              </svg>
            </div>

            {/* PART 2 (2nd Layer): Exact 5-Arc WhatsApp Status Ring with subtle inset depth */}
            <div className="splash-layer-2 absolute inset-0">
              <svg viewBox="0 0 200 200" className="h-full w-full">
                <defs>
                  <linearGradient id="ssRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FF7A18" />
                    <stop offset="100%" stopColor="#B83300" />
                  </linearGradient>
                </defs>
                <g
                  fill="none"
                  stroke="#7A1D00"
                  strokeWidth="8.6"
                  strokeLinecap="round"
                  opacity="0.24"
                  transform="translate(0, 2.5)"
                >
                  <path d="M 30 93 A 70 70 0 0 1 94 30" />
                  <path d="M 106 30 A 70 70 0 0 1 170 93" />
                  <path d="M 170 106 A 70 70 0 0 1 106 170" />
                  <path d="M 94 170 A 70 70 0 0 1 70 163" />
                  <path d="M 38 133 A 70 70 0 0 1 30 106" />
                </g>
                <g
                  fill="none"
                  stroke="url(#ssRingGrad)"
                  strokeWidth="8.2"
                  strokeLinecap="round"
                >
                  <path d="M 30 93 A 70 70 0 0 1 94 30" />
                  <path d="M 106 30 A 70 70 0 0 1 170 93" />
                  <path d="M 170 106 A 70 70 0 0 1 106 170" />
                  <path d="M 94 170 A 70 70 0 0 1 70 163" />
                  <path d="M 38 133 A 70 70 0 0 1 30 106" />
                </g>
                <g
                  fill="none"
                  stroke="rgba(255,224,190,0.48)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                >
                  <path d="M 31 90 A 71 71 0 0 1 92 29" />
                  <path d="M 108 29 A 71 71 0 0 1 169 90" />
                </g>
              </svg>
            </div>

            {/* PART 3 (3rd Layer): Glossy 3D White Speech Bubble */}
            <div className="splash-layer-3 absolute inset-0">
              <svg viewBox="0 0 200 200" className="h-full w-full">
                <defs>
                  <radialGradient id="ssBubbleGrad" cx="38%" cy="28%" r="74%">
                    <stop offset="0%" stopColor="#FFFFFF" />
                    <stop offset="70%" stopColor="#F5F7FB" />
                    <stop offset="100%" stopColor="#D7DFEB" />
                  </radialGradient>
                </defs>
                <path
                  d="M 100 42 C 132 42 158 67.5 158 99.5 C 158 131.5 132 157 100 157 C 89.2 157 79.2 154.2 70.6 149.3 L 48.2 157.5 C 45.2 158.6 42.4 155.8 43.5 152.8 L 51.4 130.8 C 45.5 121.8 42 111.1 42 99.5 C 42 67.5 68 42 100 42 Z"
                  fill="#7A1D00"
                  opacity="0.22"
                  transform="translate(0, 4.5)"
                />
                <path
                  d="M 100 42 C 132 42 158 67.5 158 99.5 C 158 131.5 132 157 100 157 C 89.2 157 79.2 154.2 70.6 149.3 L 48.2 157.5 C 45.2 158.6 42.4 155.8 43.5 152.8 L 51.4 130.8 C 45.5 121.8 42 111.1 42 99.5 C 42 67.5 68 42 100 42 Z"
                  fill="url(#ssBubbleGrad)"
                />
                <ellipse cx="90" cy="60" rx="28" ry="11" fill="#FFFFFF" opacity="0.8" />
              </svg>
            </div>

            {/* PART 4 (Top Layer): Pixel-Matched Solid Filled 3D Download Arrow + Thick Rounded U-Tray */}
            <div className="splash-layer-4 absolute inset-0">
              <svg viewBox="0 0 200 200" className="h-full w-full">
                <defs>
                  <linearGradient id="ssArrowFill" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#FF8814" />
                    <stop offset="55%" stopColor="#EA580C" />
                    <stop offset="100%" stopColor="#C73B04" />
                  </linearGradient>
                </defs>
                <g opacity="0.2" transform="translate(0, 2.5)">
                  <path
                    d="M 96.5 65.5 L 103.5 65.5 C 105.7 65.5 107.2 67 107.2 69.2 L 107.2 91.5 L 115.2 91.5 C 118.4 91.5 119.9 95.3 117.6 97.6 L 102.7 112.9 C 101.2 114.4 98.8 114.4 97.3 112.9 L 82.4 97.6 C 80.1 95.3 81.6 91.5 84.8 91.5 L 92.8 91.5 L 92.8 69.2 C 92.8 67 94.3 65.5 96.5 65.5 Z"
                    fill="#7A1D00"
                  />
                  <path
                    d="M 73.5 115 L 73.5 121.2 C 73.5 124.8 76.4 127.5 80 127.5 L 120 127.5 C 123.6 127.5 126.5 124.8 126.5 121.2 L 126.5 115"
                    fill="none"
                    stroke="#7A1D00"
                    strokeWidth="8.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>

                <path
                  d="M 96.5 65.5 L 103.5 65.5 C 105.7 65.5 107.2 67 107.2 69.2 L 107.2 91.5 L 115.2 91.5 C 118.4 91.5 119.9 95.3 117.6 97.6 L 102.7 112.9 C 101.2 114.4 98.8 114.4 97.3 112.9 L 82.4 97.6 C 80.1 95.3 81.6 91.5 84.8 91.5 L 92.8 91.5 L 92.8 69.2 C 92.8 67 94.3 65.5 96.5 65.5 Z"
                  fill="url(#ssArrowFill)"
                  stroke="#B83400"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
                <rect x="95.2" y="67.2" width="9.6" height="2.6" rx="1.3" fill="#FFD6A5" opacity="0.55" />

                <path
                  d="M 73.5 115 L 73.5 121.2 C 73.5 124.8 76.4 127.5 80 127.5 L 120 127.5 C 123.6 127.5 126.5 124.8 126.5 121.2 L 126.5 115"
                  fill="none"
                  stroke="url(#ssArrowFill)"
                  strokeWidth="8.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M 73.5 115 L 73.5 121.2 C 73.5 124.8 76.4 127.5 80 127.5 L 120 127.5 C 123.6 127.5 126.5 124.8 126.5 121.2 L 126.5 115"
                  fill="none"
                  stroke="#B83400"
                  strokeWidth="8.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.22"
                />
              </svg>
            </div>

            {/* Seamless Final Lock-In into Pre-Decoded High-Res App Icon + Diagonal Gloss Sheen */}
            <div
              className={`pointer-events-none absolute inset-[2px] overflow-hidden rounded-[27px] sm:rounded-[30px] ring-2 ring-white/45 transition-opacity duration-300 ease-out ${
                isLockedOrExiting && imgLoaded && !imgFailed ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {!imgFailed && (
                <img
                  src="/status-saver-logo.png"
                  alt=""
                  width={512}
                  height={512}
                  decoding="async"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  onLoad={() => setImgLoaded(true)}
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              )}
              <div
                aria-hidden="true"
                className="splash-logo-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/60 to-transparent"
              />
            </div>
          </div>
        </div>

        {/* Crisp Brand Title & Attribution */}
        <h1 className="splash-title-in mt-7 text-[25px] sm:text-[28px] font-extrabold tracking-[0.03em] text-white">
          Status Saver
        </h1>
        <p className="splash-sub-in mt-1.5 text-xs sm:text-[13px] font-medium tracking-[0.04em] text-white/88">
          Powered By Bharat Tools
        </p>

        {/* Ultra-thin warm hairline shimmer bar gliding across the 3-second hold */}
        <div
          aria-hidden="true"
          className="splash-hairline-track mt-5 h-[2.5px] w-16 overflow-hidden rounded-full bg-white/22"
        >
          <div className="splash-hairline-fill h-full w-full rounded-full bg-gradient-to-r from-white/75 via-white to-[#FFE4C4]" />
        </div>
      </div>
    </div>
  );
};
