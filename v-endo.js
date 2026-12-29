import * as db from './db.js';
import {L, uid, today, addDays, addMonths, fdate, label, opts, norm, age, isOverdue} from './util.js';
import {h, card, head, item, list, badge, empty, btn, segmented, searchBox, formSheet, confirmBox, toast} from './ui.js';
import {render, go} from './app.js';
import {gallery, compare, addImages} from './images.js';
import {toothOptions} from './v-patients.js';

const F = [ // [key, Arabic, English, type]
  ['anatomy','تشريح القنوات','Canal anatomy','textarea'],
  ['system','نظام التحضير','Instrumentation system'],
  ['files','مقاس الفايلات والتيبر','File sizes and taper'],
  ['irrigation','بروتوكول الإرواء','Irrigation protocol','textarea'],
  ['obturation','طريقة الحشو','Obturation technique'],
  ['masterCone','تفاصيل الماستر كون','Master cone details'],
  ['sealer','السيلر','Sealer used'],
  ['tempResto','الحشو المؤقت','Temporary restoration'],
  ['finalResto','الحشو النهائي','Final restoration'],
  ['notes','ملاحظات إكلينيكية','Clinical notes','textarea']
];

export async function endoForm(c, preset = {}) {
  const patients = (await db.all('patients')).sort((a,b) => a.name.localeCompare(b.name, 'ar'));
  if (!patients.length) return toast(L('أضف مريضاً أولاً','Add a patient first'), true);
  const cur = c || {date:today(), status:'inprogress', ...preset};
  formSheet({title:c ? L('تعديل حالة الجذور','Edit endo case') : L('حالة علاج جذور جديدة','New endodontic case'), fields:[
    {name:'patientId', label:L('المريض','Patient'), type:'select', options:patients.map(p => [p.id, p.name]), value:cur.patientId},
    {name:'tooth', label:L('رقم السن (FDI)','Tooth (FDI)'), type:'select', options:toothOptions().slice(1), value:cur.tooth || '16', half:true},
    {name:'date', label:L('تاريخ العلاج','Treatment date'), type:'date', value:cur.date, required:true, half:true},
    {name:'diagnosis', label:L('التشخيص','Diagnosis'), value:cur.diagnosis, required:true},
    {name:'status', label:L('الحالة','Status'), type:'select', options:opts('tStatus'), value:cur.status, half:true},
    {name:'canalsCount', label:L('عدد القنوات','Number of canals'), type:'number', step:1, value:cur.canalsCount || '', half:true},
    {name:'wl', label:L('طول العمل لكل قناة','Working length (per canal)'), type:'textarea', value:cur.wl, hint:L('مثال: MB 20.5 مم (نقطة المرجع) · ML 20 مم · D 21 مم','e.g. MB 20.5 mm (ref. point) · ML 20 mm · D 21 mm')},
    ...F.map(([k, ar, en, type]) => ({name:k, label:L(ar, en), type, rows:2, value:cur[k]})),
    c ? null : {name:'fee', label:L('تكلفة العلاج (ج.م) — تضاف لحساب المريض','Fee (EGP) — added to patient account'), type:'number'}
  ], onSave: async v => {
    const {fee, ...data} = v;
    const id = c?.id || uid();
    const linked = c ? (await db.by('treatments','endoId', c.id)) : [];
    const ops = [['put','endo', {...c, ...data, id}]];
    const base = {patientId:v.patientId, tooth:v.tooth, type:'rct', status:v.status, date:v.date, endoId:id};
    if (linked.length) linked.forEach(t => ops.push(['put','treatments', {...t, ...base}]));
    else if (!c) ops.push(['put','treatments', {id:uid(), fee:fee || 0, notes:v.diagnosis, ...base}]);
    if (c && c.patientId !== v.patientId) for (const i of await db.by('images','ownerId', id)) ops.push(['put','images', {...i, patientId:v.patientId}]);
    await db.batch(ops); toast(L('تم حفظ الحالة','Case saved'));
    c ? render() : go('case/' + id);
  }});
}

