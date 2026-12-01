import { useEffect, useRef, useState, type FormEvent } from 'react';
import { stagingBackend } from '../services/stagingBackend';

type GiftPrice = {
  id: string;
  name: string;
  category_id: string;
  price: number;
  is_active: boolean;
  preview_url: string | null;
  icon: string | null;
};

type PriceChange = {
  gift_id: string;
  gift_name: string;
  previous_price: number;
  new_price: number;
  public_id: number;
  display_name: string;
  created_at: string;
};

const money = (value: number) => Number(value).toLocaleString('en-US');

export function AdminGiftPricesPanel() {
  const [gifts, setGifts] = useState<GiftPrice[]>([]);
  const [history, setHistory] = useState<PriceChange[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState<GiftPrice | null>(null);
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef<{ key: string; id: string } | null>(null);

  async function refresh() {
    if (!stagingBackend) throw new Error('تعذّر الاتصال بالخادم');
    const items: GiftPrice[] = [];
    let cursor: string | null = null;
    while (true) {
      const { data, error } = await stagingBackend.rpc('admin_read_gift_prices', { p_before: cursor });
      if (error) throw error;
      const page = data.gifts as GiftPrice[];
      if (!cursor) setHistory(data.history as PriceChange[]);
      items.push(...page);
      if (page.length < 100) break;
      cursor = page[page.length - 1].id;
    }
    setGifts(items);
  }

  useEffect(() => {
    void refresh().catch(() => setMessage('تعذّر تحميل أسعار الهدايا'));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!selected || !stagingBackend || busy) return;
    if (!/^[0-9]+$/.test(price) || Number(price) < 1 || Number(price) > 2147483647) {
      setMessage('أدخل سعراً صحيحاً بالأرقام الإنجليزية');
      return;
    }
    const key = JSON.stringify([selected.id, selected.price, price]);
    const id = request.current?.key === key ? request.current.id : crypto.randomUUID();
    request.current = { key, id };
    setBusy(true);
    setMessage('');
    try {
      const { error } = await stagingBackend.rpc('admin_set_gift_price', {
        p_gift_id: selected.id, p_expected: selected.price, p_price: Number(price), p_request_id: id,
      });
      if (error) throw error;
      request.current = null;
      setSelected(null);
      setMessage('تم حفظ السعر');
      await refresh().catch(() => setMessage('تم حفظ السعر وتعذّر تحديث القائمة'));
    } catch (error) {
      const code = (error as { message?: string })?.message;
      if (code === 'GIFT_PRICE_CHANGED') {
        setSelected(null);
        await refresh().catch(() => {});
        setMessage('تغيّر السعر. راجع السعر الحالي قبل التعديل.');
      } else {
        setMessage(code === 'GIFT_PRICE_LUCK_REQUIRES_FUNDING_VALIDATION'
          ? 'سعر هدية الحظ النشطة يتطلب التحقق من تمويل المكافآت'
          : 'تعذّر تأكيد تعديل السعر. أعد المحاولة.');
      }
    } finally {
      setBusy(false);
    }
  }

  function edit(gift: GiftPrice, nextPrice = gift.price) {
    setSelected(gift);
    setPrice(String(nextPrice));
    setMessage('');
  }

  const query = search.trim().toLowerCase();
  const visible = gifts.filter(gift => (status === 'all' || gift.is_active === (status === 'active'))
    && [gift.id, gift.name, gift.category_id, String(gift.price)].some(value => value?.toLowerCase().includes(query)));

  return <section className="space-y-3">
    <input aria-label="البحث عن هدية" placeholder="الاسم أو المعرف أو القسم أو السعر" value={search}
      onChange={event => setSearch(event.target.value)} className="w-full rounded-xl border p-3" />
    <select aria-label="حالة التفعيل" value={status} onChange={event => setStatus(event.target.value)} className="rounded-xl border p-2">
      <option value="all">جميع الحالات</option>
      <option value="active">مفعّلة</option>
      <option value="inactive">معطّلة</option>
    </select>
    {message && <p role="status">{message}</p>}
    {selected && <form onSubmit={save} className="space-y-2 rounded-xl border bg-white p-3">
      <p>{selected.name} · الحالي <bdi>{money(selected.price)}</bdi> كوينز</p>
      <label className="block">السعر الجديد
        <input className="block rounded-xl border p-2" value={price} dir="ltr" inputMode="numeric" disabled={busy}
          onChange={event => setPrice(event.target.value)} />
      </label>
      <button className="rounded-xl bg-amber-700 px-4 py-2 text-white" disabled={busy}>حفظ التعديل</button>
      <button className="px-4 py-2" type="button" disabled={busy} onClick={() => setSelected(null)}>إلغاء</button>
    </form>}
    {visible.map(gift => <article key={gift.id} className="flex items-center gap-3 rounded-xl border bg-white p-3">
      {gift.preview_url && <img src={gift.preview_url} alt="" loading="lazy" className="size-12 object-contain" />}
      <div className="min-w-0 flex-1 break-words">
        <p>{gift.name}</p><p className="text-sm"><bdi>{gift.id}</bdi> · {gift.category_id} · {gift.is_active ? 'مفعّلة' : 'معطّلة'}</p>
        <p><bdi>{money(gift.price)}</bdi> كوينز</p>
      </div>
      <button className="rounded-xl border px-2 py-1" type="button" disabled={busy} onClick={() => edit(gift)}>تعديل السعر</button>
    </article>)}
    <details className="space-y-2 rounded-xl border p-3">
      <summary>أحدث تعديلات الأسعار</summary>
      {history.map((change, index) => {
        const gift = gifts.find(item => item.id === change.gift_id);
        return <article key={index} className="border-b py-2">
          <p>{change.gift_name} · <bdi>{money(change.previous_price)} → {money(change.new_price)}</bdi></p>
          <p>{change.display_name} · <bdi>{change.public_id}</bdi> · {new Date(change.created_at).toLocaleString('en-GB')}</p>
          {gift && <button type="button" disabled={busy} className="underline" onClick={() => edit(gift, change.previous_price)}>استعادة السعر السابق</button>}
        </article>;
      })}
    </details>
  </section>;
}
