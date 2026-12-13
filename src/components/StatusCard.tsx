import React, { useEffect, useRef, useState } from 'react';
import { Check, Film, Image as ImageIcon, Play } from 'lucide-react';
import { StatusItem } from '../types';
import { useLanguage } from '../i18n/LanguageContext';

interface StatusCardProps {
  item: StatusItem;
  isSaved: boolean;
  eager?: boolean;
  onOpen: (item: StatusItem) => void;
}

const StatusCardInner: React.FC<StatusCardProps> = ({
  item,
  isSaved,
  eager = false,
  onOpen,
}) => {
  const { t } = useLanguage();
  // 0 = primary thumbUrl, 1 = single retry after fast-fling throttle or previewUrl fallback, 2 = clean icon tile
  const [fallbackStage, setFallbackStage] = useState<0 | 1 | 2>(0);
  const retryTimerRef = useRef<number | null>(null);
  const isSticker = item.kind === 'sticker';
  const isVideo = item.kind === 'video';

  useEffect(() => {
    setFallbackStage(0);
    return () => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [item.id, item.thumbUrl, item.previewUrl]);

  // WhatsApp status photos & stickers are compact (~80KB-600KB): serve crisp original previewUrl directly
  // so grid cards match WhatsApp clarity 1:1! Use HD viewer/thumb only for videos or giant >1.8MB raw files.
  const useOriginalForGrid =
    !item.isRealVideo &&
    Boolean(item.previewUrl) &&
    (!item.size || item.size <= 1_800_000);

  const primarySrc = useOriginalForGrid
    ? item.previewUrl
    : !item.isRealVideo
      ? item.viewerUrl || item.thumbUrl || item.previewUrl
      : item.thumbUrl;

  let gridImageSrc: string | undefined;
  if (fallbackStage === 0) {
    gridImageSrc = primarySrc;
  } else if (fallbackStage === 1) {
    if (item.isRealVideo && item.thumbUrl) {
      gridImageSrc = `${item.thumbUrl}${item.thumbUrl.includes('?') ? '&' : '?'}r=1`;
    } else if (!item.isRealVideo && item.thumbUrl && item.thumbUrl !== primarySrc) {
      gridImageSrc = item.thumbUrl;
    } else if (!item.isRealVideo && item.previewUrl && item.previewUrl !== primarySrc) {
      gridImageSrc = item.previewUrl;
    }
  }

  const handleImageError = () => {
    if (fallbackStage === 0) {
      if (item.isRealVideo && item.thumbUrl) {
        if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          setFallbackStage(1);
        }, 600);
      } else if (
        !item.isRealVideo &&
        ((item.thumbUrl && item.thumbUrl !== primarySrc) ||
          (item.previewUrl && item.previewUrl !== primarySrc))
      ) {
        setFallbackStage(1);
      } else {
        setFallbackStage(2);
      }
    } else {
      setFallbackStage(2);
    }
  };

  return (
    <article className="group relative overflow-hidden rounded-lg bg-white border border-[#F3DDD0] [contain:layout_paint]">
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
        {gridImageSrc ? (
          <img
            src={gridImageSrc}
            alt=""
            referrerPolicy="no-referrer"
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={eager ? 'high' : 'auto'}
            onError={handleImageError}
            className={`h-full w-full ${
              isSticker ? 'object-contain p-1.5' : 'object-cover'
            }`}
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

        {/* Clean Video play badge */}
        {isVideo && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#FFA452_0%,#EA580C_70%,#C2410C_100%)] text-white shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.45),inset_0_-1.5px_3px_rgba(124,45,18,0.45)]">
              <Play className="h-5 w-5 fill-current translate-x-0.5" />
            </span>
          </div>
        )}

        {/* Subtle saved checkmark indicator */}
        {isSaved && (
          <span
            aria-label={t.savedInGallery}
            className="pointer-events-none absolute top-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#EA580C] text-white shadow-xs"
          >
            <Check className="h-3 w-3 stroke-[3]" />
          </span>
        )}
      </div>
    </article>
  );
};

export const StatusCard = React.memo(StatusCardInner);
