import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { GiftItem } from '../types';
import './cpGiftFlight.css';

const EFFECT_MS = 3500;
const LOAD_TIMEOUT_MS = 2500;
const colors = ['#ffd773', '#ff84ca', '#fff2bc', '#b27aff', '#ff4b94', '#ffffff'];
const sparks = Array.from({ length: 32 }, (_, index) => {
  const angle = index * Math.PI * 2 / 32;
  const distance = 44 + (index * 19 % 50);
  return {
    '--cp-ray-x': Math.cos(angle) * distance + 'px',
    '--cp-ray-y': Math.sin(angle) * distance + 'px',
    '--cp-ray-color': colors[index % colors.length],
    '--cp-ray-angle': angle + 'rad',
    '--cp-ray-delay': (index % 3) * 22 + 'ms',
  } as CSSProperties;
});

/** Only the catalog PNG is rendered. No emoji, blocking dialog or dark backdrop. */
export function CpGiftFlight({ gift, label, onDone }: {
  gift: GiftItem; label: string; onDone: () => void;
}) {
  const [ready, setReady] = useState(false);
  const doneRef = useRef(onDone);
  const finished = useRef(false);
  useEffect(() => { doneRef.current = onDone; }, [onDone]);
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    doneRef.current();
  };
  useEffect(() => {
    const timer = window.setTimeout(finish, ready ? EFFECT_MS : LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [ready]);
  const src = gift.thumbnailUrl;
  // No substitute artwork if the server's original image is unavailable.
  return <div className="tc-cp-flight" data-ready={ready} role="status" aria-label={label}>
    <div className="tc-cp-lift" aria-hidden="true">
      <div className="tc-cp-orbit">
        <div className="tc-cp-radius">
          <div className="tc-cp-upright">
            {src && <img src={src} alt="" draggable={false} onLoad={() => setReady(true)} onError={finish} />}
          </div>
        </div>
      </div>
      <div className="tc-cp-vortex" />
    </div>
    {ready && <div className="tc-cp-fireworks" aria-hidden="true">
      <span className="tc-cp-flash" />
      <span className="tc-cp-shockwave" />
      {sparks.map((style, index) => <span key={index} className="tc-cp-ray" style={style} />)}
    </div>}
  </div>;
}
