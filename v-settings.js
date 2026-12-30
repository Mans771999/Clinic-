import * as db from './db.js';
import {L, settings, setSetting, fdate, num} from './util.js';
import {h, card, head, item, list, btn, confirmBox, formSheet, toast} from './ui.js';
import {render, applyPrefs} from './app.js';
import {buildBackup, readBackup, restoreBackup, checkIntegrity, saveFile, markBackedUp} from './backup.js';

export async function more() {
  const link = (href, lead, tone, title, sub) => item({href, lead, tone, title, sub});
  return {title:L('المزيد','More'), body:card(list([
    link('#endo', '🦷', 'rose', L('علاج الجذور','Endodontics'), L('الحالات والأشعة','Cases and radiographs')),
    link('#followups', '↻', 'violet', L('المتابعات','Follow-ups')),
    link('#staff', '🧑‍⚕️', 'blue', L('حضور الموظفين','Staff attendance')),
    link('#reports', '📊', 'green', L('التقارير','Reports')),
    link('#settings', '⚙️', 'gray', L('الإعدادات','Settings')),
    link('#backup', '💾', 'orange', L('النسخ الاحتياطي والاستعادة','Backup and restore'))]))};
}

export async function settingsView() {
  const set = async (k, v) => { await setSetting(k, v); applyPrefs(); render(); };
  const select = (title, key, options) => {
    const s = h('select', {name:key, onchange:e => set(key, e.target.value)}, options.map(([k, t]) => h('option', {value:k}, t)));
    s.value = settings[key]; return h('label.field', h('span', title), s);
  };
  const persisted = await navigator.storage?.persisted?.().catch(() => null);
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const offline = !!navigator.serviceWorker?.controller || !!(await navigator.serviceWorker?.getRegistration?.().catch(() => null))?.active;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const clinic = h('input', {name:'clinic', value:settings.clinic, onchange:e => set('clinic', e.target.value.trim())});
  return {title:L('الإعدادات','Settings'), back:'more', body:h('div',
    card(h('.form.grid', h('label.field', h('span', L('اسم العيادة','Clinic name')), clinic),
      select('اللغة / Language', 'lang', [['ar','العربية'],['en','English']]),
      select(L('المظهر','Appearance'), 'theme', [['auto',L('حسب الجهاز','Match device')],['light',L('فاتح','Light')],['dark',L('داكن','Dark')]])),
      h('p.muted', L('العملة: الجنيه المصري (ج.م)','Currency: Egyptian Pound (EGP)'))),
    card(head(L('التنبيهات','Alerts')), h('.form.grid',
      h('label.field.check', h('span', L('ذكرني بتسجيل المالية يومياً','Remind me to record finances daily')),
        h('input', {type:'checkbox', name:'remindFinance', checked:settings.remindFinance !== false, onchange:e => set('remindFinance', e.target.checked)})),
      h('label.field', h('span', L('بعد الساعة','After')), h('input', {type:'time', name:'remindAt', value:settings.remindAt || '18:00', onchange:e => e.target.value && set('remindAt', e.target.value)}))),
      h('p.muted', L('تظهر التنبيهات داخل التطبيق عند فتحه فقط. لتنبيه والتطبيق مغلق أضف تذكيراً يومياً في تطبيق «التذكيرات».','Alerts show only while the app is open. For a reminder when it is closed, add a daily item in the Reminders app.'))),
    card(head(L('حالة التطبيق','App status')), h('dl.kv',
      h('dt', L('العمل بدون إنترنت','Offline ready')), h('dd', offline ? '✅' : L('❌ افتح الرابط (https) مرة والإنترنت يعمل','❌ Open the https link once while online')),
      h('dt', L('مثبت على الشاشة الرئيسية','Installed')), h('dd', standalone ? '✅' : L('لا — أضفه من Safari','No — add it from Safari')),
      h('dt', L('تخزين محمي','Protected storage')), h('dd', persisted ? '✅' : L('غير مؤكد — اعتمد على النسخ الاحتياطي','Not confirmed — rely on backups')),
      h('dt', L('المساحة المستخدمة','Space used')), h('dd', est ? `${num(est.usage / 1048576)} MB` : '—')),
      h('p.muted', L('البيانات محفوظة على هذا الجهاز فقط وغير مشفرة داخل التطبيق. استخدم رمز قفل للموبايل ولا تشارك ملفات النسخ.','Data stays on this device only and is not encrypted by the app. Use a phone passcode and keep backup files private.'))))};
}

