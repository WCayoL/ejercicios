// Motor del coach. Funciones puras: reciben el estado y devuelven recomendaciones.
// Método: doble progresión (primero repeticiones, después peso) + semana de descarga.

import { MACHINES, CARDIO_FIELDS, migrate } from './data.js';

export const DAY = 864e5;
const pad = n => String(n).padStart(2, '0');
export const dateKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const keyDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const weekStart = t => { const d = new Date(t); return dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))); };
export const addWeeks = (key, n) => { const d = keyDate(key); return dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n)); };

const round = n => Math.round(n * 100) / 100;
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
export const num = n => String(round(n)).replace('.', ',');

// Fuerza estimada (fórmula de Epley). Sin peso, cuentan las repeticiones.
export const e1rm = s => s.w > 0 ? s.w * (1 + s.r / 30) : s.r;
export const bestE1rm = sets => Math.max(...sets.map(e1rm));
export const volume = sets => sets.reduce((v, s) => v + (s.w || 0) * s.r, 0);
export const sessionVolume = s => s.entries.reduce((v, e) => v + volume(e.sets), 0);

// Peso de trabajo: el más repetido; si empatan, el más pesado.
export function workWeight(sets) {
  const count = new Map();
  for (const s of sets) count.set(s.w, (count.get(s.w) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

export const isDeloadWeek = (state, t) => !!state.deloads[weekStart(t)]?.on;

// Todas las veces que se hizo un ejercicio, de la más antigua a la más nueva.
export function exposures(state, exId, { routine, before = Infinity, deload = false } = {}) {
  const out = [];
  for (const s of state.sessions) {
    if (s.startedAt >= before || (routine && s.routine !== routine) || (!deload && s.deload)) continue;
    const e = s.entries.find(x => x.ex === exId);
    if (e && e.sets.length) out.push({ at: s.startedAt, routine: s.routine, sets: e.sets });
  }
  return out.sort((a, b) => a.at - b.at);
}

// Referencia para comparar: la última vez en la MISMA rutina (mismo orden, mismo cansancio);
// si no existe o es muy antigua, la última vez en cualquier rutina.
export function reference(state, exId, routine, before = Infinity) {
  const all = exposures(state, exId, { before });
  if (!all.length) return null;
  const last = all[all.length - 1];
  const same = all.filter(x => x.routine === routine);
  const s = same[same.length - 1];
  return s && last.at - s.at <= 28 * DAY ? s : last;
}

// ¿Subió, se mantuvo o bajó respecto a la vez anterior?
export function compare(cur, prev) {
  if (!prev) return 'new';
  const n = Math.min(cur.sets.length, prev.sets.length);
  const a = avg(cur.sets.slice(0, n).map(e1rm)), b = avg(prev.sets.slice(0, n).map(e1rm));
  const change = b ? (a - b) / b : 0;
  // Al subir el peso es normal perder repeticiones: sigue siendo progreso.
  if (workWeight(cur.sets) > workWeight(prev.sets) && change > -0.05) return 'up';
  return change > 0.004 ? 'up' : change < -0.004 ? 'down' : 'same';
}

const lower = (w, inc, pct = 0.1) => {
  const next = round(w - Math.max(1, Math.round(w * pct / inc)) * inc);
  return next > 0 ? next : w;
};

// Repeticiones que hay que alcanzar antes de subir: al menos el tope del rango, y más si el salto
// de peso es tan grande que después quedarías bajo el mínimo.
export function repsToGoUp(d, w) {
  const inc = d.inc > 0 ? d.inc : 2.5;
  if (!(w > 0)) return d.max;
  const need = Math.ceil(30 * ((1 + inc / w) * (1 + d.min / 30) - 1) - 1e-9);
  return Math.min(d.max + 4, Math.max(d.max, need));
}

export function recommend(state, exId, routine, now = Date.now(), deload = false) {
  const d = state.exercises[exId], u = state.settings.unit;
  const inc = d.inc > 0 ? d.inc : 2.5;
  const ref = reference(state, exId, routine, now);
  const flat = (n, r) => Array(n).fill(r);
  if (!ref) return {
    action: 'first', weight: null, reps: flat(deload ? Math.ceil(d.sets / 2) : d.sets, d.min), ref: null,
    text: `Primera vez: elige un peso con el que falles entre ${d.min} y ${d.max} repeticiones.`,
  };

  const W = workWeight(ref.sets);
  const reps = ref.sets.filter(s => s.w === W).map(s => s.r);
  const kg = n => `${num(n)} ${u}`;
  const out = (action, weight, targets, text) => ({ action, weight, reps: targets, text, ref });

  if (deload) {
    const w = W > 0 ? lower(W, inc) : W;
    return out('deload', w, flat(Math.ceil(d.sets / 2), d.min), `Descarga: la mitad de las series${w < W ? `, con ${kg(w)}` : ''}. Esta semana no llegues al fallo: corta cuando aún podrías hacer 4 más.`);
  }

  // Tras una pausa larga conviene volver un poco más abajo.
  const any = exposures(state, exId, { before: now, deload: true });
  const gap = Math.floor((now - any[any.length - 1].at) / DAY);
  if (gap > 16 && W > 0) {
    const w = lower(W, inc);
    return out('down', w, flat(d.sets, d.min), `Llevas ${gap} días sin hacerlo. Retoma con ${kg(w)} y recupera tu nivel esta semana.`);
  }

  const top = repsToGoUp(d, W), bigJump = top > d.max;
  const enough = reps.length >= Math.min(d.sets, 2);
  const mean = avg(reps);
  if (W > 0 && enough) {
    const up = round(W + inc);
    const go = why => out('up', up, flat(d.sets, d.min), `${why} Sube a ${kg(up)} y busca al menos ${d.min} repeticiones.`);
    if (reps.length >= d.sets && reps.every(r => r >= top)) return go(`Hiciste ${top} o más en todas las series.`);
    if (reps.length >= d.sets && mean >= top && Math.min(...reps) >= top - 1) return go(`Promediaste ${top} repeticiones por serie.`);
    if (reps[0] >= top + 2 && mean >= d.max) return go(`Te sobraron repeticiones (${reps[0]} en la primera serie).`);
  }

  const track = exposures(state, exId, { routine: ref.routine, before: ref.at + 1 });
  const prev = track[track.length - 2], prev2 = track[track.length - 3];
  const below = x => { const w = workWeight(x.sets), r = x.sets.filter(s => s.w === w).map(s => s.r); return r.filter(n => n < d.min).length > r.length / 2; };

  if (W > 0 && below(ref)) {
    const w = lower(W, inc, 0.05);
    if (w < W && (Math.max(...reps) <= d.min - 3 || (prev && below(prev) && workWeight(prev.sets) >= W)))
      return out('down', w, flat(d.sets, d.min), `Quedaste bajo ${d.min} repeticiones. Baja a ${kg(w)}, haz el rango completo y vuelve a subir desde ahí.`);
    return out('hold', W, flat(d.sets, d.min), `Quedaste justo bajo el rango. Repite ${kg(W)} y busca ${d.min} en cada serie.`);
  }

  if (W > 0 && prev2 && compare(ref, prev) !== 'up' && compare(prev, prev2) !== 'up') {
    const w = lower(W, inc);
    if (w < W) return out('down', w, flat(d.sets, d.max), `Llevas 3 veces sin avanzar. Baja a ${kg(w)}, llega a ${d.max} repeticiones y vuelve a subir con impulso.`);
  }

  // Mantener: una repetición más en la serie más floja.
  const targets = Array.from({ length: d.sets }, (_, i) => Math.max(d.min, reps[i] ?? reps[reps.length - 1]));
  const weakest = targets.indexOf(Math.min(...targets));
  if (W === 0 || targets[weakest] < top) targets[weakest]++;
  const base = W > 0 ? `Mantén ${kg(W)}, no bajes.` : 'Sigue igual.';
  return out('hold', W, targets, bigJump && mean >= d.max
    ? `Ya llegaste a ${d.max}, buena señal. El salto a ${kg(round(W + inc))} es grande: quédate en ${kg(W)} hasta hacer ${top} por serie y ahí subes.`
    : `${base} Busca una repetición más que la última vez.`);
}

// Consejo en el momento, apenas se marca una serie.
export function liveTip(def, set, isLast, deload, unit = 'kg') {
  const inc = def.inc > 0 ? def.inc : 2.5;
  if (deload || isLast || !(set.w > 0)) return null;
  if (set.r >= Math.max(def.max + 2, repsToGoUp(def, set.w))) { const w = round(set.w + inc); return { weight: w, text: `Pasaste de ${def.max} repeticiones. Prueba ${num(w)} ${unit} en la próxima serie.` }; }
  if (set.r <= def.min - 2) { const w = lower(set.w, inc, 0.05); if (w < set.w) return { weight: w, text: `Muy pesado para tu rango de ${def.min}–${def.max}. Baja a ${num(w)} ${unit} en la próxima.` }; }
  return null;
}

// Días entrenados por semana: { lunes: [{date, routines}] }
export function weekDays(state, week) {
  const days = new Map();
  for (const s of [...state.sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    if (weekStart(s.startedAt) !== week) continue;
    const k = dateKey(s.startedAt);
    if (!days.has(k)) days.set(k, []);
    days.get(k).push(s);
  }
  return [...days].map(([date, sessions]) => ({ date, sessions }));
}

// Semanas seguidas cumpliendo la meta. La descarga no corta la racha.
export function streak(state, now = Date.now()) {
  const ok = w => weekDays(state, w).length >= state.settings.goal;
  let w = weekStart(now), n = ok(w) ? 1 : 0;
  for (w = addWeeks(w, -1); ; w = addWeeks(w, -1)) {
    if (ok(w)) n++; else if (!state.deloads[w]?.on) return n;
  }
}

// Semanas seguidas de entrenamiento desde el último descanso o descarga.
export function weeksSinceRest(state, now = Date.now()) {
  let w = weekStart(now), n = !state.deloads[w]?.on && weekDays(state, w).length ? 1 : 0;
  if (state.deloads[w]?.on) return 0;
  for (w = addWeeks(w, -1); !state.deloads[w]?.on && weekDays(state, w).length >= 2; w = addWeeks(w, -1)) n++;
  return n;
}

// Señales de fatiga acumulada -> ¿toca semana de descarga?
export function fatigue(state, now = Date.now()) {
  const weeks = weeksSinceRest(state, now);
  const reasons = [];
  let score = 0;
  if (weeks >= 4) { score += weeks >= 8 ? 3 : weeks >= 6 ? 2 : 1; reasons.push(`${weeks} semanas seguidas entrenando`); }

  let tracks = 0, downs = 0, stalls = 0;
  for (const r of new Set(state.sessions.map(s => s.routine))) for (const id of Object.keys(state.exercises)) {
    const t = exposures(state, id, { routine: r, before: now });
    const n = t.length;
    if (n < 3 || now - t[n - 1].at > 10 * DAY) continue;
    tracks++;
    const c = compare(t[n - 1], t[n - 2]);
    if (c === 'down') downs++;
    if (c !== 'up' && compare(t[n - 2], t[n - 3]) !== 'up') stalls++;
  }
  if (tracks >= 4) {
    const d = downs / tracks, s = stalls / tracks;
    if (d >= 0.3) { score += d >= 0.5 ? 2 : 1; reasons.push(`bajaste en ${downs} de ${tracks} ejercicios`); }
    if (s >= 0.4) { score++; reasons.push(`${stalls} de ${tracks} ejercicios estancados`); }
  }
  const recommend = weeks >= 3 && score >= 3;
  return { weeks, score, reasons, recommend, level: recommend ? 'high' : score >= 2 ? 'mid' : 'low' };
}

// Cardio: deja solo los datos válidos. Sin máquina o sin minutos no hay registro.
export function cleanCardio(c) {
  if (!c || !Object.hasOwn(MACHINES, c.machine) || !(c.min > 0)) return null;
  const out = { machine: c.machine };
  for (const k of ['min', ...MACHINES[c.machine].fields, 'kcal', 'bpm']) if (Number.isFinite(c[k]) && c[k] > 0) out[k] = Math.min(CARDIO_FIELDS[k][1], round(c[k]));
  return out;
}
export const cardioText = c => Object.keys(CARDIO_FIELDS).filter(k => c[k]).map(k => k === 'level' ? `nivel ${num(c[k])}` : k === 'incline' ? `${num(c[k])}% de inclinación` : `${num(c[k])} ${CARDIO_FIELDS[k][2]}`).join(' · ');
export const lastCardio = (state, machine, before = Infinity) => state.sessions.filter(s => s.cardio && s.startedAt < before && (!machine || s.cardio.machine === machine)).sort((a, b) => b.startedAt - a.startedAt)[0] || null;
export function compareCardio(state, session) {
  const c = session.cardio, p = lastCardio(state, c.machine, session.startedAt);
  if (!p) return { prev: null, text: 'Primer registro en esta máquina: es tu punto de partida.' };
  const parts = [];
  for (const k of ['min', 'km', 'floors']) if (c[k] && p.cardio[k]) {
    const d = round(c[k] - p.cardio[k]);
    if (d) parts.push(`${num(Math.abs(d))} ${CARDIO_FIELDS[k][2]} ${d > 0 ? 'más' : 'menos'}`);
  }
  const v = x => x.km ? x.km / (x.min / 60) : 0;
  let text = parts.length ? `Hiciste ${parts.join(' y ')} que la vez anterior.` : 'Igual que la vez anterior.';
  if (v(c) && v(p.cardio) && Math.abs(v(c) / v(p.cardio) - 1) > 0.02) text += ` Tu ritmo ${v(c) > v(p.cardio) ? 'subió' : 'bajó'} de ${num(Math.round(v(p.cardio) * 10) / 10)} a ${num(Math.round(v(c) * 10) / 10)} km/h.`;
  return { prev: p, text };
}

// Cambio de fuerza por músculo, comparando cada ejercicio contra sí mismo dentro de la misma rutina.
export function muscleProgress(state, since = 0) {
  const by = {};
  for (const r of new Set(state.sessions.map(s => s.routine))) for (const [id, d] of Object.entries(state.exercises)) {
    const t = exposures(state, id, { routine: r }).filter(x => x.at >= since);
    if (t.length < 2) continue;
    const k = t.length >= 4 ? 2 : 1;
    const a = avg(t.slice(0, k).map(x => bestE1rm(x.sets))), b = avg(t.slice(-k).map(x => bestE1rm(x.sets)));
    if (a > 0) (by[d.muscle] ||= []).push((b - a) / a * 100);
  }
  return Object.entries(by).map(([muscle, c]) => ({ muscle, change: avg(c) })).sort((a, b) => b.change - a.change);
}

// Promedio de series semanales por músculo, en las semanas con entrenamiento.
export function weeklySets(state, since = 0) {
  const by = {}, weeks = new Set();
  for (const s of state.sessions) {
    if (s.startedAt < since || s.deload) continue;
    weeks.add(weekStart(s.startedAt));
    for (const e of s.entries) { const m = state.exercises[e.ex]?.muscle; if (m) by[m] = (by[m] || 0) + e.sets.length; }
  }
  return Object.entries(by).map(([muscle, n]) => ({ muscle, sets: n / weeks.size })).sort((a, b) => b.sets - a.sets);
}

// Análisis al finalizar el día.
export function summarize(state, session) {
  const count = { up: 0, same: 0, down: 0, new: 0 };
  const rows = session.entries.map(e => {
    const prev = session.deload ? null : reference(state, e.ex, session.routine, session.startedAt);
    const status = session.deload ? 'deload' : compare(e, prev);
    if (status in count) count[status]++;
    const past = exposures(state, e.ex, { before: session.startedAt });
    const pr = !session.deload && past.length > 0 && bestE1rm(e.sets) > Math.max(...past.map(x => bestE1rm(x.sets))) * 1.001;
    return { ex: e.ex, sets: e.sets, prev, status, pr, next: recommend(state, e.ex, session.routine, session.endedAt + 1) };
  });
  const before = state.sessions.filter(s => s.routine === session.routine && s.startedAt < session.startedAt && !s.deload).sort((a, b) => b.startedAt - a.startedAt);
  const compared = count.up + count.same + count.down;
  let title, text;
  if (session.deload) { title = 'Descarga cumplida'; text = 'Hoy la idea era recuperar, no exigirte. La próxima semana retomas tus pesos normales.'; }
  else if (!compared) { title = 'Primer registro listo'; text = 'Esta es tu línea base. La próxima vez que hagas esta rutina vas a ver cuánto avanzaste.'; }
  else if (count.up > compared / 2) { title = 'Vas subiendo'; text = `Mejoraste en ${count.up} de ${compared} ejercicios respecto a la vez anterior.`; }
  else if (count.down > compared / 2) { title = 'Día más flojo'; text = `Bajaste en ${count.down} de ${compared} ejercicios. Un día así es normal; revisa cuánto dormiste y comiste. Si se repite, te voy a sugerir una descarga.`; }
  else { title = 'Te mantienes firme'; text = `Subiste en ${count.up}, igualaste ${count.same} y bajaste en ${count.down} de ${compared} ejercicios.`; }
  return { rows, count, title, text, prevSession: before[0] || null, volume: sessionVolume(session) };
}

// Une dos copias de los datos (este dispositivo y la nube) sin perder sesiones.
export function merge(local, remote) {
  const deleted = [...new Set([...(local.deleted || []), ...(remote.deleted || [])])];
  const sessions = new Map();
  for (const s of [...local.sessions, ...remote.sessions]) {
    const old = sessions.get(s.id);
    if (!deleted.includes(s.id) && (!old || (s.at || 0) > (old.at || 0))) sessions.set(s.id, s);
  }
  const newest = (a = {}, b = {}) => { const o = { ...a }; for (const k in b) if (!o[k] || b[k].at > o[k].at) o[k] = b[k]; return o; };
  const config = (remote.configAt || 0) > (local.configAt || 0) ? remote : local;
  return {
    ...local, deleted,
    configAt: config.configAt, settings: config.settings, routines: config.routines,
    exercises: { ...local.exercises, ...remote.exercises, ...config.exercises },
    sessions: [...sessions.values()].sort((a, b) => a.startedAt - b.startedAt),
    bodyweight: newest(local.bodyweight, remote.bodyweight),
    deloads: newest(local.deloads, remote.deloads),
  };
}

// Revisa que un archivo importado tenga la forma esperada y descarta lo que no sirva.
export function sanitize(raw, base) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sessions) || !raw.exercises || !Array.isArray(raw.routines)) throw new Error('El archivo no es un respaldo de Carga.');
  const n = (v, lo, hi, def) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
  const str = (v, def = '') => typeof v === 'string' ? v.slice(0, 120) : def;
  const bad = k => k === '__proto__' || k === 'constructor' || k === 'prototype';
  const exercises = {};
  for (const [id, e] of Object.entries(raw.exercises)) {
    if (bad(id) || !e || typeof e !== 'object') continue;
    const min = Math.round(n(e.min, 1, 100, 8));
    exercises[id] = { name: str(e.name, id), muscle: str(e.muscle, 'Otro'), sets: Math.round(n(e.sets, 1, 12, 3)), min, max: Math.max(min, Math.round(n(e.max, 1, 100, 12))), inc: n(e.inc, 0.25, 50, 2.5), rest: Math.round(n(e.rest, 0, 900, 90)), note: str(e.note) };
  }
  const has = id => Object.hasOwn(exercises, id);
  const sessions = raw.sessions.filter(s => s && typeof s.id === 'string' && Number.isFinite(s.startedAt) && Array.isArray(s.entries)).map(s => {
    const total = n(s.totalSec, 0, 86400, 0);
    return {
      id: s.id, routine: str(s.routine), name: str(s.name, 'Rutina'), startedAt: s.startedAt, endedAt: n(s.endedAt, 0, 9e15, s.startedAt + total * 1000),
      warmSec: n(s.warmSec, 0, 86400, 0), totalSec: total, deload: !!s.deload, cardio: cleanCardio(s.cardio), at: n(s.at, 0, 9e15, 0),
      entries: s.entries.filter(e => e && has(e.ex) && Array.isArray(e.sets)).map(e => ({
        ex: e.ex,
        sets: e.sets.filter(x => x && x.r > 0).map(x => ({ w: n(x.w, 0, 2000, 0), r: n(x.r, 1, 999, 1) })),
      })).filter(e => e.sets.length),
    };
  });
  migrate({ version: raw.version, exercises });
  const dated = (o, f) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => /^\d{4}-\d\d-\d\d$/.test(k) && v && typeof v === 'object').map(([k, v]) => [k, { ...f(v), at: n(v.at, 0, 9e15, 0) }]));
  return {
    ...base, configAt: n(raw.configAt, 0, 9e15, 0), exercises, sessions,
    settings: { goal: Math.round(n(raw.settings?.goal, 1, 7, 4)), unit: raw.settings?.unit === 'lb' ? 'lb' : 'kg' },
    routines: raw.routines.filter(r => r && typeof r.id === 'string' && Array.isArray(r.items)).map(r => ({ id: r.id, name: str(r.name, 'Rutina'), items: r.items.filter(i => i && has(i.ex)).map(i => i.optional ? { ex: i.ex, optional: true } : { ex: i.ex }) })),
    deleted: Array.isArray(raw.deleted) ? raw.deleted.filter(x => typeof x === 'string') : [],
    bodyweight: dated(raw.bodyweight, v => ({ kg: v.kg === null ? null : n(v.kg, 1, 1000, null) })),
    deloads: dated(raw.deloads, v => ({ on: !!v.on })),
  };
}
