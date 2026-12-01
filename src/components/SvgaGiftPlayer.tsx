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
      for (const [key, image] of Object.entries(movie.images)) {
        if (key.startsWith('audio_') || (typeof image === 'string' && image.startsWith('SUQz'))) {
          delete movie.images[key];
        }
      }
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
