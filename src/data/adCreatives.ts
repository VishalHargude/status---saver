import sahyadriImg from '../assets/images/status_sahyadri_sunrise_1795695811665.jpg';
import konkanImg from '../assets/images/status_coastal_sunset_konkan_1795695812450.jpg';
import monsoonImg from '../assets/images/status_highway_monsoon_drive_1795713875219.jpg';
import aartiImg from '../assets/images/status_temple_morning_aarti_1795713875755.jpg';
import diwaliImg from '../assets/images/status_diwali_diya_glow_1795695808924.jpg';
import chaiImg from '../assets/images/status_masala_chai_rain_1795695812834.jpg';

export interface AdCreative {
  id: string;
  badge: string;
  headline: string;
  subtitle: string;
  cta: string;
  url: string;
  heroImage: string;
}

export const VIDSAVER_AD_CREATIVES: AdCreative[] = [
  {
    id: 'hd_reels',
    badge: 'Sponsored',
    headline: 'Download HD Reels & Status Free',
    subtitle: 'One-tap high-speed video & reels downloader straight to gallery.',
    cta: 'Open',
    url: 'https://vidsaver.in',
    heroImage: sahyadriImg,
  },
  {
    id: 'no_watermark',
    badge: 'Sponsored',
    headline: 'Save Trending Reels in Full HD',
    subtitle: '100% Free, clean quality & zero login required.',
    cta: 'Try Free',
    url: 'https://vidsaver.in',
    heroImage: konkanImg,
  },
  {
    id: 'fast_mp4',
    badge: 'Sponsored',
    headline: 'Ultra-Fast MP4 Video Saver',
    subtitle: 'Instant HD video clips & status downloads on any smartphone.',
    cta: 'Visit',
    url: 'https://vidsaver.in',
    heroImage: monsoonImg,
  },
  {
    id: 'direct_gallery',
    badge: 'Sponsored',
    headline: 'Direct-to-Gallery Video Tools',
    subtitle: 'Save crisp HD videos in seconds — always free.',
    cta: 'Explore',
    url: 'https://vidsaver.in',
    heroImage: aartiImg,
  },
  {
    id: 'all_in_one',
    badge: 'Sponsored',
    headline: 'All-in-One HD Media Downloader',
    subtitle: 'Reels, short videos & status clips ready in original quality.',
    cta: 'Download',
    url: 'https://vidsaver.in',
    heroImage: diwaliImg,
  },
  {
    id: 'instant_clips',
    badge: 'Sponsored',
    headline: 'Save Favorite Clips Anytime',
    subtitle: 'Fast, lightweight HD video saver for everyday sharing.',
    cta: 'Go Now',
    url: 'https://vidsaver.in',
    heroImage: chaiImg,
  },
];

export function getAdCreative(seed: number): AdCreative {
  const len = VIDSAVER_AD_CREATIVES.length;
  const idx = ((seed % len) + len) % len;
  return VIDSAVER_AD_CREATIVES[idx];
}
