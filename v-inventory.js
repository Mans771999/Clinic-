import * as db from './db.js';
import {L, uid, today, fdate, money, num, sum, label, opts, norm, stock} from './util.js';
import {h, card, head, item, list, badge, empty, btn, searchBox, formSheet, confirmBox, toast} from './ui.js';
import {render, go} from './app.js';

export function materialForm(m) {
  formSheet({title:m ? L('تعديل الخامة','Edit material') : L('خامة جديدة','New material'), fields:[
    {name:'name', label:L('اسم الخامة','Material name'), required:true, value:m?.name},
    {name:'category', label:L('التصنيف','Category'), type:'select', options:opts('matCat'), value:m?.category},
    {name:'brand', label:L('الماركة','Brand'), value:m?.brand, half:true},
    {name:'supplier', label:L('المورد','Supplier'), value:m?.supplier, half:true},
    {name:'price', label:L('سعر شراء الوحدة','Unit purchase price'), type:'number', value:m?.price || '', half:true},
    {name:'min', label:L('حد التنبيه (أقل كمية)','Minimum stock'), type:'number', value:m?.min ?? 1, half:true},
    m ? null : {name:'opening', label:L('الكمية الموجودة حالياً','Current quantity'), type:'number', half:true, hint:L('رصيد افتتاحي — لا يُسجل كمصروف','Opening stock — not recorded as an expense')},
    {name:'purchaseDate', label:L('تاريخ الشراء','Purchase date'), type:'date', value:m ? m.purchaseDate : today(), half:true},
    {name:'expiry', label:L('تاريخ الانتهاء','Expiration date'), type:'date', value:m?.expiry, half:true},
    {name:'notes', label:L('ملاحظات','Notes'), type:'textarea', value:m?.notes}
  ], onSave: async v => {
    const {opening, ...data} = v;
    const id = m?.id || uid();
    const rec = {id, ...data};
    const ops = [['put','materials', rec]];
    if (!m && opening > 0) ops.push(['put','moves', {id:uid(), materialId:id, type:'adjust', qty:opening, unitPrice:v.price, date:today(), notes:L('رصيد افتتاحي','Opening stock')}]);
    await db.batch(ops); toast(L('تم الحفظ','Saved'));
    m ? render() : go('material/' + id);
  }});
}

function moveForm(m, type) {
  const buy = type === 'purchase', use = type === 'consume';
  formSheet({title:`${buy ? L('تسجيل شراء','Record purchase') : use ? L('تسجيل استهلاك','Record consumption') : L('تعديل الرصيد (جرد)','Stock count')} — ${m.name}`, fields:[
    {name:'qty', label:type === 'adjust' ? L('الكمية الفعلية الموجودة الآن','Actual quantity now') : L('الكمية','Quantity'), type:'number', required:true, value:type === 'adjust' ? m.qty : ''},
    {name:'date', label:L('التاريخ','Date'), type:'date', required:true, value:today()},
    buy ? {name:'unitPrice', label:L('سعر الوحدة','Unit price'), type:'number', value:m.price || ''} : null,
    buy ? {name:'expiry', label:L('تاريخ انتهاء الدفعة (أقرب صلاحية)','Expiry (earliest on shelf)'), type:'date', value:m.expiry} : null,
    buy ? {name:'expense', label:L('سجّل كمصروف في المالية (لا تدخله مرة أخرى)','Also record as an expense (don’t enter it twice)'), type:'checkbox', value:true} : null,
    buy ? {name:'method', label:L('طريقة الدفع','Payment method'), type:'select', options:opts('method')} : null,
    {name:'notes', label:L('ملاحظات','Notes'), value:''}
  ], onSave: async v => {
    let qty = v.qty;
    if (type !== 'adjust' && !(qty > 0)) { toast(L('الكمية يجب أن تكون أكبر من صفر','Quantity must be above zero'), true); return false; }
    if (use && qty > m.qty) { toast(L(`المتاح فقط ${num(m.qty)}`, `Only ${num(m.qty)} in stock`), true); return false; }
    if (use) qty = -qty;
    if (type === 'adjust') qty = Math.round((v.qty - m.qty) * 100) / 100;
    const move = {id:uid(), materialId:m.id, type, qty, unitPrice:buy ? v.unitPrice : m.price, date:v.date, notes:v.notes};
    const ops = [];
    if (buy) {
      const {qty:_q, value, moves, low, expired, expiring, ...base} = m;
      ops.push(['put','materials', {...base, price:v.unitPrice, expiry:v.expiry, purchaseDate:v.date}]);
      const amount = Math.round(v.qty * v.unitPrice * 100) / 100;
      if (v.expense && amount > 0) {
        move.txId = uid();
        ops.push(['put','transactions', {id:move.txId, kind:'expense', category:'materials', amount, date:v.date, method:v.method, description:`${m.name} × ${v.qty}`, moveId:move.id}]);
      }
    }
    ops.push(['put','moves', move]);
    await db.batch(ops); toast(L('تم تحديث المخزون','Stock updated')); render();
  }});
}

