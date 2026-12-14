// Ejecutar con: node --test tests/coach.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState, migrate } from '../data.js';
import { demoState } from '../demo.js';
import * as c from '../coach.js';

const NOW = new Date(2026, 11, 14, 19).getTime(); // lunes
const EX = 'press-maquina'; // 3 series, 8–12, salto de 5
const daysAgo = n => NOW - n * c.DAY;

function make(list, routine = 'pecho', ex = EX) {
  const st = defaultState();
  // Rangos fijos para que las pruebas no dependan de los valores de fábrica.
  Object.assign(st.exercises['press-maquina'], { sets: 3, min: 8, max: 12, inc: 5 }); Object.assign(st.exercises['laterales-polea'], { sets: 3, min: 12, max: 15, inc: 2.5 });
  list.forEach(([ago, w, reps, extra = {}], i) => st.sessions.push({
    id: 's' + i, routine, name: routine, startedAt: daysAgo(ago), endedAt: daysAgo(ago) + 36e5, totalSec: 3600, warmSec: 600, at: 1, deload: false, ...extra,
    entries: [{ ex, sets: reps.map(r => ({ w, r })) }],
  }));
  return st;
}
const rec = (list, deload) => c.recommend(make(list), EX, 'pecho', NOW, deload);

test('primera vez: no inventa un peso', () => { const r = rec([]); assert.equal(r.action, 'first'); assert.equal(r.weight, null); });
test('tope del rango en todas las series: sube', () => { const r = rec([[7, 50, [12, 12, 12]]]); assert.equal(r.action, 'up'); assert.equal(r.weight, 55); });
test('dentro del rango: mantiene y pide una repetición más', () => { const r = rec([[7, 50, [11, 10, 9]]]); assert.equal(r.action, 'hold'); assert.equal(r.weight, 50); assert.deepEqual(r.reps, [11, 10, 10]); });
test('una sola serie muy alta no basta con las demás flojas', () => assert.equal(rec([[7, 50, [14, 9, 8]]]).action, 'hold'));
test('sobraron repeticiones en la primera serie: sube', () => assert.equal(rec([[7, 50, [15, 12, 11]]]).action, 'up'));
test('promedio en el tope aunque una serie quede 1 abajo: sube', () => assert.equal(rec([[7, 50, [13, 12, 11]]]).action, 'up'));
test('no completó las series: no sube', () => assert.equal(rec([[7, 50, [12]]]).action, 'hold'));
test('apenas bajo el rango: da otra oportunidad', () => assert.equal(rec([[7, 55, [7, 7, 6]]]).action, 'hold'));
test('dos veces bajo el rango: baja', () => { const r = rec([[14, 55, [7, 7, 6]], [7, 55, [7, 7, 6]]]); assert.equal(r.action, 'down'); assert.equal(r.weight, 50); });
test('muy bajo el rango: baja de inmediato', () => assert.equal(rec([[7, 60, [5, 4, 4]]]).action, 'down'));
test('tres veces igual: baja 10% para retomar', () => { const r = rec([[21, 50, [10, 10, 9]], [14, 50, [10, 10, 9]], [7, 50, [10, 10, 9]]]); assert.equal(r.action, 'down'); assert.equal(r.weight, 45); });
test('pausa larga: retoma más liviano', () => assert.equal(rec([[30, 50, [12, 12, 12]]]).action, 'down'));
test('descarga: mitad de series y menos peso', () => { const r = rec([[7, 50, [12, 12, 12]]], true); assert.equal(r.action, 'deload'); assert.equal(r.reps.length, 2); assert.equal(r.weight, 45); });
test('después de la descarga retoma el peso previo', () => { const r = rec([[14, 50, [10, 10, 9]], [7, 45, [8, 8], { deload: true }]]); assert.equal(r.action, 'hold'); assert.equal(r.weight, 50); });
test('salto grande: pide más repeticiones antes de subir', () => {
  const r = reps => c.recommend(make([[7, 10, reps]], 'pecho', 'laterales-polea'), 'laterales-polea', 'pecho', NOW);
  assert.equal(r([15, 15, 15]).action, 'hold'); assert.equal(r([19, 19, 19]).action, 'up');
});
test('compara contra la misma rutina, no contra otra', () => {
  const st = make([[7, 50, [10, 10, 10]]]);
  st.sessions.push({ ...make([[3, 40, [8, 8, 8]]], 'pecho-espalda').sessions[0], id: 'x' });
  assert.equal(c.recommend(st, EX, 'pecho', NOW).weight, 50);
  assert.equal(c.recommend(st, EX, 'pecho-espalda', NOW).weight, 40);
});
test('subir peso perdiendo algunas repeticiones cuenta como progreso', () =>
  assert.equal(c.compare({ sets: [{ w: 55, r: 8 }] }, { sets: [{ w: 50, r: 12 }] }), 'up'));
test('la recomendación de bajar nunca llega a cero', () => {
  const r = c.recommend(make([[7, 2.5, [5, 5, 5]]], 'pecho', 'laterales-polea'), 'laterales-polea', 'pecho', NOW);
  assert.equal(r.weight, 2.5);
});

