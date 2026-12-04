import { isGiftSoundMuted, setGiftSoundMuted, SvgaGiftPlayer } from './SvgaGiftPlayer';
import React, { useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Check, ChevronDown, Crown, Gift, Plus, Volume2, VolumeX } from 'lucide-react';
import './royal-gifts.css';
import { useApp } from '../context/AppContext';
import { EpicGiftArtwork } from './EpicGiftArtwork';
import { LuckyGiftArtwork, hasLuckyGiftArtwork } from './LuckyGiftArtwork';
import { SwordArt } from './GiftAnimationOverlay';
import { stagingBackend } from '../services/stagingBackend';
import { sounds } from '../utils/audio';

type LuckyPolicy = {
  enabled: boolean;
  currency: string;
  cashbackBps?: number;
  tiers: { rewardTier: string; label: string; weight: number; multiplier: number; maxDailyWins: number | null }[];
};

const giftCounts = [1, 7, 17, 77, 777];

export const GiftStoreModal: React.FC = () => {
  const {
    openGiftStore,
    setOpenGiftStore,
    gifts,
    currentUser,
    activeRoom,
    sendGift,
    sendGiftToRoom,
    setOpenRechargeModal,
    selectedGiftReceiver,
  } = useApp();

  const [preview, setPreview] = useState<{ url: string; failed: boolean } | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('هدية');
  const [selection, setSelection] = useState<{ id: string; price: number } | null>(null);
  const [soundMuted, setSoundMuted] = useState(isGiftSoundMuted);
  const categories = [...new Set(['هدية','الأمة','مخصص','حظ','CP', ...gifts.map(gift => gift.category)])];
  const filteredGifts = gifts.filter(g => g.category === activeCategory);
  const firstGift = filteredGifts[0];
  const selectedGift = selection ? filteredGifts.find(g => g.id === selection.id) ?? null : null;
  useEffect(() => {
    if (openGiftStore && !selection && firstGift) {
      setSelection({ id: firstGift.id, price: firstGift.price });
    }
  }, [firstGift, openGiftStore, selection]);
  const quoteChanged = selection != null && selectedGift != null && selection.price !== selectedGift.price;
  const [selectedCount, setSelectedCount] = useState<number>(1);
  const [receiverId, setReceiverId] = useState<string>();
  const [sendToAll, setSendToAll] = useState(false);
  const [closing, setClosing] = useState(false);
  const requestPending = useRef(false);
  const groupRequestStorage = useRef<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [sending, setSending] = useState(false);
  const groupRequestId = useRef<string | null>(null);
  const [luckyPolicy, setLuckyPolicy] = useState<LuckyPolicy | null>(null);
  const visibleLuckyTiers = luckyPolicy?.tiers ?? [];
  const cashbackBps = Number.isInteger(luckyPolicy?.cashbackBps) ? Math.max(0, Math.min(1000, luckyPolicy!.cashbackBps!)) : 0;
  const luckyReady = !!luckyPolicy?.enabled && visibleLuckyTiers.length > 0 && luckyPolicy.currency === 'LUCKY_POINTS_NON_REDEEMABLE';
  const [luckyResult, setLuckyResult] = useState<{ multiplier: number | null; points: number; cashback: number } | null>(null);
  useEffect(() => {
    const listener = (event: Event) => {
      const result = (event as CustomEvent<{ multiplier: number | null; points: number; cashback: number }>).detail;
      if (result && Number.isSafeInteger(result.points) && result.points >= 0 && Number.isSafeInteger(result.cashback) && result.cashback >= 0) setLuckyResult(result);
    };
    window.addEventListener('totichat:lucky-gift-result', listener);
    return () => window.removeEventListener('totichat:lucky-gift-result', listener);
  }, []);
  useEffect(() => {
    if (!luckyResult) return;
    const timer = window.setTimeout(() => setLuckyResult(null), 3500);
    return () => window.clearTimeout(timer);
  }, [luckyResult]);
  useEffect(() => {
    setLuckyPolicy(null);
    if (!openGiftStore || activeCategory !== 'حظ' || !stagingBackend) return;
    let active = true;
    void stagingBackend.rpc('phase6_lucky_gift_policy').then(({ data, error }) => {
      if (active && !error && Array.isArray(data?.tiers)) setLuckyPolicy(data as LuckyPolicy);
    });
    return () => { active = false; };
  }, [openGiftStore, activeCategory]);


  useEffect(() => {
    if (openGiftStore) window.dispatchEvent(new Event('totichat:gift-store-opened'));
  }, [openGiftStore]);

  useEffect(() => {
    if (!openGiftStore || !closing) return;
    const timer = window.setTimeout(() => { setOpenGiftStore(false); setClosing(false); }, 200);
    return () => window.clearTimeout(timer);
  }, [openGiftStore, closing, setOpenGiftStore]);
  useEffect(() => {
    if (!openGiftStore) { setClosing(false); setPreview(null); return; }
    let current = true;
    const listener = CapacitorApp.addListener('backButton', () => {
      if (current && !requestPending.current) setClosing(true);
    });
    void listener.catch(() => {});
    return () => { current = false; void listener.then(handle => handle.remove()).catch(() => {}); };
  }, [openGiftStore]);
  useEffect(() => { if (grid.current) grid.current.scrollTop=0; }, [activeCategory]);
  useEffect(() => { setReceiverId(selectedGiftReceiver?.id); }, [selectedGiftReceiver?.id, activeRoom?.id]);
  const resultNotice = luckyResult && <div dir="rtl" role="status" className="fixed top-20 left-1/2 -translate-x-1/2 z-[9999] pointer-events-none rounded-2xl border border-amber-300 bg-emerald-950 px-5 py-3 text-center text-white shadow-xl">
    <div className="text-sm text-amber-200">نتيجة هدية الحظ</div>
    {luckyResult.multiplier !== null && <div className="text-xl font-bold text-amber-300"><bdi>×{luckyResult.multiplier}</bdi></div>}
    <div>نقاط الحظ للمستلم: <bdi>{luckyResult.points.toLocaleString('en-US')}</bdi></div>
    {luckyResult.cashback > 0 && <div>استرجاع ثابت للمرسل: <bdi>{luckyResult.cashback.toLocaleString('en-US')}</bdi> كونز</div>}
    <div className="text-xs">نقاط الحظ غير قابلة للتحويل أو السحب</div>
  </div>;
  if (!openGiftStore) return resultNotice || null;

  // Self support receiver option (allowed only from inside room)
  const selfReceiver = {
    id: currentUser.id,
    name: `${currentUser.nickname || currentUser.name} (أنت)`,
    avatar: currentUser.avatar,
    isSelf: true,
  };

  // Receivers list: If inside active room, include room seats/users + self support inside room
  const roomUserReceivers = activeRoom
    ? activeRoom.seats
        .filter((s) => s.user && s.user.id !== currentUser.id)
        .map((s) => ({
          id: s.user!.id,
          name: s.user!.nickname || s.user!.name,
          avatar: s.user!.avatar,
          isSelf: false,
        }))
    : [];

  // When inside active room, include other users plus self-support option
  // Outside room, default to the room host or targeted user without self-support option
  const baseReceivers = activeRoom
    ? [
        ...roomUserReceivers,
        selfReceiver, // available inside room only
      ]
    : [];

  const receivers = selectedGiftReceiver
    ? [
        {
          ...selectedGiftReceiver,
          isSelf: selectedGiftReceiver.id === currentUser.id,
        },
        ...baseReceivers.filter((r) => r.id !== selectedGiftReceiver.id),
      ]
    : baseReceivers;

  const currentReceiver = receivers.find(receiver => receiver.id === receiverId) ?? receivers[0] ?? null;
  const effectiveGroup = sendToAll && Boolean(activeRoom);
  const recipientCount = effectiveGroup ? roomUserReceivers.length : currentReceiver ? 1 : 0;
  const totalCost = selectedGift ? selectedGift.price * selectedCount * recipientCount : 0;
  const hasEnoughCoins = Number.isSafeInteger(totalCost) && totalCost > 0 && totalCost <= currentUser.coins;

  const handleSend = async () => {
    if (requestPending.current || closing) return;
    if (!selectedGift || (effectiveGroup ? roomUserReceivers.length === 0 : !currentReceiver?.id)) {
      window.alert('لا توجد هدية أو مستلم متاح. حاول مجدداً بعد تحميل البيانات.');
      return;
    }
    if (activeCategory === 'حظ' && !luckyReady) {
      window.alert('قواعد الحظ غير متاحة حالياً. لم يتم خصم أي مبلغ.');
      return;
    }
    if (quoteChanged) {
      setSelection({ id: selectedGift.id, price: selectedGift.price });
      window.alert('تغيّر سعر الهدية. راجع السعر المحدّث ثم اضغط إرسال للتأكيد.');
      return;
    }
    if (!Number.isSafeInteger(totalCost) || totalCost <= 0) {
      window.alert('مبلغ الهدية غير صالح.');
      return;
    }
    if (!hasEnoughCoins) {
      window.alert('رصيدك غير كافٍ لهذه الكمية. يرجى الشحن أو تقليل العدد.');
      return;
    }
    sounds.playClick();
    requestPending.current = true;
    setSending(true);
    let groupRequestStorageKey: string | null = null;
    try {
      let success: boolean;
      const recipientKey = effectiveGroup ? roomUserReceivers.map(receiver=>receiver.id).sort().join(',') : currentReceiver!.id;
      groupRequestStorageKey = `totichat:gift-intent:${currentUser.id}:${activeRoom?.id}:${selectedGift.id}:${selectedGift.price}:${selectedCount}:${recipientKey}`;
      if (groupRequestStorage.current !== groupRequestStorageKey) {
        groupRequestStorage.current = groupRequestStorageKey;
        groupRequestId.current = null;
      }
      if (!groupRequestId.current) {
        groupRequestId.current = crypto.randomUUID();
        try {
          const saved = localStorage.getItem(groupRequestStorageKey);
          if (saved && /^[0-9a-f-]{36}$/i.test(saved)) groupRequestId.current = saved;
          localStorage.setItem(groupRequestStorageKey, groupRequestId.current);
        } catch { /* keep the retry identifier for this session */ }
      }
      if (effectiveGroup) success = await sendGiftToRoom(selectedGift,roomUserReceivers,selectedCount,groupRequestId.current);
      else success = await sendGift(selectedGift,currentReceiver!,selectedCount,groupRequestId.current);
      if (success) {
        if (groupRequestStorageKey) {
          try { localStorage.removeItem(groupRequestStorageKey); } catch { /* browser storage may be unavailable */ }
        }
        groupRequestId.current = null;
        setClosing(true);
      }
    } catch (error) {
      console.error('Gift sheet send handler failed:', error);
      window.alert('تعذر إكمال إرسال الهدية. افحص رصيدك وسجل العمليات قبل إعادة المحاولة.');
    } finally {
      requestPending.current = false;
      setSending(false);
    }
  };


  return <div className="royal-gift-layer" dir="rtl">
    {resultNotice}
    <button className="royal-gift-dismiss" type="button" aria-label="إغلاق صندوق الهدايا" disabled={sending}
      onClick={()=>setClosing(true)}/>
    <section role="dialog" aria-label="إرسال الهدايا" className="royal-gift-sheet" data-closing={closing}
      onKeyDown={event=>{if(event.key==='Escape'&&!sending)setClosing(true);}}>
      <header className="royal-gift-heading">
        <Crown className="royal-gift-crown" aria-hidden="true"/><button type="button" aria-label="إغلاق" disabled={sending} onClick={()=>setClosing(true)}><ChevronDown size={18}/></button>
        <h2><Gift size={16} aria-hidden="true"/> إرسال الهدايا</h2>
      </header>
      <div className="royal-gift-tabs" aria-label="أقسام الهدايا">
        {categories.map(category=><button type="button" key={category}
          disabled={sending} aria-pressed={activeCategory===category} onClick={()=>{setActiveCategory(category);setSelection(null);}}>{category}</button>)}
      </div>
      {activeCategory === 'حظ' && <details className="px-3 py-1 text-xs" open={true}>
        <summary>قواعد هدايا الحظ</summary>
        {luckyReady ? <>
          <p>مكافآت الحظ نقاط خاصة غير قابلة للتحويل أو السحب. لا تتضاعف الكونز بالحظ. تتغير الاحتمالات عند بلوغ الحدود اليومية.</p>
          <p>استرجاع ثابت للمرسل: <bdi>{(cashbackBps / 100).toLocaleString('en-US')}%</bdi> من قيمة الهدية، مستقل عن نتيجة الحظ.</p>
          {visibleLuckyTiers.map(tier => <p key={tier.rewardTier}>
            {tier.label} · <bdi>×{tier.multiplier}</bdi> للنقاط فقط · <bdi>{(100 * tier.weight / visibleLuckyTiers.reduce((total, item) => total + item.weight, 0)).toLocaleString('en-US', { maximumFractionDigits: 2 })}%</bdi>
            {tier.maxDailyWins !== null && <> · الحد اليومي <bdi>{tier.maxDailyWins}</bdi></>}
          </p>)}
        </> : <p>تعذّر عرض قواعد الحظ المعتمدة حالياً.</p>}
      </details>}
      <div className="royal-gift-recipients">
        {!effectiveGroup && <label>
          المستلم
          <select aria-label="مستلم الهدية" value={currentReceiver?.id??''} disabled={sending||receivers.length===0}
            onChange={event=>setReceiverId(event.target.value)}>
            {receivers.length===0 && <option value="">لا يوجد مستلم</option>}
            {receivers.map(receiver=><option key={receiver.id} value={receiver.id}>{receiver.name}</option>)}
          </select>
        </label>}
        {!effectiveGroup && currentReceiver?.avatar && <img src={currentReceiver.avatar} alt="" />}
        {(roomUserReceivers.length>0||effectiveGroup) && <button type="button" disabled={sending} aria-pressed={effectiveGroup} onClick={()=>setSendToAll(value=>!value)}>
          إلى الجميع ({roomUserReceivers.length})
        </button>}
      </div>
      <div className="royal-gift-grid" ref={grid}>
        {!filteredGifts.length && <p role="status">لا توجد هدايا متاحة في هذا القسم حالياً.</p>}
        {filteredGifts.map(gift=>{
          const selected = selectedGift?.id===gift.id;
          const epicKind = gift.id==='epic-imperial-falcon'?'falcon':gift.id==='epic-royal-throne'?'throne':
            gift.id==='epic-legendary-dragon'?'dragon':gift.id==='epic-royal-jet'?'jet':gift.id==='epic-royal-lovers-heart'?'heart':null;
          return <button type="button" className="royal-gift-card" aria-pressed={selected} key={gift.id} disabled={sending}
            onClick={()=>setSelection({ id: gift.id, price: gift.price })}>
            {selected&&<Check className="royal-gift-check" size={15} aria-hidden="true"/>}
            <span className="royal-gift-art" aria-hidden="true">{gift.thumbnailUrl?<img src={gift.thumbnailUrl} alt="" loading="lazy" decoding="async"/>:
              hasLuckyGiftArtwork(gift.id)?<LuckyGiftArtwork giftId={gift.id}/>:gift.id==='epic-zulfiqar'?<SwordArt/>:epicKind?<EpicGiftArtwork kind={epicKind}/>:gift.icon}</span>
            <strong>{gift.name}</strong><bdi>{gift.price.toLocaleString('en-US')} 🪙</bdi>
          </button>;
        })}
      </div>
      <footer className="royal-gift-footer">
        <div className="royal-gift-totals"><span>الرصيد <bdi>{currentUser.coins.toLocaleString('en-US')}</bdi></span>
          <span>الإجمالي <bdi>{totalCost.toLocaleString('en-US')}</bdi></span>
          {quoteChanged && <span role="status">تغيّر سعر الهدية. راجع الإجمالي المحدّث.</span>}
          {totalCost>0&&!hasEnoughCoins&&<span role="status">الرصيد غير كافٍ</span>}</div>
        <div className="royal-gift-send">
          {selectedGift?.assetFormat === 'svga' && selectedGift.assetUrl && <button type="button" disabled={sending}
            onClick={() => setPreview({ url: selectedGift.assetUrl!, failed: false })}>معاينة</button>}

          <button type="button" aria-label="كتم صوت الهدايا" aria-pressed={soundMuted} onClick={() => {
            setGiftSoundMuted(!soundMuted);
            setSoundMuted(!soundMuted);
          }}>{soundMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
          <button type="button" disabled={sending} onClick={()=>{setOpenGiftStore(false);setOpenRechargeModal(true);}}><Plus size={14}/> شحن</button>
          <select aria-label="كمية الهدية" value={selectedCount} disabled={sending} onChange={event=>setSelectedCount(Number(event.target.value))}>
            {giftCounts.map(count=><option key={count} value={count}>×{count}</option>)}
          </select>
          <button type="button" className="royal-gift-submit" onClick={()=>void handleSend()}
            disabled={sending||closing||!activeRoom||!hasEnoughCoins||(activeCategory==='حظ'&&!luckyReady)}>{sending?'جارٍ الإرسال…':'إرسال'}</button>
        </div>
      </footer>
    </section>
    {preview && <section role="dialog" aria-label="معاينة الهدية" className="absolute inset-0 z-20 bg-black/70">
      <button type="button" className="absolute right-4 top-12 z-10 rounded bg-emerald-900 px-3 py-2 text-white" onClick={() => setPreview(null)}>إغلاق المعاينة</button>
      {preview.failed ? <p role="alert" className="absolute inset-x-0 top-1/2 text-center text-white">تعذر تحميل الحركة. تحقق من الاتصال وأعد المحاولة.</p>
        : <SvgaGiftPlayer url={preview.url} onEnd={() => setPreview(null)} onError={() => setPreview({ ...preview, failed: true })} />}
    </section>}
  </div>;
};
