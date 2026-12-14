// Rutinas y ejercicios de fábrica. Todo esto se puede cambiar desde Ajustes en la app.

export const MUSCLES = ['Pecho', 'Espalda', 'Hombro', 'Tríceps', 'Bíceps', 'Cuádriceps', 'Femoral', 'Aductores', 'Pantorrilla', 'Otro'];

// inc = salto mínimo de peso que permite el equipo (kg)
const ex = (name, muscle, sets, min, max, inc, rest, note = '') => ({ name, muscle, sets, min, max, inc, rest, note });

// Cardio final: qué datos muestra la pantalla de cada máquina.
export const MACHINES = {
  trotadora: { name: 'Trotadora', fields: ['km', 'speed', 'incline'] },
  eliptica: { name: 'Elíptica', fields: ['km', 'level'] },
  bicicleta: { name: 'Bicicleta', fields: ['km', 'level'] },
  escaladora: { name: 'Escaladora', fields: ['floors', 'level'] },
  remo: { name: 'Remo', fields: ['km', 'level'] },
  otro: { name: 'Otro', fields: ['km'] },
};
export const CARDIO_FIELDS = { // [nombre, máximo, unidad]
  min: ['Minutos', 600, 'min'], km: ['Distancia (km)', 200, 'km'], speed: ['Velocidad (km/h)', 40, 'km/h'], incline: ['Inclinación (%)', 40, '% inclinación'],
  level: ['Nivel', 50, 'nivel'], floors: ['Pisos', 999, 'pisos'], kcal: ['Calorías', 5000, 'kcal'], bpm: ['Pulso medio', 240, 'ppm'],
};

// Valores de fábrica de la versión 1. Al actualizar, solo cambian los ejercicios que nadie editó.
const V1 = {"press-inclinado":[3,8,12],"apertura-maquina":[3,10,15],"press-maquina":[3,8,12],"press-militar":[3,8,12],"laterales-polea":[3,12,15],"triceps-nuca":[3,10,15],"triceps-unilateral":[3,10,15],"jalon-neutro":[3,8,12],"remo-landmine":[3,8,12],"remo-unilateral":[3,8,12],"pullover-polea":[3,10,15],"posterior-polea":[3,12,15],"martillo-cuerda":[3,10,12],"curl-bayesian":[3,10,12],"curl-predicador":[3,8,12],"hack":[4,8,12],"extension-cuadriceps":[3,10,15],"curl-femoral":[3,10,15],"aductores":[3,12,15],"pantorrilla-prensa":[3,12,20]};
export function migrate(st) {
  if ((st.version || 1) >= 2) return false;
  const now = defaultState().exercises;
  for (const [id, [sets, min, max]] of Object.entries(V1)) {
    const e = st.exercises[id];
    if (e && e.sets === sets && e.min === min && e.max === max) Object.assign(e, { sets: now[id].sets, min: now[id].min, max: now[id].max });
  }
  st.version = 2;
  return true;
}

