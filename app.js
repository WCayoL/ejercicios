import { defaultState, migrate, MUSCLES, MACHINES, CARDIO_FIELDS } from './data.js';
import * as coach from './coach.js';
import { num, DAY } from './coach.js';
import { esc, lineChart, barChart, hBars, wireCharts } from './charts.js';
import { getSync, setSync, syncNow, toBackup } from './sync.js';

const DEMO = new URLSearchParams(location.search).has('demo');
const KEY = 'carga-gym-v1';
const $ = s => document.querySelector(s);
const app = $('#app');

// ---------- Estado ----------
let state = defaultState();
const ui = { tab: 'hoy', open: null, range: 12, ex: null, metric: 'e1rm', detail: null, edit: false, just: null, view: '' };

function load() {
  const saved = localStorage.getItem(KEY);
  if (!saved) return;
  try {
    const raw = JSON.parse(saved);
    state = { ...defaultState(), ...raw, version: raw.version || 1 };
    if (migrate(state)) {
      // Un entrenamiento abierto toma las series nuevas, salvo en lo que ya se anotó.
      if (state.active) state.active.entries = state.active.entries.map(e => e.sets.some(s => s.r || s.w) ? e : makeEntry(e.ex, state.active.routine, e.optional, state.active.deload));
      save();
    }
  }
  catch { localStorage.setItem(KEY + '-danado-' + Date.now(), saved); }
}
function save() {
  if (DEMO) return;
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast('No queda espacio para guardar. Exporta un respaldo desde Ajustes.'); }
}
const saveConfig = () => { state.configAt = Date.now(); save(); };

// ---------- Utilidades ----------
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const unit = () => state.settings.unit;
const fmtDate = (t, o = { day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString('es-CL', o);
const clock = sec => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = String(sec % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
const mins = sec => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const parse = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };
const setsText = sets => { const same = sets.every(s => s.w === sets[0].w); return same ? `${num(sets[0].w)} ${unit()} × ${sets.map(s => s.r).join(', ')}` : sets.map(s => `${num(s.w)}×${s.r}`).join(', '); };
const plate = id => { const i = state.routines.findIndex(r => r.id === id); return `p${(i < 0 ? 4 : i) % 5 + 1}`; };
const exDef = id => state.exercises[id] || { name: id, muscle: 'Otro', sets: 3, min: 8, max: 12, inc: 2.5, rest: 90, note: '' };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

const svg = p => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = {
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'), up: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'), down: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  same: svg('<path d="M5 9h14M5 15h14"/>'), first: svg('<path d="M12 5v14M5 12h14"/>'), chev: svg('<path d="M6 9l6 6 6-6"/>'), back: svg('<path d="M15 5l-7 7 7 7"/>'),
  hoy: svg('<path d="M3 12h2M19 12h2M7 6v12M17 6v12M7 12h10"/>'), analisis: svg('<path d="M4 19V5M4 19h16M8 15l4-5 3 3 5-7"/>'),
  historial: svg('<path d="M5 6h14M5 12h14M5 18h9"/>'), ajustes: svg('<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>'),
};
const ACTION = { up: ['up', 'Sube'], hold: ['same', 'Mantén'], down: ['down', 'Baja'], first: ['first', 'Primera vez'], deload: ['down', 'Descarga'] };
const STATUS = { up: ['up', 'Subiste'], same: ['same', 'Igual'], down: ['down', 'Bajaste'], new: ['first', 'Nuevo'], deload: ['same', 'Descarga'] };
const badge = ([icon, text], cls) => `<span class="badge ${cls}">${I[icon]}${text}</span>`;
const actionBadge = a => badge(ACTION[a], `a-${a}`);
const statusBadge = s => badge(STATUS[s], `s-${s}`);

let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4500); }
function ask(title, text, ok, danger) {
  const d = $('#dialog');
  d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row"><button class="btn ghost" value="no">Cancelar</button><button class="btn ${danger ? 'danger' : ''}" value="yes">${esc(ok)}</button></div></form>`;
  d.returnValue = 'no'; d.showModal();
  return new Promise(res => d.addEventListener('close', () => res(d.returnValue === 'yes'), { once: true }));
}

// ---------- Hoy ----------
function suggested(days) {
  const done = new Set(days.flatMap(d => d.sessions.map(s => s.routine)));
  return state.routines.find(r => !done.has(r.id)) || null;
}

function barbell(days) {
  const goal = state.settings.goal, n = Math.max(goal + 1, days.length);
  const slots = Array.from({ length: n }, (_, i) => {
    const d = days[i], s = d?.sessions[0], extra = i >= goal;
    return `<li class="plate ${extra ? 'extra' : ''} ${s ? 'on ' + plate(s.routine) : ''} ${s && s.id === ui.just ? 'just' : ''}">
      <span class="disc">${s ? I.check : i + 1}</span><b>Día ${i + 1}</b><small>${s ? esc(s.name) : extra ? 'Extra' : 'Pendiente'}</small></li>`;
  });
  return `<ol class="barbell" aria-label="Días de esta semana">${slots.join('')}</ol>`;
}

function viewHoy() {
  const now = Date.now(), wk = coach.weekStart(now), days = coach.weekDays(state, wk), goal = state.settings.goal;
  const deload = coach.isDeloadWeek(state, now), fat = coach.fatigue(state, now), next = suggested(days), n = days.length, st = coach.streak(state, now);
  const pct = Math.min(100, Math.round(n / goal * 100)), a = state.active;
  const title = a ? 'Entrenamiento en curso' : n >= goal ? (n > goal ? 'Semana cumplida, con extra' : 'Semana cumplida') : days.some(d => d.date === coach.dateKey(now)) ? (next ? `Listo por hoy. Después viene ${next.name.toLowerCase()}` : 'Listo por hoy') : next ? `Hoy toca ${next.name.toLowerCase()}` : 'Elige tu rutina';
  const sub = n > goal ? `${n} días: tu 100% y ${plural(n - goal, 'día extra', 'días extra')}.` : n === goal ? 'Llegaste a tu meta. Un día más es puro extra.' : `${n} de ${goal} días. Te ${goal - n === 1 ? 'falta 1' : 'faltan ' + (goal - n)} para tu 100%.`;

  return `<header class="top"><p>${esc(fmtDate(now, { weekday: 'long', day: 'numeric', month: 'long' }))}</p><h1>${esc(title)}</h1></header>
  ${a ? `<button class="btn wide" data-a="resume">Volver a ${esc(a.name)} · <span data-tick="total"></span></button><button class="link danger tight" data-a="discard">Descartar este entrenamiento</button>` : ''}
  <section class="week" aria-label="Progreso semanal">
    ${barbell(days)}
    <div class="weekline"><strong>${pct}%</strong><span>${sub}${st > 1 ? ` Racha: ${st} semanas.` : ''}</span></div>
  </section>
  ${coachCard(fat, deload, wk, now)}
  ${backupNotice()}
  <h2 class="sec">Rutinas</h2>
  <div class="routines">${state.routines.map(r => routineRow(r, days, next, deload, now)).join('')}</div>
  ${DEMO ? '' : !state.sessions.length ? '<p class="foot">¿Quieres ver cómo se ve con historial? <a href="?demo">Abrir con datos de ejemplo</a></p>' : ''}`;
}

