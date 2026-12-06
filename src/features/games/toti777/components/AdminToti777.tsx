import { useEffect, useState } from 'react';
import { readAdmin } from '../lib/server';
import type { Round } from '../lib/royal-game';
import { fmt, names } from './royal-machine';

export function AdminToti777() {
  const [rounds, setRounds] = useState<Round[]>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void readAdmin().then(data => {
      if (active) setRounds(data);
    }).catch(() => {
      if (active) setError(true);
    });
    return () => { active = false; };
  }, []);

  return <section className="space-y-2 rounded-xl border border-amber-300/40 p-3">
    <h3 className="font-bold">سجل سلوت · Toti 777</h3>
    {error && <p role="alert">تعذّر تحميل سجل سلوت.</p>}
    {!rounds && !error && <p role="status">جارٍ تحميل السجل…</p>}
    {rounds?.length === 0 && <p>لا توجد جولات مسجّلة.</p>}
    {rounds?.map(round => (
      <article key={round.userId + ':' + round.id} className="space-y-1 border-t border-amber-300/30 pt-2 text-sm">
        <p>الجولة <bdi className="break-all">{round.id}</bdi></p>
        <p>المستخدم <bdi className="break-all">{round.userId}</bdi></p>
        <p>{new Date(round.date).toLocaleString('ar-IQ-u-nu-latn')} · مكتملة</p>
        <p>{round.line.map(symbol => names[symbol]).join(' · ')}</p>
        <p>المشاركة <bdi>{fmt(round.amount)}</bdi> · المكافأة <bdi>{fmt(round.reward)}</bdi></p>
      </article>
    ))}
  </section>;
}
