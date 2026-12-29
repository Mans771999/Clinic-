import * as db from './db.js';
import {L, today, month, addMonths, fdate, ftime, money, num, sum, group, label, age, SETS, stock, allBalances} from './util.js';
import {h, card, head, btn, empty, toast} from './ui.js';
import {bars, donut} from './charts.js';
import {render} from './app.js';
import {toCSV, saveFile} from './backup.js';
import {monthReport, attTable} from './v-staff.js';

let from = today().slice(0,8) + '01', to = today();
const exportBtn = (name, headers, rows) => btn('CSV', async () => {
  if (!rows.length) return toast(L('لا توجد بيانات للتصدير','Nothing to export'), true);
  await saveFile(new Blob([toCSV(headers, rows)], {type:'text/csv'}), `${name}-${today()}.csv`);
}, 'soft small');
const table = (headers, rows) => rows.length ? h('.scroll', h('table.table', h('tr', headers.map(x => h('th', x))), rows.slice(0, 40).map(r => h('tr', r.map(c => h('td', c))))),
  rows.length > 40 ? h('p.muted', L(`يظهر 40 من ${rows.length}. ملف CSV يحتوي الكل.`, `Showing 40 of ${rows.length}. CSV has all.`)) : null) : empty(L('لا بيانات','No data'));
const report = (title, name, headers, rows, chart) => card(head(title, exportBtn(name, headers, rows)), chart || null, table(headers, rows));