function coachCard(f, deload, wk, now) {
  if (deload) return `<section class="card coach mid"><h2>Semana de descarga</h2><p>Mismas rutinas, la mitad de las series y menos peso. Si prefieres descansar por completo, también sirve: tu racha no se corta.</p><button class="btn ghost" data-a="deload" data-week="${wk}" data-on="">Cancelar descarga</button></section>`;
  const nx = coach.addWeeks(wk, 1);
  if (state.deloads[nx]?.on) return `<section class="card coach mid"><h2>Descarga programada</h2><p>Empieza el lunes ${esc(fmtDate(coach.keyDate(nx)))}. Esta semana entrena normal.</p><button class="btn ghost" data-a="deload" data-week="${nx}" data-on="">Cancelar</button></section>`;
  if (!state.sessions.length) return `<section class="card coach"><h2>Cómo funciona</h2><p>Registra esta semana con tus pesos habituales. Desde la segunda vez que hagas cada rutina te digo en cada ejercicio si subir, mantener o bajar.</p></section>`;
  const why = f.reasons.length ? ' ' + f.reasons.join('; ').replace(/^./, c => c.toUpperCase()) + '.' : '';
  if (f.recommend && now > state.snooze) return `<section class="card coach high"><h2>Te recomiendo una semana de descarga</h2><p>${esc(why.trim())} Entrena liviano una semana para recuperarte y después seguir subiendo.</p><div class="row"><button class="btn" data-a="deload" data-week="${wk}" data-on="1">Esta semana</button><button class="btn" data-a="deload" data-week="${nx}" data-on="1">La próxima</button><button class="btn ghost" data-a="snooze">Ahora no</button></div></section>`;
  const t = { low: ['Fatiga baja', 'Vas bien. Sigue sumando.'], mid: ['Fatiga media', 'Aún puedes entrenar normal; cuida el sueño y la comida.'], high: ['Fatiga alta', 'Pospusiste la descarga. Considera tomarla pronto.'] }[f.level];
  return `<section class="card coach ${f.level}"><h2>${t[0]}</h2><p>${t[1]}${esc(why)}</p></section>`;
}

function backupNotice() {
  if (DEMO || getSync().token) return '';
  const since = state.sessions.filter(s => s.startedAt > (state.backupAt || 0)).length;
  return since < 8 ? '' : `<section class="card"><p>Tienes ${since} entrenamientos guardados solo en este dispositivo.</p><button class="btn ghost" data-a="export">Descargar respaldo</button></section>`;
}

function routineRow(r, days, next, deload, now) {
  const done = days.flatMap(d => d.sessions).find(s => s.routine === r.id), open = ui.open === r.id;
  const past = state.sessions.filter(s => s.routine === r.id), last = past[past.length - 1];
  const info = done ? `<span class="ok">${I.check}Finalizado con éxito · ${mins(done.totalSec)}</span>`
    : last ? `Última vez: ${esc(fmtDate(last.startedAt))} · ${mins(last.totalSec)}` : `${plural(r.items.length, 'ejercicio', 'ejercicios')}`;
  return `<article class="routine ${plate(r.id)} ${done ? 'done' : ''}">
    <button class="rhead" data-a="toggle" data-id="${esc(r.id)}" aria-expanded="${open}"><span class="chip"></span><span class="rname"><strong>${esc(r.name)}</strong><small>${info}</small></span>${!done && next?.id === r.id ? '<em>Sigue</em>' : ''}${I.chev}</button>
    ${open ? `<div class="rbody"><ul>${r.items.map(it => { const d = exDef(it.ex), x = coach.recommend(state, it.ex, r.id, now, deload); return `<li><div><strong>${esc(d.name)}</strong>${it.optional ? ' <small>opcional</small>' : ''}<small class="blk">${x.weight === null ? `${x.reps.length} series de ${d.min} a ${d.max}` : `${num(x.weight)} ${unit()} × ${x.reps.join(', ')}`}</small></div>${x.action === 'first' ? '' : actionBadge(x.action)}</li>`; }).join('')}</ul>
    <button class="btn wide" data-a="start" data-id="${esc(r.id)}">${done ? 'Hacer de nuevo' : 'Iniciar día'}</button>${done ? `<button class="btn ghost wide" data-a="detail" data-id="${esc(done.id)}">Ver análisis de hoy</button>`.replace('de hoy', coach.dateKey(done.startedAt) === coach.dateKey(now) ? 'de hoy' : 'del ' + fmtDate(done.startedAt)) : ''}</div>` : ''}
  </article>`;
}

// ---------- Entrenamiento ----------
function makeEntry(exId, routine, optional, deload) {
  const x = coach.recommend(state, exId, routine, Date.now(), deload);
  return {
    ex: exId, optional: !!optional, tip: null,
    rec: { action: x.action, text: x.text, prev: x.ref ? setsText(x.ref.sets) : '', prevAt: x.ref?.at || null },
    sets: x.reps.map(r => ({ w: x.weight, r: null, goal: r, done: false, at: null })),
  };
}

// Formulario de cardio, compartido por el entrenamiento y la corrección del historial.
function cardioForm(c, handler, prev) {
  const fields = ['min', ...MACHINES[c.machine].fields, 'kcal', 'bpm'];
  return `<div class="form">${fields.map(k => `<label class="fld">${CARDIO_FIELDS[k][0]}<input inputmode="decimal" autocomplete="off" value="${c[k] ? num(c[k]) : ''}" placeholder="${prev?.[k] ? num(prev[k]) : ''}" data-c="${handler}" data-k="${k}"></label>`).join('')}</div>`;
}
const machinePick = (sel, action) => `<div class="pick" role="group" aria-label="Máquina">${Object.entries(MACHINES).map(([k, m]) => `<button data-a="${action}" data-v="${k}" aria-pressed="${sel === k}">${m.name}</button>`).join('')}</div>`;

function viewCardio() {
  const a = state.active, c = a.cardio, last = coach.lastCardio(state, c.machine);
  return `<header class="tbar ${plate(a.routine)}"><button class="icon" data-a="cardio-close" aria-label="Volver a las pesas">${I.back}</button><div><strong>Cardio final</strong><small>${esc(a.name)}</small></div><span class="time" data-tick="total"></span></header>
  <section class="card"><h2>Máquina</h2>${machinePick(c.machine, 'cardio-machine')}
    ${last ? `<p class="prev">${esc(fmtDate(last.startedAt))}: ${esc(coach.cardioText(last.cardio))}</p>` : ''}</section>
  <section class="card">${c.startedAt ? `<h2>En marcha</h2><div class="huge mid" data-tick="cardio"></div><button class="btn wide" data-a="cardio-stop">Terminé el cardio</button>`
    : `<h2>${c.min ? `${num(c.min)} min registrados` : 'Tiempo'}</h2><p>${c.min ? 'Puedes corregirlos abajo.' : 'Usa el reloj o escribe los minutos abajo.'}</p><button class="btn ${c.min ? 'ghost' : ''} wide" data-a="cardio-start">${c.min ? 'Reiniciar el reloj' : 'Iniciar reloj'}</button>`}</section>
  <section class="card"><h2>Datos de la máquina</h2><p class="note gap">Cópialos de la pantalla antes de bajarte. Solo los minutos son necesarios.</p>${cardioForm(c, 'cardio', last?.cardio)}</section>
  <button class="link danger" data-a="cardio-drop">Quitar el cardio de hoy</button>
  <div class="dock"><button class="btn wide big" data-a="finish">Finalizar día</button></div>`;
}

