import React, { useEffect, useState } from 'react';
import { Check, Film, Image as ImageIcon, Play, Plus } from 'lucide-react';
import { StatusItem } from '../types';

interface StatusCardProps {
  item: StatusItem;
  isSaved: boolean;
  onOpen: (item: StatusItem) => void;
}

const StatusCardInner: React.FC<StatusCardProps> = ({
  item,
  isSaved,
  onOpen,
}) => {
  const [imgError, setImgError] = useState(false);
  const isSticker = item.kind === 'sticker';
  const isVideo = item.kind === 'video';

  useEffect(() => {
    setImgError(false);
  }, [item.id, item.thumbUrl, item.previewUrl]);

  const gridImageSrc = item.thumbUrl || (!item.isRealVideo ? item.previewUrl : undefined);

  return (
    <article
      style={{ contentVisibility: 'auto', containIntrinsicSize: '180px 240px' }}
      className="group relative overflow-hidden rounded-lg bg-white border border-[#F3DDD0] hover:border-[#FDBA74] transition-colors duration-150"
    >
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
        {gridImageSrc && !imgError ? (
          <img
            src={gridImageSrc}
            alt=""
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onError={() => setImgError(true)}
            className={`h-full w-full ${
              isSticker ? 'object-contain p-1.5' : 'object-cover'
            }`}
          />
        ) : item.isRealVideo ? (
          <video
            src={`${item.previewUrl}#t=0.1`}
            muted
            playsInline
            preload="metadata"
            className="h-full w-full bg-[#1C1410] object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FFF1E6] to-[#FFE0C7]">
            {isVideo ? (
              <Film className="h-6 w-6 text-[#EA580C]" />
            ) : (
              <ImageIcon className="h-6 w-6 text-[#EA580C]" />
            )}
          </div>
        )}

        {/* Clean Video play badge (zero filename or dark shadow clutter) */}
        {isVideo && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#FFA452_0%,#EA580C_70%,#C2410C_100%)] text-white shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.45),inset_0_-1.5px_3px_rgba(124,45,18,0.45)]">
              <Play className="h-4 w-4 fill-current translate-x-0.5" />
            </span>
          </div>
        )}

        {/* Subtle saved checkmark indicator */}
        {isSaved && (
          <span
            aria-label="Saved in Gallery"
            className="pointer-events-none absolute top-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#EA580C] text-white"
          >
            <Check className="h-3 w-3 stroke-[3]" />
          </span>
        )}

        {/* Clean corner (+) button — zero filenames anywhere */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(item);
          }}
          aria-label="Open status"
          className="absolute bottom-2 right-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_28%,#FFB066_0%,#F26314_56%,#B83B08_100%)] text-white shadow-[inset_0_2px_3px_rgba(255,255,255,0.5),inset_0_-2px_4px_rgba(124,45,18,0.5)] active:scale-95 transition-transform cursor-pointer"
        >
          <Plus className="h-4 w-4 stroke-[2.8]" />
        </button>
      </div>
    </article>
  );
};

export const StatusCard = React.memo(StatusCardInner);
