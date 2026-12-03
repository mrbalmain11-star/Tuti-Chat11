import type { GiftItem } from '../types';

export function giftMedia(preview: string | null, animation: string | null): Pick<GiftItem, 'assetUrl' | 'assetFormat' | 'thumbnailUrl'> {
  const asset = animation ?? preview;
  const assetUrl = asset && /^https:\/\//i.test(asset) ? asset : undefined;
  const extension = assetUrl?.match(/\.(svga|json|lottie|mp4|webm)(?:[?#]|$)/i)?.[1].toLowerCase();
  const thumbnailUrl = preview && /^https:\/\//i.test(preview) && /\.(png|jpe?g|webp|gif|avif|svg)(?:[?#]|$)/i.test(preview)
    ? preview : undefined;
  return { assetUrl, assetFormat: extension as GiftItem['assetFormat'], thumbnailUrl };
}

export function giftPresentation(row: {
  display_mode?: string | null;
  sound_enabled?: boolean | null;
  audio_url?: string | null;
}): Pick<GiftItem, 'displayMode' | 'soundEnabled' | 'audioUrl'> {
  return {
    displayMode: row.display_mode === 'chat' || row.display_mode === 'both' ? row.display_mode : 'fullscreen',
    soundEnabled: row.sound_enabled !== false,
    audioUrl: row.audio_url?.startsWith('https://') ? row.audio_url : undefined,
  };
}
