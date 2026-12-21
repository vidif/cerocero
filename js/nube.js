/**
 * CERO · Conexión con el servidor en línea (Google Apps Script).
 * - Sesión guardada en este dispositivo (token; nunca la contraseña).
 * - Guardado automático en la nube unos segundos después de cada cambio.
 * - Si no hay internet, los datos quedan en el teléfono y se suben al volver la conexión.
 */
import { API_URL } from './config.js';

const KS = 'cero.sesion.v1';
const kBase = (u) => `cero.nube.base.${u}`;
const kPend = (u) => `cero.nube.pendiente.${u}`;
const kEnviado = (u) => `cero.nube.enviado.${u}`; // huellas de lo último que este teléfono intentó subir
const enviados = (u) => { try { return JSON.parse(get(kEnviado(u)) || '[]'); } catch { return []; } };
const anotarEnvio = (u, h) => set(kEnviado(u), JSON.stringify([h, ...enviados(u).filter((x) => x !== h)].slice(0, 8)));

/** Huella corta de un texto (para saber si la copia de la nube es la que subió este mismo teléfono). */
function huella(txt) { let h = 5381; for (let i = 0; i < txt.length; i++) h = ((h << 5) + h + txt.charCodeAt(i)) | 0; return String(h >>> 0) + ':' + txt.length; }

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };

const enMarco = () => { try { return window.top !== window.self; } catch { return true; } };

/** La versión en línea solo se usa en el sitio publicado (no dentro de la vista previa de Claude). */
export const activa = () => !!API_URL && !enMarco();

export function sesion() {
  try { return JSON.parse(get(KS)); } catch { return null; }
}
export function setSesion(s) { set(KS, s ? JSON.stringify(s) : null); }

export const ganchos = { sesionTerminada: null, conflicto: null, datos: null, resumen: null };

let estado = 'ok';
const ESTADOS = {
  ok: ['Guardado en tu cuenta', 'ok'],
  guardando: ['Guardando…', 'guardando'],
  pendiente: ['Sin conexión: guardado en este teléfono', 'pendiente'],
  error: ['No se pudo guardar en tu cuenta', 'error'],
  conflicto: ['Hay cambios desde otro dispositivo', 'error'],
};
export const estadoActual = () => estado;
export function pintarEstado() {
  const el = document.getElementById('nube-estado');
  if (!el) return;
  const [txt, cls] = ESTADOS[estado] || ESTADOS.ok;
  el.className = `nube ${cls}`;
  el.title = txt;
  el.querySelector('.nube-t').textContent = txt;
}
function cambiarEstado(e) { estado = e; pintarEstado(); }

export async function api(accion, payload = {}) {
  const s = sesion();
  let r;
  try {
    r = await fetch(API_URL, {
      method: 'POST',
      // text/plain evita la verificación previa (CORS) que Apps Script no responde.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ accion, token: s?.token, ...payload }),
      redirect: 'follow',
    });
  } catch {
    return { ok: false, red: true, error: 'No hay conexión con el servidor. Revisa tu internet.' };
  }
  let j;
  try { j = await r.json(); } catch { return { ok: false, red: true, error: 'El servidor no respondió bien. Intenta en un momento.' }; }
  if (!j.ok && j.codigo === 'sesion' && accion !== 'entrar') {
    setSesion(null);
    ganchos.sesionTerminada?.(j.error);
  }
  return j;
}

/* ----------------------------- Sincronización ----------------------------- */

export const base = () => { const s = sesion(); return s ? get(kBase(s.usuario)) : null; };
export const setBase = (v) => { const s = sesion(); if (s) set(kBase(s.usuario), v); };
export const pendiente = () => { const s = sesion(); return !!(s && get(kPend(s.usuario))); };
const setPendiente = (v) => { const s = sesion(); if (s) set(kPend(s.usuario), v ? '1' : null); };

let timer = null;
let enCurso = null;

/** Se llama después de cada guardado local: sube a la nube 1.5 s después del último cambio. */
export function programarGuardado() {
  if (!activa() || !sesion()) return;
  setPendiente(true);
  cambiarEstado('guardando');
  clearTimeout(timer);
  timer = setTimeout(() => guardarAhora(), 1500);
}

export async function guardarAhora({ forzar = false } = {}) {
  if (!activa() || !sesion() || !ganchos.datos) return { ok: false };
  if (enCurso) { await enCurso; }
  const trabajo = (async () => {
    cambiarEstado('guardando');
    const datos = ganchos.datos();
    const u = sesion().usuario;
    anotarEnvio(u, huella(JSON.stringify(datos))); // se anota antes de enviar: si se pierde la respuesta, igual lo reconocemos
    let j = await api('guardar', { datos, resumen: ganchos.resumen?.() || {}, base: base(), forzar });
    if (j.conflicto && !forzar) {
      // Falsa alarma frecuente en el celular: la app se cerró justo mientras guardaba y no recibió la confirmación.
      // Si lo que hay en la nube es exactamente lo último que subió ESTE teléfono, no es otro dispositivo: se sigue solo.
      const c = await api('cargar');
      if (c.ok && c.datos && enviados(u).includes(huella(JSON.stringify(c.datos)))) {
        setBase(c.actualizado);
        j = await api('guardar', { datos, resumen: ganchos.resumen?.() || {}, base: c.actualizado });
      }
    }
    if (j.ok) { setBase(j.actualizado); setPendiente(false); cambiarEstado('ok'); }
    else if (j.conflicto) { cambiarEstado('conflicto'); ganchos.conflicto?.(); }
    else if (j.red) cambiarEstado('pendiente');
    else cambiarEstado('error');
    return j;
  })();
  enCurso = trabajo;
  try { return await trabajo; } finally { enCurso = null; }
}

/** Al volver el internet, sube lo que quedó pendiente. */
export function escucharConexion() {
  window.addEventListener('online', () => { if (pendiente()) guardarAhora(); });
}
