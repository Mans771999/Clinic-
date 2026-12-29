import * as db from './db.js';
import {L, uid, today, addDays, addMonths, month, fdate, money, sum, group, label, opts, parseDate, allBalances} from './util.js';
import {h, card, head, item, list, badge, empty, btn, segmented, formSheet, confirmBox, toast} from './ui.js';
import {bars, line, donut} from './charts.js';
import {render} from './app.js';

export async function txForm(kind, t, preset = {}) {
  const patients = (await db.all('patients')).sort((a,b) => a.name.localeCompare(b.name, 'ar'));
  const cur = t || {date:today(), method:'cash', ...preset};
  const inc = kind === 'income';
  formSheet({title:`${t ? L('تعديل','Edit') : L('إضافة','Add')} ${inc ? L('دخل','income') : L('مصروف','expense')}`, fields:[
    {name:'amount', label:L('المبلغ (ج.م)','Amount (EGP)'), type:'number', required:true, value:cur.amount},
    {name:'category', label:L('البند','Category'), type:'select', options:opts(inc ? 'income' : 'expense'), value:cur.category, half:true},
    {name:'date', label:L('التاريخ','Date'), type:'date', required:true, value:cur.date, half:true},
    {name:'method', label:L('طريقة الدفع','Payment method'), type:'select', options:opts('method'), value:cur.method},
    inc ? {name:'patientId', label:L('المريض','Patient'), type:'select', options:[['', L('— بدون —','— none —')], ...patients.map(p => [p.id, p.name])], value:cur.patientId || '',
      hint:L('دفعات المرضى تُسجل هنا مرة واحدة فقط وتظهر تلقائياً في ملف المريض.','Record each patient payment once; it shows in the patient file automatically.')} : null,
    {name:'description', label:L('الوصف','Description'), required:true, value:cur.description ?? (inc ? L('دفعة','Payment') : '')}
  ], onSave: async v => {
    if (!(v.amount > 0)) { toast(L('المبلغ يجب أن يكون أكبر من صفر','Amount must be above zero'), true); return false; }
    if (inc && v.category !== 'otherin' && !v.patientId) { toast(L('اختر المريض، أو اختر بند «دخل آخر»','Choose a patient, or use “Other income”'), true); return false; }
    await db.put('transactions', {...cur, ...v, kind, id:t?.id || uid()}); toast(L('تم الحفظ','Saved')); render();
  }, onDelete: t ? async () => {
    if (!await confirmBox(L(`حذف معاملة ${money(t.amount)}؟`, `Delete this ${money(t.amount)} record?`) + (t.moveId ? '\n' + L('ملاحظة: مشتريات المخزن المرتبطة تبقى.','The linked stock purchase stays.') : ''))) return false;
    const ops = [['del','transactions', t.id]];
    const mv = t.moveId && await db.get('moves', t.moveId);
    if (mv) ops.push(['put','moves', {...mv, txId:''}]);
    await db.batch(ops); render();
  } : null});
}

export const txItem = (t, name) => item({lead:t.kind === 'income' ? '＋' : '−', tone:t.kind === 'income' ? 'green' : 'orange',
  title:name || t.description || label(t.kind, t.category),
  sub:[fdate(t.date), label(t.kind, t.category), label('method', t.method), name ? t.description : ''].filter(Boolean).join(' · '),
  end:h('strong', money(t.amount)), onclick:() => txForm(t.kind, t)});

let period = 'month', kindTab = 'all', limit = 60;
export const periodRange = p => {
  const t = today();
  if (p === 'day') return [t, t];
  if (p === 'week') { const s = addDays(t, -((parseDate(t).getDay()+1) % 7)); return [s, addDays(s, 6)]; }
  if (p === 'month') return [t.slice(0,8) + '01', t.slice(0,8) + '31'];
  if (p === 'year') return [t.slice(0,4) + '-01-01', t.slice(0,4) + '-12-31'];
  return ['0000', '9999'];
};