const flags = i => [i.low ? badge(L('ناقص','Low'), 'orange') : null, i.expired ? badge(L('منتهي','Expired'), 'rose') : i.expiring ? badge(L('قرب الانتهاء','Expiring'), 'orange') : null];
let q = '', cat = '';
export async function inventory() {
  const all = (await stock()).sort((a,b) => a.name.localeCompare(b.name, 'ar'));
  const results = h('div');
  const draw = () => {
    const rows = all.filter(i => (!cat || (cat === '_low' ? i.low : cat === '_exp' ? i.expired || i.expiring : i.category === cat)) && norm(`${i.name} ${i.brand} ${i.supplier}`).includes(norm(q)));
    results.replaceChildren(card(rows.length ? list(rows.map(i => item({lead:num(i.qty), tone:i.low || i.expired ? 'rose' : 'teal', href:'#material/' + i.id, title:i.name,
      sub:[label('matCat', i.category), i.brand].filter(Boolean).join(' · '), end:flags(i)}))) : empty(L('لا توجد خامات','No materials'), all.length ? null : btn(L('إضافة خامة','Add material'), () => materialForm()))));
  };
  draw();
  const select = h('select.mb', {'aria-label':L('التصنيف','Category'), onchange:e => { cat = e.target.value; draw(); }},
    h('option', {value:''}, L('كل التصنيفات','All categories')), h('option', {value:'_low'}, L('الناقص فقط','Low stock only')), h('option', {value:'_exp'}, L('منتهي / قرب الانتهاء','Expired / expiring')),
    opts('matCat').map(([k, t]) => h('option', {value:k}, t)));
  select.value = cat;
  return {title:L('المخزن','Inventory'), add:() => materialForm(), body:h('div',
    h('.stats', h('.stat.teal', h('b', money(sum(all, i => i.value))), h('span', L('قيمة المخزون','Stock value'))), h('.stat.orange', h('b', all.filter(i => i.low).length), h('span', L('خامات ناقصة','Low stock')))),
    searchBox(L('بحث بالاسم أو الماركة أو المورد','Search name, brand, supplier'), v => { q = v; draw(); }, q), select, results)};
}

const MOVE = {purchase:['شراء','Purchase','green'], consume:['استهلاك','Used','orange'], adjust:['جرد / رصيد','Adjustment','blue']};
export async function material(id) {
  const m = (await stock()).find(x => x.id === id);
  if (!m) return {title:'—', back:'inventory', body:empty(L('غير موجودة','Not found'))};
  const row = (k, v) => [h('dt', k), h('dd', v || '—')];
  const moves = m.moves.sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return {title:m.name, back:'inventory', body:h('div',
    h('.stats', h('.stat.' + (m.low ? 'rose' : 'teal'), h('b', num(m.qty)), h('span', L('الكمية الحالية','In stock'))), h('.stat.blue', h('b', money(m.value)), h('span', L('القيمة (بآخر سعر)','Value (last price)')))),
    h('.row.gap.mb', btn(L('شراء','Purchase'), () => moveForm(m, 'purchase')), btn(L('استهلاك','Use'), () => moveForm(m, 'consume'), 'soft'), btn(L('جرد','Count'), () => moveForm(m, 'adjust'), 'ghost')),
    card(head(L('البيانات','Details'), btn(L('تعديل','Edit'), () => materialForm(m && (({qty, value, moves, low, expired, expiring, ...r}) => r)(m)), 'soft small')),
      h('.row.gap.mb', flags(m)),
      h('dl.kv', row(L('التصنيف','Category'), label('matCat', m.category)), row(L('الماركة','Brand'), m.brand), row(L('المورد','Supplier'), m.supplier),
        row(L('سعر الوحدة','Unit price'), money(m.price)), row(L('حد التنبيه','Minimum'), num(m.min)), row(L('آخر شراء','Purchased'), fdate(m.purchaseDate)),
        row(L('الصلاحية','Expiry'), fdate(m.expiry)), row(L('ملاحظات','Notes'), m.notes))),
    card(head(L('سجل الحركة والمشتريات','History')), moves.length ? list(moves.map(x => item({lead:x.qty > 0 ? '＋' : '−', tone:MOVE[x.type][2], title:`${L(MOVE[x.type][0], MOVE[x.type][1])}: ${num(Math.abs(x.qty))}`,
      sub:[fdate(x.date), x.type === 'purchase' ? money(x.qty * x.unitPrice) : '', x.notes].filter(Boolean).join(' · '),
      onclick:async () => {
        if (!await confirmBox(L('حذف هذه الحركة؟ ستتغير الكمية، ويُحذف مصروف الشراء المرتبط بها.','Delete this entry? Stock changes and its linked expense is removed.'))) return;
        if (m.qty - x.qty < 0) return toast(L('لا يمكن: ستصبح الكمية سالبة','Not possible: stock would go negative'), true);
        await db.batch([['del','moves', x.id], ...(x.txId ? [['del','transactions', x.txId]] : [])]); render();
      }}))) : empty(L('لا حركة','No history'))),
    btn(L('حذف الخامة','Delete material'), async () => {
      if (!await confirmBox(L('حذف الخامة وسجل حركتها؟ مصروفات الشراء تبقى في المالية.','Delete this material and its history? Purchase expenses stay in Finance.'))) return;
      await db.batch([['del','materials', id], ...m.moves.map(x => ['del','moves', x.id])]); go('inventory');
    }, 'danger ghost wide'))};
}