function viewTrain() {
  const a = state.active;
  if (a.warmEnd && a.cardioOpen) return viewCardio();
  if (!a.warmEnd) return `<div class="warm ${plate(a.routine)}"><p>${esc(a.name)}</p><h1>Calentamiento</h1><div class="huge" data-tick="warm"></div>
    <p class="hint">5 minutos de movilidad o cardio suave, y una o dos series livianas del primer ejercicio.</p>
    <button class="btn wide big" data-a="warm-end">Terminé de calentar</button><button class="btn ghost wide" data-a="warm-skip">Hoy no caliento</button>
    <button class="link" data-a="leave">Volver al inicio</button></div>`;
  const total = a.entries.filter(e => !e.optional).length, done = a.entries.filter(e => e.sets.length && e.sets.every(s => s.done)).length;
  return `<header class="tbar ${plate(a.routine)}"><button class="icon" data-a="leave" aria-label="Volver al inicio">${I.back}</button><div><strong>${esc(a.name)}${a.deload ? ' · descarga' : ''}</strong><small>${done} de ${total} ejercicios · calentaste ${mins((a.warmEnd - a.startedAt) / 1000)}</small></div><span class="time" data-tick="total"></span></header>
  ${a.entries.map(exCard).join('')}
  <section class="card"><label class="fld">Agregar otro ejercicio<select data-c="add-ex"><option value="">Elegir…</option>${exOptions(id => !a.entries.some(e => e.ex === id))}</select></label></section>
  <button class="link danger" data-a="discard">Descartar este entrenamiento</button>
  <div class="dock"><div class="rest" id="rest" hidden><span>Descanso</span><b data-tick="rest"></b><button class="btn ghost sm" data-a="rest-add">+30 s</button><button class="btn ghost sm" data-a="rest-stop">Saltar</button></div><div class="duo"><button class="btn ghost big" data-a="cardio-open">${a.cardio?.min || a.cardio?.startedAt ? I.check : ''}Cardio</button><button class="btn big" data-a="finish">Finalizar día</button></div></div>`;
}

