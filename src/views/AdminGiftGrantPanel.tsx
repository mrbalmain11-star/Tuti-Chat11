import { useEffect, useRef, useState } from 'react';
import { stagingBackend } from '../services/stagingBackend';

type Grant = {
  id: string;
  tier: number;
  days: number;
  expires_at: string;
  revoked_at: string | null;
  public_id: number;
  display_name: string;
  actor_name: string;
};

export function AdminGiftGrantPanel() {
  const [code, setCode] = useState('');
  const [tier, setTier] = useState(1);
  const [days, setDays] = useState(7);
  const [rows, setRows] = useState<Grant[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const request = useRef<{ key: string; id: string } | null>(null);

  async function refresh() {
    const result = await stagingBackend?.rpc('admin_vip_grants');
    if (!result || result.error) throw new Error('تعذّر تحميل سجل المنح');
    setRows(result.data ?? []);
  }
  useEffect(() => {
    void refresh().catch(error => setStatus(error.message));
  }, []);

  async function submit() {
    if (!stagingBackend || busy || !/^[1-9][0-9]{1,9}$/.test(code)) return;
    if (!window.confirm(`منح VIP ${tier} لمدة ${days} يوم للحساب ${code} مجاناً؟`)) return;
    setBusy(true);
    setStatus('');
    const key = JSON.stringify([code,tier,days]);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    try {
      const { error } = await stagingBackend.rpc('admin_vip_grant', {
        p_code: code, p_tier: tier, p_days: days, p_request_id: request.current.id,
      });
      if (error) throw error;
      request.current = null;
      setStatus('تم منح VIP مجاناً');
      await refresh().catch(() => {});
    } catch (error) {
      setStatus((error as { message?: string }).message === 'USER_NOT_FOUND'
        ? 'الحساب غير موجود' : 'تعذّر تأكيد المنح');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(grant: Grant) {
    if (!stagingBackend || busy || !window.confirm('تأكيد سحب باقة VIP الممنوحة؟')) return;
    setBusy(true);
    try {
      const { error } = await stagingBackend.rpc('admin_vip_grant_revoke', { p_grant: grant.id });
      if (error) throw error;
      await refresh();
      setStatus('تم تحديث سجل المنح');
    } catch {
      setStatus('تعذّر تأكيد السحب');
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-4">
    <form onSubmit={event => { event.preventDefault(); void submit(); }} className="space-y-3 rounded-xl border bg-white p-4">
      <fieldset disabled={busy} className="space-y-3">
        <legend className="font-bold">إهداء باقة VIP مجاناً</legend>
        <label className="block">معرف الحساب الرئيسي أو المميز
          <input dir="ltr" inputMode="numeric" maxLength={10} value={code} onChange={event => setCode(event.target.value.replace(/[^0-9]/g,''))}
            className="block w-full rounded-xl border p-2" required />
        </label>
        <label className="block">باقة VIP
          <select value={tier} onChange={event => setTier(Number(event.target.value))} className="block w-full rounded-xl border p-2">
            {Array.from({length:12}, (_,index) => index+1).map(level => <option key={level} value={level}>VIP {level}</option>)}
          </select>
        </label>
        <label className="block">المدة
          <select value={days} onChange={event => setDays(Number(event.target.value))} className="block w-full rounded-xl border p-2">
            {[7,15,30].map(option => <option key={option} value={option}>{option} يوم</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-xl bg-amber-700 px-4 py-2 text-white">تأكيد المنح</button>
      </fieldset>
    </form>
    {status && <p role="status">{status}</p>}
    <h3 className="font-bold">سجل منح VIP</h3>
    {rows.map(grant => {
      const expired = Date.parse(grant.expires_at) <= Date.now();
      return <article key={grant.id} className="rounded-xl border bg-white p-3">
        <p>{grant.display_name} · <bdi>{grant.public_id}</bdi> · VIP {grant.tier}</p>
        <p>{grant.actor_name} · {grant.days} يوم · {grant.revoked_at ? 'مسحوبة' : expired ? 'منتهية' : 'نشطة'}</p>
        <p>تنتهي <bdi>{new Date(grant.expires_at).toLocaleString('en-GB')}</bdi></p>
        {!grant.revoked_at && !expired && <button type="button" disabled={busy} className="underline" onClick={() => void revoke(grant)}>سحب الباقة</button>}
      </article>;
    })}
  </section>;
}
