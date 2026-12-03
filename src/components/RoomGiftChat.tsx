import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { ChatMessage } from '../types';

const comboWindow = 4000;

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

export function RoomGiftCombos({ messages }: { messages: ChatMessage[] }) {
  const [, setClock] = useState(0);
  const combos = new Map<string, { message: ChatMessage; gift: NonNullable<ChatMessage['giftInfo']>; time: number }>();
  const seen = new Set<string>();
  for (const message of messages) {
    const gift = message.giftInfo;
    if (!gift?.giftId || !gift.receiverId || gift.displayMode === 'fullscreen' || seen.has(message.id)) continue;
    seen.add(message.id);
    const key = JSON.stringify([message.senderId, gift.receiverId, gift.giftId]);
    const time = Date.parse(message.timestamp);
    if (!Number.isFinite(time)) continue;
    const previous = combos.get(key);
    const count = previous && time - previous.time < comboWindow ? previous.gift.count + gift.count : gift.count;
    combos.set(key, { message, gift: { ...gift, count }, time });
  }
  const now = Date.now();
  const active = Array.from(combos.entries()).filter(([, combo]) => combo.time + comboWindow > now)
    .sort((a, b) => a[1].time - b[1].time).slice(-3);
  const nextExpiration = Math.min(...active.map(([, combo]) => combo.time + comboWindow));
  useEffect(() => {
    if (!Number.isFinite(nextExpiration)) return;
    const timer = window.setTimeout(() => setClock(value => value + 1), Math.max(0, nextExpiration - Date.now()));
    return () => window.clearTimeout(timer);
  }, [nextExpiration]);

  return <div className="pointer-events-none flex flex-col items-end gap-1" aria-live="polite">
    <AnimatePresence initial={false}>
      {active.map(([id, { message, gift }]) => <motion.div key={id}
        initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }}
        className="flex max-w-full items-center gap-2 rounded-xl border border-amber-400/50 bg-emerald-950 px-3 py-1 text-xs text-white">
        {message.senderAvatar && <img src={message.senderAvatar} alt="" className="size-6 shrink-0 rounded-full object-cover" />}
        <div className="min-w-0">
          <strong className="text-amber-200">{message.senderName}</strong>
          <RoomGiftMessage gift={gift} />
        </div>
      </motion.div>)}
    </AnimatePresence>
  </div>;
}
