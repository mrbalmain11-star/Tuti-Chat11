import { useEffect, useState } from 'react';
import { SvgaGiftPlayer } from '../components/SvgaGiftPlayer';
import { stagingBackend } from '../services/stagingBackend';

interface CatalogGift {
  id: string;
  name: string;
  price: number;
  category_id: string;
  relationship_type_id: string | null;
  preview_url: string;
  animation_url: string;
  sort_order: number;
  is_active: boolean;
  global_announcement_enabled: boolean;
  commercial_rights_verified: boolean;
}

const newGift: CatalogGift = {
  id: '', name: '', price: 1, category_id: 'gift', relationship_type_id: null, preview_url: '', animation_url: '',
  sort_order: 0, is_active: false, global_announcement_enabled: false, commercial_rights_verified: false,
};
const assetBase = 'https://rziaedugbdwefbefcxjt.supabase.co/storage/v1/object/public/totichat-gifts/';
const inputStyle = 'block w-full rounded-lg border border-amber-300 bg-white p-2 text-emerald-950';

export function AdminSvgaGiftsPanel({ isOwner }: { isOwner: boolean }) {
  const [gifts, setGifts] = useState<CatalogGift[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; label: string }>>([]);
  const [relationshipTypes, setRelationshipTypes] = useState<Array<{ id: string; label: string }>>([]);
  const [item, setItem] = useState<CatalogGift>(newGift);
  const [creating, setCreating] = useState(true);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<string | null>(null);

  async function load() {
    const response = await stagingBackend?.rpc('staging_admin_svga_catalog');
    if (!response || response.error) throw response?.error ?? new Error('Backend unavailable');
    setGifts(response.data.gifts);
    setCategories(response.data.categories);
    setRelationshipTypes(response.data.relationship_types ?? []);
  }

  useEffect(() => {
    void load().catch(() => setMessage('تعذر تحميل مكتبة الهدايا.')).finally(() => setBusy(false));
  }, []);

  function update<K extends keyof CatalogGift>(key: K, value: CatalogGift[K]) {
    setItem(current => {
      const mediaChanged = (key === 'preview_url' || key === 'animation_url') && current[key] !== value;
      return { ...current, [key]: value, ...(mediaChanged ? { commercial_rights_verified: false, is_active: false } : {}) };
    });
  }

  async function save() {
    if (!stagingBackend || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const gift = {
        ...item,
        id: item.id.trim(),
        preview_url: item.preview_url.trim().replaceAll(' ', '%20'),
        animation_url: item.animation_url.trim().replaceAll(' ', '%20'),
      };
      const { error } = await stagingBackend.rpc('staging_admin_save_svga_gift', { p_gift: gift });
      if (error) throw error;
      setItem(gift);
      setCreating(false);
      await load();
      setMessage('تم حفظ الهدية.');
    } catch (error) {
      const detail = (error as { message?: string })?.message;
      setMessage(detail === 'APPROVED_PRICE_AND_COMMERCIAL_RIGHTS_REQUIRED'
        ? 'حدّد سعر الهدية واعتمد حقوق الاستخدام التجاري قبل تفعيلها.'
        : 'تعذر الحفظ. تحقق من البيانات وصلاحيات حسابك.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-3" dir="rtl">
    <label>الهدية
      <select className={inputStyle} value={creating ? '' : item.id} disabled={busy} onChange={event => {
        const selected = gifts.find(gift => gift.id === event.target.value);
        setItem(selected ?? newGift);
        setCreating(!selected);
      }}>
        <option value="">إضافة هدية SVGA</option>
        {gifts.map(gift => <option key={gift.id} value={gift.id}>{gift.name}{gift.is_active ? '' : ' (مخفية)'}</option>)}
      </select>
    </label>
    <form onSubmit={event => { event.preventDefault(); void save(); }} className="space-y-3">
      {creating && <label>المعرّف
        <input className={inputStyle} dir="ltr" placeholder="svga-example" required pattern="svga-[a-z0-9-]{1,100}"
          value={item.id} onChange={event => update('id', event.target.value)} />
      </label>}
      <label>الاسم<input className={inputStyle} required maxLength={100} value={item.name} onChange={event => update('name', event.target.value)} /></label>
      <label>السعر<input className={inputStyle} dir="ltr" type="number" required min={1} max={1000000000} value={item.price} onChange={event => update('price', Number(event.target.value))} /></label>
      <label>التصنيف<select className={inputStyle} value={item.category_id}
        onChange={event => {
          const category = event.target.value;
          setItem(current => ({ ...current, category_id: category, relationship_type_id: null }));
        }}>
        {categories.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
      </select></label>
      {item.category_id === 'cp' && <label>نوع علاقة CP
        <select className={inputStyle} required value={item.relationship_type_id ?? ''} onChange={event => update('relationship_type_id', event.target.value || null)}>
          <option value="">اختر نوع العلاقة</option>
          {relationshipTypes.map(type => <option key={type.id} value={type.id}>{type.label}</option>)}
        </select>
      </label>}
      <label>رابط الصورة المصغرة<input className={inputStyle} dir="ltr" required value={item.preview_url} onChange={event => update('preview_url', event.target.value)} /></label>
      <label>رابط حركة SVGA<input className={inputStyle} dir="ltr" required value={item.animation_url} onChange={event => update('animation_url', event.target.value)} /></label>
      <label>ترتيب الظهور<input className={inputStyle} dir="ltr" required type="number" min={0} max={100000} value={item.sort_order} onChange={event => update('sort_order', Number(event.target.value))} /></label>
      <label className="block"><input type="checkbox" checked={item.commercial_rights_verified} disabled={!isOwner} onChange={event => update('commercial_rights_verified', event.target.checked)} /> حقوق الاستخدام التجاري معتمدة</label>
      <label className="block"><input type="checkbox" checked={item.is_active} onChange={event => update('is_active', event.target.checked)} /> تفعيل الهدية</label>
      <label className="block"><input type="checkbox" checked={item.global_announcement_enabled} onChange={event => update('global_announcement_enabled', event.target.checked)} /> السماح بالإعلان العام</label>
      <div className="flex gap-2">
        <button type="submit" className="rounded-lg bg-emerald-900 px-4 py-2 text-white" disabled={busy}>حفظ</button>
        <button type="button" className="rounded-lg border border-amber-400 px-4 py-2" disabled={!item.animation_url.startsWith(assetBase)}
          onClick={() => setPreview(item.animation_url.trim().replaceAll(' ', '%20'))}>معاينة</button>
      </div>
    </form>
    {message && <p role="status">{message}</p>}
    {preview && <div className="relative h-64 overflow-hidden rounded-lg border border-amber-300">
      <button type="button" className="absolute right-2 top-2 z-10 rounded bg-white px-2 py-1" onClick={() => setPreview(null)}>إغلاق</button>
      <SvgaGiftPlayer url={preview} onEnd={() => setPreview(null)} onError={() => {
        setPreview(null);
        setMessage('تعذر تشغيل المعاينة.');
      }} />
    </div>}
  </section>;
}
