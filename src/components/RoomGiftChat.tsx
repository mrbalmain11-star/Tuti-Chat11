import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LuckyGiftArtwork, hasLuckyGiftArtwork } from './LuckyGiftArtwork';
import { Gift } from 'lucide-react';
import { buildRoomGiftCombos } from '../utils/roomGiftCombos.js';
import './roomGiftRibbon.css';
import { AnimatePresence, motion } from 'motion/react';
import type { ChatMessage } from '../types';


export function RoomGiftMessage({ gift }: { gift: NonNullable<ChatMessage['giftInfo']> }) {
  return <div className="flex min-w-0 items-center gap-2 break-words">
    {gift.thumbnailUrl
      ? <img src={gift.thumbnailUrl} alt="" className="size-8 shrink-0 object-contain" />
      : <span aria-hidden="true">{gift.giftIcon}</span>}
    <span>أرسل {gift.giftName} إلى {gift.receiverName}</span>
    <motion.b key={gift.count} initial={{ scale: 1.18 }} animate={{ scale: 1 }}
      className="shrink-0 text-amber-200" dir="ltr">×{gift.count.toLocaleString('en-US')}</motion.b>
  </div>;
}

function RibbonAvatar({ src, name }: { src: string; name: string }) {
  const [failedSrc, setFailedSrc] = useState('');
  return <span className="tc-gift-ribbon-avatar">
    {src && failedSrc !== src
      ? <img src={src} alt="" onError={() => setFailedSrc(src)} />
      : <span aria-hidden="true">{Array.from(name.trim())[0] ?? ''}</span>}
  </span>;
}

function RibbonGiftArt({ gift }: { gift: NonNullable<ChatMessage['giftInfo']> }) {
  const [failedSrc, setFailedSrc] = useState('');
  return <span className="tc-gift-ribbon-art" aria-hidden="true">
    {gift.thumbnailUrl && failedSrc !== gift.thumbnailUrl
      ? <img src={gift.thumbnailUrl} alt="" onError={() => setFailedSrc(gift.thumbnailUrl ?? '')} />
      : gift.giftId && hasLuckyGiftArtwork(gift.giftId) ? <LuckyGiftArtwork giftId={gift.giftId} /> : gift.giftIcon}
  </span>;
}

export function RoomGiftCombos({ messages }: { messages: ChatMessage[] }) {
  const [, setClock] = useState(0);
  const seen = useRef(new Set<string>());
  const [observed, setObserved] = useState<ChatMessage[]>([]);
  useEffect(() => {
    const now = Date.now();
    const fresh: ChatMessage[] = [];
    for (const message of messages) {
      if (!message.isGiftNotice || !message.giftInfo || !message.id.startsWith('gift:') || seen.current.has(message.id)) continue;
      seen.current.add(message.id);
      // Never replay old room history. Give newly delivered recent confirmations
      // their full visible window even when the chat refresh was delayed.
      const age = now - Date.parse(message.timestamp);
      if (Number.isFinite(age) && age >= -5000 && age <= 30000) {
        fresh.push({ ...message, timestamp: new Date(now).toISOString() });
      }
    }
    if (seen.current.size > 2000) seen.current = new Set([...seen.current].slice(-1000));
    if (fresh.length) setObserved(previous => [...previous.filter(message => now - Date.parse(message.timestamp) < 30000), ...fresh].slice(-500));
  }, [messages]);
  const active = buildRoomGiftCombos(observed, Date.now());
  const nextExpiration = Math.min(...active.map(([, combo]) => combo.time + 3000));
  useEffect(() => {
    if (!Number.isFinite(nextExpiration)) return;
    const timer = window.setTimeout(() => setClock(value => value + 1), Math.max(0, nextExpiration - Date.now()) + 16);
    return () => window.clearTimeout(timer);
  }, [nextExpiration]);
  return <div className="tc-gift-ribbons" dir="rtl" aria-live="polite">
    <AnimatePresence initial={false}>
      {active.map(([id, { message, gift }]) => <motion.div key={id}
        initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }}
        transition={{ duration: 0.18 }}
        className="tc-gift-ribbon" title={message.senderName + ' أرسل ' + gift.giftName + ' إلى ' + gift.receiverName}>
        <RibbonAvatar src={message.senderAvatar} name={message.senderName} />
        <div className="tc-gift-ribbon-copy">
          <bdi className="tc-gift-ribbon-name">{message.senderName}</bdi>
          <span className="tc-gift-ribbon-action">أرسل <bdi>{gift.giftName}</bdi></span>
        </div>
        <RibbonGiftArt gift={gift} />
        <motion.bdi key={gift.count} initial={{scale:1.3}} animate={{scale:1}} className="tc-gift-ribbon-count" dir="ltr">×{gift.count.toLocaleString('en-US')}</motion.bdi>
        <Gift className="tc-gift-ribbon-emblem" aria-hidden="true" />
      </motion.div>)}
    </AnimatePresence>
  </div>;
}

const NO_ROOM_GIFTS: ChatMessage[] = [];
/** Outside the room's clipped chat viewport, so the same ribbon is visible above the open sheet. */
export function GlobalRoomGiftRibbons() {
  const { activeRoom, isRoomMinimized, roomMessages, openGiftStore } = useApp();
  if (!activeRoom || isRoomMinimized) return null;
  return <div className="tc-gift-ribbon-layer" data-gift-sheet-open={openGiftStore}>
    <RoomGiftCombos key={activeRoom.id} messages={roomMessages[activeRoom.id] ?? NO_ROOM_GIFTS} />
  </div>;
}
