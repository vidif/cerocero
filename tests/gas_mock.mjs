/**
 * Simulador mínimo de Google Apps Script para probar servidor/Code.gs en Node.
 * Implementa solo lo que usa el script: SpreadsheetApp (hojas en memoria), Utilities,
 * CacheService, LockService y ContentService.
 */
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import vm from 'node:vm';

class Hoja {
  constructor(nombre) { this.nombre = nombre; this.filas = []; }
  getLastRow() { return this.filas.length; }
  getLastColumn() { return this.filas.reduce((m, r) => Math.max(m, r.length), 0); }
  appendRow(r) { this.filas.push(r.map((v) => (v === undefined ? '' : v))); }
  setFrozenRows() {}
  getMaxRows() { return 1000; }
  getMaxColumns() { return 26; }
  deleteRow(n) { this.filas.splice(n - 1, 1); }
  getRange(r, c, nr = 1, nc = 1) {
    const h = this;
    return {
      setFontWeight() { return this; },
      setNumberFormat() { return this; },
      getValues() {
        const out = [];
        for (let i = 0; i < nr; i++) {
          const fila = h.filas[r - 1 + i] || [];
          const o = [];
          for (let j = 0; j < nc; j++) o.push(fila[c - 1 + j] ?? '');
          out.push(o);
        }
        return out;
      },
      setValues(vals) {
        vals.forEach((fila, i) => {
          const dest = h.filas[r - 1 + i] || (h.filas[r - 1 + i] = []);
          fila.forEach((v, j) => { dest[c - 1 + j] = v; });
        });
        return this;
      },
      setValue(v) { const dest = h.filas[r - 1] || (h.filas[r - 1] = []); dest[c - 1] = v; return this; },
      clearContent() { const dest = h.filas[r - 1]; if (dest) for (let j = 0; j < nc; j++) dest[c - 1 + j] = ''; return this; },
    };
  }
}

export function crearServidor() {
  const hojas = new Map();
  const ss = {
    getSheetByName: (n) => hojas.get(n) || null,
    insertSheet: (n) => { const h = new Hoja(n); hojas.set(n, h); return h; },
    getSheets: () => [...hojas.values()],
    deleteSheet: (h) => hojas.delete(h.nombre),
  };
  const cache = new Map();
  const ctx = {
    SpreadsheetApp: { getActive: () => ss },
    Utilities: {
      getUuid: () => randomUUID(),
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, v) => [...createHash('sha256').update(String(v), 'utf8').digest()].map((b) => (b > 127 ? b - 256 : b)),
    },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (t) => ({ texto: t, setMimeType() { return this; } }),
    },
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('../servidor/Code.gs', import.meta.url), 'utf8'), ctx);
  vm.runInContext('instalar()', ctx);
  const llamar = (payload) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(payload) } }).texto);
  return { llamar, hojas, ctx };
}
