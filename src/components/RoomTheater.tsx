import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Clapperboard, Link2, Volume2 } from 'lucide-react';
import { stagingBackend } from '../services/stagingBackend';

function youtubeVideoId(link: string): string | null {
  try {
    const url = new URL(link.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const [, route, pathId] = url.pathname.split('/');
    let id: string | null = null;
    if (url.hostname === 'youtu.be') {
      id = route;
    } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) {
      if (route === 'watch') id = url.searchParams.get('v');
      if (['embed', 'shorts', 'live'].includes(route)) id = pathId;
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

type YouTubePlayer = {
  destroy(): void;
  getVideoUrl(): string;
  getCurrentTime(): number;
  loadVideoById(options: { videoId: string; startSeconds: number }): void;
  cueVideoById(options: { videoId: string; startSeconds: number }): void;
  getPlayerState(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  unMute(): void;
  getVolume(): number;
  setVolume(volume: number): void;
};

type YouTubeApi = {
  Player: new (
    iframe: HTMLIFrameElement,
    options: { events: {
      onReady: (event: { target: YouTubePlayer }) => void;
      onStateChange: (event: { target: YouTubePlayer; data: number }) => void;
      onError: (event: { data: number }) => void;
    } },
  ) => YouTubePlayer;
};

const youtubeWindow = window as Window & {
  YT?: YouTubeApi;
  onYouTubeIframeAPIReady?: () => void;
};
let apiRequest: Promise<YouTubeApi> | undefined;

function loadYouTubeApi(): Promise<YouTubeApi> {
  if (youtubeWindow.YT?.Player) return Promise.resolve(youtubeWindow.YT);
  apiRequest ??= new Promise<YouTubeApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    const previousCallback = youtubeWindow.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(fail, 15000);

    function fail() {
      window.clearTimeout(timeout);
      youtubeWindow.onYouTubeIframeAPIReady = previousCallback;
      script.remove();
      reject(new Error('YouTube player controls unavailable'));
    }

    youtubeWindow.onYouTubeIframeAPIReady = () => {
      if (!youtubeWindow.YT?.Player) {
        fail();
        return;
      }
      window.clearTimeout(timeout);
      youtubeWindow.onYouTubeIframeAPIReady = previousCallback;
      resolve(youtubeWindow.YT);
      previousCallback?.();
    };
    script.addEventListener('error', fail, { once: true });
    document.head.append(script);
  }).catch(error => {
    apiRequest = undefined;
    throw error;
  });
  return apiRequest;
}

type Playback = {
  video_id: string;
  position_seconds: number;
  playing: boolean;
  changed_at: string;
};
const playbackColumns = 'video_id, position_seconds, playing, changed_at';

function playbackPosition(state: Playback) {
  return state.position_seconds + (state.playing
    ? Math.max(0, (Date.now() - Date.parse(state.changed_at)) / 1000) : 0);
}

export function RoomTheater({ roomId, isOwner }: { roomId: string; isOwner: boolean }) {
  const [videoId, setVideoId] = useState<string | null>(null);
  const [embedId, setEmbedId] = useState<string | null>(null);
  const [videoError, setVideoError] = useState('');
  const restoringGuest = useRef<string | null>(null);
  const ownerRef = useRef(isOwner);
  const sharedPlayback = useRef<Playback | null>(null);
  const confirmedId = useRef<string | null>(null);
  const writeInFlight = useRef(false);
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);
  const playerHost = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayer | null>(null);
  const [soundReadyFor, setSoundReadyFor] = useState<string | null>(null);

  useEffect(() => { ownerRef.current = isOwner; }, [isOwner]);

  function acceptVideo(id: string | null, alreadyPlaying = false) {
    if (confirmedId.current === id) return;
    confirmedId.current = id;
    setVideoId(id);
    setVideoError('');
    if (!alreadyPlaying) setEmbedId(id);
  }

  async function publishVideo(id: string, keepPlayer: boolean, playing = false, position = 0) {
    if (!ownerRef.current || !stagingBackend || writeInFlight.current) return false;
    writeInFlight.current = true;
    revision.current += 1;
    try {
      const { data, error } = await stagingBackend.from('room_theater_videos')
        .upsert({ room_id: roomId, video_id: id, playing, position_seconds: position }, { onConflict: 'room_id' })
        .select(playbackColumns).single();
      if (error) throw error;
      sharedPlayback.current = data;
      acceptVideo(id, keepPlayer);
      if (!keepPlayer) setEmbedId(id);
      return true;
    } catch {
      return false;
    } finally {
      revision.current += 1;
      writeInFlight.current = false;
    }
  }

  function applyPlayback(target: YouTubePlayer) {
    const state = sharedPlayback.current;
    if (!state) return;
    const position = playbackPosition(state);
    const id = youtubeVideoId(target.getVideoUrl());
    if (id !== state.video_id) {
      if (ownerRef.current || !id || restoringGuest.current === state.video_id) return;
      restoringGuest.current = state.video_id;
      const options = { videoId: state.video_id, startSeconds: position };
      if (state.playing) target.loadVideoById(options);
      else target.cueVideoById(options);
      return;
    }
    restoringGuest.current = null;
    if (target.getPlayerState() === -1 && ownerRef.current && !state.playing) return;
    if (Math.abs(target.getCurrentTime() - position) > 3) target.seekTo(position, true);
    if (state.playing && target.getPlayerState() !== 1) target.playVideo();
    if (!state.playing && target.getPlayerState() === 1) target.pauseVideo();
  }

  function reportPlayback(target: YouTubePlayer, state: number) {
    if (!ownerRef.current || writeInFlight.current || ![0, 1, 2].includes(state)) return;
    const id = youtubeVideoId(target.getVideoUrl());
    if (!id || (id !== confirmedId.current && state !== 1)) return;
    const position = target.getCurrentTime();
    if (!Number.isFinite(position) || position < 0 || position > 31536000) return;
    const playing = state === 1;
    const confirmed = sharedPlayback.current;
    if (confirmed?.video_id === id && confirmed.playing === playing &&
        Math.abs(position - playbackPosition(confirmed)) < 3) return;
    void publishVideo(id, true, playing, position).then(saved => {
      if (!saved) setVideoError('تعذّر مزامنة الفيديو مع الغرفة.');
    });
  }

  useEffect(() => {
    const host = playerHost.current;
    if (!embedId || !host) return;
    let active = true;
    let instance: YouTubePlayer | undefined;
    const iframe = document.createElement('iframe');
    iframe.className = 'absolute inset-0 h-full w-full';
    iframe.title = 'مشغّل يوتيوب في غرفة المسرح';
    const params = new URLSearchParams({ enablejsapi: '1', origin: window.location.origin, playsinline: '1' });
    iframe.src = `https://www.youtube.com/embed/${embedId}?${params}`;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    iframe.allowFullscreen = true;
    host.appendChild(iframe);

    void loadYouTubeApi().then(api => {
      if (!active) return;
      instance = new api.Player(iframe, {
        events: {
          onReady: ({ target }) => {
            if (!active) return;
            player.current = target;
            setSoundReadyFor(embedId);
            applyPlayback(target);
          },
          onStateChange: ({ target, data }) => {
            if (!active) return;
            if (ownerRef.current) reportPlayback(target, data);
            else if (data === 1 && youtubeVideoId(target.getVideoUrl()) !== sharedPlayback.current?.video_id)
              applyPlayback(target);
          },
          onError: ({ data }) => {
            if (active && [2, 5, 100, 101, 150, 153].includes(data)) {
              setVideoError('هذا الفيديو غير متاح للتشغيل داخل الغرفة');
            }
          },
        },
      });
    }).catch(() => {
      if (active) setVideoError('تعذّر الاتصال بمشغّل YouTube');
    });

    const syncPosition = window.setInterval(() => {
      if (player.current && !document.hidden) reportPlayback(player.current, player.current.getPlayerState());
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(syncPosition);
      player.current = null;
      restoringGuest.current = null;
      setSoundReadyFor(null);
      instance?.destroy();
      host.replaceChildren();
    };
  }, [embedId, roomId]);

  function enableSound() {
    const readyPlayer = player.current;
    if (!readyPlayer) return;
    if (readyPlayer.getVolume() === 0) readyPlayer.setVolume(100);
    readyPlayer.unMute();
  }


  useEffect(() => {
    const backend = stagingBackend;
    if (!backend) return;
    let active = true;
    let timer: number;
    async function refresh() {
      const requestedRevision = revision.current;
      const { data, error } = await backend!.from('room_theater_videos')
        .select(playbackColumns).eq('room_id', roomId).maybeSingle();
      if (!active) return;
      if (!error && !writeInFlight.current && requestedRevision === revision.current) {
        sharedPlayback.current = data;
        const id = data?.video_id ?? null;
        const changed = id !== confirmedId.current;
        acceptVideo(id);
        if (!changed && player.current && !ownerRef.current) applyPlayback(player.current);
      }
      timer = window.setTimeout(refresh, 4000);
    }
    void refresh();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [roomId]);

  async function saveLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isOwner || saving || !stagingBackend) return;
    const id = youtubeVideoId(link);
    if (!id) {
      setError('أدخل رابط فيديو صالح من يوتيوب');
      return;
    }
    setSaving(true);
    setError('');
    if (await publishVideo(id, false)) {
      setEditing(false);
      setVideoError('');
    } else setError('تعذّر حفظ الرابط. حاول مرة ثانية.');
    setSaving(false);
  }

  return (
    <section className="relative z-10 mx-auto w-full shrink-0 max-w-[540px] px-3 pt-1 text-center" dir="rtl">
      <h2 className="mb-1 flex items-center justify-center gap-2 font-bold text-amber-200">
        <Clapperboard size={18} aria-hidden="true" /> وضع المسرح
        {videoId && soundReadyFor === embedId && (
          <button type="button" onClick={enableSound}
            className="inline-flex items-center gap-1 rounded-full bg-emerald-950 px-2 py-1 text-xs text-white">
            <Volume2 size={14} aria-hidden="true" /> تفعيل الصوت
          </button>
        )}
      </h2>
      <div className="relative mx-auto aspect-video w-[min(100%,48dvh)] overflow-hidden rounded-2xl border border-emerald-200/50 bg-black/85">
        {videoId ? (
          <div ref={playerHost} className="absolute inset-0" />
        ) : (
          <div className="absolute inset-0 grid place-items-center px-4 text-sm text-emerald-50/80">
            بانتظار رابط يوتيوب من مالك الغرفة
          </div>
        )}
        {isOwner && editing && (
          <form onSubmit={saveLink} className="absolute inset-0 flex flex-col justify-center gap-2 bg-emerald-950 p-4 text-white">
            <label htmlFor="theater-link" className="text-sm font-bold">رابط فيديو يوتيوب</label>
            <input id="theater-link" autoFocus required type="url" dir="ltr" value={link}
              placeholder="https://youtu.be/..." onChange={event => setLink(event.target.value)}
              className="w-full rounded-lg border border-emerald-200/40 bg-black/40 px-3 py-2 text-sm" />
            {error && <p role="alert" className="text-xs text-rose-200">{error}</p>}
            <div className="flex justify-center gap-3 text-sm">
              <button type="submit" disabled={saving} className="rounded-lg bg-emerald-700 px-4 py-1.5">حفظ</button>
              <button type="button" disabled={saving} onClick={() => setEditing(false)} className="px-2">إلغاء</button>
            </div>
          </form>
        )}
      </div>
      {videoError && <p role="alert" className="text-xs text-rose-200">{videoError}</p>}
      <div className="flex h-9 items-center justify-center">
        {isOwner && (
          <button type="button" className="flex items-center gap-2 rounded-full border border-amber-300/70 bg-emerald-950 px-4 py-1.5 text-sm font-bold text-white"
            onClick={() => {
              setLink(videoId ? `https://youtu.be/${videoId}` : '');
              setError('');
              setEditing(true);
            }}>
            <Link2 size={16} aria-hidden="true" /> تغيير الرابط
          </button>
        )}
      </div>
    </section>
  );
}
