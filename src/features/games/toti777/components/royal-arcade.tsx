import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import {
  Crown,
  Gamepad2,
  History,
  BookOpen,
  Trophy,
  ChevronRight,
  Diamond,
  ShieldCheck,
  Coins,
  Layers3,
} from "lucide-react";
import { STAKES, type Round } from "../lib/royal-game";
import { readGame, playRound, type GameState } from "../lib/server";
import { enableSound, playSound, startRoll, endRoll, disposeSound } from "../lib/royal-sound";
import { Machine, fmt, type Panel } from "./royal-machine";
import { Rules, Podium, GameDialog } from "./royal-panels";
import { ReelCelebration, CELEBRATION_MS } from './reel-celebration';
import "../toti777.css";

export default function RoyalArcade({
  onClose,
  backRef,
  onRecharge,
}: {
  onClose: () => void;
  onRecharge: () => void;
  backRef?: Ref<() => void>;
}) {
  const [wallet, W] = useState<GameState>({ balance: null, history: [], enabled: false }),
    [index, I] = useState(0),
    [panel, P] = useState<Panel>("game"),
    [round, R] = useState<Round>(),
    [celebration, setCelebration] = useState<Round>(),
    [rolling, B] = useState(false),
    [auto, A] = useState(0),
    [sound, S] = useState(true),
    [notice, N] = useState(""),
    [ready, H] = useState(false);
  const busy = useRef(false),
    remaining = useRef(0),
    walletRevision = useRef(0),
    pending = useRef<{ id: string; amount: number } | null>(null),
    screen = useRef<Panel>("game"),
    muted = useRef(false),
    finish = useRef<(() => void | Promise<void>) | null>(null),
    stopped = useRef(new Set<number>()),
    next = useRef(0),
    reelFallback = useRef(0),
    mounted = useRef(false),
    stake = STAKES[index];
  function stop() {
    remaining.current = 0;
    A(0);
    window.clearTimeout(next.current);
  }
  function view(p: Panel) {
    screen.current = p;
    P(p);
  }
  function audio() {
    enableSound(!muted.current);
    playSound("button");
  }
  function open(p: Panel) {
    audio();
    stop();
    view(p);
  }
  function back() {
    open("game");
  }
  useImperativeHandle(backRef, () => () => {
    if (screen.current === "game") onClose();
    else back();
  });

  function land(index: number) {
    if (!finish.current || stopped.current.has(index)) return;
    stopped.current.add(index);
    const complete = stopped.current.size === 3 ? finish.current : null;
    if (complete) {
      finish.current = null;
      window.clearTimeout(reelFallback.current);
      endRoll();
    }
    playSound("stop");
    void complete?.();
  }

  function notify(text: string) {
    N(text);
  }
  useEffect(() => {
    mounted.current = true;
    let active = true;
    let lastRead = 0;
    async function read() {
      if (busy.current) return;
      const request = ++lastRead;
      const revision = walletRevision.current;
      const isCurrent = () => active && !busy.current && request === lastRead && revision === walletRevision.current;
      try {
        const state = await readGame();
        if (!isCurrent()) return;
        W(state);
        R(state.history[0]);
        H(true);
      } catch {
        if (isCurrent()) {
          H(false);
          N("تعذّر الاتصال بخادم اللعبة");
        }
      }
    }
    void read();
    try {
      muted.current = localStorage.getItem("toti777.mute") === "1";
      S(!muted.current);
      const i = Number(localStorage.getItem("toti777.stake"));
      if (Number.isInteger(i) && i >= 0 && i < STAKES.length) I(i);
    } catch {}
    const hidden = () => {
        if (document.hidden) stop();
      },
      key = (e: KeyboardEvent) => {
        if (e.key === "Escape" && ["rules", "podium"].includes(screen.current))
          view("game");
      };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("online", read);
    window.addEventListener("pagehide", stop);
    window.addEventListener("keydown", key);
    return () => {
      active = false;
      mounted.current = false;
      disposeSound();
      finish.current = null;
      clearTimeout(next.current);
      clearTimeout(reelFallback.current);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("online", read);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("keydown", key);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => N(""), 4200);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!celebration) return;
    const timer = window.setTimeout(() => setCelebration(undefined), CELEBRATION_MS);
    return () => window.clearTimeout(timer);
  }, [celebration]);
  async function spin(availableBalance = wallet.balance) {
    if (busy.current || !ready || !wallet.enabled || availableBalance === null ||
        screen.current !== "game" || document.hidden) {
      stop();
      return;
    }
    if (!pending.current && stake > availableBalance) {
      stop();
      notify("رصيد غير كافٍ للمشاركة المحددة");
      return;
    }
    busy.current = true;
    walletRevision.current += 1;
    setCelebration(undefined);
    N("جارٍ تأكيد الجولة…");
    const request = pending.current ?? { id: crypto.randomUUID(), amount: stake };
    pending.current = request;
    try {
      const { round: result, state } = await playRound(request.id, request.amount);
      window.dispatchEvent(new Event("totichat:wallet-changed"));
      if (!mounted.current) return;
      pending.current = null;
      R(result);
      B(true);
      N("");
      startRoll(!muted.current);
      stopped.current.clear();
      finish.current = () => {
        W(state);
        B(false);
        busy.current = false;
        const left = Math.max(0, remaining.current - 1);
        remaining.current = left;
        A(left);
        if (screen.current === "game") {
          if (result.reward) {
            playSound("reward");
            setCelebration(result);
          } else notify("بدون تطابق");
        }
        if (left && state.balance !== null && state.balance >= request.amount && !document.hidden) {
          next.current = window.setTimeout(() => {
            if (remaining.current) void spin(state.balance);
          }, result.reward ? CELEBRATION_MS : 850);
        } else stop();
      };
      reelFallback.current = window.setTimeout(() => {
        for (let i = 0; i < 3; i++) land(i);
      }, 2200);
    } catch (error) {
      if (!mounted.current) return;
      busy.current = false;
      stop();
      if (error instanceof Error && error.message.startsWith("SLOT_")) {
        pending.current = null;
        notify(error.message === "SLOT_POOL_CAPACITY" ? "محفظة الألعاب لا تغطي مبلغ المشاركة" : "المشاركة غير متاحة حالياً");
      } else notify("تعذّر تأكيد الجولة. اضغط تدوير لإعادة التحقق.");
    }
  }
  function toggle() {
    muted.current = !muted.current;
    S(!muted.current);
    enableSound(!muted.current);
    playSound("button");
    try {
      localStorage.setItem("toti777.mute", muted.current ? "1" : "0");
    } catch {}
  }
  const total = wallet.history.reduce((s, r) => s + r.reward, 0),
    basic = panel === "rules" || panel === "podium",
    modal = panel !== "game" && !basic;
  return (
    <div className="toti777" role="dialog" aria-label="Toti 777">
      <main className="room" dir="ltr">
      <header className="topbar">
        <div className="brand">
          <span className="brandmark">
            <Crown />
          </span>
          Toti<span>Chat</span>
          <i /> <small>ARCADE</small>
        </div>
      </header>
      <div className="showroom">
        <aside className="intro">
          <div className="eyebrow">
            <i /> THE ROYAL COLLECTION
          </div>
          <h1>
            Toti <em>777</em>
          </h1>
          <div className="edition">
            <span />
            Royal Edition
            <span />
          </div>
          <p className="intro-copy">
            Three reels. Six royal symbols.
            <br />
            An emerald-and-gold arcade classic.
          </p>
          <div className="session">
            <div className="section-label">
              <span /> YOUR SESSION
            </div>
            <div className="stats">
              <div>
                <Layers3 />
                <strong>{fmt(wallet.history.length)}</strong>
                <small>Rounds played</small>
              </div>
              <div>
                <Coins />
                <strong>{fmt(total)}</strong>
                <small>Coins won</small>
              </div>
            </div>
          </div>
          <nav className="desk-nav" aria-label="Game menu">
            {(
              [
                [History, "Round history", "history"],
                [Diamond, "Reward table", "rewards"],
                [Trophy, "Leaderboard", "podium"],
                [BookOpen, "Game rules", "rules"],
              ] as const
            ).map(([Icon, label, p]) => (
              <button key={p} onClick={() => open(p)}>
                <Icon />
                {label}
                <ChevronRight />
              </button>
            ))}
          </nav>
        </aside>
        <section className="cabinet-wrap" aria-label="Toti 777">
          <div className="cabinet-label">
            <span>
              <i /> ROYAL ARCADE
            </span>
            <span>NO. 777</span>
          </div>
          <div className="frame">
            <div className="canvas" dir="rtl">
              {panel === "rules" ? (
                <Rules back={back} />
              ) : panel === "podium" ? (
                <Podium leaders={wallet.leaders ?? []} back={back} />
              ) : null}
              <div style={{ visibility: basic ? 'hidden' : 'visible' }} inert={basic}>
                <Machine
                  result={round?.result}
                  landed={land}
                  onBack={onClose}
                  balance={wallet.balance}
                  amount={stake}
                  line={round?.line ?? ["seven", "seven", "seven"]}
                  id={round?.id ?? ""}
                  rolling={rolling}
                  locked={rolling || !!auto}
                  canSpin={ready && wallet.enabled && wallet.balance !== null}
                  sound={sound}
                  auto={auto}
                  notice={notice || (ready && !wallet.enabled ? "المشاركة بالعملات مقفولة حالياً" : "")}
                  open={open}
                  onRecharge={onRecharge}
                  spin={() => void spin()}
                  stop={() => {
                    stop();
                    notify("تم إلغاء اللعب التلقائي");
                  }}
                  toggle={toggle}
                  step={(n) => {
                    audio();
                    const i = Math.min(
                      STAKES.length - 1,
                      Math.max(0, index + n),
                    );
                    I(i);
                    try {
                      localStorage.setItem("toti777.stake", String(i));
                    } catch {}
                    if (i === index)
                      notify(n < 0 ? "أقل مبلغ مشاركة" : "أعلى مبلغ مشاركة");
                  }}
                />
                {panel === 'game' && celebration && <ReelCelebration key={celebration.id} round={celebration} />}
              </div>
            </div>
          </div>
          <div className="compact-nav">
            <button onClick={() => open("history")}>
              <History /> سجل الجولات
            </button>
            <span />
            <button onClick={() => open("rewards")}>
              <Diamond /> جدول المكافآت
            </button>
          </div>
        </section>
      </div>
      {modal && (
        <GameDialog
          key={panel}
          panel={panel}
          history={wallet.history}
          amount={stake}
          back={back}
          auto={(n) => {
            audio();
            view("game");
            remaining.current = n;
            A(n);
            spin();
          }}
        />
      )}
      </main>
    </div>
  );
}
