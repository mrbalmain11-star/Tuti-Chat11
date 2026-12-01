import type { GiftItem } from '../types';

export function giftMedia(preview: string | null, animation: string | null): Pick<GiftItem, 'assetUrl' | 'assetFormat' | 'thumbnailUrl'> {
  const asset = animation ?? preview;
  const assetUrl = asset && /^https:\/\//i.test(asset) ? asset : undefined;
  const extension = assetUrl?.match(/\.(svga|json|lottie)(?:[?#]|$)/i)?.[1].toLowerCase();
  const thumbnailUrl = preview && /^https:\/\//i.test(preview) && /\.(png|jpe?g|webp|gif|avif|svg)(?:[?#]|$)/i.test(preview)
    ? preview : undefined;
  return { assetUrl, assetFormat: extension as GiftItem['assetFormat'], thumbnailUrl };
}
