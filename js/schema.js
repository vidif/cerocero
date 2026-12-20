/**
 * CERO · Esquema de datos, validación y migraciones (v0.1)
 * Toda entidad tiene: id estable, creado, actualizado y version.
 * Importes en centavos enteros. Fechas 'AAAA-MM-DD'.
 */
import { isValidISO, FRECUENCIAS } from './engine.js';

export const SCHEMA_VERSION = 1;
export const APP_ID = 'cero';

export function uid(prefix = 'id') {
  const r = (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${r}`;
}

export function emptyDataset() {
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    modo: 'real',
    consentimiento: null,
    perfil: {
      nombre: '',
      moneda: 'MXN',
      zonaHoraria: (globalThis.Intl && Intl.DateTimeFormat().resolvedOptions().timeZone) || 'America/Mexico_City',
      fechaInicial: null,
      saldoInicial: null,
      reservaProtegida: 0,
      horizonteMeses: 60,
      nivelPresupuesto: 'habitual',
      escenario: 'conservador',
      habilidades: '',
      horasLibresSemana: null,
      conciliadoEn: null,
      avisos: { anticipacion: 3, navegador: false },
    },
    deudas: [],
    ingresos: [],
    gastos: [],
    transacciones: [],
    misiones: [],
    creditos: [],
    metas: [],
    auditoria: [],
  };
}

const isInt = (v) => Number.isInteger(v);
const isIntOrNull = (v) => v === null || v === undefined || Number.isInteger(v);
const isStr = (v) => typeof v === 'string';
const okRec = (r) => r && FRECUENCIAS[r.freq] !== undefined && isValidISO(r.inicio)
  && (r.fin === undefined || r.fin === null || r.fin === '' || isValidISO(r.fin))
  && (r.veces === undefined || r.veces === null || (isInt(r.veces) && r.veces > 0))
  && (r.freq !== 'fechas' || (Array.isArray(r.fechas) && r.fechas.length > 0 && r.fechas.length <= 500 && r.fechas.every(isValidISO)))
  && (r.montos === undefined || (r.montos && typeof r.montos === 'object' && Object.entries(r.montos).every(([f, m]) => isValidISO(f) && isInt(m) && m > 0)));

/** Valida un dataset completo (para importar). Devuelve { ok, errores[] }. */
export function validateDataset(d) {
  const e = [];
  if (!d || typeof d !== 'object') return { ok: false, errores: ['El archivo no contiene un objeto válido.'] };
  if (d.app !== APP_ID) e.push('El archivo no es un respaldo de CERO.');
  if (!isInt(d.schemaVersion) || d.schemaVersion > SCHEMA_VERSION) e.push('Versión de datos no compatible.');
  if (!d.perfil || typeof d.perfil !== 'object') e.push('Falta el perfil.');
  else {
    if (d.perfil.fechaInicial !== null && d.perfil.fechaInicial !== undefined && !isValidISO(d.perfil.fechaInicial)) e.push('Fecha inicial inválida.');
    if (!isIntOrNull(d.perfil.saldoInicial)) e.push('Saldo inicial debe estar en centavos enteros.');
    if (!isIntOrNull(d.perfil.reservaProtegida)) e.push('Reserva debe estar en centavos enteros.');
  }
  for (const k of ['deudas', 'ingresos', 'gastos', 'transacciones', 'misiones']) {
    if (!Array.isArray(d[k])) e.push(`"${k}" debe ser una lista.`);
  }
  if (e.length) return { ok: false, errores: e };

  d.deudas.forEach((x, i) => {
    if (!isStr(x.id) || !isStr(x.alias)) e.push(`Deuda ${i + 1}: falta id o alias.`);
    if (!isIntOrNull(x.cuota)) e.push(`Deuda ${i + 1}: cuota no es entero en centavos.`);
    if (!isIntOrNull(x.saldoCapital)) e.push(`Deuda ${i + 1}: saldo no es entero en centavos.`);
    if (!isIntOrNull(x.recargo)) e.push(`Deuda ${i + 1}: recargo inválido.`);
    if (x.calendario === 'tabla') {
      if (!Array.isArray(x.tabla) || x.tabla.some((r) => !isValidISO(r.fecha) || !isInt(r.monto))) e.push(`Deuda ${i + 1}: tabla contractual inválida.`);
    } else if (!okRec(x.rec)) e.push(`Deuda ${i + 1}: calendario inválido.`);
    if (x.recargos !== undefined && !(x.recargos && typeof x.recargos === 'object' && Object.entries(x.recargos).every(([f, m]) => isValidISO(f) && isInt(m) && m >= 0))) e.push(`Deuda ${i + 1}: recargos inválidos.`);
    if (x.calendario === 'revolvente' && (!(Number(x.tasaAnual) >= 0) || !isInt(x.saldoCapital))) e.push(`Deuda ${i + 1}: tarjeta sin saldo o tasa.`);
  });
  d.ingresos.forEach((x, i) => {
    if (!isStr(x.id) || !isStr(x.fuente) || !isInt(x.monto)) e.push(`Ingreso ${i + 1}: datos incompletos.`);
    if (!['confirmado', 'estimado', 'potencial'].includes(x.certeza)) e.push(`Ingreso ${i + 1}: certeza inválida.`);
    if (!okRec(x.rec)) e.push(`Ingreso ${i + 1}: calendario inválido.`);
  });
  d.gastos.forEach((x, i) => {
    if (!isStr(x.id) || !isStr(x.nombre) || !isIntOrNull(x.habitual) || !isIntOrNull(x.minimo)) e.push(`Gasto ${i + 1}: datos incompletos.`);
    if (!okRec(x.rec)) e.push(`Gasto ${i + 1}: calendario inválido.`);
  });
  d.transacciones.forEach((x, i) => {
    if (!isStr(x.id) || !isValidISO(x.fecha) || !isInt(x.monto)) e.push(`Movimiento ${i + 1}: datos inválidos.`);
  });
  if (d.metas !== undefined && !Array.isArray(d.metas)) e.push('"metas" debe ser una lista.');
  (Array.isArray(d.metas) ? d.metas : []).forEach((x, i) => {
    if (!isStr(x.id) || !isStr(x.nombre) || !isInt(x.monto)) e.push(`Meta ${i + 1}: datos inválidos.`);
    if (x.fechaDeseada && !isValidISO(x.fechaDeseada)) e.push(`Meta ${i + 1}: fecha deseada inválida.`);
  });
  if (d.creditos !== undefined && !Array.isArray(d.creditos)) e.push('"creditos" debe ser una lista.');
  (Array.isArray(d.creditos) ? d.creditos : []).forEach((x, i) => {
    if (!isStr(x.id) || !isStr(x.proveedor) || !isValidISO(x.fechaRecepcion) || !isInt(x.montoRecibido) || !isInt(x.cuota)) e.push(`Préstamo ${i + 1}: datos inválidos.`);
    if (!okRec(x.rec)) e.push(`Préstamo ${i + 1}: calendario inválido.`);
    if (!isIntOrNull(x.liquidacion)) e.push(`Préstamo ${i + 1}: liquidación inválida.`);
  });
  d.misiones.forEach((x, i) => {
    if (!isStr(x.id) || !isInt(x.objetivo) || !isValidISO(x.fechaLimite)) e.push(`Misión ${i + 1}: datos inválidos.`);
  });
  return { ok: e.length === 0, errores: e };
}

/** Migraciones futuras: v1 → v2, etc. Hoy solo completa campos faltantes. */
export function migrate(d) {
  const base = emptyDataset();
  const out = { ...base, ...d, perfil: { ...base.perfil, ...(d.perfil || {}) } };
  for (const k of ['deudas', 'ingresos', 'gastos', 'transacciones', 'misiones', 'creditos', 'metas', 'auditoria']) out[k] = Array.isArray(d[k]) ? d[k] : [];
  // Renta tiene su propio rubro: los gastos llamados «Renta» que estaban en Servicios o Vivienda pasan a Renta (una sola vez).
  if (!out.perfil.migRenta) {
    out.gastos = out.gastos.map((g) => (esRenta(g.nombre) && ['servicios', 'vivienda'].includes(g.categoria) ? { ...g, categoria: 'renta' } : g));
    out.perfil = { ...out.perfil, migRenta: true };
  }
  out.schemaVersion = SCHEMA_VERSION;
  return out;
}

/** Texto que indica renta (de casa o de local). */
export const esRenta = (t) => /\brenta\b|\balquiler\b/i.test(String(t || ''));

export const TIPOS_DEUDA = {
  tarjeta: 'Tarjeta de crédito',
  personal: 'Préstamo personal',
  nomina: 'Crédito de nómina',
  app: 'Aplicación digital',
  familiar: 'Familiar o conocido',
  plazos: 'Compras a plazos',
  tanda: 'Tanda',
  otro: 'Otro compromiso',
};

/** Texto que indica un suplemento (Herbalife, proteína, vitaminas…). */
export const esSuplemento = (t) => /herbalife|suplement|prote[ií]na|vitamina|batido|col[aá]geno|omega/i.test(String(t || ''));

export const CATEGORIAS_GASTO = {
  renta: 'Renta', vivienda: 'Vivienda', alimentacion: 'Alimentación', transporte: 'Transporte laboral', servicios: 'Servicios',
  salud: 'Salud (consulta, medicinas)', suplementos: 'Suplementos (Herbalife, proteína, vitaminas)', dependientes: 'Dependientes', educacion: 'Educación esencial', seguros: 'Seguros',
  mantenimiento: 'Mantenimiento', viajes: 'Viajes', contingencia: 'Contingencia', negocio: 'Negocio (renta de local, insumos, servicios del negocio)', discrecional: 'Discrecional',
};