export default async function reports() {
  const [patients, appts, treatments, endo, txs, moves, staff, att, items, bal] = await Promise.all([
    ...['patients','appointments','treatments','endo','transactions','moves','staff','attendance'].map(s => db.all(s)), stock(), allBalances()]);
  const P = Object.fromEntries(patients.map(p => [p.id, p]));
  const inR = d => d >= from && d <= to;
  const a = appts.filter(x => inR(x.date)).sort((x,y) => (x.date+x.time).localeCompare(y.date+y.time));
  const t = treatments.filter(x => inR(x.date)), e = endo.filter(x => inR(x.date));
  const tx = txs.filter(x => inR(x.date)).sort((x,y) => x.date.localeCompare(y.date));
  const I = sum(tx.filter(x => x.kind === 'income'), x => x.amount), E = sum(tx.filter(x => x.kind === 'expense'), x => x.amount);
  const perDay = Object.entries(group(a, x => x.date)), perMonthA = Object.entries(group(appts, x => month(x.date))).sort();
  const months = [...new Set(tx.map(x => month(x.date)))].sort();
  const byMonth = months.map(m => { const r = tx.filter(x => month(x.date) === m); const i = sum(r.filter(x => x.kind === 'income'), x => x.amount), ex = sum(r.filter(x => x.kind === 'expense'), x => x.amount); return [m, i, ex, Math.round((i-ex)*100)/100]; });
  const types = SETS.type.map(([k]) => [label('type', k), t.filter(x => x.type === k).length, t.filter(x => x.type === k && x.status === 'completed').length]).filter(r => r[1]);
  const usage = items.map(m => { const used = -sum(moves.filter(x => x.materialId === m.id && x.type === 'consume' && inR(x.date)), x => x.qty); return [m.name, used, m.qty, used * (m.price || 0)]; }).filter(r => r[1]);
  const names = patients.slice().sort((x,y) => x.name.localeCompare(y.name, 'ar'));
  const dateInput = (value, set, lab) => h('label.field.half', h('span', lab), h('input', {type:'date', value, onchange:ev => { if (ev.target.value) { set(ev.target.value); render(); } }}));
  const months6 = [5,4,3,2,1,0].map(i => month(addMonths(today().slice(0,8) + '01', -i)));

  return {title:L('التقارير','Reports'), back:'more', body:h('div',
    card(h('.grid', dateInput(from, v => from = v, L('من','From')), dateInput(to, v => to = v, L('إلى','To')))),
    h('.stats', h('.stat.green', h('b', money(I)), h('span', L('الإيرادات','Revenue'))), h('.stat.orange', h('b', money(E)), h('span', L('المصروفات','Expenses'))),
      h('.stat.' + (I < E ? 'rose' : 'teal'), h('b', money(I - E)), h('span', L('صافي الربح / الخسارة','Net profit / loss'))), h('.stat.violet', h('b', patients.length), h('span', L('إجمالي المرضى','Total patients')))),
    report(L('المواعيد اليومية','Daily appointments'), 'appointments-daily', [L('التاريخ','Date'), L('العدد','Total'), L('تمت','Completed'), L('ملغاة','Cancelled'), L('لم يحضر','No-show')],
      perDay.map(([d, r]) => [d, r.length, ...['completed','cancelled','noshow'].map(s => r.filter(x => x.status === s).length)])),
    report(L('المواعيد الشهرية (كل الفترات)','Monthly appointments (all time)'), 'appointments-monthly', [L('الشهر','Month'), L('العدد','Total')], perMonthA.map(([m, r]) => [m, r.length]),
      bars(months6.map(m => fdate(m + '-01', {month:'short'})), [{name:'', color:'#2477c9', values:months6.map(m => appts.filter(x => month(x.date) === m).length)}])),
    report(L('تفاصيل المواعيد','Appointment details'), 'appointments', [L('التاريخ','Date'), L('الوقت','Time'), L('المريض','Patient'), L('الموبايل','Phone'), L('العلاج','Treatment'), L('الحالة','Status'), L('ملاحظات','Notes')],
      a.map(x => [x.date, x.time, P[x.patientId]?.name, P[x.patientId]?.phone, label('type', x.type), label('apptStatus', x.status), x.notes])),
    report(L('الحالات حسب نوع العلاج','Cases by treatment type'), 'cases-by-type', [L('العلاج','Treatment'), L('العدد','Count'), L('مكتمل','Completed')], types, donut(types.map(r => [r[0], r[1]]))),
    report(L('العلاجات المكتملة والمعلقة','Completed and pending treatments'), 'treatments', [L('التاريخ','Date'), L('المريض','Patient'), L('السن','Tooth'), L('العلاج','Treatment'), L('الحالة','Status'), L('التكلفة','Fee')],
      t.map(x => [x.date, P[x.patientId]?.name, x.tooth, label('type', x.type), label('tStatus', x.status), x.fee || 0])),
    report(L('حالات علاج الجذور','Endodontic cases'), 'endo-cases', [L('التاريخ','Date'), L('المريض','Patient'), L('السن','Tooth'), L('التشخيص','Diagnosis'), L('الحالة','Status'), L('القنوات','Canals'), L('طول العمل','WL'), L('النظام','System'), L('الإرواء','Irrigation'), L('الحشو','Obturation'), L('السيلر','Sealer')],
      e.map(x => [x.date, P[x.patientId]?.name, x.tooth, x.diagnosis, label('tStatus', x.status), x.canalsCount, x.wl, x.system, x.irrigation, x.obturation, x.sealer])),
    report(L('الإيرادات والمصروفات والربح شهرياً','Monthly revenue, expenses, profit'), 'monthly-profit', [L('الشهر','Month'), L('الإيرادات','Revenue'), L('المصروفات','Expenses'), L('الصافي','Net')], byMonth,
      byMonth.length ? bars(byMonth.slice(-6).map(r => fdate(r[0] + '-01', {month:'short'})), [{name:L('الإيرادات','Revenue'), color:'#20a464', values:byMonth.slice(-6).map(r => r[1])}, {name:L('المصروفات','Expenses'), color:'#f08a24', values:byMonth.slice(-6).map(r => r[2])}]) : null),
    report(L('التقرير المالي التفصيلي','Financial transactions'), 'finance', [L('التاريخ','Date'), L('النوع','Type'), L('البند','Category'), L('المبلغ','Amount'), L('الطريقة','Method'), L('المريض','Patient'), L('الوصف','Description')],
      tx.map(x => [x.date, x.kind === 'income' ? L('دخل','Income') : L('مصروف','Expense'), label(x.kind, x.category), x.amount, label('method', x.method), P[x.patientId]?.name || '', x.description])),
    report(L('سجلات المرضى والأرصدة','Patient records and balances'), 'patients', [L('الاسم','Name'), L('الموبايل','Phone'), L('السن','Age'), L('المتبقي','Balance'), L('التاريخ المرضي','History'), L('الحساسية','Allergies'), L('الأدوية','Medications'), L('ملاحظات','Notes')],
      names.map(p => [p.name, p.phone, age(p.dob, p.age), bal[p.id]?.due || 0, p.history, p.allergies, p.meds, p.notes])),
    report(L('استهلاك الخامات','Inventory usage'), 'inventory-usage', [L('الخامة','Material'), L('المستهلك','Used'), L('المتبقي','Left'), L('التكلفة التقريبية','Approx. cost')], usage),
    report(L('الخامات الناقصة','Low-stock materials'), 'low-stock', [L('الخامة','Material'), L('الكمية','Qty'), L('الحد','Min'), L('المورد','Supplier')], items.filter(i => i.low).map(i => [i.name, i.qty, i.min, i.supplier])),
    card(head(L('حضور الموظفين','Staff attendance'), exportBtn('attendance', [L('الاسم','Name'), L('التاريخ','Date'), L('الحالة','Status'), L('حضور','In'), L('انصراف','Out'), L('ملاحظات','Notes')],
      att.filter(x => inR(x.date)).sort((x,y) => x.date.localeCompare(y.date)).map(x => [staff.find(s => s.id === x.staffId)?.name, x.date, label('attStatus', x.status), x.in, x.out, x.notes]))),
      h('p.muted', L('ملخص شهر: ','Summary for ') + month(to)), attTable(monthReport(staff, att, month(to))))
  )};
}
