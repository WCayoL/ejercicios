// Gráficos SVG sin librerías. Cada uno trae detalle al tocar y una tabla con los datos.
import { num } from './coach.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const W = 340, H = 170, L = 38, R = 14, T = 28, B = 24;

function ticks(lo, hi) {
  const raw = (hi - lo) / 3 || 1, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw);
  const out = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}
const table = (head, rows) => `<details class="data"><summary>Ver datos</summary><table><thead><tr>${head.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
const frame = (inner, pts, label) => `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" data-pts="${esc(JSON.stringify(pts))}">${inner}<line class="cross" y1="${T}" y2="${H - B}" hidden></line></svg><div class="tip" hidden></div></div>`;
const grid = (ts, y, unit) => ts.map(t => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${num(t)}</text>`).join('') + `<text class="ax" x="${L - 6}" y="11" text-anchor="end">${esc(unit)}</text>`;

// points: [{ t, v, label }]
export function lineChart(points, { unit, label }) {
  const vs = points.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), padv = (hi - lo) * 0.1 || Math.max(1, hi * 0.05);
  const ts = ticks(Math.max(0, lo - padv), hi + padv), y0 = ts[0], y1 = ts[ts.length - 1];
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const x = t => t1 === t0 ? (L + W - R) / 2 : L + 6 + (t - t0) / (t1 - t0) * (W - R - L - 12);
  const y = v => H - B - (v - y0) / (y1 - y0 || 1) * (H - B - T);
  const xy = points.map(p => [Math.round(x(p.t) * 10) / 10, Math.round(y(p.v) * 10) / 10]);
  const last = xy[xy.length - 1];
  const pts = points.map((p, i) => [...xy[i], p.label, `${num(p.v)} ${unit}`]);
  return frame(`${grid(ts, y, unit)}
    <polyline class="line" points="${xy.map(p => p.join()).join(' ')}"/>
    ${(points.length <= 14 ? xy : [last]).map(p => `<circle class="dot" cx="${p[0]}" cy="${p[1]}" r="4"/>`).join('')}
    <text class="ax" x="${xy[0][0] - 4}" y="${H - 6}">${esc(points[0].label)}</text>
    ${points.length > 1 ? `<text class="ax" x="${W - R}" y="${H - 6}" text-anchor="end">${esc(points[points.length - 1].label)}</text>` : ''}`, pts, label)
    + table(['Fecha', unit], points.map(p => [p.label, num(p.v)]).reverse());
}

// bars: [{ v, label, muted }]; goal opcional
export function barChart(bars, { unit, label, goal }) {
  const ts = ticks(0, Math.max(...bars.map(b => b.v), goal || 0, 1)), y1 = ts[ts.length - 1];
  const y = v => H - B - v / y1 * (H - B - T);
  const slot = (W - R - L) / bars.length, w = Math.min(24, slot - 2);
  const pts = [];
  const body = bars.map((b, i) => {
    const cx = L + slot * (i + 0.5), h = H - B - y(b.v), r = Math.min(4, h);
    pts.push([Math.round(cx * 10) / 10, y(b.v), b.label, `${num(b.v)} ${unit}${b.muted ? ' · descarga' : ''}`]);
    return h > 0 ? `<path class="bar${b.muted ? ' muted' : ''}" d="M${cx - w / 2} ${H - B}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>` : '';
  }).join('');
  const every = Math.ceil(bars.length / 6);
  const lab = bars.map((b, i) => (bars.length - 1 - i) % every ? '' : `<text class="ax" x="${L + slot * (i + 0.5)}" y="${H - 6}" text-anchor="middle">${esc(b.label)}</text>`).join('');
  return frame(`${grid(ts, y, unit)}${body}${goal ? `<line class="goal" x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}"/>` : ''}${lab}`, pts, label)
    + table(['Semana', unit], bars.map(b => [b.label, num(b.v)]).reverse());
}

// Barras horizontales; si hay negativos, crecen hacia ambos lados desde cero.
export function hBars(rows, fmt) {
  const neg = Math.max(0, ...rows.map(r => -r.v)), pos = Math.max(0, ...rows.map(r => r.v)), span = neg + pos || 1;
  const zero = neg / span * 100;
  return `<div class="hbars">${rows.map(r => {
    const w = Math.abs(r.v) / span * 100;
    return `<div class="hb"><span class="hb-n">${esc(r.name)}</span><span class="hb-t"><i class="${r.v < 0 ? 'neg' : ''}" style="left:${r.v < 0 ? zero - w : zero}%;width:${w}%"></i>${neg ? `<b style="left:${zero}%"></b>` : ''}</span><span class="hb-v">${esc(fmt(r.v))}</span></div>`;
  }).join('')}</div>`;
}

// Detalle al tocar o pasar el dedo por un gráfico.
export function wireCharts(root) {
  for (const svg of root.querySelectorAll('svg[data-pts]')) {
    const pts = JSON.parse(svg.dataset.pts), tip = svg.nextElementSibling, cross = svg.querySelector('.cross');
    const show = e => {
      const box = svg.getBoundingClientRect(), mx = (e.clientX - box.left) / box.width * W;
      const p = pts.reduce((a, b) => Math.abs(b[0] - mx) < Math.abs(a[0] - mx) ? b : a);
      cross.setAttribute('x1', p[0]); cross.setAttribute('x2', p[0]); cross.removeAttribute('hidden');
      tip.innerHTML = `<strong>${esc(p[3])}</strong><span>${esc(p[2])}</span>`;
      tip.hidden = false;
      const half = tip.offsetWidth / 2, cx = p[0] / W * box.width;
      tip.style.left = Math.min(box.width - half, Math.max(half, cx)) + 'px';
    };
    const hide = () => { tip.hidden = true; cross.setAttribute('hidden', ''); };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); });
  }
}
