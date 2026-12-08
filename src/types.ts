export type MediaKind = 'image' | 'video' | 'sticker';
export type TabKey = 'images' | 'videos' | 'stickers';

export interface StatusItem {
  id: string;
  name: string;
  title: string;
  kind: MediaKind;
  mimeType: string;
  size: number;
  createdAt: number;
  previewUrl: string;
  viewerUrl?: string;
  thumbUrl?: string;
  durationSec?: number;
  isRealVideo?: boolean;
  blob?: Blob;
  savedAt?: number;
  savedToGallery?: boolean;
}
