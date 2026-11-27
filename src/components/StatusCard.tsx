import React, { useState } from 'react';
import { Check, Image as ImageIcon, Play, Plus } from 'lucide-react';
import { StatusItem } from '../types';
import { formatDuration } from '../lib/gallerySaver';

interface StatusCardProps {
  item: StatusItem;
  isSaved: boolean;
  onOpen: (item: StatusItem) => void;
}

export const StatusCard: React.FC<StatusCardProps> = ({
  item,
  isSaved,
  onOpen,
}) => {
  const [imgError, setImgError] = useState(false);
  const isSticker = item.kind === 'sticker';
  const isVideo = item.kind === 'video';

  return (
    <article className="group relative overflow-hidden rounded-lg bg-white border border-[#F3DDD0] hover:border-[#FDBA74] transition-colors duration-200">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(item)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(item);
          }
        }}
        className={`relative w-full overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] ${
          isSticker ? 'aspect-square bg-[#FFF9F3]' : 'aspect-[3/4] bg-[#FDECE0]'
        }`}
      >
        {item.isRealVideo ? (
          <video
            src={item.previewUrl}
            muted
            playsInline
            preload="metadata"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : !imgError ? (
          <img
            src={item.previewUrl}
            alt={item.title}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgError(true)}
            className={`h-full w-full transition-transform duration-300 group-hover:scale-[1.03] ${
              isSticker ? 'object-contain p-1' : 'object-cover'
            }`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#FFF1E6] to-[#FFE0C7] p-3 text-center">
            <ImageIcon className="h-6 w-6 text-[#EA580C]" />
            <span className="text-xs font-semibold text-[#7C2D12] line-clamp-2">
              {item.title}
            </span>
          </div>
        )}

        {/* Video play indicator + duration */}
        {isVideo && (
          <>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#FFA452_0%,#EA580C_70%,#C2410C_100%)] text-white shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.45),inset_0_-1.5px_3px_rgba(124,45,18,0.45)]">
                <Play className="h-3.5 w-3.5 fill-current translate-x-0.5" />
              </span>
            </div>
            <span className="pointer-events-none absolute top-1.5 left-1.5 text-[11px] font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] tabular-nums">
              {formatDuration(item.durationSec)}
            </span>
          </>
        )}

        {/* Scrim for legible title on photos & videos */}
        {!isSticker && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
        )}

        {/* Subtle saved checkmark indicator */}
        {isSaved && !isVideo && (
          <span
            aria-label="Saved in Gallery"
            className="pointer-events-none absolute top-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#EA580C] text-white"
          >
            <Check className="h-3 w-3 stroke-[3]" />
          </span>
        )}

        {/* Bottom-left title + Clean Spherical 3D (+) Button (zero side/hanging shadow) */}
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-1.5 p-2">
          <p
            className={`truncate text-xs font-semibold leading-tight ${
              isSticker
                ? 'text-[#3B261A]'
                : 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]'
            }`}
          >
            {item.title}
          </p>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(item);
            }}
            aria-label={`Open ${item.title}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_28%,#FFB066_0%,#F26314_56%,#B83B08_100%)] text-white shadow-[inset_0_2px_3px_rgba(255,255,255,0.5),inset_0_-2px_4px_rgba(124,45,18,0.5)] hover:brightness-105 active:scale-95 transition-transform cursor-pointer"
          >
            <Plus className="h-4 w-4 stroke-[2.8]" />
          </button>
        </div>
      </div>
    </article>
  );
};
