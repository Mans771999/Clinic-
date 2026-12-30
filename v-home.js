import * as db from './db.js';
import {L, today, addDays, addMonths, month, sum, money, fdate, ftime, label, stock, allBalances, isOverdue, settings, fdate as fd} from './util.js';
import {h, card, head, stat, item, list, badge, empty, btn} from './ui.js';
import {bars, donut} from './charts.js';
import {apptItem, apptForm} from './v-appts.js';
import {backupDue} from './backup.js';
import {financeAlerts} from './alerts.js';

export default async function home() {
  const [patients, appts, treatments, txs, fus, items, bal] = await Promise.all([
    db.all('patients'), db.all('appointments'), db.all('treatments'), db.all('transactions'), db.all('followups'), stock(), allBalances()]);
  const t = today(), m = month(t);
  const names = Object.fromEntries(patients.map(p => [p.id, p]));
  const inc = txs.filter(x => x.kind === 'income'), exp = txs.filter(x => x.kind === 'expense');
  const mInc = sum(inc.filter(x => month(x.date) === m), x => x.amount), mExp = sum(exp.filter(x => month(x.date) === m), x => x.amount);
  const todays = appts.filter(a => a.date === t).sort((a,b) => a.time.localeCompare(b.time));
  const due = sum(Object.values(bal), b => Math.max(b.due, 0));
  const overdue = fus.filter(isOverdue), low = items.filter(i => i.low), exps = items.filter(i => i.expired || i.expiring);
  const upcoming = fus.filter(f => f.status === 'pending' && f.due >= t && f.due <= addDays(t, 14)).sort((a,b) => a.due.localeCompare(b.due));
  const tomorrow = appts.filter(a => a.date === addDays(t, 1) && ['scheduled','confirmed'].includes(a.status));
  const alert = (tone, ico, text, href) => h('a.alert.' + tone, {href}, ico, h('span', text));
  const months = [5,4,3,2,1,0].map(i => month(addMonths(t.slice(0,8) + '01', -i)));
  const statuses = ['scheduled','confirmed','completed','cancelled','noshow'];
  const monthAppts = appts.filter(a => month(a.date) === m);

  return {title: settings.clinic || L('عيادة الأسنان','Dental Clinic'), body: h('div',
    h('p.muted', fd(t, {weekday:'long', day:'numeric', month:'long', year:'numeric'})),
    financeAlerts(txs).map(a => alert(a.tone, a.ico, a.text, a.href)),
    backupDue(patients.length + txs.length) ? alert('orange', '💾', L('حان وقت عمل نسخة احتياطية. اضغط هنا.','Time to back up your data. Tap here.'), '#backup') : null,
    overdue.length ? alert('rose', '⏰', L(`${overdue.length} متابعة متأخرة`, `${overdue.length} overdue follow-up(s)`), '#followups') : null,
    low.length ? alert('orange', '📦', L(`خامات ناقصة: ${low.map(i => i.name).join('، ')}`, `Low stock: ${low.map(i => i.name).join(', ')}`), '#inventory') : null,
    exps.length ? alert('rose', '⚠️', L(`صلاحية منتهية أو قريبة: ${exps.map(i => i.name).join('، ')}`, `Expired or expiring: ${exps.map(i => i.name).join(', ')}`), '#inventory') : null,
    tomorrow.length ? alert('blue', '🔔', L(`غداً ${tomorrow.length} موعد`, `${tomorrow.length} appointment(s) tomorrow`), '#appts') : null,
    h('.stats',
      stat(L('مواعيد اليوم','Today’s visits'), todays.filter(a => a.status !== 'cancelled').length, 'teal', '#appts'),
      stat(L('إجمالي المرضى','Total patients'), patients.length, 'violet', '#patients'),
      stat(L('دخل اليوم','Today’s income'), money(sum(inc.filter(x => x.date === t), x => x.amount)), 'green', '#finance'),
      stat(L('دخل الشهر','Monthly income'), money(mInc), 'blue', '#finance'),
      stat(L('مصروفات الشهر','Monthly expenses'), money(mExp), 'orange', '#finance'),
      stat(L('صافي ربح الشهر','Net profit (month)'), money(mInc - mExp), mInc - mExp < 0 ? 'rose' : 'green', '#finance'),
      stat(L('مديونيات المرضى','Outstanding balances'), money(due), 'rose', '#reports'),
      stat(L('حالات مكتملة','Completed cases'), treatments.filter(x => x.status === 'completed').length, 'teal', '#reports'),
      stat(L('حالات معلقة','Pending cases'), treatments.filter(x => x.status !== 'completed').length, 'violet', '#reports'),
      stat(L('مواعيد ملغاة (الشهر)','Cancelled (month)'), monthAppts.filter(a => a.status === 'cancelled').length, 'orange', '#appts')),
    card(head(L('مواعيد اليوم','Today’s appointments'), btn(L('موعد جديد','New'), () => apptForm(), 'soft small')),
      todays.length ? list(todays.map(a => apptItem(a, names[a.patientId]))) : empty(L('لا توجد مواعيد اليوم','No appointments today'))),
    card(head(L('متابعات قادمة (14 يوم)','Upcoming follow-ups (14 days)')),
      upcoming.length ? list(upcoming.map(f => item({title:names[f.patientId]?.name || '—', sub:f.reason, end:fdate(f.due), href:'#followups', lead:'↻', tone:'violet'}))) : empty(L('لا توجد متابعات قادمة','No upcoming follow-ups'))),
    card(head(L('الدخل والمصروفات (6 شهور)','Income vs expenses (6 months)')),
      bars(months.map(x => fdate(x + '-01', {month:'short'})), [
        {name:L('الدخل','Income'), color:'#20a464', values:months.map(x => sum(inc.filter(i => month(i.date) === x), i => i.amount))},
        {name:L('المصروفات','Expenses'), color:'#f08a24', values:months.map(x => sum(exp.filter(i => month(i.date) === x), i => i.amount))}])),
    card(head(L('حالة مواعيد الشهر','This month’s appointments')), donut(statuses.map(s => [label('apptStatus', s), monthAppts.filter(a => a.status === s).length])))
  )};
}
