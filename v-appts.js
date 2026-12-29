import * as db from './db.js';
import {L, uid, today, nowTime, addDays, addMonths, parseDate, iso, fdate, ftime, label, opts, norm} from './util.js';
import {h, card, head, item, list, badge, empty, segmented, searchBox, formSheet, confirmBox, toast} from './ui.js';
import {render} from './app.js';

const TONE = {scheduled:'blue', confirmed:'teal', completed:'green', cancelled:'rose', noshow:'orange'};
let mode = 'day', sel = today(), q = '', filter = '';

export const apptItem = (a, p, showDate) => item({
  lead:'🦷', tone:TONE[a.status], title:p?.name || '—',
  sub:[showDate ? fdate(a.date) : null, ftime(a.time), label('type', a.type), p?.phone].filter(Boolean).join(' · '),
  end:badge(label('apptStatus', a.status), TONE[a.status]), onclick:() => apptForm(a)});

export async function apptForm(a, preset = {}) {
  const patients = (await db.all('patients')).sort((x,y) => x.name.localeCompare(y.name, 'ar'));
  const cur = a || {date:sel, time:nowTime(), type:'exam', status:'scheduled', patientId:'', ...preset};
  const curP = patients.find(p => p.id === cur.patientId);
  formSheet({
    title: a ? L('تعديل / إعادة جدولة الموعد','Edit / reschedule') : L('موعد جديد','New appointment'),
    fields: [
      {name:'patientId', label:L('المريض','Patient'), type:'select', value:cur.patientId,
        options:[['', L('➕ مريض جديد (اكتب بياناته)','➕ New patient (enter below)')], ...patients.map(p => [p.id, `${p.name}${p.phone ? ' — ' + p.phone : ''}`])],
        onchange:(v, inp) => { const p = patients.find(x => x.id === v); inp.name.value = p?.name || ''; inp.phone.value = p?.phone || ''; }},
      {name:'name', label:L('اسم المريض','Patient name'), value:curP?.name, required:true},
      {name:'phone', label:L('رقم الموبايل','Phone'), type:'tel', value:curP?.phone},
      {name:'date', label:L('التاريخ','Date'), type:'date', value:cur.date, required:true, half:true},
      {name:'time', label:L('الوقت','Time'), type:'time', value:cur.time, required:true, half:true},
      {name:'type', label:L('نوع العلاج','Treatment type'), type:'select', options:opts('type'), value:cur.type, half:true},
      {name:'status', label:L('الحالة','Status'), type:'select', options:opts('apptStatus'), value:cur.status, half:true},
      {name:'notes', label:L('ملاحظات','Notes'), type:'textarea', value:cur.notes}
    ],
    extra: a?.patientId ? h('p', h('a.btn.soft.small', {href:'#patient/' + a.patientId}, L('فتح ملف المريض','Open patient record'))) : null,
    onSave: async v => {
      const clash = (await db.all('appointments')).find(x => x.id !== a?.id && x.date === v.date && x.time === v.time && !['cancelled','noshow'].includes(x.status));
      if (clash && !['cancelled','noshow'].includes(v.status) && !await confirmBox(L('يوجد موعد آخر في نفس الوقت. هل تريد الحفظ؟','Another appointment exists at this time. Save anyway?'), {okText:L('حفظ','Save')})) return false;
      const ops = [];
      let pid = v.patientId;
      if (!pid) {
        pid = uid();
        ops.push(['put','patients', {id:pid, name:v.name, phone:v.phone, createdAt:today()}]);
      } else {
        const p = await db.get('patients', pid);
        ops.push(['put','patients', {...p, name:v.name, phone:v.phone}]);
      }
      ops.push(['put','appointments', {id:a?.id || uid(), patientId:pid, date:v.date, time:v.time, type:v.type, status:v.status, notes:v.notes}]);
      await db.batch(ops);
      sel = v.date; toast(L('تم حفظ الموعد','Appointment saved')); render();
    },
    onDelete: a ? async () => {
      if (!await confirmBox(L('حذف هذا الموعد نهائياً؟','Delete this appointment permanently?'))) return false;
      await db.del('appointments', a.id); render();
    } : null
  });
}

