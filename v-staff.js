import * as db from './db.js';
import {L, uid, today, nowTime, month, fdate, ftime, label, opts, num} from './util.js';
import {h, card, head, item, list, badge, empty, btn, segmented, formSheet, confirmBox, toast} from './ui.js';
import {render} from './app.js';

function staffForm(s) {
  formSheet({title:s ? L('تعديل موظف','Edit staff') : L('موظف جديد','New staff member'), fields:[
    {name:'name', label:L('الاسم','Name'), required:true, value:s?.name},
    {name:'title', label:L('الوظيفة','Job title'), value:s?.title},
    {name:'active', label:L('يعمل حالياً','Active'), type:'checkbox', value:s ? s.active : true}
  ], onSave: async v => { await db.put('staff', {id:s?.id || uid(), ...v}); render(); },
  onDelete: s ? async () => {
    if (!await confirmBox(L(`حذف «${s.name}» وكل سجل حضوره؟ (يمكنك بدلاً من ذلك إلغاء «يعمل حالياً»)`, `Delete “${s.name}” and all attendance? (You can untick “Active” instead.)`))) return false;
    const rec = await db.by('attendance','staffId', s.id);
    await db.batch([['del','staff', s.id], ...rec.map(r => ['del','attendance', r.id])]); render();
  } : null});
}

function attForm(s, date, r) {
  formSheet({title:`${s.name} — ${fdate(date)}`, fields:[
    {name:'status', label:L('الحالة','Status'), type:'select', options:opts('attStatus'), value:r?.status || 'present'},
    {name:'in', label:L('الحضور','Check-in'), type:'time', value:r?.in, half:true},
    {name:'out', label:L('الانصراف','Check-out'), type:'time', value:r?.out, half:true},
    {name:'notes', label:L('ملاحظات','Notes'), value:r?.notes}
  ], onSave: async v => {
    if (v.status !== 'present') { v.in = ''; v.out = ''; }
    if (v.in && v.out && v.out < v.in) { toast(L('وقت الانصراف قبل الحضور','Check-out is before check-in'), true); return false; }
    await db.put('attendance', {id:`${s.id}_${date}`, staffId:s.id, date, ...v}); render();
  }, onDelete: r ? async () => { if (!await confirmBox(L('مسح تسجيل هذا اليوم؟','Clear this day?'))) return false; await db.del('attendance', r.id); render(); } : null});
}

export const hours = r => { if (!r.in || !r.out) return 0; const m = t => +t.slice(0,2) * 60 + +t.slice(3); return (m(r.out) - m(r.in)) / 60; };
export function monthReport(staff, att, m) {
  return staff.map(s => { const r = att.filter(a => a.staffId === s.id && month(a.date) === m);
    return {name:s.name, present:r.filter(x => x.status === 'present').length, absent:r.filter(x => x.status === 'absent').length, leave:r.filter(x => x.status === 'leave').length, hours:Math.round(r.reduce((t, x) => t + hours(x), 0) * 10) / 10}; });
}
export const attTable = rows => h('.scroll', h('table.table',
  h('tr', [L('الاسم','Name'), L('حضور','Present'), L('غياب','Absent'), L('إجازة','Leave'), L('ساعات','Hours')].map(x => h('th', x))),
  rows.map(r => h('tr', h('td', r.name), h('td', r.present), h('td', r.absent), h('td', r.leave), h('td', num(r.hours))))));

let day = today(), tab = 'daily', mon = month(today());
export default async function staffView() {
  const [staff, att] = await Promise.all([db.all('staff'), db.all('attendance')]);
  staff.sort((a,b) => a.name.localeCompare(b.name, 'ar'));
  const picker = (type, value, set) => h('input.mb', {type, value, 'aria-label':L('التاريخ','Date'), onchange:e => { if (e.target.value) { set(e.target.value); render(); } }});
  let content;
  if (tab === 'daily') {
    const active = staff.filter(s => s.active);
    content = h('div', picker('date', day, v => day = v), active.length ? active.map(s => {
      const r = att.find(a => a.id === `${s.id}_${day}`);
      const quick = async patch => { await db.put('attendance', {id:`${s.id}_${day}`, staffId:s.id, date:day, status:'present', in:'', out:'', notes:'', ...r, ...patch}); render(); };
      return card(head(s.name, r ? badge(label('attStatus', r.status), r.status === 'present' ? 'green' : r.status === 'absent' ? 'rose' : 'orange') : badge(L('لم يُسجل','Not set'), 'gray')),
        h('p.muted', [s.title, r?.in ? L('حضور ','In ') + ftime(r.in) : '', r?.out ? L('انصراف ','Out ') + ftime(r.out) : ''].filter(Boolean).join(' · ')),
        h('.row.gap',
          day === today() && !r?.in ? btn(L('تسجيل حضور الآن','Check in now'), () => quick({status:'present', in:nowTime()}), 'small') : null,
          day === today() && r?.in && !r.out ? btn(L('انصراف الآن','Check out now'), () => quick({out:nowTime()}), 'small') : null,
          !r ? btn(L('غائب','Absent'), () => quick({status:'absent'}), 'danger ghost small') : null,
          btn(L('تسجيل يدوي','Manual'), () => attForm(s, day, r), 'ghost small')));
    }) : card(empty(L('أضف الموظفين من زر ＋','Add staff with ＋'))));
  } else if (tab === 'monthly') content = h('div', picker('month', mon, v => mon = v), card(attTable(monthReport(staff, att, mon))));
  else content = card(staff.length ? list(staff.map(s => item({lead:s.name.slice(0,1), tone:s.active ? 'teal' : 'gray', title:s.name, sub:s.title, onclick:() => staffForm(s)}))) : empty(L('لا موظفين','No staff'), btn(L('إضافة','Add'), () => staffForm())));
  return {title:L('الحضور والانصراف','Staff attendance'), back:'more', add:() => staffForm(), body:h('div',
    segmented([['daily',L('اليومي','Daily')],['monthly',L('تقرير الشهر','Monthly')],['team',L('الموظفون','Team')]], tab, k => { tab = k; render(); }), content)};
}