const exOptions = (filter, sel) => MUSCLES.map(m => { const l = Object.entries(state.exercises).filter(([id, d]) => d.muscle === m && filter(id)); return l.length ? `<optgroup label="${esc(m)}">${l.map(([id, d]) => `<option value="${esc(id)}" ${id === sel ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</optgroup>` : ''; }).join('');

function exCard(e, i) {
  const d = exDef(e.ex), all = e.sets.length && e.sets.every(s => s.done);
  const field = (k, s, j, label, ph) => `<div class="step"><button data-a="step" data-e="${i}" data-s="${j}" data-k="${k}" data-d="-1" aria-label="Bajar ${label}">−</button><input inputmode="${k === 'w' ? 'decimal' : 'numeric'}" autocomplete="off" aria-label="${label}, serie ${j + 1}" value="${s[k] === null ? '' : num(s[k])}" placeholder="${ph}" data-c="set" data-e="${i}" data-s="${j}" data-k="${k}"><button data-a="step" data-e="${i}" data-s="${j}" data-k="${k}" data-d="1" aria-label="Subir ${label}">+</button></div>`;
  return `<section class="card ex ${all ? 'alldone' : ''}">
    <div class="exh"><h2>${esc(d.name)}</h2>${actionBadge(e.rec.action)}</div>
    ${d.note || e.optional ? `<p class="note">${[e.optional ? 'Opcional' : '', esc(d.note)].filter(Boolean).join('. ')}</p>` : ''}
    <p class="say">${esc(e.rec.text)}</p>
    ${e.rec.prev ? `<p class="prev">${esc(fmtDate(e.rec.prevAt))}: ${esc(e.rec.prev)}</p>` : ''}
    <div class="sets"><div class="sethead"><span></span><span>Peso (${unit()})</span><span>Reps</span><span></span></div>
    ${e.sets.map((s, j) => `<div class="set ${s.done ? 'ok' : ''}"><span>${j + 1}</span>${field('w', s, j, 'peso', '0')}${field('r', s, j, 'repeticiones', s.goal)}<button class="tick" data-a="tick" data-e="${i}" data-s="${j}" aria-pressed="${s.done}" aria-label="Serie ${j + 1} hecha">${I.check}</button></div>`).join('')}</div>
    ${e.tip ? `<div class="livetip"><p>${esc(e.tip.text)}</p><button class="btn sm" data-a="use-tip" data-e="${i}">Usar ${num(e.tip.weight)} ${unit()}</button></div>` : ''}
    <div class="row tools"><button class="btn ghost sm" data-a="set-add" data-e="${i}">+ Serie</button>${e.sets.length > 1 ? `<button class="btn ghost sm" data-a="set-del" data-e="${i}">− Serie</button>` : ''}</div>
  </section>`;
}

async function finish() {
  const a = state.active;
  const entries = a.entries.map(e => ({ ex: e.ex, sets: e.sets.filter(s => s.r > 0).map(s => ({ w: s.w || 0, r: s.r })) })).filter(e => e.sets.length);
  if (!entries.length) return toast('Aún no registras ninguna serie. Marca al menos una para finalizar.');
  const c = a.cardio, now = Date.now();
  const cmin = c?.startedAt ? Math.max(1, Math.round((now - c.startedAt) / 6e4)) : c?.min;
  if (c?.startedAt && cmin > 120) return toast('El reloj del cardio lleva más de 2 horas. Detenlo y escribe los minutos reales.');
  const cardio = coach.cleanCardio(c && { ...c, min: cmin });
  if (c && !cardio && Object.keys(CARDIO_FIELDS).some(k => c[k])) return toast('Faltan los minutos del cardio.');
  const pending = a.entries.filter(e => !e.optional && !e.sets.some(s => s.r > 0)).length;
  const noWeight = entries.filter(e => e.sets.some(s => !s.w)).length;
  const msg = [pending ? `${plural(pending, 'ejercicio queda', 'ejercicios quedan')} sin registrar.` : '', noWeight ? `${plural(noWeight, 'ejercicio tiene', 'ejercicios tienen')} series sin peso.` : '', cardio ? '' : 'No registraste cardio.', 'Se guardará en tu historial.'].filter(Boolean).join(' ');
  if (!await ask('¿Finalizar el día?', msg, 'Finalizar')) return;
  // Si se te olvidó cerrar, la duración llega hasta la última serie marcada.
  const lastSet = Math.max(0, c?.startedAt ? now : c?.at || 0, ...a.entries.flatMap(e => e.sets.map(s => s.at || 0)));
  const forgot = lastSet && now - lastSet > 45 * 6e4, end = forgot ? lastSet : now;
  const s = { id: a.id, routine: a.routine, name: a.name, startedAt: a.startedAt, endedAt: end, warmSec: Math.round((a.warmEnd - a.startedAt) / 1000), totalSec: Math.round((end - a.startedAt) / 1000), deload: a.deload, cardio, at: now, entries };
  state.sessions.push(s); state.active = null; save();
  ui.just = s.id; ui.detail = s.id; ui.edit = false; ui.open = null; releaseWake();
  if (forgot) toast('Parece que olvidaste cerrar: conté el tiempo hasta lo último que registraste.');
  render(); cloud();
}

// ---------- Análisis de una sesión ----------
function viewDetail() {
  const s = state.sessions.find(x => x.id === ui.detail);
  if (!s) { ui.detail = null; return viewMain(); }
  const r = coach.summarize(state, s), p = r.prevSession, c = s.cardio, cc = c && coach.compareCardio(state, s), lift = Math.max(0, s.totalSec - s.warmSec - (c ? c.min * 60 : 0)), fresh = s.id === ui.just;
  const diff = (a, b, f) => { const d = a - b; return Math.abs(d) < 1 ? 'igual que la vez anterior' : `${f(Math.abs(d))} ${d > 0 ? 'más' : 'menos'} que la vez anterior`; };
  if (ui.edit) return `<header class="top"><button class="icon" data-a="edit-off" aria-label="Volver">${I.back}</button><h1>Corregir ${esc(s.name)}</h1></header>
    ${s.entries.map((e, i) => `<section class="card"><h2>${esc(exDef(e.ex).name)}</h2>${e.sets.map((x, j) => `<div class="fix"><span>Serie ${j + 1}</span><label><input inputmode="decimal" value="${num(x.w)}" data-c="fix" data-e="${i}" data-s="${j}" data-k="w" aria-label="Peso serie ${j + 1}"> ${unit()}</label><label><input inputmode="numeric" value="${x.r}" data-c="fix" data-e="${i}" data-s="${j}" data-k="r" aria-label="Repeticiones serie ${j + 1}"> reps</label></div>`).join('')}</section>`).join('')}
    <section class="card"><h2>Cardio</h2>${machinePick(c?.machine || ui.fixMachine, 'fix-machine')}${c || ui.fixMachine ? `<div class="gap">${cardioForm(c || { machine: ui.fixMachine }, 'fix-cardio')}</div>` : ''}${c ? '<button class="link danger" data-a="fix-drop">Quitar cardio</button>' : ''}</section>
    <button class="btn wide" data-a="edit-off">Listo</button>`;
  return `<header class="top ${plate(s.routine)}"><button class="icon" data-a="close-detail" aria-label="Volver">${I.back}</button><p>${esc(s.name)} · ${esc(fmtDate(s.startedAt, { weekday: 'long', day: 'numeric', month: 'long' }))}</p><h1>${r.title}</h1><p class="lead">${r.text}</p></header>
  <dl class="facts"><div><dt>Tiempo total</dt><dd>${mins(s.totalSec)}</dd><small>${p ? diff(s.totalSec / 60, p.totalSec / 60, m => Math.round(m) + ' min') : 'de principio a fin'}</small></div>
    <div><dt>Calentamiento</dt><dd>${mins(s.warmSec)}</dd><small>${s.warmSec < 240 ? 'corto: apunta a 5 min o más' : s.warmSec > 1200 ? 'largo: con 10 min suele bastar' : 'buena duración'}</small></div>
    <div><dt>Pesas</dt><dd>${mins(lift)}</dd><small>${plural(s.entries.reduce((n, e) => n + e.sets.length, 0), 'serie', 'series')}</small></div>
    <div><dt>Cardio</dt><dd>${c ? mins(c.min * 60) : '0 min'}</dd><small>${c ? MACHINES[c.machine].name : 'sin registrar'}</small></div>
    <div><dt>Volumen</dt><dd>${Math.round(r.volume).toLocaleString('es-CL')} ${unit()}</dd><small>${p ? diff(r.volume, coach.sessionVolume(p), v => Math.round(v).toLocaleString('es-CL') + ' ' + unit()) : 'peso × repeticiones'}</small></div></dl>
  ${c ? `<section class="card"><h2>Cardio: ${MACHINES[c.machine].name.toLowerCase()}</h2><p class="nums">${esc(coach.cardioText(c))}</p>${cc.prev ? `<p class="prev">${esc(fmtDate(cc.prev.startedAt))}: ${esc(coach.cardioText(cc.prev.cardio))}</p>` : ''}<p class="say">${esc(cc.text)}</p></section>` : ''}
  <h2 class="sec">Ejercicio por ejercicio</h2>
  ${r.rows.map(x => `<section class="card res"><div class="exh"><h2>${esc(exDef(x.ex).name)}</h2>${x.pr ? badge(['up', 'Récord'], 's-pr') : statusBadge(x.status)}</div>
    <p class="nums">${esc(setsText(x.sets))}</p>${x.prev ? `<p class="prev">${esc(fmtDate(x.prev.at))}: ${esc(setsText(x.prev.sets))}</p>` : ''}${fresh || s === state.sessions[state.sessions.length - 1] ? `<p class="say"><b>La próxima:</b> ${esc(x.next.text)}</p>` : ''}</section>`).join('')}
  <div class="row"><button class="btn ghost" data-a="edit-on">Corregir datos</button><button class="btn ghost danger" data-a="del-session" data-id="${esc(s.id)}">Borrar</button></div>
  ${fresh ? '<button class="btn wide big" data-a="close-detail">Volver al inicio</button>' : ''}`;
}

// ---------- Análisis general ----------
function viewAnalisis() {
  const now = Date.now();
  const head = '<header class="top"><h1>Análisis</h1></header>';
  if (!state.sessions.length) return `${head}<section class="card"><h2>Todavía no hay datos</h2><p>Finaliza tu primer entrenamiento y aquí vas a ver tu fuerza, tus músculos más avanzados y tu constancia.</p></section>${weightCard()}`;
  const since = ui.range ? coach.keyDate(coach.addWeeks(coach.weekStart(now), -(ui.range - 1))).getTime() : 0;
  const list = state.sessions.filter(s => s.startedAt >= since);
  const firstWk = coach.weekStart(Math.max(since, Math.min(...state.sessions.map(s => s.startedAt))));
  const weeks = []; for (let w = firstWk; w <= coach.weekStart(now); w = coach.addWeeks(w, 1)) weeks.push(w);
  const days = weeks.map(w => ({ w, n: coach.weekDays(state, w).length })), goal = state.settings.goal;
  const closed = days.filter(d => d.w !== coach.weekStart(now) || d.n >= goal).filter(d => !state.deloads[d.w]?.on), met = closed.filter(d => d.n >= goal).length;
  const mean = f => list.length ? list.reduce((a, s) => a + f(s), 0) / list.length : 0;
  const prog = coach.muscleProgress(state, since), vol = coach.weeklySets(state, since);
  const wl = w => fmtDate(coach.keyDate(w), { day: 'numeric', month: 'numeric' });

  return `${head}<div class="seg" role="group" aria-label="Período">${[[4, '4 semanas'], [12, '12 semanas'], [0, 'Todo']].map(([v, t]) => `<button data-a="range" data-v="${v}" aria-pressed="${ui.range === v}">${t}</button>`).join('')}</div>
  <dl class="facts four"><div><dt>Entrenamientos</dt><dd>${list.length}</dd></div><div><dt>Semanas al 100%</dt><dd>${met} de ${closed.length}</dd></div><div><dt>Duración media</dt><dd>${mins(mean(s => s.totalSec))}</dd></div><div><dt>Calentamiento medio</dt><dd>${mins(mean(s => s.warmSec))}</dd></div></dl>
  <section class="card"><h2>Cuánto avanza cada músculo</h2>${prog.length ? `
    ${prog.length > 1 ? `<p class="lead">Lo que más crece: <b>${esc(prog[0].muscle.toLowerCase())}</b>. Lo más rezagado: <b>${esc(prog[prog.length - 1].muscle.toLowerCase())}</b>.</p>` : ''}
    ${hBars(prog.map(p => ({ name: p.muscle, v: p.change })), v => `${v > 0 ? '+' : ''}${num(Math.round(v * 10) / 10)}%`)}
    <p class="note">Cambio en tu fuerza estimada durante el período. Cada ejercicio se compara solo consigo mismo, porque los kilos de una polea y una prensa no son comparables.</p>` : '<p>Repite una rutina al menos una vez para ver tu avance por músculo.</p>'}</section>
  ${exerciseCard(since)}
  <section class="card"><h2>Series por semana</h2>${hBars(vol.map(v => ({ name: v.muscle, v: v.sets })), v => num(Math.round(v * 10) / 10))}${volNote(vol)}</section>
  <section class="card"><h2>Días entrenados por semana</h2>${barChart(days.map(d => ({ v: d.n, label: wl(d.w), muted: state.deloads[d.w]?.on })), { unit: 'días', label: 'Días entrenados por semana', goal })}<p class="note">La línea marca tu meta de ${goal} días.</p></section>
  <section class="card"><h2>Duración media por semana</h2>${barChart(weeks.map(w => { const l = state.sessions.filter(s => coach.weekStart(s.startedAt) === w); return { v: l.length ? Math.round(l.reduce((a, s) => a + s.totalSec, 0) / l.length / 60) : 0, label: wl(w) }; }), { unit: 'min', label: 'Duración media por semana' })}</section>
  ${cardioCard(weeks, wl)}
  ${weightCard()}`;
}
function cardioCard(weeks, wl) {
  const bars = weeks.map(w => ({ v: Math.round(state.sessions.filter(s => s.cardio && coach.weekStart(s.startedAt) === w).reduce((n, s) => n + s.cardio.min, 0)), label: wl(w) }));
  return bars.some(b => b.v) ? `<section class="card"><h2>Cardio por semana</h2>${barChart(bars, { unit: 'min', label: 'Minutos de cardio por semana' })}</section>` : '';
}
function volNote(vol) {
  const low = vol.filter(v => v.sets < 8 && ['Pecho', 'Espalda', 'Hombro', 'Tríceps', 'Bíceps', 'Cuádriceps', 'Femoral'].includes(v.muscle)).map(v => v.muscle.toLowerCase());
  return `<p class="note">Como referencia, entre 10 y 20 series semanales por músculo suele funcionar bien para crecer.${low.length ? ` Con poco volumen: ${esc(low.join(', '))}.` : ''} Solo se cuenta el músculo principal de cada ejercicio.</p>`;
}
function exerciseCard(since) {
  const used = new Set(state.sessions.flatMap(s => s.entries.map(e => e.ex)));
  const id = ui.ex && used.has(ui.ex) ? ui.ex : state.sessions[state.sessions.length - 1].entries[0]?.ex;
  if (!id) return '';
  const f = { e1rm: x => coach.bestE1rm(x.sets), w: x => Math.max(...x.sets.map(s => s.w)), vol: x => coach.volume(x.sets) }[ui.metric];
  const pts = coach.exposures(state, id).filter(x => x.at >= since).map(x => ({ t: x.at, v: Math.round(f(x) * 10) / 10, label: fmtDate(x.at) }));
  return `<section class="card"><h2>Evolución por ejercicio</h2><label class="fld"><span class="sr">Ejercicio</span><select data-c="pick-ex">${exOptions(x => used.has(x), id)}</select></label>
    <div class="seg" role="group" aria-label="Medida">${[['e1rm', 'Fuerza'], ['w', 'Peso'], ['vol', 'Volumen']].map(([v, t]) => `<button data-a="metric" data-v="${v}" aria-pressed="${ui.metric === v}">${t}</button>`).join('')}</div>
    ${pts.length ? lineChart(pts, { unit: unit(), label: exDef(id).name }) : '<p>Sin registros en este período.</p>'}
    <p class="note">${{ e1rm: 'Fuerza estimada: lo que podrías levantar una sola vez, calculado con tu mejor serie.', w: 'El peso más alto que usaste ese día.', vol: 'Peso × repeticiones, sumando todas las series.' }[ui.metric]}</p></section>`;
}
function weightCard() {
  const pts = Object.entries(state.bodyweight).filter(([, v]) => v.kg).sort().map(([k, v]) => ({ t: coach.keyDate(k).getTime(), v: v.kg, label: fmtDate(coach.keyDate(k)) }));
  const a = pts[0], b = pts[pts.length - 1], d = pts.length > 1 ? Math.round((b.v - a.v) * 10) / 10 : 0;
  return `<section class="card"><h2>Peso corporal</h2>${pts.length > 1 ? `<p class="lead">${d === 0 ? 'Te mantienes' : d > 0 ? `Subiste ${num(d)} ${unit()}` : `Bajaste ${num(-d)} ${unit()}`} desde el ${esc(a.label)}.</p>${lineChart(pts, { unit: unit(), label: 'Peso corporal' })}` : pts.length ? `<p class="lead">${num(b.v)} ${unit()} el ${esc(b.label)}.</p>` : ''}
    <div class="row inline"><label class="fld">Peso de hoy (${unit()})<input id="bw" inputmode="decimal" autocomplete="off" placeholder="${b ? num(b.v) : '75'}"></label><button class="btn" data-a="bw">Guardar</button></div></section>`;
}

// ---------- Historial ----------
function viewHistorial() {
  const l = [...state.sessions].sort((a, b) => b.startedAt - a.startedAt);
  let month = '';
  return `<header class="top"><h1>Historial</h1></header>${l.length ? l.map(s => {
    const m = fmtDate(s.startedAt, { month: 'long', year: 'numeric' }), h = m === month ? '' : `<h2 class="sec">${esc(m)}</h2>`; month = m;
    return `${h}<button class="hist ${plate(s.routine)}" data-a="detail" data-id="${esc(s.id)}"><span class="chip"></span><span class="rname"><strong>${esc(s.name)}</strong><small>${esc(fmtDate(s.startedAt, { weekday: 'long', day: 'numeric' }))}${s.deload ? ' · descarga' : ''}</small></span><span class="hr">${mins(s.totalSec)}</span></button>`;
  }).join('') : '<section class="card"><p>Aquí van a quedar todos tus entrenamientos.</p></section>'}`;
}

// ---------- Ajustes ----------
function viewAjustes() {
  const sy = getSync(), s = state.settings;
  const nf = (id, k, label, v) => `<label class="fld">${label}<input inputmode="decimal" value="${num(v)}" data-c="ex" data-id="${esc(id)}" data-k="${k}"></label>`;
  const acc = (key, title, sub, body) => `<details class="acc" data-key="${esc(key)}" ${ui.acc === key ? 'open' : ''}><summary><span><strong>${title}</strong><small>${sub}</small></span>${I.chev}</summary>${body}</details>`;
  return `<header class="top"><h1>Ajustes</h1></header>
  <section class="card"><h2>Meta</h2><div class="row inline"><label class="fld">Días por semana (tu 100%)<select data-c="goal">${[1, 2, 3, 4, 5, 6, 7].map(n => `<option ${n === s.goal ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="fld">Unidad<select data-c="unit"><option ${unit() === 'kg' ? 'selected' : ''}>kg</option><option ${unit() === 'lb' ? 'selected' : ''}>lb</option></select></label></div><p class="note">Cambiar la unidad solo cambia el texto; no convierte los pesos ya registrados.</p></section>
  <h2 class="sec">Ejercicios</h2><p class="note pad">El rango de repeticiones es la base del coach: cuando llegas al máximo, te sube el peso.</p>
  <div class="accs">${Object.entries(state.exercises).map(([id, d]) => acc('e:' + id, esc(d.name), `${d.sets} × ${d.min}–${d.max} · salto ${num(d.inc)} ${unit()}`, `<div class="form">
    <label class="fld full">Nombre<input value="${esc(d.name)}" maxlength="80" data-c="ex" data-id="${esc(id)}" data-k="name"></label>
    ${nf(id, 'sets', 'Series', d.sets)}${nf(id, 'min', 'Reps mínimas', d.min)}${nf(id, 'max', 'Reps máximas', d.max)}${nf(id, 'inc', `Salto de peso (${unit()})`, d.inc)}${nf(id, 'rest', 'Descanso (s)', d.rest)}
    <label class="fld">Músculo<select data-c="ex" data-id="${esc(id)}" data-k="muscle">${MUSCLES.map(m => `<option ${m === d.muscle ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
    <label class="fld full">Nota<input value="${esc(d.note)}" maxlength="120" data-c="ex" data-id="${esc(id)}" data-k="note"></label></div>`)).join('')}</div>
  <button class="btn ghost wide" data-a="new-ex">Crear ejercicio</button>
  <h2 class="sec">Rutinas</h2>
  <div class="accs">${state.routines.map((r, ri) => acc('r:' + r.id, esc(r.name), plural(r.items.length, 'ejercicio', 'ejercicios'), `<div class="form"><label class="fld full">Nombre<input value="${esc(r.name)}" maxlength="40" data-c="rname" data-r="${ri}"></label></div>
    <ul class="items">${r.items.map((it, i) => `<li><span>${esc(exDef(it.ex).name)}<label class="opt"><input type="checkbox" data-c="opt" data-r="${ri}" data-n="${i}" ${it.optional ? 'checked' : ''}> opcional</label></span><button class="icon" data-a="item" data-r="${ri}" data-n="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Subir">${I.up}</button><button class="icon" data-a="item" data-r="${ri}" data-n="${i}" data-d="1" ${i < r.items.length - 1 ? '' : 'disabled'} aria-label="Bajar">${I.down}</button><button class="icon" data-a="item" data-r="${ri}" data-n="${i}" data-d="0" aria-label="Quitar">×</button></li>`).join('')}</ul>
    <label class="fld">Agregar ejercicio<select data-c="item-add" data-r="${ri}"><option value="">Elegir…</option>${exOptions(id => !r.items.some(x => x.ex === id))}</select></label>
    <button class="link danger" data-a="del-routine" data-r="${ri}">Eliminar rutina</button>`)).join('')}</div>
  <button class="btn ghost wide" data-a="new-routine">Crear rutina</button>
  <h2 class="sec">Tus datos</h2>
  <section class="card"><h2>Respaldo</h2><p>Todo se guarda en este navegador. Descarga el archivo JSON para tener una copia o pasarla a otro dispositivo.</p><div class="row"><button class="btn" data-a="export">Descargar JSON</button><label class="btn ghost file">Importar<input type="file" accept="application/json,.json" data-c="import"></label></div></section>
  <section class="card"><h2>Copia automática en GitHub</h2>${DEMO ? '<p>No disponible con datos de ejemplo.</p>' : sy.token ? `<p>Activa.${sy.last ? ` Última copia: ${esc(new Date(sy.last).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' }))}.` : ''}</p><div class="row"><button class="btn" data-a="sync">Sincronizar ahora</button><button class="btn ghost" data-a="sync-off">Desconectar</button></div>`
    : `<p>Opcional. Guarda tu historial en un Gist secreto de tu cuenta y úsalo en varios dispositivos. Necesitas un token de GitHub que solo tenga permiso para Gists; los pasos están en el README.</p><label class="fld">Token<input id="token" type="password" autocomplete="off" spellcheck="false"></label><button class="btn" data-a="sync-on">Conectar</button><p class="note">El token queda solo en este navegador. Un Gist secreto no aparece en búsquedas, pero quien tenga su enlace puede verlo.</p>`}</section>
  <p class="foot">Las recomendaciones son una guía general de entrenamiento, no consejo médico. Si algo te duele, para.</p>`;
}

// ---------- Render ----------
const TABS = [['hoy', 'Hoy'], ['analisis', 'Análisis'], ['historial', 'Historial'], ['ajustes', 'Ajustes']];
const viewMain = () => ({ hoy: viewHoy, analisis: viewAnalisis, historial: viewHistorial, ajustes: viewAjustes })[ui.tab]();
function render() {
  const train = state.active && ui.train, view = ui.detail ? 'd:' + ui.detail + ui.edit : train ? 'train' + !!state.active.warmEnd + !!state.active.cardioOpen : ui.tab;
  const y = view === ui.view ? scrollY : 0;
  const body = ui.detail ? viewDetail() : train ? viewTrain() : viewMain();
  app.className = train && !ui.detail ? 'training' : '';
  app.innerHTML = (DEMO ? '<p class="demo">Datos de ejemplo: nada de esto se guarda. <a href="./">Salir</a></p>' : '') + body
    + (train && !ui.detail ? '' : `<nav>${TABS.map(([k, t]) => `<button data-a="tab" data-v="${k}" ${ui.tab === k && !ui.detail ? 'aria-current="page"' : ''}>${I[k]}${t}</button>`).join('')}</nav>`);
  ui.view = view; scrollTo(0, y); wireCharts(app); tick();
}

// ---------- Relojes ----------
function tick() {
  const a = state.active; if (!a) return;
  const now = Date.now(), left = a.restEnd ? Math.ceil((a.restEnd - now) / 1000) : 0;
  const v = { total: clock((now - a.startedAt) / 1000), warm: clock((now - a.startedAt) / 1000), rest: clock(left), cardio: a.cardio?.startedAt ? clock((now - a.cardio.startedAt) / 1000) : '' };
  for (const el of app.querySelectorAll('[data-tick]')) if (el.textContent !== v[el.dataset.tick]) el.textContent = v[el.dataset.tick];
  const r = $('#rest'); if (r) r.hidden = left <= 0;
  if (a.restEnd && left <= 0) { const late = now - a.restEnd; a.restEnd = null; save(); if (late < 5000) beep(); }
}
setInterval(tick, 500);
let audio;
const unlockAudio = () => { try { audio ||= new AudioContext(); if (audio.state !== 'running') audio.resume(); } catch { /* sin audio */ } };
function beep() {
  navigator.vibrate?.([200, 100, 200]);
  if (!audio) return;
  [0, 0.25].forEach(d => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + d; o.frequency.value = 880; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.2); });
}
let wake = null;
async function holdWake() { try { if (state.active && !wake && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch { /* no disponible */ } }
const releaseWake = () => { wake?.release(); wake = null; };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { holdWake(); if (!state.active) render(); } });

// ---------- Nube ----------
let syncing = false;
async function cloud(loud) {
  if (DEMO || syncing || !getSync().token) return;
  syncing = true;
  try { await syncNow(() => state, s => { state = s; save(); }, defaultState); if (loud) toast('Sincronizado con GitHub.'); if (!ui.train && !typing()) render(); }
  catch (e) { toast(e instanceof SyntaxError ? 'La copia en GitHub está dañada y no se pudo leer.' : e.message); }
  finally { syncing = false; }
}
const typing = () => /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '');

// ---------- Acciones ----------
const entry = el => state.active.entries[+el.dataset.e];
function setWeight(e, j, w) { const old = e.sets[j].w; e.sets[j].w = w; e.sets.forEach((s, k) => { if (k > j && !s.done && s.w === old) s.w = w; }); }

const actions = {
  tab: el => { ui.tab = el.dataset.v; ui.detail = null; ui.edit = false; ui.just = null; render(); scrollTo(0, 0); },
  toggle: el => { ui.open = ui.open === el.dataset.id ? null : el.dataset.id; render(); },
  async start(el) {
    if (state.active && !await ask('Ya tienes un entrenamiento abierto', `Está en curso ${state.active.name}. Para empezar otro, primero finalízalo o descártalo.`, 'Ir a ese entrenamiento')) return;
    if (!state.active) {
      const r = state.routines.find(x => x.id === el.dataset.id), now = Date.now(), deload = coach.isDeloadWeek(state, now);
      if (!r.items.length) return toast('Esta rutina no tiene ejercicios. Agrégalos en Ajustes.');
      state.active = { id: uid(), routine: r.id, name: r.name, startedAt: now, warmEnd: null, deload, restEnd: null, entries: r.items.map(it => makeEntry(it.ex, r.id, it.optional, deload)) };
      save();
    }
    actions.resume();
  },
  resume: () => { ui.train = true; ui.detail = null; render(); holdWake(); },
  leave: () => { ui.train = false; ui.tab = 'hoy'; render(); },
  'warm-end': () => { state.active.warmEnd = Date.now(); save(); render(); },
  'warm-skip': () => { state.active.startedAt = state.active.warmEnd = Date.now(); save(); render(); },
  async discard() { if (await ask('¿Descartar el entrenamiento?', 'Se pierden las series que anotaste hoy. No se puede deshacer.', 'Descartar', true)) { state.active = null; ui.train = false; save(); releaseWake(); render(); } },
  finish,
  step(el) {
    const e = entry(el), j = +el.dataset.s, s = e.sets[j], dir = +el.dataset.d;
    if (el.dataset.k === 'w') setWeight(e, j, Math.max(0, Math.round(((s.w ?? 0) + dir * exDef(e.ex).inc) * 100) / 100));
    else s.r = Math.max(0, s.r === null ? s.goal + (dir < 0 ? -1 : 0) : s.r + dir) || null;
    if (s.done && !s.r) s.done = false;
    save(); render();
  },
  tick(el) {
    const e = entry(el), j = +el.dataset.s, s = e.sets[j], d = exDef(e.ex);
    if (s.done) { s.done = false; save(); return render(); }
    if (s.w === null && !e.sets.some(x => x.w !== null)) toast('Guardada sin peso. Anótalo para que pueda aconsejarte.');
    s.r ||= s.goal; s.done = true; s.at = Date.now();
    e.tip = coach.liveTip(d, s, !e.sets.some(x => !x.done), state.active.deload, unit());
    state.active.restEnd = d.rest ? Date.now() + d.rest * 1000 : null;
    save(); render();
  },
  'use-tip': el => { const e = entry(el); e.sets.forEach(s => { if (!s.done) s.w = e.tip.weight; }); e.tip = null; save(); render(); },
  'set-add': el => { const e = entry(el), l = e.sets[e.sets.length - 1]; e.sets.push({ w: l.w, r: null, goal: l.goal, done: false, at: null }); save(); render(); },
  'set-del': el => { const e = entry(el); if (e.sets[e.sets.length - 1].done) return toast('La última serie ya está marcada. Desmárcala para quitarla.'); e.sets.pop(); save(); render(); },
  'cardio-open': () => { const a = state.active; a.cardio ||= { machine: coach.lastCardio(state)?.cardio.machine || 'trotadora', startedAt: null }; a.cardioOpen = true; a.restEnd = null; save(); render(); },
  'cardio-close': () => { state.active.cardioOpen = false; save(); render(); },
  'cardio-machine': el => { state.active.cardio.machine = el.dataset.v; save(); render(); },
  'cardio-start': () => { const c = state.active.cardio; c.startedAt = Date.now(); c.min = null; save(); render(); },
  'cardio-stop': () => { const c = state.active.cardio; c.min = Math.max(1, Math.round((Date.now() - c.startedAt) / 6e4)); c.startedAt = null; c.at = Date.now(); save(); render(); },
  'cardio-drop': () => { state.active.cardio = null; state.active.cardioOpen = false; save(); render(); },
  'fix-machine': el => { const s = state.sessions.find(x => x.id === ui.detail); if (s.cardio) { s.cardio = coach.cleanCardio({ ...s.cardio, machine: el.dataset.v }); s.at = Date.now(); save(); } else ui.fixMachine = el.dataset.v; render(); },
  'fix-drop': () => { const s = state.sessions.find(x => x.id === ui.detail); s.cardio = null; s.at = Date.now(); ui.fixMachine = null; save(); render(); },
  'rest-add': () => { state.active.restEnd += 3e4; save(); tick(); },
  'rest-stop': () => { state.active.restEnd = null; save(); tick(); },

  detail: el => { ui.detail = el.dataset.id; ui.edit = false; ui.just = null; render(); },
  'close-detail': () => { ui.detail = null; if (ui.just) { ui.tab = 'hoy'; ui.train = false; } render(); },
  'edit-on': () => { ui.edit = true; ui.fixMachine = null; render(); },
  'edit-off': () => { ui.edit = false; render(); cloud(); },
  async 'del-session'(el) {
    if (!await ask('¿Borrar este entrenamiento?', 'Desaparece del historial y de los análisis. No se puede deshacer.', 'Borrar', true)) return;
    state.sessions = state.sessions.filter(s => s.id !== el.dataset.id); state.deleted.push(el.dataset.id); ui.detail = null; save(); render(); cloud();
  },

  deload: el => { state.deloads[el.dataset.week] = { on: !!el.dataset.on, at: Date.now() }; save(); render(); cloud(); },
  snooze: () => { state.snooze = Date.now() + 7 * DAY; save(); render(); },
  range: el => { ui.range = +el.dataset.v; render(); },
  metric: el => { ui.metric = el.dataset.v; render(); },
  bw() { const v = parse($('#bw').value); if (!v || v > 600) return toast('Escribe tu peso, por ejemplo 75,5.'); state.bodyweight[coach.dateKey(Date.now())] = { kg: v, at: Date.now() }; save(); render(); toast('Peso guardado.'); cloud(); },

  'new-ex': () => { const id = 'ex-' + uid(); state.exercises[id] = { name: 'Ejercicio nuevo', muscle: 'Otro', sets: 3, min: 8, max: 12, inc: 2.5, rest: 90, note: '' }; ui.acc = 'e:' + id; saveConfig(); render(); focusAcc(); },
  'new-routine': () => { const id = 'r-' + uid(); state.routines.push({ id, name: 'Rutina nueva', items: [] }); ui.acc = 'r:' + id; saveConfig(); render(); focusAcc(); },
  item(el) {
    const l = state.routines[+el.dataset.r].items, n = +el.dataset.n, d = +el.dataset.d;
    const [it] = l.splice(n, 1); if (d) l.splice(n + d, 0, it);
    saveConfig(); render();
  },
  async 'del-routine'(el) { const i = +el.dataset.r; if (await ask(`¿Eliminar ${state.routines[i].name}?`, 'Tus entrenamientos pasados con esta rutina se conservan.', 'Eliminar', true)) { state.routines.splice(i, 1); saveConfig(); render(); } },
  export() {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toBackup(state)], { type: 'application/json' }));
    a.download = `carga-${coach.dateKey(Date.now())}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    state.backupAt = Date.now(); save(); render();
  },
  sync: () => cloud(true),
  'sync-on': async () => { const t = $('#token').value.trim(); if (!t) return toast('Pega tu token de GitHub.'); setSync({ token: t }); document.activeElement?.blur(); await cloud(true); if (!getSync().gist) { setSync(null); } render(); },
  async 'sync-off'() { if (await ask('¿Desconectar GitHub?', 'Se borra el token de este navegador. Tus datos siguen aquí y en el Gist.', 'Desconectar')) { setSync(null); render(); } },
};
const focusAcc = () => { const i = app.querySelector('details[open] input'); i?.scrollIntoView({ block: 'center' }); i?.select(); };

const changes = {
  set(el) {
    const e = entry(el), j = +el.dataset.s, s = e.sets[j], v = parse(el.value);
    if (el.dataset.k === 'w') setWeight(e, j, v === null ? null : Math.min(2000, v)); else { s.r = v ? Math.min(999, Math.round(v)) : null; if (!s.r) s.done = false; }
    save(); softRender();
  },
  'add-ex': el => { if (el.value) { const a = state.active; a.entries.push(makeEntry(el.value, a.routine, true, a.deload)); save(); render(); } },
  fix(el) {
    const s = state.sessions.find(x => x.id === ui.detail), x = s.entries[+el.dataset.e].sets[+el.dataset.s], v = parse(el.value), k = el.dataset.k;
    if (v === null || (k === 'r' && v < 1)) { el.value = num(x[k]); return toast('Escribe un número válido.'); }
    x[k] = k === 'r' ? Math.round(v) : v; s.at = Date.now(); save();
  },
  cardio(el) {
    const c = state.active.cardio, k = el.dataset.k, v = parse(el.value);
    c[k] = v ? Math.min(CARDIO_FIELDS[k][1], v) : null; c.at = Date.now();
    if (k === 'min' && v) c.startedAt = null; // lo escrito a mano manda sobre el reloj
    save(); softRender();
  },
  'fix-cardio'(el) {
    const s = state.sessions.find(x => x.id === ui.detail), k = el.dataset.k, v = parse(el.value);
    if (!s.cardio && k !== 'min') { el.value = ''; return toast('Escribe primero los minutos.'); }
    if (k === 'min' && !v) { if (s.cardio) el.value = num(s.cardio.min); return; }
    s.cardio = coach.cleanCardio({ ...(s.cardio || { machine: ui.fixMachine }), [k]: v }); s.at = Date.now(); save(); softRender();
  },
  'pick-ex': el => { ui.ex = el.value; render(); },
  goal: el => { state.settings.goal = +el.value; saveConfig(); },
  unit: el => { state.settings.unit = el.value; saveConfig(); render(); },
  ex(el) {
    const d = state.exercises[el.dataset.id], k = el.dataset.k;
    if (k === 'name' || k === 'note' || k === 'muscle') { const v = el.value.trim(); if (k === 'name' && !v) { el.value = d.name; return; } d[k] = v; }
    else {
      const lim = { sets: [1, 12], min: [1, 100], max: [1, 100], inc: [0.25, 50], rest: [0, 900] }[k], v = parse(el.value);
      if (v === null) { el.value = num(d[k]); return; }
      d[k] = Math.min(lim[1], Math.max(lim[0], k === 'inc' ? v : Math.round(v)));
      if (d.max < d.min) d[k === 'min' ? 'max' : 'min'] = d[k];
    }
    saveConfig(); softRender();
  },
  rname: el => { const r = state.routines[+el.dataset.r]; r.name = el.value.trim() || r.name; saveConfig(); softRender(); },
  opt: el => { const it = state.routines[+el.dataset.r].items[+el.dataset.n]; if (el.checked) it.optional = true; else delete it.optional; saveConfig(); },
  'item-add': el => { if (el.value) { state.routines[+el.dataset.r].items.push({ ex: el.value }); saveConfig(); render(); } },
  async import(el) {
    const f = el.files[0]; if (!f) return;
    try {
      const inc = coach.sanitize(JSON.parse(await f.text()), defaultState());
      if (await ask('¿Importar este respaldo?', `Trae ${plural(inc.sessions.length, 'entrenamiento', 'entrenamientos')}. Se suman a los que ya tienes, sin duplicar.`, 'Importar')) { state = coach.merge(state, inc); save(); render(); toast('Respaldo importado.'); cloud(); }
    } catch (e) { toast(e instanceof SyntaxError ? 'Ese archivo no es un JSON válido.' : e.message); }
    el.value = '';
  },
};
// Vuelve a dibujar sin robar el foco ni tragarse el toque que cerró el campo.
function softRender() {
  setTimeout(() => {
    const f = document.activeElement, sel = f?.dataset?.c ? `[data-c="${f.dataset.c}"]` + ['e', 's', 'k', 'id', 'r', 'n'].filter(k => f.dataset[k] !== undefined).map(k => `[data-${k}="${CSS.escape(f.dataset[k])}"]`).join('') : null;
    const typed = f?.value; render();
    if (sel) { const n = app.querySelector(sel); if (n) { n.focus({ preventScroll: true }); if (n.tagName === 'INPUT' && n.type !== 'checkbox') { n.value = typed; n.select(); } } }
  }, 250);
}

app.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (!el || el.disabled) return; unlockAudio(); actions[el.dataset.a](el); });
app.addEventListener('change', e => { const el = e.target.closest('[data-c]'); if (el) changes[el.dataset.c](el); });
app.addEventListener('focusin', e => { if (e.target.matches('.set input, .fix input, .form input[inputmode]')) e.target.select(); });
app.addEventListener('toggle', e => { const k = e.target.dataset?.key; if (k) { if (e.target.open) ui.acc = k; else if (ui.acc === k) ui.acc = null; } }, true);
addEventListener('storage', e => { if (e.key === KEY && !DEMO) { load(); render(); } });

// ---------- Inicio ----------
if (DEMO) { const { demoState } = await import('./demo.js'); state = demoState(); }
else { load(); navigator.storage?.persist?.(); }
ui.train = !!state.active;
render(); holdWake(); cloud();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
