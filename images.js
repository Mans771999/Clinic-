import * as db from './db.js';
import {L, uid, today, fdate, label, opts} from './util.js';
import {h, btn, empty, formSheet, sheet, confirmBox, toast} from './ui.js';
import {render} from './app.js';

let urls = [];
export const freeUrls = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; };
export const urlFor = img => { const u = URL.createObjectURL(new Blob([img.data], {type:img.mime})); urls.push(u); return u; };

/** Small files are kept untouched; large photos are resized to 2400px JPEG. Stored as ArrayBuffer (reliable on iOS). */
async function prepare(file) {
  if (!file.type.startsWith('image/')) throw new Error(L('الملف ليس صورة','Not an image'));
  let blob = file;
  if (file.size > 2.5 * 1024 * 1024) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width*k); c.height = Math.round(bmp.height*k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    blob = await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('resize failed')), 'image/jpeg', .92));
  }
  return {data:await blob.arrayBuffer(), mime:blob.type};
}

export function addImages(ownerType, ownerId, patientId, kind) {
  formSheet({title:L('إضافة صور / أشعة','Add images / radiographs'), fields:[
    {name:'files', label:L('الصور','Images'), type:'file', multiple:true, required:true},
    {name:'kind', label:L('النوع','Type'), type:'select', options:opts('imgKind'), value:kind || (ownerType === 'endo' ? 'pre' : 'other'), half:true},
    {name:'date', label:L('التاريخ','Date'), type:'date', value:today(), required:true, half:true},
    {name:'desc', label:L('الوصف','Description'), type:'textarea', rows:2}
  ], onSave: async v => {
    if (!v.files.length) { toast(L('اختر صورة','Choose an image'), true); return false; }
    const ops = [];
    for (const f of v.files) ops.push(['put','images', {id:uid(), ownerType, ownerId, patientId, kind:v.kind, date:v.date, desc:v.desc, ...await prepare(f)}]);
    await db.batch(ops); toast(L('تم حفظ الصور','Images saved')); render();
  }});
}

function view(img) {
  const url = urlFor(img);
  let close;
  close = sheet(label('imgKind', img.kind), h('.viewer', h('img', {src:url, alt:img.desc || ''}),
    h('p', fdate(img.date)), img.desc ? h('p', img.desc) : null,
    h('.row.gap', h('a.btn.soft', {href:url, download:`xray-${img.date}.${img.mime.split('/')[1]}`}, L('تنزيل','Download')),
      btn(L('حذف الصورة','Delete image'), async () => {
        if (!await confirmBox(L('حذف هذه الصورة نهائياً؟','Delete this image permanently?'))) return;
        await db.del('images', img.id); close(); render();
      }, 'danger ghost'))));
}

export async function gallery(ownerType, ownerId, patientId) {
  freeUrls();
  const imgs = await db.by('images', ownerType === 'patient' ? 'patientId' : 'ownerId', ownerId);
  imgs.sort((a,b) => a.date.localeCompare(b.date));
  return h('div',
    h('.section-head', h('h3', L(`الصور والأشعة (${imgs.length})`, `Images (${imgs.length})`)), btn(L('إضافة','Add'), () => addImages(ownerType, ownerId, patientId), 'small')),
    imgs.length ? h('.thumbs', imgs.map(i => h('button.thumb', {type:'button', onclick:() => view(i)}, h('img', {src:urlFor(i), alt:i.desc || label('imgKind', i.kind)}), h('span', label('imgKind', i.kind))))) : empty(L('لا توجد صور','No images yet')));
}

/** Before/after comparison with a slider and a side-by-side view. */
export function compare(imgs) {
  if (imgs.length < 2) return h('p.muted', L('أضف صورتين على الأقل للمقارنة','Add at least two images to compare'));
  const u = imgs.map(urlFor);
  const name = i => `${label('imgKind', i.kind)} — ${fdate(i.date)}`;
  const pick = sel => { const s = h('select', {'aria-label':L('اختر صورة','Choose image')}, imgs.map((i, n) => h('option', {value:n}, name(i)))); s.value = sel; return s; };
  const first = Math.max(0, imgs.findIndex(i => i.kind === 'pre'));
  let last = imgs.map(i => i.kind).lastIndexOf('post'); if (last < 0 || last === first) last = first === imgs.length-1 ? 0 : imgs.length-1;
  const a = pick(first), b = pick(last);
  const before = h('img', {alt:'before'}), after = h('img', {alt:'after'}), bar = h('.bar'), s1 = h('img'), s2 = h('img');
  const range = h('input', {type:'range', min:0, max:100, value:50, 'aria-label':L('مقارنة','Compare')});
  const move = () => { after.style.clipPath = `inset(0 0 0 ${range.value}%)`; bar.style.left = range.value + '%'; };
  const set = () => { before.src = s1.src = u[a.value]; after.src = s2.src = u[b.value]; move(); };
  range.addEventListener('input', move); a.addEventListener('change', set); b.addEventListener('change', set); set();
  return h('div', h('.grid.mb', h('label.field.half', h('span', L('قبل','Before')), a), h('label.field.half', h('span', L('بعد','After')), b)),
    h('.compare', before, after, bar), range, h('.side', s1, s2));
}