let q = '';
export async function endoList() {
  const [cases, patients] = await Promise.all([db.all('endo'), db.all('patients')]);
  const names = Object.fromEntries(patients.map(p => [p.id, p.name]));
  cases.sort((a,b) => b.date.localeCompare(a.date));
  const results = h('div');
  const draw = () => {
    const rows = cases.filter(c => norm(`${names[c.patientId]} ${c.tooth} ${c.diagnosis}`).includes(norm(q)));
    results.replaceChildren(card(rows.length ? list(rows.map(c => item({lead:c.tooth, tone:'rose', href:'#case/' + c.id, title:names[c.patientId] || '—', sub:`${c.diagnosis} · ${fdate(c.date)}`,
      end:badge(label('tStatus', c.status), c.status === 'completed' ? 'green' : 'orange')}))) : empty(L('لا توجد حالات','No cases'), btn(L('حالة جديدة','New case'), () => endoForm()))));
  };
  draw();
  return {title:L('علاج الجذور','Endodontics'), back:'more', add:() => endoForm(), body:h('div', searchBox(L('بحث بالمريض أو السن أو التشخيص','Search patient, tooth, diagnosis'), v => { q = v; draw(); }, q), results)};
}

export async function endoCase(id) {
  const c = await db.get('endo', id);
  if (!c) return {title:'—', back:'endo', body:empty(L('الحالة غير موجودة','Case not found'))};
  const p = await db.get('patients', c.patientId);
  const gal = await gallery('endo', id, c.patientId);
  const imgs = (await db.by('images','ownerId', id)).sort((a,b) => a.date.localeCompare(b.date));
  const fus = (await db.by('followups','patientId', c.patientId)).filter(f => f.endoId === id);
  const row = (k, v) => [h('dt', k), h('dd', v || '—')];
  return {title:L(`سن ${c.tooth} — ${p?.name || ''}`, `Tooth ${c.tooth} — ${p?.name || ''}`), back:'endo', body:h('div',
    p?.allergies ? h('.alert.rose', '⚠️', L('حساسية: ','Allergy: ') + p.allergies) : null,
    card(head(L('بيانات الحالة','Case record'), btn(L('تعديل','Edit'), () => endoForm(c), 'soft small')), h('dl.kv',
      row(L('المريض','Patient'), h('a', {href:'#patient/' + c.patientId}, `${p?.name} ${age(p?.dob, p?.age) ? '(' + age(p.dob, p.age) + ')' : ''}`)),
      row(L('الموبايل','Phone'), p?.phone), row(L('السن (FDI)','Tooth (FDI)'), c.tooth), row(L('تاريخ العلاج','Date'), fdate(c.date)),
      row(L('الحالة','Status'), label('tStatus', c.status)), row(L('التشخيص','Diagnosis'), c.diagnosis),
      row(L('عدد القنوات','Canals'), c.canalsCount), row(L('طول العمل','Working length'), c.wl),
      F.map(([k, ar, en]) => row(L(ar, en), c[k])))),
    card(gal),
    card(head(L('قبل وبعد','Before / after')), compare(imgs)),
    card(head(L('المتابعات','Follow-ups'), btn(L('متابعة','Schedule'), () => fuForm(null, {patientId:c.patientId, endoId:id, reason:L(`متابعة علاج جذور سن ${c.tooth}`, `Endo follow-up, tooth ${c.tooth}`)}), 'soft small')),
      fus.length ? list(fus.map(f => fuItem(f, p))) : empty(L('لا متابعات','None'))),
    btn(L('حذف الحالة','Delete case'), async () => {
      if (!await confirmBox(L(`حذف حالة السن ${c.tooth} و${imgs.length} صورة نهائياً؟\nالعلاج وتكلفته يبقيان في ملف المريض.`, `Permanently delete this case and ${imgs.length} images?\nThe treatment and its fee stay in the patient file.`), {word:L('حذف','delete')})) return;
      const ts = await db.by('treatments','endoId', id);
      await db.batch([['del','endo', id], ...imgs.map(i => ['del','images', i.id]), ...ts.map(t => ['put','treatments', {...t, endoId:''}]), ...fus.map(f => ['put','followups', {...f, endoId:''}])]);
      go('endo');
    }, 'danger ghost wide'))};
}