export async function backupView() {
  const out = h('div'), report = h('div');
  const make = btn(L('إنشاء نسخة احتياطية كاملة','Create full backup'), async () => {
    make.disabled = true; out.replaceChildren(h('p.muted', L('جارٍ التجهيز…','Preparing…')));
    try {
      const b = await buildBackup();
      await readBackup(await b.blob.text()); // verify the file we just made
      // Second tap: iOS only allows the share sheet directly from a user gesture.
      out.replaceChildren(h('p', `✅ ${b.name} — ${num(b.blob.size / 1048576)} MB`),
        h('p.muted', L(`${b.counts.patients} مريض · ${b.counts.images} صورة · ${b.counts.transactions} معاملة`, `${b.counts.patients} patients · ${b.counts.images} images · ${b.counts.transactions} transactions`)),
        btn(L('حفظ الملف (اختر «حفظ في الملفات»)','Save file (choose “Save to Files”)'), async () => {
          if (await saveFile(b.blob, b.name)) { await markBackedUp(); toast(L('تأكد أن الملف ظهر في تطبيق الملفات','Check the file appears in the Files app')); }
        }, 'primary wide'));
    } catch (e) { out.replaceChildren(h('.alert.rose', e.message)); }
    make.disabled = false;
  }, 'primary wide');
  const file = h('input', {type:'file', accept:'.json,application/json', id:'restore-file', onchange:async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const b = await readBackup(await f.text());
      const now = (await db.all('patients')).length;
      if (!await confirmBox(L(
        `النسخة بتاريخ ${fdate(b.created.slice(0,10))} فيها ${b.counts.patients} مريض و${b.counts.images} صورة.\nالاستعادة ستمسح كل البيانات الحالية (${now} مريض) وتستبدلها.`,
        `Backup from ${fdate(b.created.slice(0,10))} with ${b.counts.patients} patients and ${b.counts.images} images.\nRestoring ERASES current data (${now} patients) and replaces it.`), {okText:L('استعادة','Restore'), word:L('استعادة','restore')})) return;
      await restoreBackup(b);
      for (const r of await db.all('meta')) settings[r.id] = r.value;
      applyPrefs(); toast(L('تمت الاستعادة بنجاح','Restore complete')); render();
    } catch (err) { toast(err.message, true); }
    finally { e.target.value = ''; }
  }});
  return {title:L('النسخ الاحتياطي','Backup & restore'), back:'more', body:h('div',
    card(head(L('نسخة احتياطية','Backup')), h('p', L('آخر نسخة: ','Last backup: ') + (settings.lastBackup ? fdate(settings.lastBackup) : L('لم تُنشأ بعد','never'))),
      h('p.muted', L('تشمل كل البيانات والصور والأشعة. احفظها خارج الموبايل أيضاً (كمبيوتر أو فلاشة). الملف غير مشفر ويحتوي بيانات مرضى.','Includes all data, images and radiographs. Keep a copy off the phone too. The file is not encrypted and contains patient data.')), make, out),
    card(head(L('استعادة من ملف','Restore from file')), h('p.muted', L('يتم فحص الملف بالكامل قبل تغيير أي شيء.','The file is fully checked before anything changes.')), file),
    card(head(L('فحص سلامة البيانات','Data integrity check')), btn(L('افحص الآن','Run check'), async () => {
      const r = await checkIntegrity();
      report.replaceChildren(r.issues.length ? h('div', r.issues.map(i => h('.alert.orange', '⚠️', i))) : h('.alert.green', '✅', L('لا توجد مشاكل','No problems found')),
        h('p.muted', L(`مرضى ${r.counts.patients} · مواعيد ${r.counts.appointments} · معاملات ${r.counts.transactions} · صور ${r.counts.images}`, `Patients ${r.counts.patients} · visits ${r.counts.appointments} · transactions ${r.counts.transactions} · images ${r.counts.images}`)));
    }, 'soft wide'), report))};
}
