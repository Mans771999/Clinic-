import * as db from './db.js';
import {L, uid, today, fdate, ftime, money, num, label, opts, norm, age, balanceOf, allBalances} from './util.js';
import {h, card, head, item, list, badge, empty, btn, searchBox, formSheet, confirmBox, segmented, toast} from './ui.js';
import {render, go} from './app.js';
import {apptForm, apptItem} from './v-appts.js';
import {gallery} from './images.js';
import {txForm, txItem} from './v-finance.js';
import {endoForm, fuForm, fuItem} from './v-endo.js';

let q = '';
export function patientForm(p) {
  formSheet({title:p ? L('تعديل بيانات المريض','Edit patient') : L('مريض جديد','New patient'), fields:[
    {name:'name', label:L('الاسم بالكامل','Full name'), required:true, value:p?.name},
    {name:'phone', label:L('رقم الموبايل','Phone'), type:'tel', value:p?.phone},
    {name:'dob', label:L('تاريخ الميلاد','Date of birth'), type:'date', value:p?.dob, half:true},
    {name:'age', label:L('السن (لو بدون تاريخ)','Age (if no DOB)'), type:'number', value:p?.age || '', half:true},
    {name:'history', label:L('التاريخ المرضي','Medical history'), type:'textarea', value:p?.history},
    {name:'allergies', label:L('الحساسية','Allergies'), type:'textarea', rows:2, value:p?.allergies},
    {name:'meds', label:L('الأدوية الحالية','Current medications'), type:'textarea', rows:2, value:p?.meds},
    {name:'notes', label:L('ملاحظات إكلينيكية','Clinical notes'), type:'textarea', value:p?.notes}
  ], onSave: async v => {
    const rec = {...p, ...v, id:p?.id || uid(), createdAt:p?.createdAt || today()};
    await db.put('patients', rec); toast(L('تم الحفظ','Saved'));
    p ? render() : go('patient/' + rec.id);
  }});
}

export async function patients() {
  const [all, bal] = await Promise.all([db.all('patients'), allBalances()]);
  all.sort((a,b) => a.name.localeCompare(b.name, 'ar'));
  const results = h('div');
  const draw = () => {
    const rows = all.filter(p => norm(p.name + ' ' + p.phone).includes(norm(q)));
    results.replaceChildren(rows.length ? card(list(rows.map(p => item({
      lead:p.name.trim().slice(0,1), tone:'violet', href:'#patient/' + p.id, title:p.name,
      sub:[p.phone, age(p.dob, p.age) ? L(`${age(p.dob, p.age)} سنة`, `${age(p.dob, p.age)} y`) : ''].filter(Boolean).join(' · '),
      end:[p.allergies ? badge(L('حساسية','Allergy'), 'rose') : null, bal[p.id]?.due > 0 ? badge(money(bal[p.id].due), 'orange') : null]
    })))) : card(empty(all.length ? L('لا نتائج','No results') : L('أضف أول مريض','Add your first patient'), all.length ? null : btn(L('إضافة مريض','Add patient'), () => patientForm()))));
  };
  draw();
  return {title:L(`المرضى (${all.length})`, `Patients (${all.length})`), add:() => patientForm(), body:h('div', searchBox(L('بحث بالاسم أو الموبايل…','Search name or phone…'), v => { q = v; draw(); }, q), results)};
}

const FDI = {
  perm:[[18,17,16,15,14,13,12,11],[21,22,23,24,25,26,27,28],[48,47,46,45,44,43,42,41],[31,32,33,34,35,36,37,38]],
  pri:[[55,54,53,52,51],[61,62,63,64,65],[85,84,83,82,81],[71,72,73,74,75]]
};
export const ALL_TEETH = [...FDI.perm, ...FDI.pri].flat();
const TYPE_TONE = {exam:'blue', scaling:'teal', composite:'violet', rct:'rose', extraction:'gray', crown:'orange', implant:'green', pedo:'blue', other:'gray'};
export const toothOptions = () => [['', L('— بدون سن محدد —','— no specific tooth —')], ...ALL_TEETH.map(n => [String(n), String(n)])];

