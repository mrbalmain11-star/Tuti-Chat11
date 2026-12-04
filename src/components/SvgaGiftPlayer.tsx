import { useEffect, useRef } from 'react';
import type { Parser, Player } from 'svga';

const maxCacheBytes = 48 * 1024 * 1024;
const maxFileBytes = 24 * 1024 * 1024;
const cache = new Map<string, Blob>();
const pending = new Map<string, Promise<Blob>>();
let cacheBytes = 0;

function loadAsset(url: string): Promise<Blob> {
  const saved = cache.get(url);
  if (saved) {
    cache.delete(url);
    cache.set(url, saved);
    return Promise.resolve(saved);
  }
  const existing = pending.get(url);
  if (existing) return existing;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 25000);
  const request = (async () => {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
    if (!response.ok || Number(response.headers.get('content-length')) > maxFileBytes || !response.body) {
      throw new Error('Invalid SVGA response');
    }
    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxFileBytes) throw new Error('SVGA exceeds size limit');
        chunks.push(new Uint8Array(value));
      }
    } finally {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    if (!bytes) throw new Error('Empty SVGA');
    const asset = new Blob(chunks);
    for (const [key, value] of cache) {
      if (cacheBytes + bytes <= maxCacheBytes) break;
      cache.delete(key);
      cacheBytes -= value.size;
    }
    cache.set(url, asset);
    cacheBytes += bytes;
    return asset;
  })().finally(() => {
    window.clearTimeout(timeout);
    pending.delete(url);
  });
  pending.set(url, request);
  return request;
}

const giftSoundMuteKey = 'totichat:gift-sound-muted';

export function isGiftSoundMuted(): boolean {
  try {
    return localStorage.getItem(giftSoundMuteKey) === 'true';
  } catch {
    return false;
  }
}

export function setGiftSoundMuted(muted: boolean): void {
  try {
    localStorage.setItem(giftSoundMuteKey, String(muted));
  } catch { /* Storage may be unavailable in a preview. */ }
  window.dispatchEvent(new CustomEvent<boolean>(giftSoundMuteKey, { detail: muted }));
}

type Movie = Awaited<ReturnType<Parser['load']>>;

function pngSize(base64: string) {
  if (!base64.startsWith('iVBORw0KGgo')) return null;
  const header = Uint8Array.from(atob(base64.slice(0, 32)), char => char.charCodeAt(0));
  if (header.length < 24) return null;
  const view = new DataView(header.buffer);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

async function prepareVisualLayers(movie: Movie, bitmaps: ImageBitmap[], cancelled: () => boolean) {
  const layers = Object.entries(movie.images).flatMap(([key, image]) => {
    if (typeof image !== 'string') return [];
    if (key.startsWith('audio_') || image.startsWith('SUQz')) {
      delete movie.images[key];
      return [];
    }
    const size = pngSize(image);
    return size?.width && size.height ? [{ key, image, ...size }] : [];
  });
  if (typeof createImageBitmap !== 'function') return;

  // A single gift can contain over 200 MiB of decoded frames. Preserve layer
  // proportions and let the renderer map the smaller bitmaps onto its layout.
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const budget = (memory <= 4 ? 48 : 96) * 1024 * 1024;
  const pixels = layers.reduce((sum, layer) => sum + layer.width * layer.height, 0);
  const scale = Math.min(1, Math.sqrt(budget / (pixels * 4)));
  for (const { key, image, width, height } of layers) {
    if (cancelled()) return;
    const bytes = Uint8Array.from(atob(image), char => char.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), {
      resizeWidth: Math.max(1, Math.round(width * scale)),
      resizeHeight: Math.max(1, Math.round(height * scale)),
      resizeQuality: 'medium',
    });
    if (cancelled()) {
      bitmap.close();
      return;
    }
    bitmaps.push(bitmap);
    movie.images[key] = bitmap;
  }
}

