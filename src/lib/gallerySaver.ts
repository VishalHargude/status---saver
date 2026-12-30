import { MediaKind, StatusItem } from '../types';

export interface NativeWhatsAppStatusPayload {
  id?: string;
  name: string;
  url: string;
  viewUrl?: string;
  thumbUrl?: string;
  mimeType?: string;
  size?: number;
  createdAt?: number;
  durationSec?: number;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
    }) => Promise<FileSystemDirectoryHandle>;
    AndroidStatusBridge?: {
      getStatusesJson?: () => string;
      requestFolderPermission?: () => void;
      refreshStatuses?: () => void;
      hasFolderPermission?: () => boolean;
      isFolderPickerOpen?: () => boolean;
      setFullscreenMode?: (enabled: boolean) => void;
      exitApp?: () => void;
      saveStatusToGallery?: (virtualUrl: string, filename: string, mimeType: string) => boolean;
      shareStatus?: (
        virtualUrl: string,
        filename: string,
        mimeType: string,
        whatsappOnly: boolean
      ) => boolean;
      shareAppLink?: (title: string, text: string) => boolean;
      openEmailComposer?: (toEmail: string, subject: string, body: string) => boolean;
      hasNativeBannerAd?: () => boolean;
      hasNativeViewerAd?: () => boolean;
      showNativeViewerAd?: (
        leftCss: number,
        topCss: number,
        widthCss: number,
        heightCss: number,
        viewportW: number,
        viewportH: number,
        adIndex: number
      ) => boolean;
      hideNativeViewerAd?: () => void;
      showInterstitialAd?: () => boolean;
      isInterstitialShowing?: () => boolean;
      setBottomBannerSuppressed?: (suppressed: boolean) => void;
      setInlineAdSlots?: (headerHeightCss: number, dpr: number, slotsJson: string) => void;
      setInlineAdsSuppressed?: (suppressed: boolean) => void;
      onWebScroll?: (scrollYCss: number, dpr: number) => void;
      getNotificationPrefsJson?: () => string;
      requestNotificationPermission?: () => void;
      setNotificationPrefs?: (unseenEnabled: boolean, festivalEnabled: boolean) => void;
      sendPreviewNotification?: (kind: 'status' | 'festival') => boolean;
    };
    __nativeAdMobBannerLoaded?: boolean;
    __nativeAdMobInlineLoaded?: boolean;
    __nativeAdMobViewerLoaded?: boolean;
    __syncInlineAdSlots?: () => void;
    __handleAppBack?: () => boolean;
    __onAppRevisit?: (awayMs: number) => void;
    __onPostShareReturn?: () => void;
    __onNativeInterstitialClosed?: () => void;
    __onNativeInterstitialFailed?: () => void;
  }
  interface FileSystemDirectoryHandle {
    queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
    requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  }
}

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'jpe', 'png', 'gif', 'avif', 'heic', 'heif', 'bmp', 'jfif', 'tif', 'tiff']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', '3gp', '3gpp', 'm4v', 'mkv', 'avi', 'mpeg', 'mpg', 'ts', 'm2ts', 'flv', 'ogv']);
const STICKER_EXT = new Set(['webp']);

export function normalizeNativeStatuses(
  rawList: NativeWhatsAppStatusPayload[]
): StatusItem[] {
  const items: StatusItem[] = [];
  for (const entry of rawList) {
    if (!entry?.name || !entry?.url || entry.name.startsWith('.nomedia')) continue;
    const kind = classifyStatusFile(entry.name, entry.mimeType ?? '');
    if (!kind) continue;
    const rawMime = (entry.mimeType || '').trim().toLowerCase();
    const normalizedMime =
      kind === 'video'
        ? rawMime.startsWith('video/')
          ? rawMime
          : 'video/mp4'
        : kind === 'sticker'
          ? rawMime.startsWith('image/')
            ? rawMime
            : 'image/webp'
          : rawMime.startsWith('image/')
            ? rawMime
            : 'image/jpeg';

    items.push({
      id: entry.id || `native_${entry.name}_${entry.createdAt ?? 0}`,
      name: entry.name,
      title: entry.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '),
      kind,
      mimeType: normalizedMime,
      size: entry.size ?? 0,
      durationSec: entry.durationSec,
      createdAt: entry.createdAt ?? Date.now(),
      previewUrl: entry.url,
      viewerUrl: entry.viewUrl,
      thumbUrl: entry.thumbUrl,
      isRealVideo: kind === 'video',
    });
  }
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export function readNativeAndroidStatuses(): StatusItem[] | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.AndroidStatusBridge;
  if (!bridge || typeof bridge.getStatusesJson !== 'function') return null;
  try {
    const json = bridge.getStatusesJson();
    if (!json) return [];
    const parsed = JSON.parse(json) as NativeWhatsAppStatusPayload[];
    if (!Array.isArray(parsed)) return [];
    return normalizeNativeStatuses(parsed);
  } catch {
    return null;
  }
}

