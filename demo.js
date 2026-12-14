// Datos inventados para mostrar cómo se ve la app con historial (index.html?demo).
// Simula a alguien que sigue al coach 8 semanas y se fatiga al final. Nunca toca los datos reales.
import { defaultState } from './data.js';
import { recommend, weekStart, addWeeks, keyDate, dateKey, DAY } from './coach.js';

const START = {
  'press-inclinado': 22.5, 'apertura-maquina': 45, 'press-maquina': 50, 'press-militar': 30, 'laterales-polea': 7.5, 'triceps-nuca': 20, 'triceps-unilateral': 10,
  'jalon-neutro': 55, 'remo-landmine': 40, 'remo-unilateral': 30, 'pullover-polea': 25, 'posterior-polea': 7.5, 'martillo-cuerda': 22.5, 'curl-bayesian': 10, 'curl-predicador': 20,
  'hack': 80, 'extension-cuadriceps': 50, 'curl-femoral': 40, 'aductores': 50, 'pantorrilla-prensa': 100,
};
const GAIN = { Pecho: 0.014, Espalda: 0.019, Hombro: 0.006, 'Tríceps': 0.011, 'Bíceps': 0.009, 'Cuádriceps': 0.022, Femoral: 0.012, Aductores: 0.01, Pantorrilla: 0.005 };

export function demoState(now = Date.now(), weeks = 8) {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const st = defaultState();
  const first = addWeeks(weekStart(now), -weeks);
  for (let w = 0; w <= weeks; w++) {
    const monday = keyDate(addWeeks(first, w));
    [0, 1, 2, 4, 5].forEach((day, i) => {
      const at = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + day, 19, 5).getTime();
      if (at > now || (i === 4 && w % 2)) return;
      const r = st.routines[i];
      const tired = w >= weeks - 1 ? 0.06 * (w - weeks + 2) : 0;
      const entries = r.items.filter(it => !it.optional || w % 2 === 0).map(it => {
        const d = st.exercises[it.ex];
        const rec = recommend(st, it.ex, r.id, at);
        const weight = rec.weight ?? START[it.ex];
        const strength = START[it.ex] * (1 + (d.min + 2) / 30) * (1 + GAIN[d.muscle] * w) * (1 - tired) * (0.995 + rnd() * 0.02);
        const sets = Array.from({ length: d.sets }, (_, k) => ({ w: weight, r: Math.max(3, Math.round(30 * (strength / weight - 1) - k * 0.8)) }));
        return { ex: it.ex, sets };
      });
      const warmSec = Math.round(420 + rnd() * 300), cardio = i === 2 ? null : { machine: i === 1 ? 'bicicleta' : 'trotadora', min: 15 + Math.round(rnd() * 8), ...(i === 1 ? { km: 6 + w * 0.2, level: 8 } : { km: Math.round((1.6 + w * 0.07 + rnd() * 0.3) * 10) / 10, speed: 6.5, incline: 4 }), kcal: 120 + Math.round(rnd() * 50) };
      if (cardio) cardio.km = Math.round(cardio.km * 10) / 10;
      const totalSec = Math.round(warmSec + entries.length * 500 + rnd() * 500 + (cardio ? cardio.min * 60 : 0));
      st.sessions.push({ id: `demo-${w}-${i}`, routine: r.id, name: r.name, startedAt: at, endedAt: at + totalSec * 1000, warmSec, totalSec, deload: false, cardio, at, entries });
    });
    const bw = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate(), 8).getTime();
    if (bw <= now) st.bodyweight[dateKey(bw)] = { kg: Math.round((76 + w * 0.22 + rnd() * 0.6) * 10) / 10, at: bw };
  }
  return st;
}
