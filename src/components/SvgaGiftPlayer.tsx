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

export function SvgaGiftPlayer({ url, onEnd, onError }: {
  url: string;
  onEnd: () => void;
  onError: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const callbacks = useRef({ onEnd, onError });
  callbacks.current = { onEnd, onError };

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let active = true;
    let parser: Parser | undefined;
    let player: Player | undefined;
    let objectUrl: string | undefined;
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
      parser?.destroy();
      if (!mounting) player?.destroy();
      for (const bitmap of bitmaps) bitmap.close();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
    void (async () => {
      const [asset, svga] = await Promise.all([loadAsset(url), import('svga')]);
      if (!active) return;
      objectUrl = URL.createObjectURL(asset);
      // SVGA stores embedded MP3 tracks alongside images. Decode visual layers
      // only so a gift never opens an audio stream in the room.
      parser = new svga.Parser({ isDisableImageBitmapShim: true });
      const movie = await parser.load(objectUrl);
      if (!active) return;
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
    })().catch(() => finish(true));
    return cleanup;
  }, [url]);

  return <canvas ref={canvas} aria-hidden="true" className="block h-full w-full object-contain" />;
}
