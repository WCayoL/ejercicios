// Copia opcional en la nube: un Gist secreto de GitHub con el historial en JSON.
// El token vive solo en este navegador; nunca va dentro del respaldo ni del repositorio.
import { merge, sanitize } from './coach.js';

const FILE = 'carga-gym.json';
const KEY = 'carga-gym-sync';

export const getSync = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const setSync = v => v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY);

// Lo que se exporta: todo menos el entrenamiento a medias.
export const toBackup = state => { const { active, ...rest } = state; return JSON.stringify({ app: 'carga-gym', ...rest }); };

async function gh(path, token, opts = {}) {
  let r;
  try {
    r = await fetch('https://api.github.com' + path, { ...opts, cache: 'no-store', headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } });
  } catch { throw new Error('Sin conexión con GitHub. Tus datos siguen guardados en este dispositivo.'); }
  if (r.status === 401) throw new Error('GitHub rechazó el token. Puede estar vencido o mal copiado.');
  if (r.status === 403 || r.status === 404) throw new Error('El token no tiene permiso para Gists, o el Gist ya no existe.');
  if (!r.ok) throw new Error(`GitHub respondió con un error (${r.status}).`);
  return r.json();
}

async function findGist(token) {
  for (let page = 1; page <= 10; page++) {
    const list = await gh(`/gists?per_page=100&page=${page}`, token);
    const hit = list.find(g => g.files[FILE]);
    if (hit) return hit.id;
    if (list.length < 100) return null;
  }
  return null;
}

// getState/apply se llaman después de cada espera para no pisar cambios hechos mientras tanto.
export async function syncNow(getState, apply, base) {
  const cfg = getSync();
  if (!cfg.token) return false;
  const id = cfg.gist || await findGist(cfg.token);
  if (id) {
    const g = await gh(`/gists/${id}`, cfg.token);
    const f = g.files[FILE];
    if (f) {
      const text = f.truncated ? await (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content;
      apply(merge(getState(), sanitize(JSON.parse(text), base())));
    }
  }
  const body = JSON.stringify({ description: 'Carga: historial de entrenamiento', ...(id ? {} : { public: false }), files: { [FILE]: { content: toBackup(getState()) } } });
  const saved = await gh(id ? `/gists/${id}` : '/gists', cfg.token, { method: id ? 'PATCH' : 'POST', body });
  if (getSync().token === cfg.token) setSync({ token: cfg.token, gist: saved.id, last: Date.now() });
  return true;
}