// ---------- Follow-ups ----------
export const fuItem = (f, p) => item({lead:'↻', tone:f.status === 'done' ? 'green' : f.status === 'missed' || isOverdue(f) ? 'rose' : 'violet',
  title:p?.name || '—', sub:[fdate(f.due), f.reason, f.progress].filter(Boolean).join(' · '),
  end:badge(isOverdue(f) ? L('متأخرة','Overdue') : label('fStatus', f.status), f.status === 'done' ? 'green' : f.status === 'missed' || isOverdue(f) ? 'rose' : 'violet'),
  onclick:() => fuForm(f)});

export async function fuForm(f, preset = {}) {
  const patients = (await db.all('patients')).sort((a,b) => a.name.localeCompare(b.name, 'ar'));
  if (!patients.length) return toast(L('أضف مريضاً أولاً','Add a patient first'), true);
  const cur = f || {due:addDays(today(), 7), status:'pending', ...preset};
  const p = patients.find(x => x.id === cur.patientId);
  const quick = [[L('أسبوع','1 week'), addDays(today(), 7)], [L('شهر','1 month'), addMonths(today(), 1)], [L('3 شهور','3 months'), addMonths(today(), 3)], [L('6 شهور','6 months'), addMonths(today(), 6)], [L('سنة','1 year'), addMonths(today(), 12)]];
  const chips = h('.row.gap', quick.map(([t, d]) => btn(t, () => { sheetRef.inputs.due.value = d; }, 'soft small')));
  const sheetRef = formSheet({title:f ? L('تحديث المتابعة','Update follow-up') : L('متابعة جديدة','New follow-up'), fields:[
    {name:'patientId', label:L('المريض','Patient'), type:'select', options:patients.map(x => [x.id, x.name]), value:cur.patientId},
    {name:'due', label:L('تاريخ المتابعة','Due date'), type:'date', value:cur.due, required:true, half:true},
    {name:'status', label:L('الحالة','Status'), type:'select', options:opts('fStatus'), value:cur.status, half:true},
    {name:'reason', label:L('سبب المتابعة','Reason'), value:cur.reason},
    {name:'progress', label:L('تقدم حالة المريض','Patient progress'), type:'textarea', value:cur.progress},
    {name:'notes', label:L('ملاحظات','Notes'), type:'textarea', value:cur.notes}
  ], extra:h('div', chips, p?.phone ? h('p', h('a.btn.ghost.small', {href:'tel:' + p.phone}, L('اتصال بالمريض','Call patient'))) : null),
  onSave: async v => { await db.put('followups', {...cur, ...v, id:f?.id || uid()}); toast(L('تم الحفظ','Saved')); render(); },
  onDelete: f ? async () => { if (!await confirmBox(L('حذف هذه المتابعة؟','Delete this follow-up?'))) return false; await db.del('followups', f.id); render(); } : null});
}

let fuTab = 'due';
export async function followups() {
  const [fus, patients] = await Promise.all([db.all('followups'), db.all('patients')]);
  const names = Object.fromEntries(patients.map(p => [p.id, p]));
  fus.sort((a,b) => a.due.localeCompare(b.due));
  const sets = {due:fus.filter(isOverdue), next:fus.filter(f => f.status === 'pending' && !isOverdue(f)), done:fus.filter(f => f.status === 'done').reverse(), missed:fus.filter(f => f.status === 'missed').reverse()};
  const tabs = [['due',L('متأخرة','Overdue')],['next',L('قادمة','Upcoming')],['done',L('تمت','Done')],['missed',L('فاتت','Missed')]];
  return {title:L('المتابعات','Follow-ups'), back:'more', add:() => fuForm(), body:h('div',
    segmented(tabs.map(([k, t]) => [k, `${t} (${sets[k].length})`]), fuTab, k => { fuTab = k; render(); }),
    card(sets[fuTab].length ? list(sets[fuTab].map(f => fuItem(f, names[f.patientId]))) : empty(L('لا يوجد','Nothing here'))))};
}
