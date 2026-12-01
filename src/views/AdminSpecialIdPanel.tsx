import { integerDigits } from '../utils/digits';
import React, { useState } from 'react';
import { findAdminIdentity, type AdminIdentity } from '../services/adminIdentity';
import { imageUrl } from '../services/imageUrl';
import { stagingBackend } from '../services/stagingBackend';

export const AdminSpecialIdPanel: React.FC = () => {
  const [account, setAccount] = useState<AdminIdentity | null>(null);
  const [accountNumber, setAccountNumber] = useState('');
  const [specialId, setSpecialId] = useState('');
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const findAccount = async () => {
    setError(''); setAccount(null); setConfirmation(false);
    setBusy(true);
    try {
      setAccount(await findAdminIdentity(accountNumber, 'ids.manage'));
    } catch (e) { setError((e as { message?: string })?.message || 'تعذر إكمال العملية'); }
    finally { setBusy(false); }
  };
  const save = async (revoke = false) => {
    setError(''); setNotice('');
    if (!stagingBackend) { setError('خادم Staging غير متصل'); return; }
    if (!account) { setError('تحقّق من رقم حساب المستخدم أولاً'); return; }
    if (!revoke && !/^[1-9][0-9]{1,5}$/.test(specialId)) { setError('الآيدي المميز يجب أن يكون من رقمين إلى 6 أرقام ولا يبدأ بصفر'); return; }
    if (reason.trim().length < 10 || reason.trim().length > 300) { setError('سبب المنح يجب أن يكون من 10 إلى 300 حرف'); return; }
    if (!confirmation) { setError('يجب تأكيد العملية'); return; }
    setBusy(true);
    try {
      if (!revoke) {
        const { data, error: checkError } = await stagingBackend.rpc('admin_special_id_available', { p_code: specialId });
        if (checkError) throw checkError;
        if (data !== true) throw new Error('الآيدي المميز مستخدم بالفعل');
      }
      const { error: rpcError } = account.specialId
        ? await stagingBackend.rpc('admin_edit_special_id', {
            p_target: account.userId, p_expected: account.specialId,
            p_code: revoke ? null : specialId, p_reason: reason.trim(),
          })
        : await stagingBackend.rpc('phase5_special_id_grant', {
            p_target: account.userId, p_public_id: specialId, p_reason: reason.trim(), p_request_id: crypto.randomUUID(),
          });
      if (rpcError) throw rpcError;
      setAccount({ ...account, specialId: revoke ? null : specialId });
      setNotice(revoke ? 'تم سحب الآيدي المميز' : 'تم حفظ الآيدي المميز وتسجيل العملية');
      setSpecialId(''); setReason(''); setConfirmation(false);
    } catch (e) { setError((e as { message?: string })?.message || 'تعذر إكمال العملية'); }
    finally { setBusy(false); }
  };
  return <section className="rounded-2xl border border-amber-200 bg-white p-4 mb-5">
    <h2 className="font-black text-lg mb-2">منح آيدي مميز</h2>
    <p className="text-sm text-slate-500 mb-4">يتطلب صلاحية إدارة الآيديات. يمكن منح الآيدي المميز أو تغييره أو سحبه لحساب موثق، ويبقى رقم الحساب الأصلي ثابتاً.</p>
    <label className="block text-sm mb-1">رقم الحساب الرئيسي أو المميز</label>
    <div className="flex gap-2 mb-2">
      <input className="border rounded-xl p-3 flex-1 min-w-0" inputMode="numeric" value={accountNumber} maxLength={10} disabled={busy} onChange={e => { setAccountNumber(integerDigits(e.target.value)); setAccount(null); setConfirmation(false); }} placeholder="100000" />
      <button type="button" disabled={busy} onClick={() => void findAccount()} className="border border-amber-500 rounded-xl px-3">تحقق</button>
    </div>
    {account && <div className="flex items-center gap-2 text-green-700 text-sm mb-2">
      {imageUrl(account.avatarUrl) && <img src={imageUrl(account.avatarUrl)} alt="" className="size-9 rounded-full object-cover" />}
      <span>{account.name} · <bdi>{account.normalId}</bdi>{account.specialId && <> · <bdi>{account.specialId}</bdi></>}</span>
    </div>}
    <label className="block text-sm mb-1">الآيدي المميز المطلوب</label>
    <input className="w-full border rounded-xl p-3 mb-3" dir="ltr" inputMode="numeric" maxLength={6} value={specialId} onChange={e => setSpecialId(integerDigits(e.target.value))} placeholder="12345" />
    <label className="block text-sm mb-1">سبب المنح (إلزامي للتدقيق)</label>
    <textarea className="w-full border rounded-xl p-3 mb-3" maxLength={300} rows={2} value={reason} onChange={e => setReason(e.target.value)} />
    <label className="flex gap-2 text-sm mb-3"><input type="checkbox" checked={confirmation} onChange={e => setConfirmation(e.target.checked)} /> أؤكد تنفيذ العملية</label>
    <button type="button" disabled={busy || !confirmation || !account} onClick={() => void save()} className="rounded-xl bg-amber-700 text-white px-4 py-3 disabled:opacity-40">{busy ? 'جاري التحقق...' : 'حفظ الآيدي المميز'}</button>
    {account?.specialId && <button type="button" disabled={busy || !confirmation} onClick={() => void save(true)} className="rounded-xl border px-4 py-3 disabled:opacity-40">سحب الآيدي المميز</button>}
    {error && <p role="alert" className="text-red-700 mt-3">{error}</p>}
    {notice && <p role="status" className="text-green-700 mt-3">{notice}</p>}
  </section>;
};
