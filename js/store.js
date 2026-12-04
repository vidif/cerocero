/**
 * CERO · Persistencia local (prototipo).
 * IMPORTANTE: localStorage NO es cifrado ni seguridad comercial. Sirve para el
 * prototipo en un solo dispositivo. La v1.0 requiere backend seguro.
 * Datos reales y de demostración viven en claves separadas.
 */
import { emptyDataset, migrate, validateDataset } from './schema.js';

const KEYS = { real: 'cero.datos.real.v1', demo: 'cero.datos.demo.v1', modo: 'cero.modo', backup: 'cero.datos.real.respaldo' };

function safeGet(k) {
  try { return localStorage.getItem(k); } catch { return null; }
}
function safeSet(k, v) {
  try { localStorage.setItem(k, v); return true; } catch { return false; }
}
function safeDel(k) {
  try { localStorage.removeItem(k); } catch { /* sin almacenamiento */ }
}

export function getModo() {
  return safeGet(KEYS.modo) || null;
}
export function setModo(m) {
  safeSet(KEYS.modo, m);
}

export function load(modo) {
  const raw = safeGet(KEYS[modo]);
  if (!raw) return null;
  try {
    return migrate(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function save(modo, data) {
  data.modo = modo;
  return safeSet(KEYS[modo], JSON.stringify(data));
}

export function audit(data, accion, detalle = {}) {
  data.auditoria = data.auditoria || [];
  data.auditoria.push({ fecha: new Date().toISOString(), accion, ...detalle });
  if (data.auditoria.length > 500) data.auditoria = data.auditoria.slice(-500);
}

export function exportJSON(data) {
  return JSON.stringify({ ...data, exportadoEn: new Date().toISOString() }, null, 2);
}

/** Importa validando. Respalda los datos reales actuales antes de reemplazar. */
export function importJSON(texto) {
  let obj;
  try { obj = JSON.parse(texto); } catch { return { ok: false, errores: ['El archivo no es JSON válido.'] }; }
  const v = validateDataset(obj);
  if (!v.ok) return v;
  const actual = safeGet(KEYS.real);
  if (actual) safeSet(KEYS.backup, actual);
  const data = migrate(obj);
  data.modo = 'real';
  save('real', data);
  return { ok: true, data };
}

export function restoreBackup() {
  const b = safeGet(KEYS.backup);
  if (!b) return false;
  safeSet(KEYS.real, b);
  return true;
}

export function hasBackup() {
  return !!safeGet(KEYS.backup);
}

export function wipe(modo) {
  if (modo === 'real') {
    const actual = safeGet(KEYS.real);
    if (actual) safeSet(KEYS.backup, actual);
  }
  safeDel(KEYS[modo]);
}

export function fresh() {
  return emptyDataset();
}