export function treatmentForm(patientId, t, tooth) {
  formSheet({title:t ? L('تعديل العلاج','Edit treatment') : L('تسجيل علاج','Record treatment'), fields:[
    {name:'tooth', label:L('رقم السن (FDI)','Tooth (FDI)'), type:'select', options:toothOptions(), value:t?.tooth ?? tooth ?? '', half:true},
    {name:'type', label:L('نوع العلاج','Category'), type:'select', options:opts('type'), value:t?.type || 'exam', half:true},
    {name:'status', label:L('الحالة','Status'), type:'select', options:opts('tStatus'), value:t?.status || 'completed', half:true},
    {name:'date', label:L('التاريخ','Date'), type:'date', value:t?.date || today(), required:true, half:true},
    {name:'fee', label:L('تكلفة العلاج على المريض (ج.م)','Fee charged (EGP)'), type:'number', value:t?.fee || '', hint:L('تُحسب في المديونية عندما تكون الحالة «جارٍ» أو «مكتمل». سجّل ما يدفعه المريض من زر «دفعة».','Counts toward the balance when In progress or Completed. Record money received with “Payment”.')},
    {name:'notes', label:L('ملاحظات','Notes'), type:'textarea', value:t?.notes}
  ], onSave: async v => { await db.put('treatments', {...t, ...v, id:t?.id || uid(), patientId}); toast(L('تم الحفظ','Saved')); render(); },
  onDelete: t ? async () => {
    if (!await confirmBox(L('حذف هذا العلاج؟ ستتغير مديونية المريض.','Delete this treatment? The balance will change.'))) return false;
    await db.del('treatments', t.id); render();
  } : null});
}

async function deletePatient(p) {
  const [a, t, e, f, im, tx] = await Promise.all(['appointments','treatments','endo','followups','images','transactions'].map(s => db.by(s, 'patientId', p.id)));
  if (!await confirmBox(L(
    `سيتم حذف «${p.name}» نهائياً مع ${a.length} موعد و${t.length} علاج و${e.length} حالة جذور و${f.length} متابعة و${im.length} صورة.\nالمعاملات المالية (${tx.length}) ستبقى في الحسابات.\nلا يمكن التراجع. خذ نسخة احتياطية أولاً.`,
    `Permanently delete “${p.name}” with ${a.length} appointments, ${t.length} treatments, ${e.length} endo cases, ${f.length} follow-ups and ${im.length} images.\n${tx.length} financial records stay in the accounts.\nThis cannot be undone. Back up first.`), {word:L('حذف','delete')})) return;
  const ops = [['del','patients',p.id]];
  for (const [store, rows] of [['appointments',a],['treatments',t],['endo',e],['followups',f],['images',im]]) rows.forEach(r => ops.push(['del', store, r.id]));
  tx.forEach(r => ops.push(['put','transactions', {...r, patientId:'', description:`${r.description || ''} (${p.name})`.trim()}]));
  await db.batch(ops); toast(L('تم الحذف','Deleted')); go('patients');
}

