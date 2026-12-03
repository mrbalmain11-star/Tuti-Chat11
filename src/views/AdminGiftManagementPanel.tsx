import { useEffect, useState, type FormEvent } from 'react';
import { cinematicVideoForGift, GiftAssetStage } from '../components/GiftAnimationOverlay';
import { SvgaGiftPlayer } from '../components/SvgaGiftPlayer';
import { RoomGiftMessage } from '../components/RoomGiftChat';
import { stagingBackend } from '../services/stagingBackend';

type DisplayMode = 'chat' | 'fullscreen' | 'both';
type CatalogGift = {
  id: string;
  name: string;
  price: number;
  icon?: string;
  catalog_revision: number;
  preview_url: string | null;
  animation_url: string | null;
  audio_url: string | null;
  category_id: string;
  relationship_type_id: string | null;
  rarity: string | null;
  display_mode: DisplayMode;
  sort_order: number | null;
  sound_enabled: boolean;
  is_active: boolean;
  global_announcement_enabled: boolean;
  commercial_rights_verified: boolean;
  archived_at: string | null;
};
type Category = { id: string; label: string; sort_order: number };
type Audit = { id: number; subject_id: string; action: string; actor_name: string; actor_public_id: number; created_at: string };
type CatalogPage = {
  gifts: CatalogGift[]; categories: Category[]; relationshipTypes: Category[]; audit: Audit[]; permissions: string[];
};
type Resource = 'preview_url' | 'animation_url' | 'audio_url';
const modes: Record<DisplayMode, string> = {
  chat: 'تأثير داخل المحادثة', fullscreen: 'تأثير كامل الشاشة', both: 'كلاهما معاً',
};
const field = 'block w-full rounded-lg border border-[#D4AF37]/60 bg-[#092E25] p-2 text-white';
const button = 'rounded-lg border border-[#D4AF37]/60 px-3 py-2 text-[#F4D778] disabled:opacity-50';
const card = 'space-y-2 rounded-xl bg-[#103D30] p-3 text-white';
const base = 'https://rziaedugbdwefbefcxjt.supabase.co/storage/v1/object/public/totichat-gifts/';
const newGift: CatalogGift = {
  id: '', name: '', price: 0, catalog_revision: 0, preview_url: null, animation_url: null, audio_url: null,
  category_id: 'gift', relationship_type_id: null, rarity: 'common', display_mode: 'fullscreen', sort_order: 0,
  sound_enabled: true, is_active: false, global_announcement_enabled: false, commercial_rights_verified: false, archived_at: null,
};
const resourceRules: Record<Resource, { accept: string; size: number; types: Record<string, string> }> = {
  preview_url: { accept: '.png,.jpg,.jpeg,.webp', size: 5, types: { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' } },
  animation_url: { accept: '.svga,.mp4,.webm', size: 24, types: { svga: 'application/octet-stream', mp4: 'video/mp4', webm: 'video/webm' } },
  audio_url: { accept: '.mp3,.ogg,.m4a', size: 8, types: { mp3: 'audio/mpeg', ogg: 'audio/ogg', m4a: 'audio/mp4' } },
};
const animationSource = (gift: CatalogGift) => gift.animation_url ?? cinematicVideoForGift(gift.id);
const format = (url: string | null) => url?.match(/\.([a-z0-9]+)(?:[?#]|$)/i)?.[1].toLowerCase() ?? '';

export function AdminGiftManagementPanel({ isOwner }: { isOwner: boolean }) {
  const [gifts, setGifts] = useState<CatalogGift[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [relationships, setRelationships] = useState<Category[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [status, setStatus] = useState('all');
  const [animation, setAnimation] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<CatalogGift | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState<{ gift: CatalogGift; type: 'chat' | 'fullscreen' | 'audio' } | null>(null);
  const [category, setCategory] = useState<Category>({ id: '', label: '', sort_order: 0 });
  const can = (permission: string) => isOwner || permissions.includes(`gifts.${permission}`);
  const canEdit = can('edit') || can('effects') || can('audio') || can('categories');

  async function load() {
    if (!stagingBackend) throw new Error('Backend unavailable');
    const rows: CatalogGift[] = [];
    let cursor: string | null = null;
    do {
      const response = await stagingBackend.rpc('admin_read_gift_management', { p_after: cursor });
      if (response.error) throw response.error;
      const data = response.data as CatalogPage;
      if (cursor === null) {
        setCategories(data.categories);
        setRelationships(data.relationshipTypes);
        setPermissions(data.permissions);
        setAudit(data.audit);
      }
      rows.push(...data.gifts);
      cursor = data.gifts.length === 100 ? data.gifts[data.gifts.length - 1].id : null;
    } while (cursor !== null);
    setGifts(rows);
  }

  useEffect(() => { void load().catch(() => setNotice('تعذّر تحميل إدارة الهدايا.')); }, []);

  function update<K extends keyof CatalogGift>(key: K, value: CatalogGift[K]) {
    setDraft(current => current && { ...current, [key]: value });
  }

  async function upload(key: Resource, file: File) {
    if (!stagingBackend) return;
    const rules = resourceRules[key];
    const extension = format(file.name);
    const contentType = rules.types[extension];
    if (!contentType || file.size === 0 || file.size > rules.size * 1024 * 1024) {
      setNotice(`صيغة الملف غير مدعومة أو حجمه يتجاوز ${rules.size} MB.`);
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const { data, error: authError } = await stagingBackend.auth.getUser();
      if (authError || !data.user) throw authError ?? new Error('Sign-in required');
      const path = `managed/${data.user.id}/${crypto.randomUUID()}.${extension}`;
      const { error } = await stagingBackend.storage.from('totichat-gifts').upload(path, file, { contentType, upsert: false });
      if (error) throw error;
      update(key, base + path);
    } catch {
      setNotice('تعذّر رفع الملف. تحقق من الاتصال وصلاحية الرفع.');
    } finally {
      setBusy(false);
    }
  }

  async function write(action: 'add' | 'edit' | 'archive' | 'restore', gift: CatalogGift) {
    if (!stagingBackend || busy) return;
    if (action === 'archive' && !window.confirm(`حذف «${gift.name}» وإخفاؤها من صندوق الهدايا؟`)) return;
    const { id, catalog_revision, price, name, preview_url, category_id, relationship_type_id, animation_url,
      audio_url, sound_enabled, display_mode, rarity, sort_order, global_announcement_enabled, is_active,
      commercial_rights_verified } = gift;
    const fields = { name, preview_url, category_id, relationship_type_id, animation_url,
      audio_url, sound_enabled, display_mode, rarity, sort_order, global_announcement_enabled, is_active,
      commercial_rights_verified };
    const data = action === 'add' ? { ...fields, price } : action === 'edit' ? fields : {};
    setBusy(true);
    setNotice('');
    try {
      const { error } = await stagingBackend.rpc('admin_write_gift_management', {
        p_action: action, p_id: id.trim(), p_revision: action === 'add' ? null : catalog_revision, p_data: data,
      });
      if (error) throw error;
      setDraft(null);
      setNotice('تم حفظ التعديل.');
      await load().catch(() => setNotice('تم الحفظ وتعذّر تحديث القائمة.'));
    } catch (error) {
      const code = (error as { message?: string }).message;
      setNotice(code === 'GIFT_REVISION_CHANGED' ? 'تغيّرت الهدية أثناء التعديل. أعد فتحها بعد تحديث القائمة.'
        : code === 'GIFT_LUCK_CONFIGURATION_REQUIRED' ? 'يتطلب هذا التصنيف إعداد قواعد هدية الحظ أولاً.'
        : code === 'GIFT_RIGHTS_OWNER_REQUIRED' ? 'يتطلب تغيير حقوق الوسائط أو اعتمادها صلاحية المالك.'
        : 'تعذّر حفظ الهدية. تحقق من المعرّف والإعدادات والصلاحيات.');
      if (code === 'GIFT_REVISION_CHANGED') await load().catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function saveCategory(event: FormEvent) {
    event.preventDefault();
    if (!stagingBackend || busy) return;
    setBusy(true);
    try {
      const { error } = await stagingBackend.rpc('admin_save_gift_category', {
        p_id: category.id.trim(), p_label: category.label, p_order: category.sort_order,
      });
      if (error) throw error;
      await load();
      setNotice('تم حفظ القسم.');
    } catch {
      setNotice('تعذّر حفظ قسم الهدايا.');
    } finally {
      setBusy(false);
    }
  }

  function fileField(key: Resource, label: string, allowed: boolean) {
    return <label>{label}
      {draft?.[key] && <span className="block break-all text-xs text-[#C5D5CD]">{draft[key]?.split('/').pop()}</span>}
      <input type="file" className={field} accept={resourceRules[key].accept} disabled={!allowed || busy}
        onChange={event => {
          const file = event.target.files?.[0];
          if (file) void upload(key, file);
          event.target.value = '';
        }} />
      {draft?.[key] && allowed && <button type="button" className={button} onClick={() => update(key, null)}>إزالة المرجع</button>}
    </label>;
  }

  const visible = gifts.filter(gift => (gift.id.toLowerCase().includes(query.trim().toLowerCase()) || gift.name.includes(query.trim()))
    && (!categoryFilter || gift.category_id === categoryFilter)
    && (!animation || (format(animationSource(gift)) || 'none') === animation)
    && (status === 'archived' ? Boolean(gift.archived_at) : !gift.archived_at &&
      (status === 'all' || gift.is_active === (status === 'active'))));

  return <section className="space-y-3 rounded-xl bg-[#06281F] p-3 text-white">
    {notice && <p role="status" className="text-[#F4D778]">{notice}</p>}
    {can('add') && <button className={button} type="button" onClick={() => { setCreating(true); setDraft(newGift); }}>إضافة هدية جديدة</button>}
    {can('categories') && <details className={card}>
      <summary>إدارة أقسام الهدايا</summary>
      <form className="grid gap-2" onSubmit={saveCategory}>
        <select className={field} aria-label="القسم" value={categories.some(item => item.id === category.id) ? category.id : ''}
          onChange={event => setCategory(categories.find(item => item.id === event.target.value) ?? { id: '', label: '', sort_order: 0 })}>
          <option value="">قسم جديد</option>
          {categories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <label>معرّف القسم<input className={field} dir="ltr" required value={category.id} onChange={event => setCategory({ ...category, id: event.target.value })} /></label>
        <label>اسم القسم<input className={field} required value={category.label} onChange={event => setCategory({ ...category, label: event.target.value })} /></label>
        <label>ترتيب القسم<input type="number" dir="ltr" min={0} max={100000} className={field} required value={category.sort_order} onChange={event => setCategory({ ...category, sort_order: Number(event.target.value) })} /></label>
        <button className={button} disabled={busy}>حفظ القسم</button>
      </form>
    </details>}
    {draft && <form onSubmit={event => { event.preventDefault(); void write(creating ? 'add' : 'edit', draft); }} className={`${card} grid gap-2`}>
      <fieldset disabled={busy} className="grid gap-2">
        <label>معرّف الهدية<input className={field} dir="ltr" required readOnly={!creating} value={draft.id} onChange={event => update('id', event.target.value)} /></label>
        <label>اسم الهدية<input className={field} maxLength={100} required disabled={!creating && !can('edit')} value={draft.name} onChange={event => update('name', event.target.value)} /></label>
        {creating && <label>السعر<input className={field} dir="ltr" required type="number" min={1} step={1} max={2147483647} value={draft.price || ''} onChange={event => update('price', Number(event.target.value))} /></label>}
        <label>قسم الهدية<select className={field} disabled={!can('categories')} value={draft.category_id}
          onChange={event => setDraft({ ...draft, category_id: event.target.value, relationship_type_id: null })}>
          {categories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select></label>
        {draft.category_id === 'cp' && <label>نوع العلاقة<select className={field} required disabled={!can('categories')} value={draft.relationship_type_id ?? ''}
          onChange={event => update('relationship_type_id', event.target.value || null)}>
          <option value="">اختر نوع العلاقة</option>
          {relationships.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select></label>}
        {fileField('preview_url', 'الصورة المصغرة', creating || can('edit'))}
        {fileField('animation_url', 'ملف الحركة', can('effects'))}
        {fileField('audio_url', 'ملف الصوت', can('audio'))}
        <label>طريقة ظهور الهدية<select className={field} disabled={!can('effects')} value={draft.display_mode}
          onChange={event => update('display_mode', event.target.value as DisplayMode)}>
          {Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>الندرة<select className={field} value={draft.rarity ?? ''} disabled={!creating && !can('edit')} onChange={event => update('rarity', event.target.value || null)}>
          {Array.from(new Set(['', 'common', 'rare', 'epic', 'legendary', 'premium', draft.rarity ?? ''])).map(value => <option key={value} value={value}>{value || 'بدون تحديد'}</option>)}
        </select></label>
        <label>ترتيب الظهور<input type="number" dir="ltr" min={0} max={100000} className={field} value={draft.sort_order ?? ''} disabled={!creating && !can('edit')}
          onChange={event => update('sort_order', event.target.value ? Number(event.target.value) : null)} /></label>
        <label><input type="checkbox" disabled={!can('audio')} checked={draft.sound_enabled} onChange={event => update('sound_enabled', event.target.checked)} /> تشغيل صوت الهدية</label>
        <label><input type="checkbox" disabled={!creating && !can('edit')} checked={draft.is_active} onChange={event => update('is_active', event.target.checked)} /> تفعيل الهدية</label>
        <label><input type="checkbox" disabled={!creating && !can('edit')} checked={draft.global_announcement_enabled} onChange={event => update('global_announcement_enabled', event.target.checked)} /> السماح بالإعلان العام</label>
        <label><input type="checkbox" disabled={!isOwner} checked={draft.commercial_rights_verified} onChange={event => update('commercial_rights_verified', event.target.checked)} /> حقوق الاستخدام معتمدة</label>
        <div className="flex flex-wrap gap-2">
          <button className={button}>حفظ</button>
          <button type="button" className={button} onClick={() => setDraft(null)}>إلغاء</button>
        </div>
      </fieldset>
    </form>}
    <div className="grid grid-cols-2 gap-2">
      <input className={`${field} col-span-2`} aria-label="ابحث عن هدية" placeholder="اسم الهدية أو معرّفها" value={query} onChange={event => setQuery(event.target.value)} />
      <select className={field} aria-label="حالة الهدية" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="all">الهدايا الحالية</option><option value="active">مفعّلة</option><option value="inactive">معطّلة</option><option value="archived">الهدايا المحذوفة</option>
      </select>
      <select aria-label="قسم الهدية" className={field} value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}>
        <option value="">جميع الأقسام</option>{categories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      <select aria-label="صيغة الحركة" className={field} value={animation} onChange={event => setAnimation(event.target.value)}>
        <option value="">جميع الصيغ</option>{['svga','mp4','webm','json','lottie','none'].map(value => <option key={value} value={value}>{value === 'none' ? 'بدون ملف' : value}</option>)}
      </select>
    </div>
    {visible.map(gift => <article key={gift.id} className={card}>
      <div className="flex items-center gap-2">
        {gift.preview_url && <img className="size-12 object-contain" src={gift.preview_url} alt="" loading="lazy" />}
        <div className="min-w-0 break-words">
          <strong>{gift.name}</strong> <bdi>{gift.id}</bdi>
          <p className="text-sm text-[#C5D5CD]">{categories.find(item => item.id === gift.category_id)?.label ?? gift.category_id} · <bdi>{Number(gift.price).toLocaleString('en-US')}</bdi> كوينز · {gift.archived_at ? 'محذوفة' : gift.is_active ? 'مفعّلة' : 'معطّلة'}</p>
          <p className="text-sm text-[#C5D5CD]">{modes[gift.display_mode]} · {format(animationSource(gift)) || 'تأثير التطبيق'} · {gift.sound_enabled ? (gift.audio_url ? 'صوت خارجي' : 'الصوت مفعّل عند توفره') : 'الصوت مكتوم'}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {!gift.archived_at && canEdit && <button className={button} type="button" disabled={busy} onClick={() => { setCreating(false); setDraft(gift); }}>تعديل</button>}
        <button className={button} type="button" onClick={() => setPreview({ gift, type: 'chat' })}>معاينة داخل المحادثة</button>
        {animationSource(gift) && <button className={button} type="button" onClick={() => setPreview({ gift, type: 'fullscreen' })}>معاينة كامل الشاشة</button>}
        {(gift.audio_url || format(gift.animation_url) === 'svga') && <button className={button} type="button" onClick={() => setPreview({ gift, type: 'audio' })}>معاينة الصوت</button>}
        {!gift.archived_at && can('archive') && <button className={button} type="button" disabled={busy} onClick={() => void write('archive', gift)}>حذف</button>}
        {gift.archived_at && can('restore') && <button className={button} type="button" disabled={busy} onClick={() => void write('restore', gift)}>استعادة</button>}
      </div>
    </article>)}
    {can('audit') && <details className={card}>
      <summary>سجل تعديلات الهدايا</summary>
      {audit.map(entry => <div key={entry.id} className="border-b border-[#D4AF37]/30 py-1 text-sm">
        <bdi>{entry.subject_id}</bdi> · {({ add:'إضافة', edit:'تعديل', archive:'حذف', restore:'استعادة', category:'تعديل قسم' } as Record<string,string>)[entry.action] ?? entry.action}
        {' · '}{entry.actor_name} <bdi>{entry.actor_public_id}</bdi> · {new Date(entry.created_at).toLocaleString('en-GB')}
      </div>)}
    </details>}
    {preview && <div className="fixed inset-0 z-50 grid place-content-center bg-[#06281F]/95 p-4" role="dialog" aria-label="معاينة الهدية">
      <button className={`${button} absolute right-4 top-4 z-10`} type="button" onClick={() => setPreview(null)}>إغلاق المعاينة</button>
      {preview.type === 'chat' ? <div className={card}><RoomGiftMessage gift={{
        giftName: preview.gift.name, giftIcon: preview.gift.icon ?? '', thumbnailUrl: preview.gift.preview_url ?? undefined, count: 1, receiverName: 'المستلم',
      }} /></div> : preview.type === 'audio' && preview.gift.audio_url ?
        <audio controls autoPlay src={preview.gift.audio_url} /> :
        format(preview.gift.animation_url) === 'svga' && preview.gift.animation_url ?
          <div className={preview.type === 'audio' ? 'size-1 opacity-0' : 'h-[75vh] w-[90vw]'}>
            <SvgaGiftPlayer url={preview.gift.animation_url} audioUrl={preview.gift.audio_url ?? undefined}
              soundEnabled={preview.type === 'audio' || preview.gift.sound_enabled}
              onEnd={() => setPreview(null)} onError={() => { setPreview(null); setNotice('تعذّرت معاينة التأثير.'); }} />
          </div> : ['mp4','webm'].includes(format(animationSource(preview.gift))) ?
            <video className="max-h-[75vh] max-w-full" src={animationSource(preview.gift) ?? undefined} muted autoPlay playsInline controls /> :
            ['json','lottie'].includes(format(preview.gift.animation_url)) && preview.gift.animation_url ?
              <GiftAssetStage url={preview.gift.animation_url} name={preview.gift.name} /> :
            <p>هذه الصيغة غير متاحة في المعاينة الحالية.</p>}
    </div>}
  </section>;
}
