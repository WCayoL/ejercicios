// Ejecutar con: node --test tests/sync.test.mjs   (simula GitHub, no usa la red)
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../data.js';
import { demoState } from '../demo.js';

const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
let gists = [], status = 200;
globalThis.fetch = async (url, o = {}) => {
  const reply = (d, s = status) => ({ ok: s < 300, status: s, json: async () => structuredClone(d), text: async () => d });
  if (url.startsWith('raw:')) return reply(gists[0].files['carga-gym.json'].content);
  if (status !== 200) return reply({});
  const id = url.match(/gists\/(\w+)/)?.[1], g = gists.find(x => x.id === id);
  if (o.method === 'POST') { const b = JSON.parse(o.body); assert.equal(b.public, false); gists.push({ id: 'g1', files: b.files }); return reply(gists[0]); }
  if (o.method === 'PATCH') { g.files = { ...g.files, ...JSON.parse(o.body).files }; return reply(g); }
  if (!id) return reply(gists);
  const f = g.files['carga-gym.json'];
  return reply({ ...g, files: { 'carga-gym.json': g.big ? { truncated: true, content: f.content.slice(0, 50), raw_url: 'raw:x' } : f } });
};
const { syncNow, setSync, getSync } = await import('../sync.js');
const device = async st => { const d = { state: st }; await syncNow(() => d.state, s => { d.state = s; }, defaultState); return d.state; };

test('dos dispositivos terminan con el mismo historial, sin subir el token', async () => {
  const pc = demoState(Date.now(), 3); pc.configAt = 5; pc.settings.goal = 5;
  setSync({ token: 'prueba' }); await device(pc);
  assert.ok(!gists[0].files['carga-gym.json'].content.includes('prueba'));
  setSync({ token: 'prueba' }); // teléfono nuevo: encuentra el Gist solo
  const phone = await device(defaultState());
  assert.equal(phone.sessions.length, pc.sessions.length); assert.equal(phone.settings.goal, 5); assert.equal(gists.length, 1);
});
test('historial grande: lee el archivo completo', async () => {
  gists[0].big = true; assert.ok((await device(defaultState())).sessions.length > 0);
});
test('token rechazado: avisa y no pierde datos', async () => {
  status = 401; const st = demoState(Date.now(), 1), n = st.sessions.length;
  await assert.rejects(() => device(st), /token/); assert.equal(st.sessions.length, n); assert.equal(getSync().token, 'prueba');
});