export default async function finance() {
  const [txs, patients, bal] = await Promise.all([db.all('transactions'), db.all('patients'), allBalances()]);
  const names = Object.fromEntries(patients.map(p => [p.id, p.name]));
  const [a, b] = periodRange(period);
  const rows = txs.filter(t => t.date >= a && t.date <= b).sort((x,y) => y.date.localeCompare(x.date) || y.id.localeCompare(x.id));
  const inc = rows.filter(t => t.kind === 'income'), exp = rows.filter(t => t.kind === 'expense');
  const I = sum(inc, t => t.amount), E = sum(exp, t => t.amount);
  const months = [5,4,3,2,1,0].map(i => month(addMonths(today().slice(0,8) + '01', -i)));
  const total = (k, m) => sum(txs.filter(t => t.kind === k && month(t.date) === m), t => t.amount);
  const debtors = patients.filter(p => bal[p.id]?.due > 0).sort((x,y) => bal[y.id].due - bal[x.id].due);
  const byCat = (arr, set) => Object.entries(group(arr, t => t.category)).map(([k, v]) => [label(set, k), sum(v, t => t.amount)]);
  const shown = rows.filter(t => kindTab === 'all' || t.kind === kindTab);
  const ml = months.map(m => fdate(m + '-01', {month:'short'}));
  return {title:L('المالية','Finance'), body:h('div',
    segmented([['day',L('اليوم','Today')],['week',L('الأسبوع','Week')],['month',L('الشهر','Month')],['year',L('السنة','Year')],['all',L('الكل','All')]], period, k => { period = k; limit = 60; render(); }),
    h('.stats', h('.stat.green', h('b', money(I)), h('span', L('الإيرادات','Revenue'))), h('.stat.orange', h('b', money(E)), h('span', L('المصروفات','Expenses'))),
      h('.stat.' + (I - E < 0 ? 'rose' : 'teal'), h('b', money(I - E)), h('span', I - E < 0 ? L('صافي الخسارة','Net loss') : L('صافي الربح','Net profit'))),
      h('.stat.rose', h('b', money(sum(debtors, p => bal[p.id].due))), h('span', L('مديونيات المرضى','Outstanding')))),
    h('.row.gap.mb', btn(L('＋ دخل','＋ Income'), () => txForm('income', null, {category:'payment'})), btn(L('＋ مصروف','＋ Expense'), () => txForm('expense'), 'soft')),
    card(head(L('المعاملات','Transactions')),
      segmented([['all',L('الكل','All')],['income',L('الدخل','Income')],['expense',L('المصروفات','Expenses')]], kindTab, k => { kindTab = k; render(); }),
      shown.length ? list(shown.slice(0, limit).map(t => txItem(t, names[t.patientId]))) : empty(L('لا معاملات في هذه الفترة','No transactions in this period')),
      shown.length > limit ? btn(L('عرض المزيد','Show more'), () => { limit += 60; render(); }, 'ghost wide') : null),
    card(head(L('الدخل مقابل المصروفات','Income vs expenses')), bars(ml, [{name:L('الدخل','Income'), color:'#20a464', values:months.map(m => total('income', m))}, {name:L('المصروفات','Expenses'), color:'#f08a24', values:months.map(m => total('expense', m))}])),
    card(head(L('اتجاه الربح','Profit trend')), line(ml, months.map(m => total('income', m) - total('expense', m)))),
    card(head(L('المصروفات حسب البند','Expenses by category')), donut(byCat(exp, 'expense'))),
    card(head(L('مديونيات المرضى','Outstanding balances')), debtors.length ? list(debtors.map(p => item({lead:p.name.slice(0,1), tone:'rose', href:'#patient/' + p.id, title:p.name, sub:p.phone, end:h('strong', money(bal[p.id].due))}))) : empty(L('لا توجد مديونيات','No outstanding balances'))))};
}