let tab = 'info', tabFor = '', toothSel = '', dentition = 'perm';
export async function patient(id) {
  const p = await db.get('patients', id);
  if (!p) return {title:'—', back:'patients', body:empty(L('المريض غير موجود','Patient not found'))};
  if (tabFor !== id) { tab = 'info'; tabFor = id; toothSel = ''; }
  const [appts, treatments, cases, fus, txs] = await Promise.all(['appointments','treatments','endo','followups','transactions'].map(s => db.by(s, 'patientId', id)));
  const bal = balanceOf(treatments, txs);
  const next = appts.filter(a => a.date >= today() && ['scheduled','confirmed'].includes(a.status)).sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time))[0];
  treatments.sort((a,b) => b.date.localeCompare(a.date));
  const tItem = t => item({lead:t.tooth || '—', tone:TYPE_TONE[t.type], title:label('type', t.type), sub:[fdate(t.date), t.notes].filter(Boolean).join(' · '),
    end:[badge(label('tStatus', t.status), t.status === 'completed' ? 'green' : 'orange'), t.fee ? money(t.fee) : null], onclick:() => treatmentForm(id, t)});
  const row = (k, v) => [h('dt', k), h('dd', v || '—')];
  let content;
  if (tab === 'info') content = h('div',
    card(head(L('البيانات','Details'), btn(L('تعديل','Edit'), () => patientForm(p), 'soft small')), h('dl.kv',
      row(L('الموبايل','Phone'), p.phone ? h('a', {href:'tel:' + p.phone, dir:'ltr'}, p.phone) : ''),
      row(L('السن','Age'), age(p.dob, p.age)), row(L('تاريخ الميلاد','Born'), p.dob ? fdate(p.dob) : ''),
      row(L('التاريخ المرضي','History'), p.history), row(L('الحساسية','Allergies'), p.allergies),
      row(L('الأدوية','Medications'), p.meds), row(L('ملاحظات','Notes'), p.notes),
      row(L('الموعد القادم','Next visit'), next ? `${fdate(next.date)} ${ftime(next.time)}` : ''))),
    card(head(L('المواعيد','Appointments'), btn(L('موعد','New'), () => apptForm(null, {patientId:id}), 'soft small')),
      appts.length ? list(appts.sort((a,b) => (b.date+b.time).localeCompare(a.date+a.time)).map(a => apptItem(a, p, true))) : empty(L('لا مواعيد','None'))),
    card(head(L('المتابعات','Follow-ups'), btn(L('متابعة','New'), () => fuForm(null, {patientId:id}), 'soft small')),
      fus.length ? list(fus.sort((a,b) => b.due.localeCompare(a.due)).map(f => fuItem(f, p))) : empty(L('لا متابعات','None'))),
    btn(L('حذف ملف المريض','Delete patient'), () => deletePatient(p), 'danger ghost wide'));
  if (tab === 'chart') {
    const byTooth = n => treatments.filter(t => t.tooth === String(n));
    const tooth = n => { const ts = byTooth(n); return h('button.tooth' + (ts.length ? '.has.' + TYPE_TONE[ts[0].type] : ''), {type:'button', 'data-tooth':n, class:toothSel === String(n) ? 'sel' : '',
      onclick:() => { toothSel = toothSel === String(n) ? '' : String(n); render(); }}, n); };
    const q4 = FDI[dentition];
    const arch = (a, b) => h('.arch', {style:`grid-template-columns:repeat(${q4[0].length},1fr)`}, a.map(tooth), b.map(tooth));
    const shown = toothSel ? byTooth(toothSel) : treatments;
    content = h('div',
      card(segmented([['perm',L('دائمة','Permanent')],['pri',L('لبنية','Primary')]], dentition, k => { dentition = k; toothSel = ''; render(); }),
        // Each half-arch wraps to its own row so teeth stay finger-sized on a phone.
        h('.teeth', h('small.muted', L('الفك العلوي: يمين المريض ثم يساره','Upper: patient’s right, then left')), arch(q4[0], []), arch(q4[1], []),
          h('small.muted', L('الفك السفلي: يمين المريض ثم يساره','Lower: patient’s right, then left')), arch(q4[2], []), arch(q4[3], []))),
      card(head(toothSel ? L(`السن ${toothSel}`, `Tooth ${toothSel}`) : L('كل العلاجات','All treatments'), btn(L('علاج','Add'), () => treatmentForm(id, null, toothSel), 'small')),
        shown.length ? list(shown.map(tItem)) : empty(L('لا علاجات مسجلة','No treatments recorded'))),
      card(head(L('حالات علاج الجذور','Endodontic cases'), btn(L('حالة جذور','New case'), () => endoForm(null, {patientId:id, tooth:toothSel}), 'soft small')),
        cases.length ? list(cases.map(c => item({lead:c.tooth, tone:'rose', href:'#case/' + c.id, title:c.diagnosis || L('حالة جذور','Endo case'), sub:fdate(c.date)}))) : empty(L('لا حالات','None'))));
  }
  if (tab === 'money') content = h('div',
    h('.stats', h('.stat.blue', h('b', money(bal.charged)), h('span', L('إجمالي العلاج','Charged'))), h('.stat.green', h('b', money(bal.paid)), h('span', L('المدفوع','Paid'))),
      h('.stat.' + (bal.due > 0 ? 'rose' : 'teal'), h('b', money(Math.abs(bal.due))), h('span', bal.due < 0 ? L('رصيد للمريض','Credit') : L('المتبقي','Outstanding')))),
    card(head(L('المدفوعات','Payments'), btn(L('دفعة','Payment'), () => txForm('income', null, {patientId:id, category:'payment'}), 'small')),
      txs.length ? list(txs.sort((a,b) => b.date.localeCompare(a.date)).map(x => txItem(x))) : empty(L('لا مدفوعات','No payments'))));
  if (tab === 'images') content = card(await gallery('patient', id, id));
  return {title:p.name, back:'patients', body:h('div',
    p.allergies ? h('.alert.rose', '⚠️', L('حساسية: ','Allergy: ') + p.allergies) : null,
    bal.due > 0 ? h('.alert.orange', '💰', L('مديونية: ','Balance due: ') + money(bal.due)) : null,
    segmented([['info',L('الملف','Profile')],['chart',L('الأسنان','Chart')],['money',L('الحساب','Account')],['images',L('الصور','Images')]], tab, k => { tab = k; render(); }),
    content)};
}
