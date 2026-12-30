import * as db from './db.js';
import {L, settings, loadSettings, setSetting, today} from './util.js';
import {h, toast} from './ui.js';
import home from './v-home.js';
import appts from './v-appts.js';
import {patients, patient} from './v-patients.js';
import {endoList, endoCase, followups} from './v-endo.js';
import {inventory, material} from './v-inventory.js';
import finance from './v-finance.js';
import staff from './v-staff.js';
import reports from './v-reports.js';
import {more, settingsView, backupView} from './v-settings.js';

const routes = {
  home:[home, 'home'], appts:[appts, 'appts'], patients:[patients, 'patients'], patient:[patient, 'patients'],
  inventory:[inventory, 'inventory'], material:[material, 'inventory'], finance:[finance, 'finance'], more:[more, 'more'],
  endo:[endoList, 'more'], case:[endoCase, 'more'], followups:[followups, 'more'], staff:[staff, 'more'],
  reports:[reports, 'more'], settings:[settingsView, 'more'], backup:[backupView, 'more']
};
const NAV = [['home','🏠','الرئيسية','Home'],['appts','📅','المواعيد','Visits'],['patients','👥','المرضى','Patients'],['inventory','📦','المخزن','Stock'],['finance','💰','المالية','Finance'],['more','☰','المزيد','More']];

export const go = hash => { if (location.hash === '#' + hash) render(); else location.hash = hash; };
export function applyPrefs() {
  const d = document.documentElement;
  d.lang = settings.lang; d.dir = settings.lang === 'en' ? 'ltr' : 'rtl';
  d.dataset.theme = settings.theme === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : settings.theme;
}
let seq = 0, lastPath = '';
export async function render() {
  const mine = ++seq;
  const path = location.hash.slice(1) || 'home';
  const [name, arg] = path.split('/');
  const [view, tab] = routes[name] || routes.home;
  try {
    const out = await view(arg);
    if (mine !== seq) return;
    const y = path === lastPath ? scrollY : 0; lastPath = path;
    const el = document.getElementById('view');
    el.replaceChildren(out.body);
    document.getElementById('top').replaceChildren(
      out.back ? h('button', {type:'button', 'aria-label':L('رجوع','Back'), onclick:() => history.length > 1 ? history.back() : go(out.back)}, settings.lang === 'en' ? '‹' : '›') : '',
      h('h1', out.title),
      out.add ? h('button', {type:'button', id:'add', 'aria-label':L('إضافة','Add'), onclick:out.add}, '＋') : '');
    document.getElementById('nav').replaceChildren(...NAV.map(([k, i, ar, en]) => h('a', {href:'#' + k, class:k === tab ? 'on' : ''}, h('i', i), L(ar, en))));
    scrollTo(0, y);
  } catch (e) {
    console.error(e);
    document.getElementById('view').replaceChildren(h('.card', h('p', L('حدث خطأ أثناء عرض الصفحة: ','Something went wrong: ') + e.message)));
  }
}

async function start() {
  try {
    await db.open();
    await loadSettings();
  } catch (e) {
    document.getElementById('view').textContent = 'تعذر فتح قاعدة البيانات. لا تستخدم التصفح الخاص. / Database unavailable (do not use Private Browsing): ' + e.message;
    return;
  }
  if (!settings.firstUse) await setSetting('firstUse', today());
  applyPrefs();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyPrefs);
  addEventListener('hashchange', () => { document.getElementById('overlays').replaceChildren(); document.body.classList.remove('locked'); render(); });
  await render();
  // Refresh alerts when the app comes back to the foreground (never while a form is open).
  addEventListener('visibilitychange', () => { if (!document.hidden && !document.getElementById('overlays').children.length && ['', '#home'].includes(location.hash)) render(); });
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator && isSecureContext) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast(L('تم تحديث التطبيق. أعد فتحه لتطبيق التحديث.','App updated. Reopen it to apply.')); });
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));
  }
}
addEventListener('unhandledrejection', e => { console.error(e.reason); toast(L('حدث خطأ: ','Error: ') + (e.reason?.message || e.reason), true); });
start();