const weekStart = s => addDays(s, -((parseDate(s).getDay() + 1) % 7)); // Saturday

export default async function appts() {
  const [all, patients] = await Promise.all([db.all('appointments'), db.all('patients')]);
  const names = Object.fromEntries(patients.map(p => [p.id, p]));
  all.sort((a,b) => (a.date + a.time).localeCompare(b.date + b.time));
  const results = h('div');
  const count = d => all.filter(a => a.date === d && a.status !== 'cancelled').length;
  const dayBtn = (d, out) => h('button', {type:'button', 'data-date':d, class:[d === sel ? 'sel' : '', d === today() ? 'now' : '', out ? 'out' : ''].join(' '),
    onclick:() => { sel = d; render(); }}, parseDate(d).getDate(), h('em', count(d) || ''));
  const dayNames = Array.from({length:7}, (_, i) => h('small', fdate(addDays('2026-01-03', i), {weekday:'short'})));
  const nav = step => { sel = mode === 'month' ? addMonths(sel, step) : addDays(sel, step * (mode === 'week' ? 7 : 1)); render(); };

  const draw = () => {
    if (q || filter) {
      const rows = all.filter(a => (!filter || a.status === filter) && (!q || norm(`${names[a.patientId]?.name} ${names[a.patientId]?.phone} ${label('type', a.type)} ${a.notes}`).includes(norm(q))));
      results.replaceChildren(card(head(L(`نتائج البحث (${rows.length})`, `Results (${rows.length})`)), rows.length ? list(rows.slice().reverse().map(a => apptItem(a, names[a.patientId], true))) : empty(L('لا نتائج','No results'))));
      return;
    }
    const parts = [h('.row.between.mb',
      h('button.btn.ghost.small', {type:'button', onclick:() => nav(-1)}, L('السابق','Prev')),
      h('strong', fdate(sel, mode === 'month' ? {month:'long', year:'numeric'} : {weekday:'short', day:'numeric', month:'short'})),
      h('button.btn.ghost.small', {type:'button', onclick:() => nav(1)}, L('التالي','Next')))];
    if (mode === 'month') {
      const first = sel.slice(0,8) + '01', start = weekStart(first);
      parts.push(card(h('.cal', dayNames, Array.from({length:42}, (_, i) => { const d = addDays(start, i); return dayBtn(d, d.slice(0,7) !== sel.slice(0,7)); }))));
    }
    if (mode === 'week') parts.push(card(h('.cal', dayNames, Array.from({length:7}, (_, i) => dayBtn(addDays(weekStart(sel), i))))));
    const days = mode === 'week' ? Array.from({length:7}, (_, i) => addDays(weekStart(sel), i)).filter(d => all.some(a => a.date === d)) : [sel];
    if (!days.length) parts.push(empty(L('لا توجد مواعيد هذا الأسبوع','No appointments this week')));
    for (const d of days) {
      const rows = all.filter(a => a.date === d);
      parts.push(card(head(fdate(d, {weekday:'long', day:'numeric', month:'long'})), rows.length ? list(rows.map(a => apptItem(a, names[a.patientId]))) : empty(L('لا توجد مواعيد','No appointments'))));
    }
    results.replaceChildren(...parts);
  };
  draw();
  const statusSel = h('select.mb', {'aria-label':L('فلترة بالحالة','Filter by status'), onchange:e => { filter = e.target.value; draw(); }},
    h('option', {value:''}, L('كل الحالات','All statuses')), opts('apptStatus').map(([k, t]) => h('option', {value:k}, t)));
  statusSel.value = filter;
  return {title:L('المواعيد','Appointments'), add:() => apptForm(), body:h('div',
    segmented([['day',L('يومي','Day')],['week',L('أسبوعي','Week')],['month',L('شهري','Month')]], mode, k => { mode = k; render(); }),
    searchBox(L('بحث بالاسم أو الموبايل…','Search name or phone…'), v => { q = v; draw(); }, q), statusSel, results)};
}
