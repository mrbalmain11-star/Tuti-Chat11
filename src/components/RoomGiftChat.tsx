import { useEffect, useState } from 'react';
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
      : gift.giftIcon}
  </span>;
}

export function RoomGiftCombos({ messages }: { messages: ChatMessage[] }) {
  const [, setClock] = useState(0);
  const active = buildRoomGiftCombos(messages, Date.now());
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
        <bdi className="tc-gift-ribbon-count" dir="ltr">×{gift.count.toLocaleString('en-US')}</bdi>
        <Gift className="tc-gift-ribbon-emblem" aria-hidden="true" />
      </motion.div>)}
    </AnimatePresence>
  </div>;
}