test('descarga: recomendada tras 8 semanas con fatiga, no al comienzo', () => {
  assert.equal(c.fatigue(demoState(NOW, 8), NOW).recommend, true);
  assert.equal(c.fatigue(demoState(NOW, 2), NOW).recommend, false);
  assert.equal(c.fatigue(defaultState(), NOW).recommend, false);
});
test('al activar la descarga el contador vuelve a cero', () => {
  const st = demoState(NOW, 8); st.deloads[c.weekStart(NOW)] = { on: true, at: 1 };
  assert.equal(c.fatigue(st, NOW).recommend, false);
});
test('racha: la descarga no la corta', () => {
  const st = demoState(NOW, 4); const before = c.streak(st, NOW);
  const wk = c.addWeeks(c.weekStart(NOW), -2);
  st.sessions = st.sessions.filter(s => c.weekStart(s.startedAt) !== wk); st.deloads[wk] = { on: true, at: 1 };
  assert.equal(before, 4); assert.equal(c.streak(st, NOW), 3);
});
test('siguiendo al coach, los pesos suben en el tiempo', () => {
  const st = demoState(NOW, 8), t = c.exposures(st, 'hack');
  assert.ok(c.workWeight(t.at(-3).sets) > c.workWeight(t[0].sets));
});
test('semanas: cambio de año y de domingo a lunes', () => {
  assert.equal(c.weekStart(new Date(2027, 0, 3, 23, 59)), '2026-12-28');
  assert.equal(c.weekStart(new Date(2027, 0, 4)), '2027-01-04');
});
test('resumen: detecta subidas y récord', () => {
  const st = make([[7, 50, [10, 10, 10]], [0.01, 50, [12, 11, 10]]]);
  const s = c.summarize(st, st.sessions[1]);
  assert.equal(s.count.up, 1); assert.equal(s.rows[0].pr, true); assert.equal(s.title, 'Vas subiendo');
});
test('sincronizar une sesiones y respeta las borradas', () => {
  const a = make([[7, 50, [10]]]), b = make([[7, 50, [10]]]);
  b.sessions.push({ ...b.sessions[0], id: 'nuevo' }, { ...b.sessions[0], id: 'borrada' }); a.deleted = ['borrada'];
  assert.deepEqual(c.merge(a, b).sessions.map(s => s.id).sort(), ['nuevo', 's0']);
});
test('respaldo: ida y vuelta sin pérdidas, y rechaza archivos ajenos', () => {
  const st = demoState(NOW, 3);
  assert.deepEqual(c.sanitize(JSON.parse(JSON.stringify(st)), defaultState()).sessions, st.sessions);
  assert.throws(() => c.sanitize({ hola: 1 }, defaultState()));
});

// Rango 6–8 al fallo
const r68 = (w, reps, inc = 2.5) => { const st = make([[7, w, reps]]); Object.assign(st.exercises[EX], { sets: 3, min: 6, max: 8, inc }); return c.recommend(st, EX, 'pecho', NOW); };
test('6–8: dentro del rango mantiene', () => assert.equal(r68(50, [8, 7, 6]).action, 'hold'));
test('6–8: al pasar de 8 sube, aunque caigan las últimas series', () => { assert.equal(r68(50, [10, 8, 7]).weight, 52.5); assert.equal(r68(50, [10, 8, 6]).weight, 52.5); });
test('6–8: si el salto es grande, al pasar de 8 mantiene y explica cuándo subir', () => { const r = r68(50, [9, 8, 8], 5); assert.equal(r.action, 'hold'); assert.match(r.text, /hasta hacer 10/); assert.equal(r68(50, [10, 10, 10], 5).action, 'up'); });
test('valores de fábrica: series pedidas', () => {
  const e = defaultState().exercises, n = k => e[k].sets;
  assert.deepEqual(['press-militar', 'posterior-polea', 'laterales-polea', 'hack', 'extension-cuadriceps', 'curl-femoral', 'aductores', 'pantorrilla-prensa'].map(n), [4, 4, 3, 3, 4, 4, 4, 4]);
  assert.ok(Object.values(e).every(x => x.min === 6 && x.max === 8));
});
test('actualizar respeta lo que el usuario ya editó', () => {
  const st = defaultState(); st.version = 1;
  Object.assign(st.exercises.hack, { sets: 4, min: 8, max: 12 }); Object.assign(st.exercises['press-maquina'], { sets: 5, min: 8, max: 12 });
  assert.equal(migrate(st), true); assert.equal(st.exercises.hack.sets, 3); assert.equal(st.exercises.hack.max, 8); assert.equal(st.exercises['press-maquina'].sets, 5); assert.equal(migrate(st), false);
});
test('cardio: limpia datos y compara con la misma máquina', () => {
  assert.equal(c.cleanCardio({ machine: 'trotadora', km: 2 }), null);
  assert.deepEqual(c.cleanCardio({ machine: 'trotadora', min: 20, km: 2, floors: 9, startedAt: 1 }), { machine: 'trotadora', min: 20, km: 2 });
  const st = make([[7, 50, [8]], [1, 50, [8]]]); st.sessions[0].cardio = { machine: 'trotadora', min: 20, km: 2 }; st.sessions[1].cardio = { machine: 'trotadora', min: 25, km: 3 };
  assert.equal(c.compareCardio(st, st.sessions[1]).text, 'Hiciste 5 min más y 1 km más que la vez anterior. Tu ritmo subió de 6 a 7,2 km/h.');
});
