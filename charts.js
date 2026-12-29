// Dependency-free SVG charts.
import {h} from './ui.js';
import {num} from './util.js';
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, a, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); e.append(...kids); return e; };
const short = v => Math.abs(v) >= 1e6 ? (v/1e6).toFixed(1) + 'M' : Math.abs(v) >= 1000 ? (v/1000).toFixed(1) + 'k' : num(v);
export const COLORS = ['#0f8b8d','#6c5ce7','#f08a24','#e84a6f','#2e86de','#20a464','#b5651d','#8e44ad','#607d8b','#c0a000','#d63031'];
const legend = series => h('.legend', series.map(x => h('span', h('i', {style:`background:${x.color}`}), x.name)));

/** Grouped bars. series:[{name,color,values[]}] */
export function bars(labels, series) {
  const W = 340, H = 180, P = 22;
  const max = Math.max(1, ...series.flatMap(x => x.values)), bw = W / Math.max(labels.length,1);
  const svg = s('svg', {viewBox:`0 0 ${W} ${H}`, class:'chart', role:'img'});
  labels.forEach((l, i) => {
    const w = Math.min(18, (bw - 8) / series.length);
    series.forEach((se, j) => {
      const v = se.values[i] || 0, hh = v / max * (H - P - 20);
      const x = i*bw + (bw - w*series.length)/2 + j*w;
      svg.append(s('rect', {x, y:H-P-hh, width:Math.max(w-2,2), height:hh, rx:3, fill:se.color}));
      if (v && series.length === 1) svg.append(s('text', {x:x+w/2, y:H-P-hh-4, 'text-anchor':'middle'}, short(v)));
    });
    svg.append(s('text', {x:i*bw+bw/2, y:H-6, 'text-anchor':'middle'}, l));
  });
  if (series.length > 1) svg.append(s('text', {x:4, y:11, direction:'ltr'}, short(max)));
  return h('div', svg, series.length > 1 ? legend(series) : null);
}

/** Line chart supporting negative values (profit trend). */
export function line(labels, values, color = '#20a464') {
  const W = 340, H = 160, P = 24;
  const max = Math.max(0, ...values), min = Math.min(0, ...values), range = max - min || 1;
  const X = i => 16 + i * (W - 32) / Math.max(values.length - 1, 1), Y = v => 16 + (max - v) / range * (H - P - 28);
  const svg = s('svg', {viewBox:`0 0 ${W} ${H}`, class:'chart', role:'img'});
  svg.append(s('line', {x1:0, x2:W, y1:Y(0), y2:Y(0), class:'axis'}));
  svg.append(s('polyline', {points:values.map((v,i) => `${X(i)},${Y(v)}`).join(' '), fill:'none', stroke:color, 'stroke-width':3, 'stroke-linejoin':'round'}));
  values.forEach((v, i) => {
    svg.append(s('circle', {cx:X(i), cy:Y(v), r:3.5, fill:v < 0 ? '#e84a6f' : color}));
    if (v) svg.append(s('text', {x:X(i), y:Y(v)-7, 'text-anchor':'middle'}, short(v)));
    svg.append(s('text', {x:X(i), y:H-4, 'text-anchor':'middle'}, labels[i]));
  });
  return svg;
}

/** Donut with legend. items:[[label,value]] */
export function donut(items) {
  const total = items.reduce((a, [,v]) => a + v, 0);
  if (!total) return h('p.muted', '—');
  const svg = s('svg', {viewBox:'0 0 42 42', class:'donut', role:'img'});
  let off = 25;
  items.forEach(([, v], i) => {
    const pct = v / total * 100;
    svg.append(s('circle', {cx:21, cy:21, r:15.915, fill:'none', stroke:COLORS[i % COLORS.length], 'stroke-width':6, 'stroke-dasharray':`${pct} ${100-pct}`, 'stroke-dashoffset':off}));
    off -= pct;
  });
  svg.append(s('text', {x:21, y:23.5, 'text-anchor':'middle', class:'donut-total'}, short(total)));
  return h('.donut-wrap', svg, h('.legend.col', items.map(([l, v], i) => h('span', h('i', {style:`background:${COLORS[i % COLORS.length]}`}), `${l} — ${num(v)}`))));
}
