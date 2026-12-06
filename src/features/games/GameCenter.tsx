import { lazy, Suspense, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { gameAsset, gameName, games, loadSharedGames, type SharedSnapshot } from './api';
import { EmbeddedGame, additionalGameCards, getEmbeddedGame } from './embeddedGames';
import { SharedRoundPanel } from './SharedRoundPanel';

const Toti777 = lazy(() => import('./toti777/components/royal-arcade'));
export function GameCenter({ accountId, onClose, onRecharge, toti777BackRef }: { accountId: string; onClose: () => void; onRecharge: () => void; toti777BackRef?: Ref<() => boolean> }) {
  const [snapshot, setSnapshot] = useState<SharedSnapshot>();
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<string>();
  const embedded = getEmbeddedGame(selected);
  const isToti777 = selected === 'slot';
  const isTotiFood = embedded?.id === 'greedy-original';
  const backInToti777 = useRef<() => void>(null);
  useImperativeHandle(toti777BackRef, () => () => {
    if (!isToti777) return false;
    if (backInToti777.current) backInToti777.current(); else setSelected(undefined);
    return true;
  });
  const [minimized, setMinimized] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const reload = useRef(() => {});
  const lastBalance = useRef<number | null | undefined>(undefined);

  useEffect(() => {
    if (isToti777 || isTotiFood) { reload.current = () => {}; return; }
    let active = true;
    let request = 0;
    let inFlight = false;
    let deadline = 0;
    setSnapshot(undefined);
    setSeconds(0);
    const tick = () => setSeconds(Math.max(0, Math.min(30, Math.ceil((deadline - performance.now()) / 1000))));
    const refresh = () => {
      if (inFlight) return;
      inFlight = true;
      const id = ++request;
      const sent = performance.now();
      void loadSharedGames(getEmbeddedGame(selected) ? undefined : selected).then(data => {
        if (!active || id !== request) return;
        const duration = Date.parse(data.closes_at) - Date.parse(data.server_time);
        deadline = sent + duration;
        tick();
        setSnapshot(data);
        setError(false);
        if (lastBalance.current !== undefined && lastBalance.current !== data.balance) {
          window.dispatchEvent(new Event('totichat:wallet-changed'));
        }
        lastBalance.current = data.balance;
      }).catch(() => {
        if (active && id === request) setError(true);
      }).finally(() => { inFlight = false; });
    };
    reload.current = refresh;
    refresh();
    window.addEventListener('online', refresh);
    const poll = window.setInterval(refresh, 2500);
    const timer = window.setInterval(tick, 200);
    return () => {
      active = false;
      window.removeEventListener('online', refresh);
      window.clearInterval(poll);
      window.clearInterval(timer);
    };
  }, [selected, isToti777, isTotiFood]);

  if (isToti777) return createPortal(
    <Suspense fallback={<section className="fixed inset-0 z-[1000] grid place-content-center bg-[#071711] text-white" dir="rtl"><p role="status">جارٍ تحميل توتي 777…</p><button type="button" onClick={() => setSelected(undefined)}>العودة إلى الألعاب</button></section>}>
      <Toti777 onClose={() => setSelected(undefined)} backRef={backInToti777} onRecharge={() => { setSelected(undefined); onRecharge(); }} />
    </Suspense>, document.body);


  return <>
    {minimized && <button type="button" className="absolute bottom-28 end-3 z-[95] rounded-full bg-emerald-950 px-3 py-2 text-white"
      onClick={() => setMinimized(false)}>استعادة اللعبة</button>}
    <section role="dialog" aria-label="مركز ألعاب TotiChat" dir="rtl" hidden={minimized}
      className={`absolute inset-x-0 bottom-0 z-[95] mx-auto max-h-[85dvh] rounded-t-3xl border-t border-amber-500/70 bg-[#101c16] pb-[max(1rem,env(safe-area-inset-bottom))] text-white shadow-2xl ${isTotiFood ? "w-full overflow-hidden pt-2" : "max-w-md overflow-y-auto p-3"}`}>
      <header className="flex flex-wrap items-center gap-2 border-b border-white/15 pb-2">
        <img src="/icon.svg" alt="" className="h-9 w-9 rounded-lg" />
        <h2 className="font-bold">{embedded?.name ?? (selected ? gameName(selected) : 'مركز الألعاب')}</h2>
        {!isTotiFood && <button type="button" className="ms-auto px-2" onClick={() => setMinimized(true)}>تصغير</button>}
        <button type="button" className="px-2" onClick={onClose}>إغلاق</button>
      </header>
      {!isTotiFood && <><div className="my-3 flex justify-between gap-2 text-sm text-amber-200">
        {selected && <button type="button" onClick={() => setSelected(undefined)}>الألعاب</button>}
        {snapshot && <span>رصيدك <bdi>{snapshot.balance?.toLocaleString('en-US') ?? '—'}</bdi> كوينز</span>}
      </div>
      {error && <p role="alert" className="my-3 text-red-300">تعذر الاتصال بخادم الألعاب. يُعاد الاتصال تلقائياً.</p>}
      {!snapshot && !error && <p role="status">جارٍ تحميل الألعاب…</p>}
      {snapshot && !snapshot.funded && <p role="status" className="mb-3 text-amber-200">محفظة الألعاب غير ممولة.</p>}</>}
      {embedded && !minimized ? (
        <EmbeddedGame game={embedded} accountId={accountId} onClose={() => setSelected(undefined)} />
      ) : selected && !embedded && snapshot ? (
        <SharedRoundPanel key={selected} code={selected} accountId={accountId} snapshot={snapshot}
          seconds={seconds} online={!error} refresh={() => reload.current()} />
      ) : !selected && <div className="grid grid-cols-3 gap-2">
        {[...games, ...additionalGameCards].map(([code, name, icon]) => {
          const game = snapshot?.catalog.find(item => item.code === code);
          const gameModule = getEmbeddedGame(code);
          const enabled = code === "slot" || (gameModule ? gameModule.enabled : game?.enabled && !error);
          return <button key={code} type="button" disabled={!enabled}
            className="grid min-w-0 justify-items-center rounded-xl border border-white/10 bg-white/5 p-1.5 text-xs disabled:opacity-65"
            onClick={() => setSelected(code)}>
            <img src={icon.startsWith('/') ? icon : gameAsset + (gameModule?.icon ?? icon) + '.png'} alt="" className="aspect-square w-full rounded-lg object-cover" />
            <strong className="mt-1">{gameModule?.name ?? name}</strong>
            {snapshot?.funded && !enabled && <span>غير متاحة</span>}
          </button>;
        })}
      </div>}
    </section>
  </>;
}