export function SvgaGiftPlayer({ url, audioUrl, soundEnabled = false, previewPaused = false, previewMuted = false, onEnd, onError }: {
  url: string;
  audioUrl?: string;
  soundEnabled?: boolean;
  previewPaused?: boolean;
  previewMuted?: boolean;
  onEnd: () => void;
  onError: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const controls = useRef({paused:previewPaused,muted:previewMuted});
  const applyControls = useRef<(() => void) | null>(null);
  useEffect(() => {
    controls.current={paused:previewPaused,muted:previewMuted};
    applyControls.current?.();
  },[previewPaused,previewMuted]);
  const callbacks = useRef({ onEnd, onError });
  callbacks.current = { onEnd, onError };

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let active = true;
    let parser: Parser | undefined;
    let player: Player | undefined;
    let objectUrl: string | undefined;
    let embeddedAudioUrl: string | undefined;
    let audio: HTMLAudioElement | undefined;
    const mute = (event: Event) => {
      if ((event as CustomEvent<boolean>).detail) audio?.pause();
    };
    window.addEventListener(giftSoundMuteKey, mute);
    let mounting = false;
    const bitmaps: ImageBitmap[] = [];
    const finish = (error: boolean) => {
      if (!active) return;
      cleanup();
      if (error) callbacks.current.onError();
      else callbacks.current.onEnd();
    };
    const timer = window.setTimeout(() => finish(true), 55000);
    function cleanup() {
      if (!active) return;
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener(giftSoundMuteKey, mute);
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      applyControls.current=null;
      if (embeddedAudioUrl) URL.revokeObjectURL(embeddedAudioUrl);
      parser?.destroy();
      if (!mounting) player?.destroy();
      for (const bitmap of bitmaps) bitmap.close();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
    void (async () => {
      const [asset, svga] = await Promise.all([loadAsset(url), import('svga')]);
      if (!active) return;
      objectUrl = URL.createObjectURL(asset);
      parser = new svga.Parser({ isDisableImageBitmapShim: true });
      const movie = await parser.load(objectUrl);
      if (!active) return;
      if (soundEnabled && !isGiftSoundMuted()) {
        // The original TotiChat library stores one MP3 per voiced gift in
        // the image map. Its cue begins at frame zero.
        try {
          if (!audioUrl) {
            const mp3 = Object.entries(movie.images).find(([key, value]) =>
              key.startsWith('audio_') && typeof value === 'string' &&
              value.startsWith('SUQz') && value.length <= 2 * 1024 * 1024)?.[1];
            if (typeof mp3 === 'string') {
              const bytes = Uint8Array.from(atob(mp3), character => character.charCodeAt(0));
              embeddedAudioUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
            }
          }
          const source = audioUrl && /^https:\/\//i.test(audioUrl) ? audioUrl : embeddedAudioUrl;
          if (source) {
            audio = new Audio(source);
            audio.volume = 0.25;
            audio.preload = 'auto';
          }
        } catch {
          // Media failures must leave the original animation playable.
        }
      }
      await prepareVisualLayers(movie, bitmaps, () => !active);
      if (!active) return;
      player = new svga.Player({ container: element, loop: 1, isCacheFrames: false });
      mounting = true;
      try {
        await player.mount(movie);
      } finally {
        mounting = false;
        if (!active) player.destroy();
      }
      if (!active) return;
      player.onEnd = () => finish(false);
      player.start();
      applyControls.current=()=>{
        if (!active || !player) return;
        if (audio) audio.muted=controls.current.muted || isGiftSoundMuted();
        if (controls.current.paused) {player.pause();audio?.pause();return;}
        player.resume();
        if(audio && !isGiftSoundMuted()) void audio.play().catch(()=>{});
      };
      if (controls.current.paused || controls.current.muted) {applyControls.current();return;}
      if (audio && !isGiftSoundMuted()) void audio.play().catch(() => {});
    })().catch(() => finish(true));
    return cleanup;
  }, [url, audioUrl, soundEnabled]);

  return <canvas ref={canvas} aria-hidden="true" className="block h-full w-full object-contain" />;
}