export function defaultState() {
  return {
    version: 2,
    configAt: 0,
    settings: { goal: 4, unit: 'kg' },
    exercises: {
      'press-inclinado': ex('Press inclinado con mancuernas', 'Pecho', 3, 6, 8, 2.5, 120, 'Anota el peso de una mancuerna'),
      'apertura-maquina': ex('Apertura en máquina (pec deck)', 'Pecho', 3, 6, 8, 5, 90),
      'press-maquina': ex('Press plano en máquina', 'Pecho', 3, 6, 8, 5, 120),
      'press-militar': ex('Press militar', 'Hombro', 4, 6, 8, 2.5, 120),
      'laterales-polea': ex('Elevaciones laterales en polea', 'Hombro', 3, 6, 8, 2.5, 60, 'Anota el peso y las repeticiones de un lado'),
      'triceps-nuca': ex('Extensión tras nuca en polea', 'Tríceps', 3, 6, 8, 2.5, 75, 'Agarre triángulo'),
      'triceps-unilateral': ex('Extensión de tríceps unilateral en polea alta', 'Tríceps', 3, 6, 8, 2.5, 60, 'Anota el peso y las repeticiones de un lado'),
      'jalon-neutro': ex('Jalón al pecho con agarre neutro', 'Espalda', 3, 6, 8, 5, 120),
      'remo-landmine': ex('Remo landmine con agarre cerrado', 'Espalda', 3, 6, 8, 5, 120, 'Anota solo los discos'),
      'remo-unilateral': ex('Remo unilateral en máquina', 'Espalda', 3, 6, 8, 5, 90, 'Anota el peso y las repeticiones de un lado'),
      'pullover-polea': ex('Pullover en polea', 'Espalda', 3, 6, 8, 2.5, 75),
      'posterior-polea': ex('Hombro posterior en polea unilateral', 'Hombro', 4, 6, 8, 2.5, 60, 'Anota el peso y las repeticiones de un lado'),
      'martillo-cuerda': ex('Curl martillo con cuerda en polea', 'Bíceps', 3, 6, 8, 2.5, 75),
      'curl-bayesian': ex('Curl bayesian en polea unilateral', 'Bíceps', 3, 6, 8, 2.5, 60, 'Codo detrás de la espalda. Anota un lado'),
      'curl-predicador': ex('Curl predicador', 'Bíceps', 3, 6, 8, 2.5, 75, 'Brazo apoyado en el banco'),
      'hack': ex('Sentadilla hack', 'Cuádriceps', 3, 6, 8, 5, 150, 'Anota solo los discos'),
      'extension-cuadriceps': ex('Extensión de cuádriceps', 'Cuádriceps', 4, 6, 8, 5, 90),
      'curl-femoral': ex('Curl femoral en máquina', 'Femoral', 4, 6, 8, 5, 90, 'Llevando las piernas hacia abajo'),
      'aductores': ex('Aductores en máquina', 'Aductores', 4, 6, 8, 5, 75, 'Cerrando las piernas'),
      'pantorrilla-prensa': ex('Pantorrilla en prensa', 'Pantorrilla', 4, 6, 8, 5, 60, 'Sube las puntas y baja lento'),
    },
    routines: [
      { id: 'pecho', name: 'Pecho', items: ['press-inclinado', 'apertura-maquina', 'press-maquina', 'press-militar', 'laterales-polea', 'triceps-nuca', 'triceps-unilateral'].map(e => ({ ex: e })) },
      { id: 'espalda', name: 'Espalda', items: ['jalon-neutro', 'remo-landmine', 'remo-unilateral', 'pullover-polea', 'posterior-polea', 'martillo-cuerda', 'curl-bayesian', 'curl-predicador'].map(e => ({ ex: e })) },
      { id: 'pierna', name: 'Pierna', items: [...['hack', 'extension-cuadriceps', 'curl-femoral', 'aductores'].map(e => ({ ex: e })), { ex: 'pantorrilla-prensa', optional: true }] },
      { id: 'pecho-espalda', name: 'Pecho y espalda', items: ['press-inclinado', 'apertura-maquina', 'press-maquina', 'jalon-neutro', 'remo-landmine', 'remo-unilateral', 'pullover-polea'].map(e => ({ ex: e })) },
      { id: 'brazo', name: 'Brazo', items: ['press-militar', 'laterales-polea', 'posterior-polea', 'triceps-nuca', 'triceps-unilateral', 'martillo-cuerda', 'curl-bayesian', 'curl-predicador'].map(e => ({ ex: e })) },
    ],
    sessions: [],
    deleted: [],      // ids de sesiones borradas (para que no revivan al sincronizar)
    bodyweight: {},   // { '2026-01-31': { kg, at } }
    deloads: {},      // { lunesDeLaSemana: { on, at } }
    snooze: 0,
    active: null,
  };
}
