import {L, uid, norm} from './util.js';

/** Tiny DOM builder. Text is always inserted as text (no HTML injection). */
export function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs !== undefined && attrs !== null && attrs !== false && (attrs.nodeType || typeof attrs !== 'object' || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : String(kid));
  return el;
}

export function toast(msg, bad) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(t._h); t._h = setTimeout(() => t.className = '', bad ? 5000 : 2400);
}

export function sheet(title, body, onClose) {
  const root = document.getElementById('overlays');
  const wrap = h('.overlay');
  const close = () => { wrap.remove(); document.body.classList.toggle('locked', !!root.children.length); onClose?.(); };
  wrap.append(h('.sheet', {role:'dialog', 'aria-label':title},
    h('.sheet-head', h('h2', title), h('button.icon', {type:'button', 'aria-label':L('إغلاق','Close'), 'data-close':true, onclick:close}, '✕')),
    h('.sheet-body', body)));
  root.append(wrap); document.body.classList.add('locked');
  return close;
}

export function confirmBox(message, {okText, word} = {}) {
  return new Promise(res => {
    let done = false;
    const finish = v => { if (done) return; done = true; close(); res(v); };
    const input = word ? h('input', {type:'text', name:'confirmword', autocomplete:'off', placeholder:word}) : null;
    const ok = h('button.btn.danger', {type:'button', 'data-ok':true, disabled: !!word, onclick:() => finish(true)}, okText || L('حذف','Delete'));
    input?.addEventListener('input', () => ok.disabled = norm(input.value.trim()) !== norm(word));
    const close = sheet(L('تأكيد','Confirm'), h('div', h('p.confirm-text', message),
      word ? h('label.field', h('span', L(`اكتب «${word}» للتأكيد`, `Type “${word}” to confirm`)), input) : null,
      h('.row.gap', ok, h('button.btn.ghost', {type:'button', onclick:() => finish(false)}, L('تراجع','Cancel')))), () => finish(false));
  });
}

/**
 * Schema form in a bottom sheet.
 * fields: {name,label,type:'text'|'number'|'date'|'time'|'tel'|'textarea'|'select'|'checkbox'|'file',options,required,value,min,step,hint,half}
 */
export function formSheet({title, fields, onSave, saveText, onDelete, extra}) {
  const inputs = {};
  const rows = fields.filter(Boolean).map(f => {
    const id = 'f' + uid();
    let el;
    const v = f.value ?? '';
    if (f.type === 'textarea') { el = h('textarea', {rows:f.rows || 3}); el.value = v; }
    else if (f.type === 'select') { el = h('select', f.options.map(([k, t]) => h('option', {value:k}, t))); el.value = v || (f.options[0]?.[0] ?? ''); }
    else if (f.type === 'checkbox') { el = h('input', {type:'checkbox'}); el.checked = !!f.value; }
    else if (f.type === 'file') el = h('input', {type:'file', accept:f.accept || 'image/*', multiple:f.multiple});
    else {
      el = h('input', {type:f.type || 'text', inputmode: f.type === 'number' ? 'decimal' : null, min:f.min ?? (f.type === 'number' ? 0 : null), step: f.type === 'number' ? (f.step || 'any') : null});
      el.value = v;
    }
    el.id = id; el.name = f.name;
    if (f.required) el.required = true;
    if (f.onchange) el.addEventListener('change', () => f.onchange(el.value, inputs));
    inputs[f.name] = el;
    return h('label.field' + (f.half ? '.half' : '') + (f.type === 'checkbox' ? '.check' : ''), {for:id},
      h('span', f.label + (f.required ? ' *' : '')), el, f.hint ? h('small', f.hint) : null);
  });
  let close, busy = false;
  const btn = h('button.btn.primary', {type:'submit'}, saveText || L('حفظ','Save'));
  const form = h('form.form', {novalidate:true, onsubmit: async e => {
    e.preventDefault();
    if (busy) return;
    for (const el of Object.values(inputs)) {
      if (!el.checkValidity() || (el.required && !String(el.value).trim())) {
        el.scrollIntoView({block:'center'}); el.focus();
        return toast(L('من فضلك أكمل الحقل: ','Please check the field: ') + el.closest('label').querySelector('span').textContent, true);
      }
    }
    const values = {};
    for (const f of fields.filter(Boolean)) {
      const el = inputs[f.name];
      values[f.name] = f.type === 'checkbox' ? el.checked : f.type === 'file' ? [...el.files] : f.type === 'number' ? (el.value === '' ? 0 : Number(el.value)) : el.value.trim();
    }
    busy = true; btn.disabled = true;
    try { if (await onSave(values) !== false) close(); }
    catch (err) { console.error(err); toast(L('تعذر الحفظ: ','Could not save: ') + (err.message || err), true); }
    busy = false; btn.disabled = false;
  }}, h('.grid', rows), extra, h('.form-actions', btn,
    onDelete ? h('button.btn.danger.ghost', {type:'button', 'data-delete':true, onclick: async () => { if (await onDelete() !== false) close(); }}, L('حذف','Delete')) : null));
  close = sheet(title, form);
  return {close, inputs};
}

export const card = (...kids) => h('section.card', ...kids);
export const head = (title, action) => h('.section-head', h('h3', title), action);
export const btn = (text, onclick, cls = 'primary') => h('button.btn.' + cls.split(' ').join('.'), {type:'button', onclick}, text);
export const badge = (text, tone) => h('span.badge.' + tone, text);
export const empty = (text, action) => h('.empty', h('div.empty-ico', '🦷'), h('p', text), action);
export const stat = (title, value, tone, href) => h(href ? 'a.stat.' + tone : '.stat.' + tone, href ? {href} : null, h('b', value), h('span', title));
export const item = ({title, sub, end, href, onclick, tone, lead}) =>
  h(href ? 'a.item' : 'button.item', href ? {href} : {type:'button', onclick}, lead ? h('.lead.' + (tone || 'teal'), lead) : null,
    h('.grow', h('strong', title), sub ? h('small', sub) : null), end ? h('.end', end) : null);
export const list = items => h('.list', items);
export function segmented(options, value, onPick) {
  return h('.seg', options.map(([k, t]) => h('button', {type:'button', class: k === value ? 'on' : '', 'data-k':k, onclick:() => onPick(k)}, t)));
}
export function searchBox(placeholder, onInput, value = '') {
  const i = h('input.search', {type:'search', placeholder, value, 'aria-label':placeholder});
  i.addEventListener('input', () => onInput(i.value));
  return i;
}
