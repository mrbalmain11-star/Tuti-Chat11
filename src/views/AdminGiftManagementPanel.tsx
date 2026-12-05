import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Gift, Check, Ban, Diamond, Plus, Upload, Download, Search, Pencil, Pause, Play, Trash2, RotateCcw, Coins, ChevronRight, ChevronLeft, ChevronsRight, ChevronsLeft } from 'lucide-react';
import { LuckyGiftArtwork, hasLuckyGiftArtwork } from '../components/LuckyGiftArtwork';
import './adminGiftTable.css';
import { cinematicVideoForGift, GiftAssetStage } from '../components/GiftAnimationOverlay';
import { SvgaGiftPlayer } from '../components/SvgaGiftPlayer';
import { RoomGiftMessage } from '../components/RoomGiftChat';
import { stagingBackend } from '../services/stagingBackend';

type DisplayMode = 'chat' | 'fullscreen' | 'both';
type CatalogGift = {
  id: string;
  name: string;
  price: number;
  description: string; is_draft: boolean; created_at: string|null; updated_at: string|null;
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
type Audit = { previous_data?:CatalogGift;new_data?:CatalogGift;id: number; subject_id: string; action: string; actor_name: string; actor_public_id: number; created_at: string };
type CatalogPage = {
  assets:string[]; gifts: CatalogGift[]; categories: Category[]; relationshipTypes: Category[]; audit: Audit[]; permissions: string[];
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
  id:'',name:'',price:0,description:'',is_draft:true,created_at:null,updated_at:null, catalog_revision: 0, preview_url: null, animation_url: null, audio_url: null,
  category_id: 'gift', relationship_type_id: null, rarity: 'common', display_mode: 'fullscreen', sort_order: 0,
  sound_enabled: true, is_active: false, global_announcement_enabled: false, commercial_rights_verified: false, archived_at: null,
};
const resourceRules: Record<Resource, { accept: string; size: number; types: Record<string, string> }> = {
  preview_url: { accept: '.png,.jpg,.jpeg,.webp', size: 5, types: { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' } },
  animation_url: { accept: '.svga,.mp4,.webm', size: 24, types: { svga: 'application/octet-stream', mp4: 'video/mp4', webm: 'video/webm' } },
  audio_url: { accept: '.mp3,.ogg,.m4a,.aac', size: 8, types: { mp3: 'audio/mpeg', ogg: 'audio/ogg', m4a:'audio/mp4',aac:'audio/aac' } },
};
const animationSource = (gift: CatalogGift) => gift.animation_url ?? cinematicVideoForGift(gift.id);
const format = (url: string | null) => url?.match(/\.([a-z0-9]+)(?:[?#]|$)/i)?.[1].toLowerCase() ?? '';

export function AdminGiftManagementPanel({ isOwner, initialCustom = false }: { isOwner: boolean; initialCustom?: boolean }) {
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
  const [priceEdit, setPriceEdit] = useState<{ gift: CatalogGift; value: string } | null>(null);
  const [preview, setPreview] = useState<{ gift: CatalogGift; type: 'chat' | 'fullscreen' | 'audio' } | null>(null);
  const [category, setCategory] = useState<Category>({ id: '', label: '', sort_order: 0 });
  const [paused,setPaused]=useState(false),[muted,setMuted]=useState(false),[replay,setReplay]=useState(0);
  const [mediaKind,setMediaKind]=useState('auto');
  useEffect(()=>{setPaused(false);setMuted(false);setReplay(0)},[preview]);
  const [assets,setAssets]=useState<string[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState('');
  const [page,setPage]=useState(1),[size,setSize]=useState(10),[sort,setSort]=useState('default');
  const [selectionMode,setSelectionMode]=useState(false);
  const [selected,setSelected]=useState<string[]>([]),[removing,setRemoving]=useState<CatalogGift[]>([]);
  const [auditSearch,setAuditSearch]=useState(''),[auditAction,setAuditAction]=useState('');
  const priceAllowed=isOwner||permissions.includes('gift_prices.manage');
  const can = (permission: string) => isOwner || permissions.includes(`gifts.${permission}`);
  const canEdit = priceAllowed || can('edit') || can('effects') || can('audio') || can('categories');
  const canAddCustom = can('add') && can('categories') && categories.some(item => item.id === 'custom');
  const initialCustomOpened = useRef(false);
  function startCustomGift() {
    if (!canAddCustom || busy) return;
    setCreating(true);
    setMediaKind('auto');
    setDraft({ ...newGift, id: 'custom-' + crypto.randomUUID(), category_id: 'custom',
      display_mode: can('effects') ? 'chat' : 'fullscreen', sound_enabled: true });
    setCategoryFilter('custom');
    setStatus('all');
    setQuery('');
    setNotice('');
    window.setTimeout(() => document.getElementById('gift-editor')?.scrollIntoView({ block: 'start' }), 0);
  }
  useEffect(() => {
    if (initialCustom && loaded && canAddCustom && !initialCustomOpened.current && !busy) {
      initialCustomOpened.current = true;
      startCustomGift();
    }
  }, [initialCustom, loaded, canAddCustom, busy]);

  async function load() {
    if (!stagingBackend) throw new Error('Backend unavailable');
    const rows: CatalogGift[] = [];
    let cursor: string | null = null;
    do {
      const response = await stagingBackend.rpc('admin_read_gift_management', { p_after: cursor });
      if (response.error) throw response.error;
      const data = response.data as CatalogPage;
      if (cursor === null) {
        setAssets(data.assets); setCategories(data.categories);
        setRelationships(data.relationshipTypes);
        setPermissions(data.permissions);
        setAudit(data.audit);
      }
      rows.push(...data.gifts);
      cursor = data.gifts.length === 100 ? data.gifts[data.gifts.length - 1].id : null;
    } while (cursor !== null);
    setGifts(rows);setLoaded(true);setError('');
  }

  function refresh() {
    void load().catch(e=>setError(e.code==='42501'?'تحقق من الجلسة وصلاحية إدارة الهدايا.':'تعذّر تحميل الهدايا. تحقق من الاتصال.'));
  }
  useEffect(()=>{
    refresh();
    const timer=window.setInterval(()=>{if(!document.hidden)refresh()},15000);
    window.addEventListener('focus',refresh);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh)};
  },[]);
  useEffect(()=>setPage(1),[size,sort,query,status,animation,categoryFilter]);

  function update<K extends keyof CatalogGift>(key: K, value: CatalogGift[K]) {
    setDraft(current => current && { ...current, [key]: value });
  }

  async function upload(key: Resource, file: File) {
    if (!stagingBackend) return;
    const rules = resourceRules[key];
    const extension = format(file.name);
    const contentType = accepted(key,extension) ? rules.types[extension] : null;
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

  type Change={id:string;action:string;revision?:number;fields?:Record<string,unknown>;confirmation?:string};
  const editable=['name','price','description','is_active','is_draft','category_id','relationship_type_id','preview_url','animation_url','audio_url','sound_enabled','display_mode','rarity','sort_order','global_announcement_enabled','commercial_rights_verified'] as const;
  function change(g:CatalogGift,fields:Record<string,unknown>,action='edit'):Change {
    return {id:g.id,action,revision:g.catalog_revision,fields};
  }
  async function apply(items:Change[]) {
    if(!stagingBackend||busy||!items.length)return;
    setBusy(true);setNotice('');
    try {
      const {data,error}=await stagingBackend.rpc('admin_submit_gift_changes',{p_items:items});
      if(error)throw error;
      if(!data?.ok)throw data;
      setDraft(null);setPriceEdit(null);setSelected([]);setRemoving([]);setNotice('تم الحفظ');
      await load().catch(()=>setError('تم الحفظ وتعذّر تحديث القائمة.'));
    } catch(err) {
      const failure=err as {message:string;code:string};
      setNotice(failure.code==='23503'?'لهذه الهدية سجل مالي يمنع الحذف النهائي.':'تعذّر الحفظ · '+failure.message);
      refresh();
    } finally {setBusy(false)}
  }
  function saveGift(g:CatalogGift) {
    if (g.category_id === 'custom' && g.is_active && !g.is_draft && !g.preview_url) {
      setNotice('أضف صورة الهدية المخصصة قبل نشرها.');
      return;
    }
    const prev=gifts.find(item=>item.id===g.id);
    const fields=Object.fromEntries(editable.filter(k=>creating||prev?.[k]!==g[k]).map(k=>[k,g[k]]));
    if(!Object.keys(fields).length){setDraft(null);return}
    if(window.confirm('تأكيد حفظ '+g.name+'؟'))void apply([change(g,fields,creating?'add':'edit')]);
  }
  async function exportList(){
    const file=new File([JSON.stringify(visible,null,2)],'totichat-gifts.json',{type:'application/json'});
    if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});return}catch(e){if((e as Error).name==='AbortError')return}}
    const url=URL.createObjectURL(new Blob([JSON.stringify(visible,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='totichat-gifts.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  }
  async function importList(file:File){
    try {
      if(file.size>4*1024*1024)throw Error();
      const rows:CatalogGift[]=JSON.parse(await file.text());
      if(!Array.isArray(rows)||!rows.length||rows.length>500||rows.some(g=>!g?.id||!g.name||!Number.isInteger(g.price)))throw Error();
      if(window.confirm('إضافة '+rows.length+' هدية؟ يجب أن تكون المعرّفات جديدة.'))await apply(rows.map(g=>change(g,Object.fromEntries(editable.filter(k=>k in g).map(k=>[k,g[k]])),'add')));
    }catch{setNotice('اختر ملف JSON بصيغة تصدير القائمة يحتوي على 1 إلى 500 هدية.')}
  }
  function bulk(action:string){
    const rows=gifts.filter(g=>selected.includes(g.id));
    if(action==='archive'){setRemoving(rows);return}
    const value=action==='price'||action==='category_id'?window.prompt(action==='price'?'السعر الجديد':'معرّف القسم الجديد'):null;
    if(action==='price'&&(!value||!/^[1-9][0-9]*$/.test(value)))return;
    if(action==='category_id'&&!categories.some(c=>c.id===value))return;
    if(window.confirm('تأكيد تعديل '+rows.length+' هدية؟'))void apply(rows.map(g=>change(g,action==='price'?{price:Number(value)}:action==='category_id'?{category_id:value}:{is_active:action==='publish',is_draft:false})));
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

  function accepted(key: Resource,ext:string) {
    if(key==='animation_url'&&mediaKind==='video')return ['mp4','webm'].includes(ext);
    if(key==='animation_url'&&mediaKind==='svga')return ext==='svga';
    return !!resourceRules[key].types[ext];
  }
  function fileField(key: Resource, label: string, allowed: boolean) {
    return <label>{label}
      {draft?.[key] && <span className="block break-all text-xs text-[#C5D5CD]">{draft[key]?.split('/').pop()}</span>}
      <input type="file" className={field} accept={Object.keys(resourceRules[key].types).filter(ext=>accepted(key,ext)).map(ext=>'.'+ext).join(',')} disabled={!allowed || busy}
        onChange={event => {
          const file = event.target.files?.[0];
          if (file) void upload(key, file);
          event.target.value = '';
        }} />
      <select aria-label={'اختيار '+label+' من التخزين'} className={field} disabled={!allowed||busy} value={draft?.[key]??''} onChange={e=>update(key,e.target.value||null)}><option value="">اختر من التخزين</option>{assets.filter(path=>accepted(key,format(path))).map(path=><option key={path} value={base+path}>{path}</option>)}</select>
      {draft?.[key] && allowed && <button type="button" className={button} onClick={() => update(key, null)}>إزالة المرجع</button>}
    </label>;
  }

  const labels:Record<string,string>={all:'جميع الحالات',active:'منشورة',inactive:'موقوفة',draft:'مسودة',archived:'محذوفة'};
  const stateOf=(g:CatalogGift)=>g.archived_at?'archived':g.is_draft?'draft':g.is_active?'active':'inactive';
  const visible=gifts.filter(g=>[g.name,g.id,g.price,g.category_id,categories.find(c=>c.id===g.category_id)?.label].some(v=>String(v??'').toLowerCase().includes(query.trim().toLowerCase()))&&(!categoryFilter||g.category_id===categoryFilter)&&(!animation||(format(animationSource(g))||'none')===animation)&&(status==='all'||stateOf(g)===status)).sort((a,b)=>{
    if(sort==='high'||sort==='low')return (a.price-b.price)*(sort==='high'?-1:1);
    if(['new','old','changed'].includes(sort)){
      const k=sort==='changed'?'updated_at':'created_at';
      if(!a[k]||!b[k])return Number(!!b[k])-Number(!!a[k]);
      return a[k].localeCompare(b[k])*(sort==='old'?1:-1);
    }
    return (a.sort_order??0)-(b.sort_order??0)||a.id.localeCompare(b.id);
  });
  const pages=Math.max(1,Math.ceil(visible.length/size)),current=Math.min(page,pages);
  const shown=visible.slice((current-1)*size,current*size);
  const stats = [
    { key:'all', label:'إجمالي الهدايا', Icon:Gift },
    { key:'active', label:'منشورة', Icon:Check },
    { key:'inactive', label:'موقوفة', Icon:Ban },
    { key:'archived', label:'محذوفة', Icon:Diamond },
  ];
  const pageButtons = Array.from({length:Math.min(3,pages)},(_,i)=>Math.max(1,Math.min(current-1,pages-2))+i);
  function giftFormat(g: CatalogGift) {
    const ext=format(animationSource(g));
    return ext==='svga' ? {label:'SVGA',kind:'svga'} :
      ['mp4','webm'].includes(ext) ? {label:'فيديو',kind:'video'} :
      ['json','lottie'].includes(ext) ? {label:'Lottie',kind:'svga'} :
      {label:g.preview_url?(format(g.preview_url)||'صورة').toUpperCase():'ثابتة',kind:'static'};
  }
  function editGift(g:CatalogGift) {
    setCreating(false);setMediaKind('auto');setDraft(g);
    window.setTimeout(()=>document.getElementById('gift-editor')?.scrollIntoView({block:'start'}),0);
  }
  function changePrice(event:FormEvent) {
    event.preventDefault();
    if (!priceEdit || !priceAllowed || busy) return;
    const price=Number(priceEdit.value);
    if (!/^[0-9]+$/.test(priceEdit.value) || !Number.isSafeInteger(price) || price<1 || price>2147483647) {
      setNotice('أدخل سعراً صحيحاً بالكونز من 1 إلى 2147483647.');return;
    }
    if (price===priceEdit.gift.price) {setPriceEdit(null);return;}
    void apply([change(priceEdit.gift,{price})]);
  }
  return <section dir="rtl" className="tc-admin-gifts min-w-0 space-y-3 text-white">
    {error&&<div role="alert">{error} <button className={button} onClick={refresh}>إعادة المحاولة</button></div>}
    {notice&&<p role="status" className="break-words text-[#F4D778]">{notice}</p>}
    <div className="tc-ag-heading"><Gift size={26}/><div><h3>إدارة أسعار الهدايا</h3><p>عرض جميع الهدايا وتعديل الأسعار والتحكم بالنشر</p></div></div>
    <div className="tc-ag-stats">{[...stats].reverse().map(({key,label,Icon})=><button type="button" data-status={key} aria-pressed={status===key} key={key} onClick={()=>setStatus(key)}>
      <Icon size={19}/><strong><bdi>{loaded?(key==='all'?gifts.length:gifts.filter(g=>stateOf(g)===key).length).toLocaleString('en-US'):'…'}</bdi></strong><small>{label}</small>
    </button>)}</div>
    <div className="tc-ag-toolbar">
      <button type="button" disabled={!loaded||busy} className="tc-ag-outline" onClick={exportList}><Download size={15}/>تصدير القائمة</button>
      {can('add')&&<label className="tc-ag-outline"><Upload size={15}/>استيراد متعدد<input type="file" accept=".json" className="sr-only" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void importList(f);e.target.value='';}}/></label>}
      {can('add')&&<button type="button" disabled={busy||!loaded} className="tc-ag-add" onClick={()=>{setCreating(true);setMediaKind('auto');setDraft({...newGift,id:crypto.randomUUID()});setTimeout(()=>document.getElementById('gift-editor')?.scrollIntoView({block:'start'}),0);}}><Plus size={17}/>إضافة هدية</button>}
      {canAddCustom&&<button type="button" className="tc-ag-outline tc-ag-custom" disabled={busy} onClick={startCustomGift}>+ إضافة هدية مخصصة</button>}
    </div>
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
    {draft && <form id="gift-editor" onSubmit={event => { event.preventDefault(); const intent=((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value; saveGift(intent==='publish'||intent==='draft'?{...draft,is_active:intent==='publish',is_draft:intent==='draft'}:draft); }} className={`${card} grid gap-2`}>
      <fieldset disabled={busy} className="grid gap-2">
        {creating && draft.category_id === 'custom' && <div className="rounded-lg border border-[#D4AF37]/40 p-2 text-[#F4D778]">
          <strong>إضافة هدية مخصصة</strong>
          <p className="text-xs text-[#C5D5CD]">تظهر في تبويب مخصص بعد النشر. السعر بالكونز ويُخصم وفق نظام الهدايا العادي.</p>
        </div>}
        <label>معرّف الهدية<input className={field} dir="ltr" required readOnly={!creating} value={draft.id} onChange={event => update('id', event.target.value)} /></label>
        <label>اسم الهدية<input className={field} maxLength={100} required disabled={!creating && !can('edit')} value={draft.name} onChange={event => update('name', event.target.value)} /></label>
        {(creating || priceAllowed) && <label>السعر<input className={field} dir="ltr" required type="number" min={1} step={1} max={2147483647} value={draft.price || ''} onChange={event => update('price', Number(event.target.value))} /></label>}
        <label>وصف الهدية<textarea className={field} maxLength={2000} disabled={!creating&&!can('edit')} value={draft.description??''} onChange={e=>update('description',e.target.value)}/></label>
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
        {draft.category_id === 'custom' && draft.preview_url && <div className="flex justify-center rounded-lg bg-[#092E25] p-2"><img src={draft.preview_url} alt="معاينة الهدية المخصصة" className="h-24 w-24 object-contain" /></div>}
        <label>نوع التأثير<select className={field} value={mediaKind} disabled={!can('effects')} onChange={e=>{setMediaKind(e.target.value);update('animation_url',null)}}><option value="auto">حسب الملف الحالي</option><option value="static">صورة ثابتة</option><option value="svga">SVGA</option><option value="video">فيديو</option></select></label>
        {mediaKind!=='static'&&fileField('animation_url',mediaKind==='video'?'ملف الفيديو':'ملف الحركة',can('effects'))}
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
          {creating?<><button className={button} value="draft">حفظ كمسودة</button><button className={button} value="publish">حفظ ونشر</button></>:<button className={button}>حفظ التعديل</button>}
          {animationSource(draft)&&<button type="button" className={button} onClick={()=>setPreview({gift:draft,type:'fullscreen'})}>معاينة الحركة</button>}{draft.audio_url&&<audio controls src={draft.audio_url}/>} 
          <button type="button" className={button} onClick={() => setDraft(null)}>إلغاء</button>
        </div>
      </fieldset>
    </form>}
    <label className="tc-ag-search"><Search size={17}/><input aria-label="ابحث عن هدية" placeholder="ابحث باسم الهدية أو المعرف (ID)" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <div className="tc-ag-filters">
      <label>الحالة<select aria-label="حالة الهدية" value={status} onChange={e=>setStatus(e.target.value)}>{Object.entries(labels).map(([key,v])=><option key={key} value={key}>{v}</option>)}</select></label>
      <label>النوع<select aria-label="صيغة الحركة" value={animation} onChange={e=>setAnimation(e.target.value)}><option value="">جميع الأنواع</option>{['svga','mp4','webm','json','lottie','none'].map(value=><option key={value} value={value}>{value==='none'?'ثابتة':value}</option>)}</select></label>
      <label>الترتيب<select aria-label="الترتيب" value={sort} onChange={e=>setSort(e.target.value)}>{Object.entries({default:'حسب الترتيب',high:'الأعلى سعراً',low:'الأقل سعراً',new:'الأحدث',old:'الأقدم',changed:'آخر تعديل'}).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
    </div>
    <details className="tc-ag-extra"><summary>خيارات إضافية</summary>
      <select aria-label="قسم الهدية" className={field} value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="">جميع الأقسام</option>{categories.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select>
      <label><input type="checkbox" checked={selectionMode} onChange={e=>{setSelectionMode(e.target.checked);if(!e.target.checked)setSelected([]);}}/> تفعيل التحديد المتعدد</label>
      {selectionMode&&<label><input type="checkbox" checked={shown.length>0&&shown.every(g=>selected.includes(g.id))} onChange={e=>setSelected(e.target.checked?[...new Set([...selected,...shown.map(g=>g.id)])]:selected.filter(id=>!shown.some(g=>g.id===id)))}/> تحديد الصفحة</label>}
    </details>
    {!!selected.length&&<div className="flex flex-wrap gap-1">{[['publish','نشر',can('edit')],['pause','إيقاف',can('edit')],['price','السعر',priceAllowed],['category_id','القسم',can('categories')],['archive','حذف',can('archive')]].map(([k,v,ok])=>ok&&<button key={String(k)} disabled={busy} className={button} onClick={()=>bulk(String(k))}>{String(v)} ({selected.length})</button>)}</div>}
    <div className="tc-ag-scroll" role="region" aria-label="قائمة الهدايا" tabIndex={0}>
      <table className="tc-ag-table">
        <colgroup><col className="ag-no"/><col className="ag-art"/><col className="ag-name"/><col className="ag-price"/><col className="ag-kind"/><col className="ag-state"/><col className="ag-actions"/></colgroup>
        <thead><tr><th>#</th><th>صورة</th><th>اسم الهدية</th><th>السعر (عملة)</th><th>النوع</th><th>الحالة</th><th>إجراءات</th></tr></thead>
        <tbody>{shown.map((g,index)=>{
          const state=stateOf(g),kind=giftFormat(g);
          return <tr key={g.id}>
            <td><bdi>{(current-1)*size+index+1}</bdi></td>
            <td><button type="button" className="tc-ag-art" aria-label={'معاينة '+g.name} onClick={()=>setPreview({gift:g,type:animationSource(g)?'fullscreen':g.audio_url?'audio':'chat'})}>{g.preview_url?<img src={g.preview_url} alt="" loading="lazy"/>:hasLuckyGiftArtwork(g.id)?<LuckyGiftArtwork giftId={g.id}/>:g.icon||'🎁'}</button></td>
            <td className="tc-ag-name" title={g.id}>{g.name}</td>
            <td><button type="button" className="tc-ag-price" disabled={busy||!priceAllowed||!!g.archived_at} aria-label={'تعديل سعر '+g.name} onClick={()=>{setNotice('');setPriceEdit({gift:g,value:String(g.price)});}}><Coins size={12}/><bdi>{g.price.toLocaleString('en-US')}</bdi>{priceAllowed&&!g.archived_at&&<Pencil size={11}/>}</button></td>
            <td><span className="tc-ag-kind" data-kind={kind.kind}>{kind.label}</span></td>
            <td><button type="button" className="tc-ag-state" data-state={state} role="switch" aria-checked={state==='active'} disabled={busy||!can('edit')||!!g.archived_at} aria-label={'نشر '+g.name} onClick={()=>void apply([change(g,{is_active:!g.is_active,is_draft:false})])}><span className="tc-ag-toggle"/><small>{labels[state]}</small></button></td>
            <td><div className="tc-ag-actions">
              {!g.archived_at&&canEdit&&<button type="button" title="تعديل" aria-label={'تعديل '+g.name} disabled={busy} onClick={()=>editGift(g)}><Pencil size={13}/></button>}
              {!g.archived_at&&can('edit')&&<button type="button" title={g.is_active?'إيقاف النشر':'نشر'} aria-label={(g.is_active?'إيقاف نشر ':'نشر ')+g.name} disabled={busy} onClick={()=>void apply([change(g,{is_active:!g.is_active,is_draft:false})])}>{g.is_active?<Pause size={13}/>:<Play size={13}/>}</button>}
              {!g.archived_at&&can('archive')&&<button type="button" data-danger title="حذف" aria-label={'حذف '+g.name} disabled={busy} onClick={()=>setRemoving([g])}><Trash2 size={13}/></button>}
              {g.archived_at&&can('restore')&&<button type="button" title="استعادة" aria-label={'استعادة '+g.name} disabled={busy} onClick={()=>void apply([change(g,{},'restore')])}><RotateCcw size={13}/></button>}
              {g.archived_at&&isOwner&&<button type="button" data-danger title="حذف نهائي" aria-label={'حذف نهائي '+g.name} disabled={busy} onClick={()=>{if(window.confirm('حذف نهائي؟')&&window.prompt('اكتب معرّف الهدية للتأكيد')===g.id)void apply([{...change(g,{},'purge'),confirmation:g.id}]);}}><Trash2 size={13}/></button>}
              {selectionMode&&<input type="checkbox" className="tc-ag-row-select" aria-label={'تحديد '+g.name} checked={selected.includes(g.id)} onChange={e=>setSelected(e.target.checked?[...selected,g.id]:selected.filter(id=>id!==g.id))}/>}
            </div></td>
          </tr>;
        })}{!shown.length&&<tr><td colSpan={7} className="py-6 text-center">{loaded?'لا توجد هدايا مطابقة':'جارٍ تحميل الهدايا...'}</td></tr>}</tbody>
      </table>
    </div>
    <div className="tc-ag-pagination">
      <small>عرض <bdi>{visible.length?(current-1)*size+1:0} - {Math.min(current*size,visible.length)}</bdi> من <bdi>{visible.length}</bdi></small>
      <div className="tc-ag-pages" dir="ltr">
        <button type="button" aria-label="أول صفحة" disabled={current===1} onClick={()=>setPage(1)}><ChevronsLeft size={13}/></button>
        <button type="button" aria-label="السابق" disabled={current===1} onClick={()=>setPage(current-1)}><ChevronLeft size={13}/></button>
        {pageButtons.map(n=><button type="button" key={n} aria-current={n===current?'page':undefined} onClick={()=>setPage(n)}>{n}</button>)}
        <button type="button" aria-label="التالي" disabled={current===pages} onClick={()=>setPage(current+1)}><ChevronRight size={13}/></button>
        <button type="button" aria-label="آخر صفحة" disabled={current===pages} onClick={()=>setPage(pages)}><ChevronsRight size={13}/></button>
      </div>
      <label>لكل صفحة <select aria-label="لكل صفحة" value={size} onChange={e=>setSize(Number(e.target.value))}>{[10,20,50].map(n=><option key={n}>{n}</option>)}</select></label>
    </div>
    {priceEdit&&<div className="tc-ag-dialog" role="dialog" aria-modal="true" aria-label="تعديل سعر الهدية">
      <form className={card} onSubmit={changePrice}>
        <h3 className="font-bold text-[#F4D778]">تعديل سعر {priceEdit.gift.name}</h3>
        <p>السعر الحالي: <bdi>{priceEdit.gift.price.toLocaleString('en-US')}</bdi> كونز</p>
        <label>السعر الجديد بالكونز<input dir="ltr" inputMode="numeric" pattern="[0-9]+" required className={field} value={priceEdit.value} disabled={busy} onChange={e=>setPriceEdit({...priceEdit,value:e.target.value})}/></label>
        {notice&&<p role="status" className="text-[#F4D778]">{notice}</p>}
        <div className="flex gap-2"><button type="submit" className="tc-ag-add" disabled={busy}>{busy?'جارٍ الحفظ...':'تأكيد السعر'}</button><button type="button" className={button} disabled={busy} onClick={()=>setPriceEdit(null)}>إلغاء</button></div>
      </form>
    </div>}
    {removing.length>0&&<div role="alertdialog" className="fixed inset-0 z-50 grid place-content-center bg-black/70 p-4"><div className={card}><p>هل أنت متأكد من حذف هذه الهدية؟</p><p>{removing.map(g=>g.name).join('، ')}</p><button className={button} disabled={busy} onClick={()=>void apply(removing.map(g=>change(g,{},'archive')))}>تأكيد الحذف</button><button className={button} disabled={busy} onClick={()=>setRemoving([])}>إلغاء</button></div></div>}
    {can('audit') && <details className={card}>
      <summary>سجل تعديلات الهدايا</summary>
      <input className={field} placeholder="بحث في السجل" value={auditSearch} onChange={e=>setAuditSearch(e.target.value)}/><select className={field} aria-label="نوع العملية" value={auditAction} onChange={e=>setAuditAction(e.target.value)}><option value="">جميع العمليات</option>{Array.from(new Set(audit.map(a=>a.action))).map(k=><option key={k}>{k}</option>)}</select>
      {audit.filter(a=>JSON.stringify(a).toLowerCase().includes(auditSearch.toLowerCase())&&(!auditAction||a.action===auditAction)).map(entry => <div key={entry.id} className="border-b border-[#D4AF37]/30 py-1 text-sm">
        <bdi>{entry.subject_id}</bdi> · {({ add:'إضافة', edit:'تعديل', archive:'حذف', restore:'استعادة', category:'تعديل قسم' } as Record<string,string>)[entry.action] ?? entry.action}
        {' · '}{entry.new_data?.name??entry.previous_data?.name} · {entry.actor_name} <bdi>{entry.actor_public_id}</bdi> · {new Date(entry.created_at).toLocaleString('en-GB')}<details><summary>تفاصيل العملية</summary><pre dir="ltr" className="whitespace-pre-wrap break-all">{JSON.stringify({previous:entry.previous_data,next:entry.new_data},null,2)}</pre></details>
      </div>)}
    </details>}
    {preview && <div className="fixed inset-0 z-50 grid place-content-center bg-[#06281F]/95 p-4" role="dialog" aria-label="معاينة الهدية">
      <button className={`${button} absolute right-4 top-4 z-10`} type="button" onClick={() => setPreview(null)}>إغلاق المعاينة</button>
      {format(preview.gift.animation_url)==='svga'&&<div className="absolute inset-x-2 bottom-5 z-10 flex justify-center gap-1"><button className={button} onClick={()=>setPaused(!paused)}>{paused?'تشغيل':'إيقاف مؤقت'}</button><button className={button} onClick={()=>{setPaused(false);setReplay(replay+1)}}>إعادة التشغيل</button><button className={button} onClick={()=>setMuted(!muted)}>{muted?'تشغيل الصوت':'كتم الصوت'}</button></div>}
      {preview.type === 'chat' ? <div className={card}><RoomGiftMessage gift={{
        giftName: preview.gift.name, giftIcon: preview.gift.icon ?? '', thumbnailUrl: preview.gift.preview_url ?? undefined, count: 1, receiverName: 'المستلم',
      }} /></div> : preview.type === 'audio' && preview.gift.audio_url ?
        <audio controls autoPlay src={preview.gift.audio_url} /> :
        format(preview.gift.animation_url) === 'svga' && preview.gift.animation_url ?
          <div className={preview.type === 'audio' ? 'size-1 opacity-0' : 'h-[75vh] w-[90vw]'}>
            <SvgaGiftPlayer key={replay} previewPaused={paused} previewMuted={muted} url={preview.gift.animation_url} audioUrl={preview.gift.audio_url ?? undefined}
              soundEnabled={preview.type === 'audio' || preview.gift.sound_enabled}
              onEnd={() => setPaused(true)} onError={() => { setPreview(null); setNotice('تعذّرت معاينة التأثير.'); }} />
          </div> : ['mp4','webm'].includes(format(animationSource(preview.gift))) ?
            <video className="max-h-[75vh] max-w-full" src={animationSource(preview.gift) ?? undefined} autoPlay playsInline controls /> :
            ['json','lottie'].includes(format(preview.gift.animation_url)) && preview.gift.animation_url ?
              <GiftAssetStage url={preview.gift.animation_url} name={preview.gift.name} /> :
            <p>هذه الصيغة غير متاحة في المعاينة الحالية.</p>}
    </div>}
  </section>;
}
