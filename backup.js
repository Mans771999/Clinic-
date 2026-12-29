// Full JSON backup / restore, integrity validation and CSV export.
import * as db from './db.js';
import {settings, setSetting, today, addDays, L, sum, group, age, balanceOf} from './util.js';

export const APP_ID = 'dental-clinic-backup', SCHEMA = 1;
const DATA_STORES = Object.keys(db.STORES);

const toB64 = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = str => { const s = atob(str), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; };
const sha = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');

export async function buildBackup() {
  const data = {};
  for (const s of DATA_STORES) {
    const rows = await db.all(s);
    data[s] = s === 'images' ? rows.map(({data:buf, ...r}) => ({...r, b64:toB64(buf), size:buf.byteLength})) : rows;
  }
  const counts = Object.fromEntries(DATA_STORES.map(s => [s, data[s].length]));
  const body = JSON.stringify(data);
  const header = JSON.stringify({app:APP_ID, schema:SCHEMA, created:new Date().toISOString(), counts, checksum:await sha(body)});
  return {blob:new Blob([header.slice(0, -1), ',"data":', body, '}'], {type:'application/json'}), counts, name:`dental-backup-${today()}-${new Date().toTimeString().slice(0,5).replace(':','')}.json`};
}

/** Parse and fully validate a backup BEFORE touching the database. */
export async function readBackup(text) {
  const bad = m => { throw new Error(m); };
  let f; try { f = JSON.parse(text); } catch { bad(L('الملف ليس JSON صالحاً (ربما غير مكتمل)','Not valid JSON (file may be incomplete)')); }
  if (f?.app !== APP_ID || !f.data) bad(L('هذا ليس ملف نسخة احتياطية لهذا التطبيق','Not a backup from this app'));
  if (f.schema > SCHEMA) bad(L('النسخة من إصدار أحدث. حدّث التطبيق أولاً.','Backup is from a newer version. Update the app first.'));
  if (await sha(JSON.stringify(f.data)) !== f.checksum) bad(L('فشل فحص السلامة: الملف تالف أو تم تعديله','Integrity check failed: file damaged or edited'));
  for (const s of DATA_STORES) {
    if (!Array.isArray(f.data[s]) || f.data[s].length !== f.counts[s]) bad(L('عدد السجلات غير مطابق: ','Record count mismatch: ') + s);
    if (f.data[s].some(r => typeof r?.id !== 'string' || !r.id)) bad(L('سجل بدون رقم تعريف في: ','Record without id in: ') + s);
  }
  return f;
}

export async function restoreBackup(f) {
  const ops = [];
  for (const s of DATA_STORES) {
    ops.push(['clear', s]);
    for (const r of f.data[s]) {
      if (s === 'images') { const {b64, size, ...rest} = r; const data = fromB64(b64); if (data.byteLength !== size) throw new Error(L('صورة تالفة داخل النسخة','Damaged image in backup')); ops.push(['put', s, {...rest, data}]); }
      else ops.push(['put', s, r]);
    }
  }
  await db.batch(ops); // single transaction: all or nothing
}

export async function checkIntegrity() {
  const d = {};
  for (const s of DATA_STORES) d[s] = s === 'images' ? await db.all(s) : await db.all(s);
  const ids = s => new Set(d[s].map(x => x.id));
  const P = ids('patients'), M = ids('materials'), S = ids('staff'), E = ids('endo'), T = ids('transactions');
  const issues = [];
  const count = (n, ar, en) => { if (n) issues.push(L(`${n} ${ar}`, `${n} ${en}`)); };
  for (const [s, ar] of [['appointments','موعد'],['treatments','علاج'],['endo','حالة جذور'],['followups','متابعة'],['images','صورة']])
    count(d[s].filter(x => !P.has(x.patientId)).length, `${ar} بدون مريض`, `${s} without a patient`);
  count(d.transactions.filter(x => x.patientId && !P.has(x.patientId)).length, 'معاملة لمريض غير موجود', 'transactions for a missing patient');
  count(d.transactions.filter(x => !(x.amount > 0) || !x.date || !x.category || !x.description).length, 'معاملة ببيانات ناقصة', 'incomplete transactions');
  count(d.moves.filter(x => !M.has(x.materialId)).length, 'حركة مخزن بدون خامة', 'stock entries without a material');
  count(d.moves.filter(x => x.txId && !T.has(x.txId)).length, 'شراء مصروفه مفقود', 'purchases missing their expense');
  count(d.attendance.filter(x => !S.has(x.staffId)).length, 'حضور لموظف غير موجود', 'attendance for missing staff');
  count(d.images.filter(x => x.ownerType === 'endo' && !E.has(x.ownerId)).length, 'صورة لحالة غير موجودة', 'images for a missing case');
  count(d.images.filter(x => !x.data?.byteLength).length, 'صورة فارغة', 'empty images');
  const g = group(d.moves, m => m.materialId);
  count(Object.values(g).filter(v => sum(v, x => x.qty) < 0).length, 'خامة برصيد سالب', 'materials with negative stock');
  return {issues, counts:Object.fromEntries(DATA_STORES.map(s => [s, d[s].length]))};
}

export const backupDue = records => {
  if (!records) return false;
  const since = settings.lastBackup || settings.firstUse;
  return !settings.lastBackup ? records >= 3 : addDays(since, 7) <= today();
};
export const markBackedUp = () => setSetting('lastBackup', today());

export function toCSV(headers, rows) {
  const cell = v => {
    let s = String(v ?? '');
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // block spreadsheet formula injection
    return `"${s.replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + [headers, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
}

/** iOS: the share sheet offers “Save to Files”. Elsewhere: normal download. Must be called from a tap. */
export async function saveFile(blob, name) {
  const file = new File([blob], name, {type:blob.type});
  if (navigator.canShare?.({files:[file]}) && /iP(hone|ad|od)/.test(navigator.userAgent)) {
    try { await navigator.share({files:[file]}); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return true;
}
