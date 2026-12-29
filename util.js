import * as db from './db.js';
export const settings = {lang:'ar', theme:'auto', clinic:'', lastBackup:null, firstUse:null, dirtySince:null};
export async function loadSettings() {
  for (const r of await db.all('meta')) settings[r.id] = r.value;
}
export async function setSetting(k, v) { settings[k] = v; await db.put('meta', {id:k, value:v}); }
export const L = (ar, en) => settings.lang === 'en' ? en : ar;
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const pad = n => String(n).padStart(2, '0');
export const iso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
export const today = () => iso();
export const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const parseDate = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
export const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate()+n); return iso(d); };
export const addMonths = (s, n) => { const d = parseDate(s), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth()+n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth()+1, 0).getDate())); return iso(d); };
export const month = s => (s || '').slice(0, 7);
const loc = () => settings.lang === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn';
export const fdate = (s, o = {day:'numeric', month:'short', year:'numeric'}) => s ? parseDate(s).toLocaleDateString(loc(), o) : '—';
export const ftime = t => { if (!t) return '—'; const [h,m] = t.split(':').map(Number); return new Date(2000,0,1,h,m).toLocaleTimeString(loc(), {hour:'numeric', minute:'2-digit'}); };
export const num = n => Number(n || 0).toLocaleString('en-US', {maximumFractionDigits:2});
export const money = n => `\u2066${num(n)}\u2069 ${L('ج.م','EGP')}`;
export const sum = (arr, f) => Math.round(arr.reduce((a, x) => a + (Number(f(x)) || 0), 0) * 100) / 100;
export const group = (arr, f) => arr.reduce((m, x) => { const k = f(x); (m[k] ||= []).push(x); return m; }, {});
export const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي')
  .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
export const age = (dob, fallback) => {
  if (!dob) return fallback || '';
  const b = parseDate(dob), n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
};

// Label sets: [key, Arabic, English]
export const SETS = {
  apptStatus: [['scheduled','محجوز','Scheduled'],['confirmed','مؤكد','Confirmed'],['completed','تم','Completed'],['cancelled','ملغي','Cancelled'],['noshow','لم يحضر','Did not attend']],
  type: [['exam','كشف','Examination'],['scaling','تنظيف وتلميع','Scaling & polishing'],['composite','حشو كمبوزيت','Composite restoration'],['rct','علاج جذور','Root canal treatment'],['extraction','خلع','Extraction'],['crown','تيجان وكباري','Crown & bridge'],['implant','زراعة','Implant'],['pedo','أسنان أطفال','Pediatric dentistry'],['other','علاجات أخرى','Other']],
  tStatus: [['planned','مخطط','Planned'],['inprogress','جارٍ','In progress'],['completed','مكتمل','Completed']],
  fStatus: [['pending','منتظرة','Pending'],['done','تمت','Completed'],['missed','فاتت','Missed']],
  method: [['cash','كاش','Cash'],['instapay','إنستاباي','InstaPay'],['bank','تحويل بنكي','Bank transfer'],['other','أخرى','Other']],
  income: [['payment','دفعة من مريض','Patient payment'],['treatment','دفعة علاج','Treatment payment'],['deposit','عربون / مقدم','Deposit'],['otherin','دخل آخر','Other income']],
  expense: [['rent','إيجار','Rent'],['salaries','مرتبات','Salaries'],['materials','خامات أسنان','Dental materials'],['lab','معمل','Laboratory'],['utilities','كهرباء ومرافق','Electricity & utilities'],['maintenance','صيانة','Maintenance'],['marketing','تسويق','Marketing'],['otherex','مصروفات أخرى','Other expenses']],
  matCat: [['endo','خامات علاج الجذور','Endodontic'],['composite','كمبوزيت','Composite'],['bonding','بوندنج','Bonding agents'],['anesthetic','بنج','Anesthetics'],['burs','سنابل (Burs)','Burs'],['impression','خامات الطبعات','Impression'],['gp','جوتابركا','Gutta-percha'],['files','فايلات وروتاري','Files & rotary'],['disposable','مستهلكات','Disposables'],['sterile','تعقيم','Sterilization'],['other','خامات أخرى','Other']],
  imgKind: [['pre','أشعة قبل العلاج','Preoperative'],['wl','أشعة طول العمل','Working length'],['cone','أشعة الماستر كون','Master cone'],['post','أشعة بعد العلاج','Postoperative'],['follow','أشعة متابعة','Follow-up'],['other','صورة أخرى','Other']],
  attStatus: [['present','حاضر','Present'],['absent','غائب','Absent'],['leave','إجازة','Leave']]
};
export const opts = set => SETS[set].map(([k, ar, en]) => [k, L(ar, en)]);
export const label = (set, k) => { const r = SETS[set].find(x => x[0] === k); return r ? L(r[1], r[2]) : (k || '—'); };

// ----- Domain calculations (single source of truth) -----
/** Balance = fees of started/completed treatments − all payments linked to the patient. */
export function balanceOf(treatments, txs) {
  const charged = sum(treatments.filter(t => t.status !== 'planned'), t => t.fee);
  const paid = sum(txs.filter(t => t.kind === 'income'), t => t.amount);
  return {charged, paid, due: Math.round((charged - paid) * 100) / 100};
}
export async function allBalances() {
  const [ts, tx] = await Promise.all([db.all('treatments'), db.all('transactions')]);
  const t = group(ts, x => x.patientId), p = group(tx.filter(x => x.patientId), x => x.patientId);
  const out = {};
  for (const id of new Set([...Object.keys(t), ...Object.keys(p)])) out[id] = balanceOf(t[id] || [], p[id] || []);
  return out;
}
export async function stock() {
  const [materials, moves] = await Promise.all([db.all('materials'), db.all('moves')]);
  const g = group(moves, m => m.materialId), t = today(), soon = addDays(t, 60);
  return materials.map(m => {
    const qty = sum(g[m.id] || [], x => x.qty);
    return {...m, qty, moves: g[m.id] || [], value: Math.round(qty * (m.price || 0) * 100) / 100,
      low: qty <= (m.min || 0), expired: !!m.expiry && m.expiry < t && qty > 0, expiring: !!m.expiry && m.expiry >= t && m.expiry <= soon && qty > 0};
  });
}
export const isOverdue = f => f.status === 'pending' && f.due < today();
