import { useEffect, useState } from 'react';
import { StartupFalcon } from './StartupFalcon';
import { classifyNetwork } from '../utils/networkQuality.js';
import './networkFalconNotice.css';

type Quality = 'normal' | 'weak' | 'offline';
type ConnectionInfo = EventTarget & { effectiveType?: string; rtt?: number; downlink?: number };

// Resource timing is passive: no additional requests or credentials are sent.
const SLOW_MS = 2500;
const SAMPLE_TTL = 45000;

export function NetworkFalconNotice() {
  const [quality, setQuality] = useState<Quality>(() => navigator.onLine ? 'normal' : 'offline');
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let slowAt: number[] = [];
    let pending: Quality | null = null;
    let applied: Quality = navigator.onLine ? 'normal' : 'offline';
    const connection = (navigator as Navigator & { connection?: ConnectionInfo }).connection;
    const commit = (next: Quality) => { if (active) { applied = next; setQuality(next); } };
    const update = () => {
      if (!active) return;
      slowAt = slowAt.filter(t => Date.now() - t < SAMPLE_TTL);
      const next = classifyNetwork(navigator.onLine, connection, slowAt.length) as Quality;
      if (timer !== undefined && pending === next) return;
      if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
      pending = null;
      if (next === applied) return;
      if (next === 'offline') { commit(next); return; }
      pending = next;
      timer = setTimeout(() => {
        timer = undefined;
        pending = null;
        slowAt = slowAt.filter(t => Date.now() - t < SAMPLE_TTL);
        commit(classifyNetwork(navigator.onLine, connection, slowAt.length) as Quality);
      }, next === 'weak' ? 1200 : 1500);
    };
    const onOnline = () => { slowAt = []; update(); };
    const onOffline = () => { slowAt = []; update(); };
    let observer: PerformanceObserver | undefined;
    if (typeof PerformanceObserver !== 'undefined') {
      try {
        observer = new PerformanceObserver(list => {
          let changed = false;
          for (const entry of list.getEntries()) {
            const resource = entry as PerformanceResourceTiming;
            if (!['fetch','xmlhttprequest'].includes(resource.initiatorType)) continue;
            let url: URL;
            try { url = new URL(resource.name); } catch { continue; }
            // Ignore uploads, images, media and unrelated sites.
            if (url.hostname !== 'rziaedugbdwefbefcxjt.supabase.co' ||
                !url.pathname.startsWith('/rest/v1/')) continue;
            if (resource.duration >= SLOW_MS) { slowAt.push(Date.now()); changed = true; }
            else if (resource.duration > 0 && resource.duration < 900 && slowAt.length) {
              slowAt.shift(); changed = true;
            }
          }
          if (changed) { slowAt = slowAt.slice(-6); update(); }
        });
        observer.observe({ entryTypes: ['resource'] });
      } catch { observer?.disconnect(); observer = undefined; }
    }
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    connection?.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    const interval = window.setInterval(update, 5000);
    update();
    return () => {
      active = false;
      if (timer !== undefined) clearTimeout(timer);
      window.clearInterval(interval);
      observer?.disconnect();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      connection?.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  if (quality === 'normal') return null;
  return <aside className="tc-network-falcon" dir="rtl" role="status" aria-live="polite" data-quality={quality}>
    <StartupFalcon />
    <div className="tc-network-falcon-copy">
      <strong>{quality === 'offline' ? 'انقطع الاتصال بالإنترنت' : 'الاتصال بطيء'}</strong>
      <span>{quality === 'offline' ? 'بانتظار عودة الاتصال...' : 'قد يتأخر تحميل البيانات'}</span>
    </div>
  </aside>;
}