export function supportsAutoFolderAccess(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export function formatDuration(seconds?: number): string {
  if (!seconds) return '0:15';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function classifyStatusFile(name: string, mimeType: string): MediaKind | null {
  const trimmedName = name.trim();
  const ext = trimmedName.includes('.')
    ? trimmedName.split('.').pop()?.toLowerCase() ?? ''
    : '';
  const mime = (mimeType || '').trim().toLowerCase();

  if (STICKER_EXT.has(ext) || mime === 'image/webp') return 'sticker';
  if (
    VIDEO_EXT.has(ext) ||
    mime.startsWith('video/') ||
    mime === 'application/mp4' ||
    mime === 'audio/mp4'
  ) {
    return 'video';
  }
  if (IMAGE_EXT.has(ext) || mime.startsWith('image/')) return 'image';
  return null;
}

export async function pickWhatsAppStatusesFolder(): Promise<FileSystemDirectoryHandle | null> {
  if (!window.showDirectoryPicker) return null;
  try {
    return await window.showDirectoryPicker({
      id: 'whatsapp-statuses-watcher',
      mode: 'read',
    });
  } catch {
    return null;
  }
}

export async function verifyReadPermission(
  handle: FileSystemDirectoryHandle,
  interactive = false
): Promise<boolean> {
  try {
    if (handle.queryPermission) {
      const current = await handle.queryPermission({ mode: 'read' });
      if (current === 'granted') return true;
    }
    if (interactive && handle.requestPermission) {
      const requested = await handle.requestPermission({ mode: 'read' });
      return requested === 'granted';
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Automatically reads all viewed WhatsApp status photos, videos, and stickers
 * directly from the linked .Statuses folder.
 */
export async function scanWhatsAppStatusesFolder(
  handle: FileSystemDirectoryHandle
): Promise<StatusItem[]> {
  const items: StatusItem[] = [];
  for await (const entry of handle.values()) {
    if (entry.kind !== 'file') continue;
    const fileHandle = entry as FileSystemFileHandle;
    const file = await fileHandle.getFile();
    if (file.name.startsWith('.nomedia')) continue;
    const kind = classifyStatusFile(file.name, file.type);
    if (!kind) continue;

    items.push({
      id: `wa_${file.name}_${file.size}_${file.lastModified}`,
      name: file.name,
      title: file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '),
      kind,
      mimeType:
        file.type ||
        (kind === 'video' ? 'video/mp4' : kind === 'sticker' ? 'image/webp' : 'image/jpeg'),
      size: file.size,
      createdAt: file.lastModified || Date.now(),
      previewUrl: URL.createObjectURL(file),
      isRealVideo: kind === 'video',
      blob: file,
    });
  }
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export function scanFolderFileList(files: FileList): StatusItem[] {
  const items: StatusItem[] = [];
  Array.from(files).forEach((file) => {
    if (file.name.startsWith('.nomedia')) return;
    const kind = classifyStatusFile(file.name, file.type);
    if (!kind) return;
    items.push({
      id: `wa_${file.name}_${file.size}_${file.lastModified}`,
      name: file.name,
      title: file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '),
      kind,
      mimeType:
        file.type ||
        (kind === 'video' ? 'video/mp4' : kind === 'sticker' ? 'image/webp' : 'image/jpeg'),
      size: file.size,
      createdAt: file.lastModified || Date.now(),
      previewUrl: URL.createObjectURL(file),
      isRealVideo: kind === 'video',
      blob: file,
    });
  });
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

function sanitizeFilenameSegment(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '_');

  // Skip raw WhatsApp random hex hashes or generic auto-IDs
  if (
    !cleaned ||
    /^[a-f0-9]{10,}$/i.test(cleaned) ||
    /^(img|vid|wa|status|whatsapp|video|image|sticker)[_-]?\d*$/i.test(cleaned)
  ) {
    return '';
  }

  return cleaned.slice(0, 32).replace(/_+$/, '');
}

function resolveMediaExtension(item: StatusItem, blobType?: string): string {
  const mime = (blobType || item.mimeType || '').toLowerCase();
  const rawExt = item.name.includes('.')
    ? item.name.split('.').pop()?.toLowerCase() ?? ''
    : '';

  if (item.kind === 'video') {
    if (mime.includes('webm')) return 'webm';
    if (mime.includes('quicktime')) return 'mov';
    if (mime.includes('3gpp')) return '3gp';
    if (mime.includes('m4v')) return 'm4v';
    if (VIDEO_EXT.has(rawExt)) return rawExt;
    return 'mp4';
  }

  if (item.kind === 'sticker') {
    if (mime === 'image/webp' || rawExt === 'webp') return 'webp';
    if (mime === 'image/png' || rawExt === 'png') return 'png';
    if (mime === 'image/jpeg' || rawExt === 'jpg' || rawExt === 'jpeg') return 'jpg';
    return 'webp';
  }

  if (mime === 'image/png') return 'png';
  if (mime === 'image/gif') return 'gif';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/avif') return 'avif';
  if (IMAGE_EXT.has(rawExt)) return rawExt === 'jpeg' ? 'jpg' : rawExt;
  return 'jpg';
}

export function buildGalleryFilename(item: StatusItem, blobType?: string): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const timePart = `${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;

  const typeLabel =
    item.kind === 'video'
      ? 'Video'
      : item.kind === 'sticker'
        ? 'Sticker'
        : 'Image';

  const cleanTitle = sanitizeFilenameSegment(item.title);
  const ext = resolveMediaExtension(item, blobType);

  if (cleanTitle) {
    return `VidSaver_${typeLabel}_${cleanTitle}_${datePart}_${timePart}.${ext}`;
  }
  return `VidSaver_Status_${typeLabel}_${datePart}_${timePart}.${ext}`;
}

export async function resolveItemBlob(item: StatusItem): Promise<Blob> {
  if (item.blob) return item.blob;
  const res = await fetch(item.previewUrl);
  if (!res.ok) throw new Error('Unable to load media file');
  return await res.blob();
}

export async function saveItemToGallery(
  item: StatusItem
): Promise<{ blob: Blob; filename: string }> {
  const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
  if (bridge && typeof bridge.saveStatusToGallery === 'function') {
    const filename = buildGalleryFilename(item, item.mimeType);
    const saved = bridge.saveStatusToGallery(item.previewUrl, filename, item.mimeType);
    if (saved) {
      return { blob: new Blob([], { type: item.mimeType }), filename };
    }
    throw new Error('Unable to save status to gallery');
  }

  const blob = await resolveItemBlob(item);
  const filename = buildGalleryFilename(item, blob.type);

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);

  return { blob, filename };
}

export async function shareItemMedia(
  item: StatusItem,
  mode: 'share' | 'reshare'
): Promise<'shared' | 'fallback'> {
  const bridge = typeof window !== 'undefined' ? window.AndroidStatusBridge : undefined;
  if (bridge && typeof bridge.shareStatus === 'function') {
    const filename = buildGalleryFilename(item, item.mimeType);
    const shared = bridge.shareStatus(
      item.previewUrl,
      filename,
      item.mimeType,
      mode === 'reshare'
    );
    if (shared) return 'shared';
  }

  const blob = await resolveItemBlob(item);
  const filename = buildGalleryFilename(item, blob.type);
  const file = new File([blob], filename, { type: blob.type || item.mimeType });

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: item.title,
          text:
            mode === 'reshare'
              ? 'My WhatsApp Status via Status Saver'
              : item.title,
        });
        return 'shared';
      }
      await navigator.share({
        title: item.title,
        text: item.title,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  await saveItemToGallery(item);
  return 'fallback';
}
