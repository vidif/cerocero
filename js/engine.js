/**
 * CERO · Motor financiero determinista v0.1
 * -------------------------------------------------------------
 * Reglas fundamentales (ver docs/REGLAS_DE_CALCULO.md):
 *  - Todo importe se maneja en CENTAVOS ENTEROS (sin flotantes).
 *  - Las fechas son cadenas locales 'AAAA-MM-DD'; la aritmética se hace en UTC
 *    para que la zona horaria del dispositivo no mueva los días.
 *  - Orden intradía conservador: primero salidas, después entradas (salvo el depósito de un préstamo, que va primero).
 *    (No se supone que el ingreso llega antes del pago del mismo día.)
 *  - Este módulo es puro: no toca DOM, red ni almacenamiento. No usa IA.
 */

export const ENGINE_VERSION = '0.1.0';

/* ============================== Dinero ============================== */

/** Convierte "1,234.50", "1234.5", 1234.5 → 123450 centavos. null si es inválido. */
export function toCents(input) {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    return Math.round(input * 100);
  }
  const s = String(input).trim().replace(/[$\s]/g, '').replace(/,/g, '');
  if (s === '') return null;
  if (!/^-?\d+(\.\d{0,2})?$/.test(s)) return null;
  const neg = s.startsWith('-');
  const [ent, dec = ''] = s.replace('-', '').split('.');
  const cents = parseInt(ent, 10) * 100 + parseInt((dec + '00').slice(0, 2), 10);
  return neg ? -cents : cents;
}

export function fromCents(c) {
  return (c / 100).toFixed(2);
}

export function formatMoney(cents, currency = 'MXN') {
  if (cents === null || cents === undefined) return '—';
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency, minimumFractionDigits: 2 }).format(cents / 100);
}

/* ============================== Fechas ============================== */

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidISO(s) {
  if (typeof s !== 'string' || !ISO_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate(); // m es 1..12
}

function toUTC(s) {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(s, n) {
  return fromUTC(toUTC(s) + n * 86400000);
}

export function daysBetween(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}

/** Suma meses conservando el día ancla y recortando a fin de mes (31 → 30/29/28). */
export function addMonthsClamped(s, n, anchorDay) {
  const [y, m, d] = s.split('-').map(Number);
  const day = anchorDay ?? d;
  const total = (y * 12 + (m - 1)) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const nd = Math.min(day, daysInMonth(ny, nm));
  return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}

export function todayLocal(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/* ============================ Recurrencias ============================ */

export const FRECUENCIAS = {
  unica: 'Una sola vez',
  fechas: 'Fechas que yo elijo',
  diaria: 'Diaria',
  semanal: 'Semanal',
  cada14: 'Cada 14 días',
  quincenal: 'Quincenal (días fijos, ej. 15 y fin de mes)',
  mensual: 'Mensual',
  bimestral: 'Bimestral (cada 2 meses)',
  trimestral: 'Trimestral (cada 3 meses)',
  semestral: 'Semestral (cada 6 meses)',
  anual: 'Anual (aguinaldo, predial, seguros…)',
};

/**
 * Expande una recurrencia en fechas reales dentro de [desde, hasta].
 * rec = { freq, inicio, fin?, veces?, dia1?, dia2? }
 *  - `veces` cuenta ocurrencias desde `inicio` (recurrencia finita).
 *  - quincenal: dia1 (por defecto 15) y dia2 (por defecto 'fin' = último día).
 *  - mensual / bimestral: día ancla = día de `inicio`, recortado a fin de mes.
 *  - fechas: lista libre `fechas` (ISO); se paga el mismo monto en cada una. `inicio` = la primera.
 */
export function expandRecurrence(rec, desde, hasta) {
  const out = [];
  if (!rec || !isValidISO(rec.inicio)) return out;
  const fin = rec.fin && isValidISO(rec.fin) ? rec.fin : null;
  const veces = Number.isInteger(rec.veces) && rec.veces > 0 ? rec.veces : null;
  const limite = fin && fin < hasta ? fin : hasta;
  let n = 0;
  const push = (f) => {
    n++;
    if (f >= desde && f <= limite) out.push(f);
  };
  const stop = (f) => f > limite || (veces !== null && n >= veces);
  const SAFE = 20000;

  switch (rec.freq) {
    case 'fechas':
      for (const f of fechasDe(rec)) if (f >= desde && f <= limite) out.push(f);
      break;
    case 'unica':
      if (rec.inicio >= desde && rec.inicio <= limite) out.push(rec.inicio);
      break;
    case 'diaria':
    case 'semanal':
    case 'cada14': {
      const step = rec.freq === 'diaria' ? 1 : rec.freq === 'semanal' ? 7 : 14;
      let f = rec.inicio;
      for (let i = 0; i < SAFE && !stop(f); i++) { push(f); f = addDays(f, step); }
      break;
    }
    case 'mensual':
    case 'bimestral':
    case 'trimestral':
    case 'semestral':
    case 'anual': {
      const ancla = Number(rec.inicio.slice(8, 10));
      const paso = { mensual: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 }[rec.freq];
      for (let i = 0; i < SAFE; i++) {
        const f = addMonthsClamped(rec.inicio, i * paso, ancla);
        if (stop(f)) break;
        push(f);
      }
      break;
    }
    case 'quincenal': {
      const d1 = rec.dia1 === 'fin' ? 'fin' : Number(rec.dia1 || 15);
      const d2 = rec.dia2 === undefined || rec.dia2 === 'fin' || rec.dia2 === '' ? 'fin' : Number(rec.dia2);
      const [y0, m0] = rec.inicio.split('-').map(Number);
      const dayOf = (y, m, d) => (d === 'fin' ? daysInMonth(y, m) : Math.min(d, daysInMonth(y, m)));
      for (let i = 0; i < SAFE; i++) {
        const total = y0 * 12 + (m0 - 1) + i;
        const y = Math.floor(total / 12), m = (total % 12) + 1;
        const ds = [dayOf(y, m, d1), dayOf(y, m, d2)].sort((a, b) => a - b);
        const uniq = [...new Set(ds)];
        let cortar = false;
        for (const d of uniq) {
          const f = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          if (f < rec.inicio) continue;
          if (stop(f)) { cortar = true; break; }
          push(f);
        }
        if (cortar) break;
      }
      break;
    }
    default:
      break;
  }
  return out;
}

/** Última fecha de una recurrencia finita; null si no tiene fin definido. */
/** Fechas personalizadas, válidas, sin repetir y en orden. */
export function fechasDe(rec) {
  return [...new Set((rec?.fechas || []).filter(isValidISO))].sort();
}

export function lastOccurrence(rec) {
  if (!rec || !isValidISO(rec.inicio)) return null;
  if (rec.freq === 'unica') return rec.inicio;
  if (rec.freq === 'fechas') { const fs = fechasDe(rec); return fs.length ? fs[fs.length - 1] : null; }
  const veces = Number.isInteger(rec.veces) && rec.veces > 0 ? rec.veces : null;
  const fin = rec.fin && isValidISO(rec.fin) ? rec.fin : null;
  if (!veces && !fin) return null;
  const hasta = fin || addDays(rec.inicio, 366 * 60);
  const fechas = expandRecurrence({ ...rec }, rec.inicio, hasta);
  return fechas.length ? fechas[fechas.length - 1] : null;
}

/* ======================= Modelo y calendarios ======================= */

/**
 * Tarjeta revolvente: el saldo genera intereses cada mes (más IVA sobre intereses,
 * como se cobra en México) y tú eliges cuánto pagar. Calcula pago por pago hasta llegar a cero.
 * Supuestos: no haces compras nuevas con la tarjeta; tasa anual ÷ 12 por periodo mensual.
 */
export function revolvingSchedule(debt) {
  const saldo0 = Number.isInteger(debt.saldoCapital) ? debt.saldoCapital : null;
  const tasa = Number(debt.tasaAnual);
  const pago = Number.isInteger(debt.cuota) ? debt.cuota : 0;
  if (saldo0 === null || !(tasa >= 0) || pago <= 0 || !debt.rec || !isValidISO(debt.rec.inicio)) {
    return { pagos: [], interesTotal: 0, termina: false, valido: false };
  }
  const factor = (tasa / 100 / 12) * (debt.sinIva ? 1 : 1.16);
  const ancla = Number(debt.rec.inicio.slice(8, 10));
  const pagos = [];
  let saldo = saldo0, interesTotal = 0;
  for (let k = 0; k < 600 && saldo > 0; k++) {
    const interes = Math.round(saldo * factor);
    if (pago <= interes) return { pagos, interesTotal, termina: false, valido: true, pagoMinimoUtil: interes + 1 };
    const debe = saldo + interes;
    const monto = Math.min(pago, debe);
    saldo = debe - monto;
    interesTotal += interes;
    pagos.push({ fecha: addMonthsClamped(debt.rec.inicio, k, ancla), monto, interes, saldo });
  }
  return { pagos, interesTotal, termina: saldo <= 0, valido: true };
}

/** Fechas y montos de cuotas de una deuda (tabla manual, revolvente o recurrencia). */
/** Recargo o moratorio que se le cargó a una cuota en particular (debt.recargos = { fecha: centavos }). */
export function recargoDe(debt, fecha) {
  const r = debt?.recargos?.[fecha];
  return Number.isInteger(r) && r > 0 ? r : 0;
}

/** Cuotas de la deuda; si una cuota tiene recargo propio, su monto ya lo incluye (y se informa aparte). */
export function debtInstallments(debt, desde, hasta) {
  const base = cuotasBase(debt, desde, hasta);
  if (!debt.recargos || debt.calendario === 'revolvente') return base;
  return base.map((c) => { const r = recargoDe(debt, c.fecha); return r ? { ...c, monto: c.monto + r, base: c.monto, recargo: r } : c; });
}

function cuotasBase(debt, desde, hasta) {
  if (debt.corteEn && isValidISO(debt.corteEn)) {
    const tope = addDays(debt.corteEn, -1);
    if (tope < hasta) hasta = tope;
    if (hasta < desde) return [];
  }
  if (debt.calendario === 'revolvente') {
    return revolvingSchedule(debt).pagos.filter((p) => p.fecha >= desde && p.fecha <= hasta).map((p) => ({ fecha: p.fecha, monto: p.monto }));
  }
  if (debt.calendario === 'tabla') {
    return (debt.tabla || [])
      .filter((r) => isValidISO(r.fecha) && Number.isInteger(r.monto) && r.fecha >= desde && r.fecha <= hasta)
      .sort((a, b) => (a.fecha < b.fecha ? -1 : 1))
      .map((r) => ({ fecha: r.fecha, monto: r.monto }));
  }
  if (!Number.isInteger(debt.cuota) || debt.cuota <= 0) return [];
  // En «Fechas que yo elijo» una fecha puede tener su propio monto (por ejemplo, un primer pago distinto).
  const propio = debt.rec?.freq === 'fechas' ? (debt.rec.montos || {}) : {};
  return expandRecurrence(debt.rec, desde, hasta).map((fecha) => ({ fecha, monto: Number.isInteger(propio[fecha]) && propio[fecha] > 0 ? propio[fecha] : debt.cuota }));
}

/** Última cuota de la deuda; null si es indefinida. */
export function debtEndDate(debt) {
  if (debt.corteEn && isValidISO(debt.corteEn)) {
    const natural = debtEndDate({ ...debt, corteEn: null });
    return natural && natural < debt.corteEn ? natural : debt.corteEn; // se liquida ese día
  }
  if (debt.calendario === 'revolvente') {
    const r = revolvingSchedule(debt);
    return r.termina && r.pagos.length ? r.pagos[r.pagos.length - 1].fecha : null;
  }
  if (debt.calendario === 'tabla') {
    const fs = (debt.tabla || []).filter((r) => isValidISO(r.fecha)).map((r) => r.fecha).sort();
    return fs.length ? fs[fs.length - 1] : null;
  }
  return lastOccurrence(debt.rec);
}

/** Suma de cuotas pendientes desde `desde`. Es lo que falta PAGAR, no el capital. */
export function debtPendingTotal(debt, desde, pagadas = null, abonos = null) {
  const fin = debtEndDate(debt);
  if (!fin) return null;
  // Las cuotas que ya marcaste como pagadas no cuentan como pendientes; los abonos parciales se descuentan.
  return debtInstallments(debt, desde, fin).filter((c) => !pagadas || !pagadas.has(`${debt.id}|${c.fecha}`))
    .reduce((a, c) => a + c.monto - Math.min(c.monto, abonos?.get(`${debt.id}|${c.fecha}`) || 0), 0);
}

/** Monto del presupuesto según nivel, nunca debajo del mínimo protegido. */
export function budgetAmount(item, nivel) {
  const minimo = Number.isInteger(item.minimo) ? item.minimo : 0;
  const habitual = Number.isInteger(item.habitual) ? item.habitual : minimo;
  let elegido = habitual;
  if (nivel === 'optimizado') elegido = Number.isInteger(item.optimizado) ? item.optimizado : habitual;
  if (nivel === 'intensivo') elegido = minimo;
  return Math.max(elegido, minimo);
}

/** Qué certezas de ingreso entran en cada escenario. Lo potencial nunca entra en la base. */
export const CERTEZAS_POR_ESCENARIO = {
  conservador: ['confirmado'],
  probable: ['confirmado', 'estimado'],
};

const activo = (x) => !x.archivado;

/* ---------------- Pausa de deudas (simulación) ----------------
 * Pausar una deuda = «¿y si ya la hubiera pagado?». Mientras está en pausa no cuenta en la
 * proyección, la fecha de libertad, el mes a mes ni el calendario. Sus recordatorios de pago
 * SÍ siguen (la deuda real no se ha pagado). La pausa termina sola en pausa.hasta, o nunca si es null.
 */
let relojPausa = () => new Date().toISOString();
/** Para pruebas: fija la hora con que se revisan las pausas. */
export function setRelojPausa(fn) { relojPausa = fn || (() => new Date().toISOString()); }
export function enPausa(d) {
  if (!d || !d.pausa) return false;
  return !d.pausa.hasta || d.pausa.hasta > relojPausa();
}
/** Deudas en pausa ahora mismo. */
export function deudasEnPausa(data) { return (data.deudas || []).filter((d) => !d.archivado && enPausa(d)); }
const vigente = (x) => activo(x) && !enPausa(x);

/** ¿Una transacción real se aplica a la proyección vigente? */
export function transactionApplies(t, perfil) {
  if (!isValidISO(t.fecha)) return false;
  if (t.fecha > perfil.fechaInicial) return true;
  if (t.fecha < perfil.fechaInicial) return false;
  // Mismo día de la conciliación: solo si se registró después de conciliar.
  return !perfil.conciliadoEn || (t.creado || '') > perfil.conciliadoEn;
}

export const TIPOS_TRANSACCION = {
  utilidad_extra: { etiqueta: 'Utilidad adicional', signo: 1, cuentaParaMision: true },
  venta_articulo: { etiqueta: 'Venta de artículo prescindible', signo: 1, cuentaParaMision: true },
  gasto_evitado: { etiqueta: 'Gasto evitado', signo: 1, cuentaParaMision: true },
  gasto_imprevisto: { etiqueta: 'Gasto imprevisto', signo: -1, cuentaParaMision: false },
  financiamiento: { etiqueta: 'Dinero prestado (financiamiento)', signo: 1, cuentaParaMision: false },
  pago_deuda: { etiqueta: 'Pago de deuda realizado', signo: -1, cuentaParaMision: false },
  gasto_dia: { etiqueta: 'Gasto del día', signo: -1, cuentaParaMision: false },
  gasto_real: { etiqueta: 'Gasto planeado confirmado', signo: -1, cuentaParaMision: false },
  gasto_omitido: { etiqueta: 'Gasto planeado que no se hizo o se pospuso', signo: -1, cuentaParaMision: false },
};

/* ------------------- Gastos planeados: confirmar lo que pasó ------------------- */

/** Llave de una fecha planeada de un gasto. */
const claveGasto = (gastoId, fecha) => `${gastoId}|${fecha}`;

/** Confirmaciones de gastos planeados: realizados (con su monto real) y no hechos o pospuestos. */
export function resolucionesGasto(data) {
  const reales = new Map(), omitidos = new Map();
  for (const t of data.transacciones || []) {
    if (!t.gastoId || !isValidISO(t.fechaProgramada)) continue;
    if (t.tipo === 'gasto_real') reales.set(claveGasto(t.gastoId, t.fechaProgramada), t);
    else if (t.tipo === 'gasto_omitido') omitidos.set(claveGasto(t.gastoId, t.fechaProgramada), t);
  }
  return { reales, omitidos };
}

/**
 * Cómo se lleva el control de un gasto planeado:
 * - 'confirmar': se confirma cada fecha (renta, luz, internet, colegiatura…).
 * - 'sobre': se va registrando en Gasto diario (súper, comida, gasolina…); no pide confirmación.
 */
export function controlDe(data, g) {
  if (g.control === 'confirmar' || g.control === 'sobre') return g.control;
  if (g.categoria === 'renta') return 'confirmar'; // la renta es un pago fijo: se confirma, no se va gastando
  if (['alimentacion', 'transporte', 'discrecional'].includes(g.categoria)) return 'sobre';
  if ((data.transacciones || []).some((t) => t.tipo === 'gasto_dia' && t.gastoId === g.id)) return 'sobre';
  return 'confirmar';
}

/**
 * Gastos planeados cuya fecha ya llegó y que no has confirmado (solo los de control «confirmar»).
 * Mientras no se confirmen, el plan los sigue contando como hechos (no se vuelven optimistas).
 */
export function gastosPorConfirmar(data, hoy) {
  const ini = data.perfil?.fechaInicial;
  if (!isValidISO(ini) || !isValidISO(hoy)) return [];
  const nivel = data.perfil?.nivelPresupuesto || 'habitual';
  const desde = ini > addDays(hoy, -90) ? ini : addDays(hoy, -90);
  const { reales, omitidos } = resolucionesGasto(data);
  const out = [];
  for (const g of (data.gastos || []).filter((x) => !x.archivado)) {
    if (controlDe(data, g) !== 'confirmar') continue;
    const monto = budgetAmount(g, nivel);
    if (!monto) continue;
    for (const f of expandRecurrence(g.rec, desde, hoy)) {
      const k = claveGasto(g.id, f);
      if (reales.has(k)) continue;
      const o = omitidos.get(k);
      if (o && o.motivo !== 'despues') continue;
      if (o && o.motivo === 'despues') {
        if (o.fechaNueva > hoy) continue;
        out.push({ gasto: g, gastoId: g.id, nombre: g.nombre, fechaProgramada: f, fecha: o.fechaNueva, monto: monto + (o.recargo || 0), recargo: o.recargo || 0, pospuesto: true, dias: daysBetween(o.fechaNueva, hoy) });
        continue;
      }
      out.push({ gasto: g, gastoId: g.id, nombre: g.nombre, fechaProgramada: f, fecha: f, monto, recargo: 0, pospuesto: false, dias: daysBetween(f, hoy) });
    }
  }
  return out.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
}

/**
 * Plan contra real de cada gasto en un periodo: cuánto planeaste, cuánto se gastó de verdad,
 * cuántas fechas se confirmaron, no se hicieron o siguen pendientes, y una sugerencia de ajuste.
 */
export function planContraReal(data, { desde, hasta, hoy }) {
  const nivel = data.perfil?.nivelPresupuesto || 'habitual';
  const { reales, omitidos } = resolucionesGasto(data);
  const filas = [];
  for (const g of (data.gastos || []).filter((x) => !x.archivado)) {
    const monto = budgetAmount(g, nivel);
    if (!monto) continue;
    const control = controlDe(data, g);
    const occ = expandRecurrence(g.rec, desde, hasta);
    const planeado = occ.length * monto;
    let real = 0, confirmadas = 0, omitidas = 0, pendientes = 0, pospuestas = 0, recargos = 0;
    if (control === 'confirmar') {
      for (const f of occ) {
        const k = claveGasto(g.id, f);
        const r = reales.get(k), o = omitidos.get(k);
        if (r) { real += r.monto; confirmadas += 1; recargos += r.recargo || 0; }
        else if (o && o.motivo !== 'despues') omitidas += 1;
        else if (o && o.motivo === 'despues' && o.fechaNueva > hoy) pospuestas += 1;
        else if ((o?.fechaNueva || f) <= hoy) pendientes += 1;
      }
    } else {
      real = (data.transacciones || []).filter((t) => t.tipo === 'gasto_dia' && t.gastoId === g.id && t.fecha >= desde && t.fecha <= hasta).reduce((a, t) => a + t.monto, 0);
    }
    // Sugerencia: las últimas 3 confirmaciones salieron más de 10% arriba o abajo de lo planeado.
    let sugerencia = null;
    if (control === 'confirmar') {
      const ult = [...reales.values()].filter((t) => t.gastoId === g.id).sort((a, b) => (a.fechaProgramada < b.fechaProgramada ? 1 : -1)).slice(0, 3);
      if (ult.length === 3) {
        const prom = Math.round(ult.reduce((a, t) => a + (t.monto - (t.recargo || 0)), 0) / 3);
        if (ult.every((t) => t.monto - (t.recargo || 0) > monto * 1.1)) sugerencia = { tipo: 'subir', monto: prom, pct: Math.round((prom / monto - 1) * 100) };
        else if (ult.every((t) => t.monto - (t.recargo || 0) < monto * 0.9)) sugerencia = { tipo: 'bajar', monto: prom, pct: Math.round((1 - prom / monto) * 100) };
      }
    }
    if (!occ.length && !real) continue;
    // La diferencia compara solo lo que ya se sabe: en «confirmar», las fechas confirmadas; en «sobre», todo el periodo.
    const comparable = control === 'confirmar' ? confirmadas * monto : planeado;
    filas.push({ gasto: g, gastoId: g.id, nombre: g.nombre, control, monto, veces: occ.length, planeado, comparable, real, confirmadas, omitidas, pendientes, pospuestas, recargos, diferencia: real - comparable, sugerencia });
  }
  return filas.sort((a, b) => Math.abs(b.diferencia) - Math.abs(a.diferencia));
}

/* ----------------------------- Gastos del día ----------------------------- */

/** Categorías del registro rápido: [ícono, nombre]. */
export const CATEGORIAS_DIA = {
  super: ['🛒', 'Súper'], comida_fuera: ['🍽️', 'Comida fuera / restaurante'], tiendita: ['🏪', 'Tiendita'], antojos: ['🍩', 'Antojos'],
  transporte: ['🚗', 'Transporte / gasolina'], servicios: ['💡', 'Servicios (luz, agua, internet, gas)'], entretenimiento: ['🎬', 'Entretenimiento'], suscripciones: ['📺', 'Suscripciones'],
  celular: ['📱', 'Recarga / celular'], salud: ['💊', 'Salud (consulta, medicinas)'], suplementos: ['🥤', 'Suplementos'], hogar: ['🏠', 'Hogar'], ropa: ['👕', 'Ropa y cuidado personal'],
  regalos: ['🎁', 'Regalos'], mascotas: ['🐾', 'Mascotas'], viajes: ['✈️', 'Viajes (pasajes, hotel, casetas)'], negocio: ['💼', 'Negocio'], otro: ['✳️', 'Otro'],
};
/** Qué gastos planeados pueden ser el «sobre» de cada categoría del día (para sugerirlo). */
export const SOBRE_SUGERIDO = {
  super: ['alimentacion'], comida_fuera: ['discrecional'], tiendita: ['alimentacion'], antojos: ['discrecional'],
  transporte: ['transporte'], servicios: ['servicios'], entretenimiento: ['discrecional'], suscripciones: ['servicios', 'discrecional'], celular: ['servicios'],
  salud: ['salud'], suplementos: ['suplementos'], hogar: ['vivienda', 'mantenimiento'], ropa: ['discrecional'], regalos: ['discrecional'], mascotas: ['dependientes'], viajes: ['viajes', 'discrecional'], negocio: ['negocio'], otro: [],
};

const gastosDia = (data) => (data.transacciones || []).filter((t) => t.tipo === 'gasto_dia' && isValidISO(t.fecha) && Number.isInteger(t.monto) && t.monto > 0);

/** Gasto planeado al que se carga un gasto del día (solo si sigue activo). */
function sobreDe(data, t) {
  if (!t.gastoId) return null;
  const g = (data.gastos || []).find((x) => x.id === t.gastoId);
  return g && !g.archivado ? g : null;
}

/**
 * Periodo («ventana») del sobre que contiene una fecha: desde la ocurrencia planeada más reciente
 * hasta el día antes de la siguiente. Por ejemplo, súper semanal del sábado al viernes.
 */
/**
 * Control de gastos de un mes: qué ya se gastó, qué falta (con fecha) y qué falta confirmar.
 * Todo cuadra: plan del mes + ajustes = ya gastado + por confirmar + falta = así cierra el mes.
 * `mes` es 'AAAA-MM' (por defecto, el mes de hoy).
 */
export function estadoMesGastos(data, hoy, mes) {
  const vacio = { desde: null, hasta: null, mes: null, filas: new Map(), faltan: [], porConfirmarLista: [], ajustes: [], planeado: 0, confirmado: 0, pendiente: 0, porConfirmar: 0, proyectado: 0, diferencia: 0, hechos: 0, total: 0 };
  if (!isValidISO(hoy)) return vacio;
  const desde = (mes && /^\d{4}-\d{2}$/.test(mes) ? mes : hoy.slice(0, 7)) + '-01';
  const hasta = addDays(addMonthsClamped(desde, 1, 1), -1);
  const nivel = data.perfil?.nivelPresupuesto || 'habitual';
  const { reales, omitidos } = resolucionesGasto(data);
  const filas = new Map(), faltan = [], porConfirmarLista = [], ajustes = [];
  const tot = { planeado: 0, confirmado: 0, pendiente: 0, porConfirmar: 0 };
  const ajuste = (g, monto, motivo) => { if (monto) ajustes.push({ gastoId: g.id, nombre: g.nombre, monto, motivo }); };
  for (const g of (data.gastos || []).filter((x) => !x.archivado)) {
    const monto = budgetAmount(g, nivel);
    const control = controlDe(data, g);
    const occ = expandRecurrence(g.rec, desde, hasta);
    const planeado = occ.length * monto;
    const f = { control, monto, planeado, real: 0, pendiente: 0, porConfirmar: 0, hechas: 0, veces: occ.length, omitidas: 0, proxima: null, ultima: null, estado: 'nomes' };
    if (control === 'sobre') {
      f.real = gastosDia(data).filter((t) => t.gastoId === g.id && t.fecha >= desde && t.fecha <= hasta && transactionApplies(t, data.perfil)).reduce((a, t) => a + t.monto, 0);
      f.pendiente = Math.max(0, planeado - f.real);
      f.proxima = occ.find((x) => x >= hoy) || null;
      f.estado = occ.length || f.real ? 'sobre' : 'nomes';
      if (f.pendiente) faltan.push({ gastoId: g.id, nombre: g.nombre, fecha: f.proxima, monto: f.pendiente, sobre: true, planeado, usado: f.real });
      if (f.real > planeado) ajuste(g, f.real - planeado, planeado ? 'te pasaste de lo planeado' : 'gastaste sin tenerlo planeado este mes');
    } else {
      const fechas = occ.map((x) => ({ prog: x, delMes: true }));
      // Pagos de meses anteriores que pospusiste para este mes.
      for (const o of omitidos.values()) {
        if (o.gastoId === g.id && o.motivo === 'despues' && o.fechaProgramada < desde && o.fechaNueva >= desde && o.fechaNueva <= hasta && !reales.has(claveGasto(g.id, o.fechaProgramada))) fechas.push({ prog: o.fechaProgramada, delMes: false });
      }
      for (const { prog, delMes } of fechas) {
        const k = claveGasto(g.id, prog);
        const r = reales.get(k), o = omitidos.get(k);
        if (r) {
          f.real += r.monto; f.hechas += 1; if (!f.ultima || (r.fecha || prog) > f.ultima) f.ultima = r.fecha || prog;
          if (r.monto !== monto) ajuste(g, r.monto - monto, r.monto > monto ? 'costó más de lo planeado' : 'costó menos de lo planeado');
          continue;
        }
        if (o && o.motivo !== 'despues') { f.omitidas += 1; ajuste(g, -monto, 'no se hizo'); continue; }
        const fecha = o?.fechaNueva || prog;
        if (fecha > hasta) { ajuste(g, -monto, 'lo pasaste para otro mes'); continue; }
        const m = monto + (o?.recargo || 0);
        if (!delMes) ajuste(g, m, 'viene pospuesto del mes pasado');
        else if (o?.recargo) ajuste(g, o.recargo, 'recargo por pagarlo después');
        const item = { gastoId: g.id, nombre: g.nombre, fecha, fechaProgramada: prog, monto: m, pospuesto: !!o };
        if (fecha <= hoy) { f.porConfirmar += m; porConfirmarLista.push(item); }
        else { f.pendiente += m; faltan.push(item); if (!f.proxima || fecha < f.proxima) f.proxima = fecha; }
      }
      f.veces = fechas.length;
      if (!fechas.length) f.estado = 'nomes';
      else if (f.porConfirmar) f.estado = 'porconfirmar';
      else if (f.pendiente) f.estado = f.hechas ? 'parcial' : 'pendiente';
      else if (f.hechas) f.estado = 'hecho';
      else f.estado = 'omitido';
    }
    filas.set(g.id, f);
    tot.planeado += planeado; tot.confirmado += f.real; tot.pendiente += f.pendiente; tot.porConfirmar += f.porConfirmar;
  }
  const porFecha = (a, b) => String(a.fecha || '9').localeCompare(String(b.fecha || '9'));
  const proyectado = tot.confirmado + tot.pendiente + tot.porConfirmar;
  const lista = [...filas.values()].filter((x) => x.estado !== 'nomes');
  return {
    desde, hasta, mes: desde.slice(0, 7), filas, faltan: faltan.sort(porFecha), porConfirmarLista: porConfirmarLista.sort(porFecha), ajustes,
    ...tot, proyectado, diferencia: proyectado - tot.planeado, hechos: lista.filter((x) => x.estado === 'hecho').length, total: lista.length,
  };
}

export function ventanaSobre(g, fecha) {
  // Lo que gastas cuenta contra la siguiente fecha planeada (ese día o después):
  // por ejemplo, lo del súper del martes sale del súper planeado para el sábado.
  const occ = expandRecurrence(g.rec, addDays(fecha, -400), addDays(fecha, 400));
  let previa = null;
  for (const f of occ) {
    if (f >= fecha) return { desde: previa ? addDays(previa, 1) : null, hasta: f };
    previa = f;
  }
  return null;
}

/**
 * Lo que te pasaste de cada sobre: la parte de los gastos del día que excede lo planeado en su periodo.
 * Un gasto del día cargado a un sobre no se resta otra vez; solo su excedente afecta tu dinero.
 * Si el gasto cae antes de la primera fecha planeada, cuenta completo.
 */
export function excesosSobres(data, desde = '1900-01-01', hasta = '2999-12-31') {
  const nivel = data.perfil?.nivelPresupuesto || 'habitual';
  const porSobre = new Map();
  for (const t of gastosDia(data)) {
    const g = sobreDe(data, t);
    if (!g || !transactionApplies(t, data.perfil)) continue;
    if (!porSobre.has(g.id)) porSobre.set(g.id, { g, txs: [] });
    porSobre.get(g.id).txs.push(t);
  }
  const out = [];
  for (const { g, txs } of porSobre.values()) {
    const planeado = budgetAmount(g, nivel);
    const usado = new Map();
    txs.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.creado || '') < (b.creado || '') ? -1 : 1));
    for (const t of txs) {
      const v = ventanaSobre(g, t.fecha);
      const k = v ? v.hasta : 'fuera';
      const antes = usado.get(k) || 0;
      const despues = antes + t.monto;
      usado.set(k, despues);
      const tope = v ? planeado : 0;
      const exceso = Math.max(0, despues - Math.max(tope, antes));
      if (exceso > 0 && t.fecha >= desde && t.fecha <= hasta) {
        out.push({ fecha: t.fecha, monto: -exceso, tipo: 'real', refId: t.id, txId: t.id, etiqueta: `Te pasaste en ${g.nombre}`, real: true, gastoDia: true });
      }
    }
  }
  return out;
}

/** Cuánto llevas usado de un sobre en el periodo que contiene `fecha`. */
export function estadoSobre(data, g, fecha) {
  const v = ventanaSobre(g, fecha);
  const planeado = budgetAmount(g, data.perfil?.nivelPresupuesto || 'habitual');
  if (!v) return { planeado, usado: 0, queda: planeado, ventana: null };
  const usado = gastosDia(data).filter((t) => t.gastoId === g.id && transactionApplies(t, data.perfil) && ventanaSobre(g, t.fecha)?.hasta === v.hasta).reduce((a, t) => a + t.monto, 0);
  return { planeado, usado, queda: planeado - usado, ventana: v };
}

/** Resumen de gastos del día en un periodo: total, dentro y fuera de plan, y por categoría. */
export function resumenGastosDia(data, desde, hasta) {
  const txs = gastosDia(data).filter((t) => t.fecha >= desde && t.fecha <= hasta);
  const excesos = excesosSobres(data, desde, hasta);
  const excesoTotal = excesos.reduce((a, e) => a - e.monto, 0);
  const sinSobre = txs.filter((t) => !sobreDe(data, t)).reduce((a, t) => a + t.monto, 0);
  const total = txs.reduce((a, t) => a + t.monto, 0);
  const porCat = new Map();
  for (const t of txs) porCat.set(t.categoria || 'otro', (porCat.get(t.categoria || 'otro') || 0) + t.monto);
  const dias = new Set(txs.map((t) => t.fecha)).size;
  return {
    total, fueraDePlan: sinSobre + excesoTotal, dentroDePlan: total - sinSobre - excesoTotal, excesos: excesoTotal,
    porCategoria: [...porCat.entries()].map(([categoria, monto]) => ({ categoria, monto })).sort((a, b) => b.monto - a.monto),
    movimientos: txs.sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : (a.creado || '') < (b.creado || '') ? 1 : -1)),
    diasConRegistro: dias, numero: txs.length,
  };
}

/**
 * Cuánto movió tu plan lo que gastaste fuera de plan en un periodo:
 * compara tu proyección real contra la misma sin esos gastos.
 */
export function impactoGastosDia(data, { escenario = 'conservador', hoy, desde, hasta }) {
  const sin = { ...data, transacciones: (data.transacciones || []).filter((t) => !(t.tipo === 'gasto_dia' && t.fecha >= desde && t.fecha <= hasta)) };
  const con = project(data, { escenario, hoy });
  const base = project(sin, { escenario, hoy });
  if (!con.ok || !base.ok) return null;
  // La fecha que se mueve con el gasto diario es el día en que dejas de estar en números rojos.
  const rCon = milestones(con)?.recuperacion || null, rBase = milestones(base)?.recuperacion || null;
  return {
    diasRecorrida: rCon && rBase ? daysBetween(rBase, rCon) : (rCon && !rBase ? null : 0),
    recuperacionCon: rCon, recuperacionSin: rBase, entraEnRojo: !!(rCon && !rBase && con.faltanteMaximo > 0 && !(base.faltanteMaximo > 0)),
    faltanteExtra: Math.max(0, (con.faltanteMaximo || 0) - (base.faltanteMaximo || 0)),
    libreMenos: Math.max(0, (base.libreHoy || 0) - (con.libreHoy || 0)),
  };
}

/**
 * Claves "deuda|fecha programada" de las cuotas que ya quedaron pagadas.
 * Un abono parcial (parcial: true) no la da por pagada hasta que la suma de abonos cubre la cuota.
 */
export function paidKeys(data) {
  const out = new Set();
  const parciales = new Map();
  for (const t of (data.transacciones || [])) {
    if (t.tipo !== 'pago_deuda' || !t.debtId || !t.fechaProgramada) continue;
    const k = `${t.debtId}|${t.fechaProgramada}`;
    if (t.parcial) parciales.set(k, (parciales.get(k) || 0) + (Number(t.monto) || 0));
    else out.add(k);
  }
  for (const [k, ab] of parciales) {
    if (out.has(k)) continue;
    const c = cuotaDe(data, k);
    if (!c || ab >= c.monto) out.add(k);
  }
  return out;
}

/** La cuota programada de una clave "deuda|fecha" (o null si ya no existe en el calendario). */
function cuotaDe(data, k) {
  const i = k.lastIndexOf('|');
  const d = (data.deudas || []).find((x) => x.id === k.slice(0, i));
  const f = k.slice(i + 1);
  return d ? debtInstallments(d, f, f)[0] || null : null;
}

/** Abonos parciales de cuotas que todavía no quedan pagadas: clave → monto abonado. */
export function abonosCuotas(data) {
  const pagadas = paidKeys(data);
  const out = new Map();
  for (const t of (data.transacciones || [])) {
    if (t.tipo !== 'pago_deuda' || !t.parcial || !t.debtId || !t.fechaProgramada) continue;
    const k = `${t.debtId}|${t.fechaProgramada}`;
    if (!pagadas.has(k)) out.set(k, (out.get(k) || 0) + (Number(t.monto) || 0));
  }
  return out;
}

/**
 * Cuotas que ya debieron pagarse (desde tu última conciliación hasta hoy) y que no has confirmado.
 */
export function pendingPayments(data, hoy) {
  const desde = data.perfil.fechaInicial;
  if (!isValidISO(desde) || !isValidISO(hoy) || hoy < desde) return [];
  const pagadas = paidKeys(data);
  const abonos = abonosCuotas(data);
  const out = [];
  for (const d of (data.deudas || []).filter((x) => !x.archivado && !x.simulado)) {
    for (const c of debtInstallments(d, desde, hoy)) {
      const k = `${d.id}|${c.fecha}`;
      const ab = abonos.get(k) || 0;
      if (!pagadas.has(k)) out.push({ debtId: d.id, alias: d.alias, fecha: c.fecha, monto: c.monto - ab, total: c.monto, abonado: ab, vencida: c.fecha < hoy });
    }
  }
  return out.sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
}

/**
 * Construye todos los eventos proyectados del horizonte.
 * Cada evento: { fecha, monto (con signo, centavos), tipo, refId, etiqueta, certeza? }
 */
export function buildEvents(data, desde, hasta, escenario) {
  const ev = [];
  const certezas = CERTEZAS_POR_ESCENARIO[escenario] || CERTEZAS_POR_ESCENARIO.conservador;
  const nivel = data.perfil.nivelPresupuesto || 'habitual';

  const pagadas = paidKeys(data);
  const abonos = abonosCuotas(data);
  for (const d of (data.deudas || []).filter(vigente)) {
    for (const c of debtInstallments(d, desde, hasta)) {
      const k = `${d.id}|${c.fecha}`;
      if (pagadas.has(k)) continue; // ya registrado como pago real
      const ab = abonos.get(k) || 0; // si abonaste parte, solo falta el resto (el abono ya salió de tu dinero)
      ev.push({ fecha: c.fecha, monto: -(c.monto - ab), tipo: 'deuda', refId: d.id, etiqueta: ab ? `Pago ${d.alias} (resto)` : `Pago ${d.alias}`, ...(ab ? { abonado: ab } : {}) });
    }
  }
  for (const i of (data.ingresos || []).filter(activo)) {
    if (!certezas.includes(i.certeza)) continue;
    if (!Number.isInteger(i.monto) || i.monto <= 0) continue;
    for (const f of expandRecurrence(i.rec, desde, hasta)) {
      ev.push({ fecha: f, monto: i.monto, tipo: 'ingreso', refId: i.id, etiqueta: i.fuente, certeza: i.certeza });
    }
  }
  const resG = resolucionesGasto(data);
  for (const g of (data.gastos || []).filter(activo)) {
    const monto = budgetAmount(g, nivel);
    if (monto <= 0) continue;
    for (const f of expandRecurrence(g.rec, desde, hasta)) {
      // Fecha ya confirmada (cuenta su monto real) o que no se hizo / se pospuso: no se resta lo planeado.
      const k = claveGasto(g.id, f);
      if (resG.reales.has(k) || resG.omitidos.has(k)) continue;
      ev.push({ fecha: f, monto: -monto, tipo: 'gasto', refId: g.id, etiqueta: g.nombre, esencial: !!g.esencial });
    }
    // Gastos pospuestos: se restan en su nueva fecha (con recargo si lo hay), mientras no se confirmen.
    for (const o of resG.omitidos.values()) {
      if (o.gastoId !== g.id || o.motivo !== 'despues' || !isValidISO(o.fechaNueva)) continue;
      if (resG.reales.has(claveGasto(g.id, o.fechaProgramada))) continue;
      if (o.fechaNueva < desde || o.fechaNueva > hasta) continue;
      ev.push({ fecha: o.fechaNueva, monto: -(monto + (o.recargo || 0)), tipo: 'gasto', refId: g.id, etiqueta: `${g.nombre} (pospuesto)`, esencial: !!g.esencial });
    }
  }
  for (const x of data.extras || []) {
    if (!isValidISO(x.fecha) || x.fecha < desde || x.fecha > hasta || !Number.isInteger(x.monto)) continue;
    ev.push({ fecha: x.fecha, monto: x.monto, tipo: x.tipo || 'extra', refId: x.refId, etiqueta: x.etiqueta, simulado: true });
  }
  for (const t of data.transacciones || []) {
    const def = TIPOS_TRANSACCION[t.tipo];
    if (!def || !transactionApplies(t, data.perfil) || t.fecha > hasta) continue;
    // Un gasto del día cargado a un sobre planeado no se resta otra vez: solo su excedente (abajo).
    if (t.tipo === 'gasto_dia' && sobreDe(data, t)) continue;
    // «No lo gasté» no mueve dinero; el pospuesto se resta en su nueva fecha (arriba).
    if (t.tipo === 'gasto_omitido') continue;
    if (t.tipo === 'gasto_real') {
      // Pagado con un crédito: el servicio quedó pagado, pero tu dinero sale después en los pagos de esa deuda.
      if (t.credito) continue;
      ev.push({ fecha: t.fecha, monto: -Math.abs(t.monto), tipo: 'gasto', refId: t.gastoId, txId: t.id, etiqueta: `${t.nota || 'Gasto'} (real)`, real: true });
      continue;
    }
    const esPago = t.tipo === 'pago_deuda';
    ev.push({ fecha: t.fecha, monto: def.signo * Math.abs(t.monto), tipo: esPago ? 'deuda' : 'real', refId: esPago ? t.debtId : t.id, txId: t.id, etiqueta: esPago ? `Pagado: ${t.nota || 'cuota'}` : (t.nota || def.etiqueta), real: true });
  }
  for (const x of excesosSobres(data, desde, hasta)) ev.push(x);
  return ev;
}

/**
 * Proyección diaria de liquidez.
 * Saldo líquido final = inicial + entradas − salidas.  Libre = líquido − reserva protegida.
 * Faltante del día = max(0, reserva − punto mínimo intradía).
 */
export function project(data, { escenario = 'conservador', hoy, extender = false, hastaMin = null } = {}) {
  const perfil = data.perfil;
  const advertencias = [];
  const inicio = perfil.fechaInicial;
  if (!isValidISO(inicio)) {
    return { ok: false, error: 'Falta la fecha inicial del diagnóstico.' };
  }
  hoy = hoy && isValidISO(hoy) ? hoy : inicio;
  const reserva = Math.max(0, perfil.reservaProtegida || 0);
  const saldoInicial = Number.isInteger(perfil.saldoInicial) ? perfil.saldoInicial : 0;
  if (!Number.isInteger(perfil.saldoInicial)) advertencias.push('No registraste tu saldo disponible: se usó $0.');

  const deudas = (data.deudas || []).filter(vigente);
  const horizonteMeses = Math.min(Math.max(perfil.horizonteMeses || 60, 1), 120);
  const limiteHorizonte = addMonthsClamped(inicio, horizonteMeses);

  // Fin de cada deuda
  const finesDeuda = deudas.map((d) => ({ d, fin: debtEndDate(d) }));
  const indefinidas = finesDeuda.filter((x) => !x.fin).map((x) => x.d);
  const ultimaFecha = finesDeuda.filter((x) => x.fin).map((x) => x.fin).sort().pop() || null;

  // La proyección sigue después del último pago: mínimo 12 meses y 6 meses más allá de tu última cuota.
  const ref = hoy > inicio ? hoy : inicio;
  let hasta = addDays(addMonthsClamped(ref, 12), -1);
  if (ultimaFecha) { const tras = addMonthsClamped(ultimaFecha, 6); if (tras > hasta) hasta = tras; }
  if (indefinidas.length || extender) hasta = limiteHorizonte;
  if (hastaMin && isValidISO(hastaMin) && hastaMin > hasta) hasta = hastaMin; // p. ej. para mostrar la fecha de una meta
  if (hasta > limiteHorizonte) hasta = limiteHorizonte;

  for (const d of deudas) {
    if (d.calendario !== 'tabla' && (!Number.isInteger(d.cuota) || d.cuota <= 0)) advertencias.push(`"${d.alias}" no tiene cuota registrada: no se incluye en el calendario.`);
    if ((d.saldoCapital === null || d.saldoCapital === undefined) && !d.simulado) advertencias.push(`"${d.alias}": no sabemos cuánto debes de capital. Se calculan sus pagos, pero si quieres verlo, escríbelo en la deuda → Editar → «Saldo de capital».`);
  }
  for (const d of indefinidas) {
    if (d.calendario === 'revolvente') {
      const r = revolvingSchedule(d);
      advertencias.push(r.valido
        ? `"${d.alias}": con un pago de ${formatMoney(d.cuota)} al mes no alcanzas a cubrir los intereses. Necesitas pagar más de ${formatMoney(r.pagoMinimoUtil || 0)} para que el saldo baje.`
        : `"${d.alias}": faltan saldo, tasa o pago mensual para calcular la tarjeta.`);
    } else advertencias.push(`"${d.alias}" no tiene número de pagos ni fecha final: la fecha CERO no se puede calcular.`);
  }

  const eventos = buildEvents(data, inicio, hasta, escenario);
  const porDia = new Map();
  for (const e of eventos) {
    if (!porDia.has(e.fecha)) porDia.set(e.fecha, []);
    porDia.get(e.fecha).push(e);
  }

  const dias = [];
  let saldo = saldoInicial;
  const total = daysBetween(inicio, hasta);
  for (let i = 0; i <= total; i++) {
    const fecha = addDays(inicio, i);
    const evs = (porDia.get(fecha) || []).slice().sort((a, b) => a.monto - b.monto); // salidas primero
    const salidas = evs.filter((e) => e.monto < 0).reduce((a, e) => a + e.monto, 0);
    const entradas = evs.filter((e) => e.monto > 0).reduce((a, e) => a + e.monto, 0);
    // Excepción al orden conservador: el dinero de un préstamo llega antes de pagar ese día
    // (hay préstamos que depositan y cobran el primer pago el mismo día).
    const primero = evs.filter((e) => e.monto > 0 && e.tipo === 'financiamiento').reduce((a, e) => a + e.monto, 0);
    const apertura = saldo;
    const minIntradia = apertura + primero + salidas;
    const cierre = minIntradia + (entradas - primero);
    const faltante = Math.max(0, reserva - minIntradia);
    dias.push({ fecha, apertura, salidas, entradas, minIntradia, cierre, faltante, eventos: evs });
    saldo = cierre;
  }

  // Episodios de faltante
  const episodios = [];
  let actual = null;
  for (const d of dias) {
    if (d.faltante > 0) {
      if (!actual) actual = { inicio: d.fecha, fin: d.fecha, maximo: 0, diaPico: d.fecha, causas: d.eventos.filter((e) => e.monto < 0) };
      actual.fin = d.fecha;
      if (d.faltante > actual.maximo) { actual.maximo = d.faltante; actual.diaPico = d.fecha; }
    } else if (actual) { episodios.push(actual); actual = null; }
  }
  if (actual) episodios.push(actual);

  const desdeHoy = dias.filter((d) => d.fecha >= hoy);
  const futurosEpisodios = episodios.filter((e) => e.fin >= hoy);
  const primer = futurosEpisodios[0] || null;
  const primerDia = primer ? dias.find((d) => d.fecha >= hoy && d.fecha >= primer.inicio && d.faltante > 0) : null;
  const primerFaltante = primer
    ? {
        fecha: primerDia.fecha,
        monto: primerDia.faltante,
        montoEpisodio: primer.maximo,
        finEpisodio: primer.fin,
        causas: primerDia.eventos.filter((e) => e.monto < 0),
        incluyeReserva: reserva > 0,
      }
    : null;
  const faltanteMaximo = desdeHoy.reduce((m, d) => Math.max(m, d.faltante), 0);
  // Para la fecha CERO solo cuentan los faltantes hasta tu última cuota.
  const faltanteHastaCero = ultimaFecha ? desdeHoy.filter((d) => d.fecha <= ultimaFecha).reduce((m, d) => Math.max(m, d.faltante), 0) : faltanteMaximo;
  const faltanteDespues = ultimaFecha ? desdeHoy.filter((d) => d.fecha > ultimaFecha).find((d) => d.faltante > 0) : null;
  if (faltanteDespues) advertencias.push(`Después de tu última cuota tus gastos de vida superan tus ingresos: aparece un faltante desde el ${faltanteDespues.fecha}.`);

  const diaHoy = dias.find((d) => d.fecha === hoy) || dias[dias.length - 1];
  const liquidoHoy = diaHoy ? diaHoy.cierre : saldoInicial;
  const minimoFuturo = desdeHoy.reduce((m, d) => Math.min(m, d.minIntradia), Infinity);
  const libreHoy = Number.isFinite(minimoFuturo) ? Math.max(0, minimoFuturo - reserva) : 0;

  const proximoVencimiento = eventos
    .filter((e) => e.tipo === 'deuda' && e.fecha >= hoy)
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.monto - b.monto))[0] || null;

  // Fecha CERO (contractual, v0.1)
  let cero;
  if (!deudas.length) {
    cero = { estado: 'sin_deudas', fecha: null, mensaje: 'Aún no registras deudas.' };
  } else if (indefinidas.length) {
    cero = { estado: 'incompleta', fecha: null, mensaje: 'Hay deudas sin fecha de término. Completa sus pagos restantes para calcular tu fecha CERO.' };
  } else if (ultimaFecha > limiteHorizonte) {
    cero = { estado: 'fuera_horizonte', fecha: null, fechaContractual: ultimaFecha, mensaje: `Tus pagos terminan después del horizonte de ${horizonteMeses} meses.` };
  } else if (faltanteHastaCero > 0) {
    cero = {
      estado: 'no_financiada',
      fecha: null,
      fechaContractual: ultimaFecha,
      mensaje: `Tus pagos terminan el ${ultimaFecha}, pero hay días en que no te alcanza el dinero. El primero es el ${primerFaltante.fecha}.`,
    };
  } else {
    cero = { estado: 'viable', fecha: ultimaFecha, fechaContractual: ultimaFecha, diasRestantes: daysBetween(hoy, ultimaFecha), mensaje: 'Ruta contractual financiada con los recursos registrados.' };
  }

  const potenciales = (data.ingresos || []).filter((i) => activo(i) && !(CERTEZAS_POR_ESCENARIO[escenario] || []).includes(i.certeza));
  const pagadasR = paidKeys(data);
  const abonosR = abonosCuotas(data);
  const deudaPendiente = deudas.reduce((a, d) => a + (debtPendingTotal(d, hoy, pagadasR, abonosR) || 0), 0);
  const capitalRegistrado = deudas.reduce((a, d) => a + (Number.isInteger(d.saldoCapital) ? d.saldoCapital : 0), 0);

  if (hoy > inicio && daysBetween(inicio, hoy) > 7) advertencias.push(`Tu saldo se registró el ${inicio}. Concilia tu saldo real para que la proyección siga siendo confiable.`);

  return {
    ok: true,
    escenario,
    hoy,
    horizonte: { desde: inicio, hasta, meses: horizonteMeses },
    reserva,
    dias,
    episodios: futurosEpisodios,
    primerFaltante,
    faltanteMaximo,
    liquidoHoy,
    libreHoy,
    proximoVencimiento,
    cero,
    deudaPendiente,
    capitalRegistrado,
    excluidos: potenciales.map((i) => ({ fuente: i.fuente, certeza: i.certeza, monto: i.monto })),
    advertencias,
    incompleta: advertencias.length > 0 && (indefinidas.length > 0 || !Number.isInteger(perfil.saldoInicial)),
  };
}

/* ======================= Misiones (prevención) ======================= */

/** Monto liberable reduciendo gastos NO esenciales al mínimo, entre hoy y la fecha límite. */
export function discretionaryRoom(data, desde, hasta) {
  const nivel = data.perfil.nivelPresupuesto || 'habitual';
  const items = [];
  for (const g of (data.gastos || []).filter(activo)) {
    if (g.esencial) continue;
    const actual = budgetAmount(g, nivel);
    const minimo = Number.isInteger(g.minimo) ? g.minimo : 0;
    const margen = actual - minimo;
    if (margen <= 0) continue;
    const veces = expandRecurrence(g.rec, desde, hasta).length;
    if (veces > 0) items.push({ nombre: g.nombre, monto: margen * veces });
  }
  return { total: items.reduce((a, i) => a + i.monto, 0), items };
}

/**
 * Propone la misión de prevención para el primer faltante.
 * El objetivo sale del motor (pico del primer episodio), no de un reto arbitrario.
 */
export function proposePreventionMission(data, proj) {
  if (!proj || !proj.ok || !proj.primerFaltante) return null;
  const pf = proj.primerFaltante;
  const objetivo = pf.montoEpisodio;
  const hoy = proj.hoy;
  const limite = pf.fecha;
  const dias = Math.max(0, daysBetween(hoy, limite));
  const semanas = Math.max(1, Math.ceil((dias + 1) / 7));
  const causa = pf.causas.length
    ? pf.causas.map((c) => `${c.etiqueta} (${formatMoney(-c.monto)})`).join(', ')
    : 'salidas programadas';
  const margen = discretionaryRoom(data, hoy, limite);
  const habilidades = (data.perfil.habilidades || '').trim();

  const acciones = [];
  if (margen.total > 0) {
    acciones.push({
      tipo: 'optimizacion',
      texto: `Bajar gastos no esenciales a su mínimo hasta el ${limite}: libera hasta ${formatMoney(margen.total)} (${margen.items.map((i) => i.nombre).join(', ')}).`,
      monto: Math.min(margen.total, objetivo),
    });
  }
  acciones.push({
    tipo: 'ingreso',
    texto: habilidades
      ? `Generar utilidad neta con lo que sabes hacer (${habilidades}): ofrece un servicio o venta puntual esta semana.`
      : 'Generar utilidad neta extra: un servicio por horas, una venta puntual o trabajo temporal. Registra lo que te queda después de costos.',
  });
  acciones.push({ tipo: 'recuperacion', texto: 'Vender voluntariamente algo que ya no uses y no sea esencial (solo si tú lo decides).' });
  acciones.push({ tipo: 'negociacion', texto: `Solicitar al acreedor mover la fecha del pago. Es una alternativa, no un ingreso: cuenta solo cuando esté confirmada por escrito.` });

  return {
    tipo: 'prevencion',
    categoria: 'prevencion',
    titulo: `Reúne ${formatMoney(objetivo)} antes del ${limite}`,
    proposito: `Juntar lo que te va a faltar para pagar: ${causa}.`,
    objetivo,
    fechaInicio: hoy,
    fechaLimite: limite,
    porSemana: Math.ceil(objetivo / semanas),
    semanas,
    acciones,
    impacto: proj.faltanteMaximo > objetivo
      ? `Cubre la primera vez que te falta dinero. Para cubrir todos los meses necesitarías ${formatMoney(proj.faltanteMaximo)} en total.`
      : 'Con esto ya no te falta dinero en ningún mes.',
    nota: 'El dinero prestado no cuenta como avance del reto.',
  };
}

/** Avance real de una misión: solo transacciones reales ligadas y que cuentan para misión. */
export function missionProgress(mision, transacciones) {
  return (transacciones || [])
    .filter((t) => t.misionId === mision.id && TIPOS_TRANSACCION[t.tipo]?.cuentaParaMision)
    .reduce((a, t) => a + Math.abs(t.monto), 0);
}

/* ===================== Utilidades de laboratorio ===================== */

/** Caso sin intereses: meses para llegar a cero con aportación mensual fija. */
export function monthsToZeroNoInterest(saldo, aportacionMensual) {
  if (saldo <= 0) return 0;
  if (!(aportacionMensual > 0)) return null;
  return Math.ceil(saldo / aportacionMensual);
}

/**
 * Compara mantener una deuda vs sustituirla (sin intereses explícitos, por cuotas).
 * Base de la v0.3 (Laboratorio). Aquí se usa para la prueba de aceptación.
 */
export function compareSubstitution({ actual, sustituto }) {
  const costoActual = actual.cuota * actual.cuotas;
  const costoSustituto = sustituto.cuota * sustituto.cuotas;
  const periodosComunes = Math.min(actual.cuotas, sustituto.cuotas);
  return {
    costoActual,
    costoSustituto,
    costoIncremental: costoSustituto - costoActual,
    liberacionPorPeriodo: actual.cuota - sustituto.cuota,
    periodosConLiberacion: periodosComunes,
    prolongacionPeriodos: sustituto.cuotas - actual.cuotas,
    nuevoPasivo: costoSustituto,
    declaraCeroInmediato: false, // sustituir deuda crea un pasivo nuevo: nunca es CERO.
  };
}

/* ===================== Totales por sección (tableros) ===================== */

export const PERIODOS = {
  '30d': 'Próximos 30 días',
  mes: 'Promedio mensual',
  todo: 'Hasta tu última cuota',
};

/** Rango de fechas y divisor de un periodo. 'mes' = próximos 12 meses ÷ 12. */
export function periodRange(data, hoy, periodo) {
  if (periodo === '30d') return { desde: hoy, hasta: addDays(hoy, 29), divisor: 1, etiqueta: PERIODOS['30d'] };
  if (periodo === 'todo') {
    const fines = (data.deudas || []).filter(vigente).map(debtEndDate);
    const conFin = fines.filter(Boolean).sort();
    const hasta = conFin.length ? conFin[conFin.length - 1] : null;
    if (hasta && hasta >= hoy && !fines.includes(null)) {
      return { desde: hoy, hasta, divisor: 1, etiqueta: `${PERIODOS.todo}`, meses: Math.max(1, Math.round(daysBetween(hoy, hasta) / 30.44)) };
    }
    // Sin fin definido: se usa 12 meses y se indica.
    return { desde: hoy, hasta: addDays(addMonthsClamped(hoy, 12), -1), divisor: 1, etiqueta: 'Próximos 12 meses', sinFin: true, meses: 12 };
  }
  return { desde: hoy, hasta: addDays(addMonthsClamped(hoy, 12), -1), divisor: 12, etiqueta: PERIODOS.mes };
}

const div = (c, d) => Math.round(c / d);

/**
 * Totales por sección para el periodo elegido. Todo sale del calendario real
 * (recurrencias expandidas), no de multiplicar frecuencias a ojo.
 */
export function sectionTotals(data, hoy, periodo = '30d') {
  const r = periodRange(data, hoy, periodo);
  const nivel = data.perfil.nivelPresupuesto || 'habitual';
  const escenario = data.perfil.escenario || 'conservador';
  const certezasBase = CERTEZAS_POR_ESCENARIO[escenario] || CERTEZAS_POR_ESCENARIO.conservador;

  // Deudas
  const deudas = (data.deudas || []).filter(vigente);
  const dItems = deudas.map((d) => {
    const raw = debtInstallments(d, r.desde, r.hasta).reduce((a, c) => a + c.monto, 0);
    return { id: d.id, etiqueta: d.alias, tipo: d.tipo, monto: div(raw, r.divisor), raw, pendiente: debtPendingTotal(d, hoy, paidKeys(data), abonosCuotas(data)), fin: debtEndDate(d), capital: Number.isInteger(d.saldoCapital) ? d.saldoCapital : null };
  }).sort((a, b) => b.monto - a.monto);
  const pendientes = dItems.map((x) => x.pendiente);
  const deudasRes = {
    total: div(dItems.reduce((a, x) => a + x.raw, 0), r.divisor),
    items: dItems,
    activas: deudas.length,
    pendienteTotal: pendientes.includes(null) ? null : pendientes.reduce((a, x) => a + x, 0),
    pendienteConocido: pendientes.filter((x) => x !== null).reduce((a, x) => a + x, 0),
    sinFin: dItems.filter((x) => !x.fin).length,
    capital: dItems.reduce((a, x) => a + (x.capital || 0), 0),
    capitalDesconocido: dItems.filter((x) => x.capital === null).length,
    ultimaFecha: dItems.map((x) => x.fin).filter(Boolean).sort().pop() || null,
  };

  // Ingresos
  const iItems = (data.ingresos || []).filter(activo).map((i) => {
    const veces = Number.isInteger(i.monto) ? expandRecurrence(i.rec, r.desde, r.hasta).length : 0;
    const raw = veces * (i.monto || 0);
    return { id: i.id, etiqueta: i.fuente, certeza: i.certeza, monto: div(raw, r.divisor), raw, enBase: certezasBase.includes(i.certeza) };
  }).sort((a, b) => b.monto - a.monto);
  const porCerteza = { confirmado: 0, estimado: 0, potencial: 0 };
  for (const x of iItems) porCerteza[x.certeza] = (porCerteza[x.certeza] || 0) + x.raw;
  for (const k of Object.keys(porCerteza)) porCerteza[k] = div(porCerteza[k], r.divisor);
  const ingresosRes = {
    total: div(iItems.reduce((a, x) => a + x.raw, 0), r.divisor),
    base: div(iItems.filter((x) => x.enBase).reduce((a, x) => a + x.raw, 0), r.divisor),
    porCerteza,
    items: iItems,
  };

  // Presupuesto de vida
  const gastos = (data.gastos || []).filter(activo);
  const niveles = { habitual: 0, optimizado: 0, intensivo: 0 };
  const porCat = {};
  let esencial = 0, noEsencial = 0;
  const gItems = gastos.map((g) => {
    const veces = expandRecurrence(g.rec, r.desde, r.hasta).length;
    for (const n of Object.keys(niveles)) niveles[n] += veces * budgetAmount(g, n);
    const raw = veces * budgetAmount(g, nivel);
    porCat[g.categoria || 'otro'] = (porCat[g.categoria || 'otro'] || 0) + raw;
    if (g.esencial) esencial += raw; else noEsencial += raw;
    return { id: g.id, etiqueta: g.nombre, categoria: g.categoria, esencial: !!g.esencial, monto: div(raw, r.divisor), raw };
  }).sort((a, b) => b.monto - a.monto);
  for (const n of Object.keys(niveles)) niveles[n] = div(niveles[n], r.divisor);
  const gastosRes = {
    total: div(gItems.reduce((a, x) => a + x.raw, 0), r.divisor),
    nivel,
    niveles,
    ahorroPosible: niveles.habitual - niveles.intensivo,
    esencial: div(esencial, r.divisor),
    noEsencial: div(noEsencial, r.divisor),
    porCategoria: Object.entries(porCat).map(([categoria, raw]) => ({ categoria, monto: div(raw, r.divisor) })).sort((a, b) => b.monto - a.monto),
    items: gItems,
  };

  // Préstamos simulados: dinero prestado que entra y liquidaciones que salen (no son ingreso ni gasto).
  const ext = (data.extras || []).filter((x) => isValidISO(x.fecha) && x.fecha >= r.desde && x.fecha <= r.hasta);
  const prestamos = div(ext.filter((x) => x.monto > 0).reduce((a, x) => a + x.monto, 0), r.divisor);
  const liquidaciones = div(ext.filter((x) => x.monto < 0).reduce((a, x) => a - x.monto, 0), r.divisor);
  const queda = ingresosRes.base + prestamos - liquidaciones - gastosRes.total - deudasRes.total;
  return {
    periodo, rango: r, escenario,
    deudas: deudasRes, ingresos: ingresosRes, gastos: gastosRes,
    balance: { ingresos: ingresosRes.base, prestamos, liquidaciones, gastos: gastosRes.total, deudas: deudasRes.total, queda },
  };
}


/* ================= Préstamos posibles (alternativas de crédito) ================= */

export const ESTADOS_CREDITO = {
  hipotetico: 'Solo idea',
  oferta: 'Oferta recibida',
  aprobado: 'Aprobado',
  recibido: 'Ya lo recibí',
};

/** Convierte un préstamo posible en una deuda "simulada" (mismo calendario). */
function creditAsDebt(c) {
  return { id: `cred:${c.id}`, alias: `${c.proveedor} (préstamo simulado)`, tipo: 'credito_simulado', calendario: 'recurrente', cuota: c.cuota, rec: c.rec, saldoCapital: Number.isInteger(c.montoRecibido) && c.montoRecibido > 0 ? c.montoRecibido : null, simulado: true };
}

/**
 * Devuelve una copia del plan que INCLUYE los préstamos indicados:
 * entra el dinero prestado en su fecha, se agregan sus cuotas y, si sustituye
 * una deuda, esa deuda se liquida ese día (sus cuotas posteriores desaparecen).
 * Nunca modifica los datos originales. El escenario base no los incluye.
 */
export function withCredits(data, ids = []) {
  const sel = (data.creditos || []).filter((c) => !c.archivado && ids.includes(c.id));
  if (!sel.length) return data;
  const out = { ...data, deudas: (data.deudas || []).map((d) => ({ ...d })), extras: [...(data.extras || [])] };
  for (const c of sel) {
    out.deudas.push(creditAsDebt(c));
    out.extras.push({ fecha: c.fechaRecepcion, monto: c.montoRecibido, tipo: 'financiamiento', refId: c.id, etiqueta: `Recibes préstamo ${c.proveedor} (dinero prestado)` });
    if (c.sustituyeId) {
      const d = out.deudas.find((x) => x.id === c.sustituyeId);
      if (d) {
        d.corteEn = c.fechaRecepcion;
        if (Number.isInteger(c.liquidacion) && c.liquidacion > 0) {
          out.extras.push({ fecha: c.fechaRecepcion, monto: -c.liquidacion, tipo: 'liquidacion', refId: c.id, etiqueta: `Liquidas ${d.alias} con el préstamo` });
        }
      }
    }
  }
  return out;
}

function resumenPlan(p) {
  return {
    estado: p.cero.estado,
    fecha: p.cero.fecha,
    fechaTermino: p.cero.fecha || p.cero.fechaContractual || null,
    primerFaltante: p.primerFaltante ? { fecha: p.primerFaltante.fecha, monto: p.primerFaltante.montoEpisodio } : null,
    faltanteMaximo: p.faltanteMaximo,
    libreHoy: p.libreHoy,
    deudaPendiente: p.deudaPendiente,
  };
}

/**
 * Compara tu plan SIN y CON un préstamo posible, con las mismas hipótesis.
 * costoIncremental = (cuotas del préstamo + liquidación pagada) − (dinero recibido + cuotas evitadas de la deuda sustituida)
 */
export function compareCredit(data, creditId, opts = {}) {
  const c = (data.creditos || []).find((x) => x.id === creditId);
  if (!c) return null;
  const sinEste = { ...data, creditos: (data.creditos || []).filter((x) => x.id !== creditId) };
  const base = project(sinEste, opts);
  const con = project(withCredits(data, [creditId]), opts);
  if (!base.ok || !con.ok) return null;
  const fin = lastOccurrence(c.rec);
  const cuotasTotal = fin && Number.isInteger(c.cuota) ? expandRecurrence(c.rec, c.rec.inicio, fin).length * c.cuota : null;
  let evitadas = 0, sustituida = null;
  if (c.sustituyeId) {
    sustituida = (data.deudas || []).find((d) => d.id === c.sustituyeId) || null;
    if (sustituida) {
      const finD = debtEndDate(sustituida);
      evitadas = finD ? debtInstallments(sustituida, c.fechaRecepcion, finD).reduce((a, x) => a + x.monto, 0) : null;
    }
  }
  const liquidacion = Number.isInteger(c.liquidacion) ? c.liquidacion : 0;
  const recibido = c.montoRecibido || 0;
  const costoPrestamo = cuotasTotal === null ? null : cuotasTotal - recibido;
  const costoIncremental = cuotasTotal === null || evitadas === null ? null : cuotasTotal + liquidacion - recibido - evitadas;
  const avisos = [];
  if (c.rec?.inicio && c.fechaRecepcion && c.rec.inicio < c.fechaRecepcion) avisos.push('El primer pago está antes de la fecha en que recibes el dinero.');
  if (c.estado !== 'recibido' && c.fechaRecepcion < (opts.hoy || c.fechaRecepcion)) avisos.push('La fecha para recibirlo ya pasó y no está marcado como recibido.');
  if (c.estado === 'hipotetico' || c.estado === 'oferta') avisos.push('No está aprobado: no lo cuentes como seguro.');
  if (sustituida && !liquidacion) avisos.push(`Falta el monto para liquidar "${sustituida.alias}". Sin eso la comparación sale demasiado favorable.`);
  if (recibido > 0 && liquidacion > recibido) avisos.push('Lo que recibes no alcanza para liquidar la deuda que quieres sustituir.');
  if (costoIncremental !== null && costoIncremental > 0 && con.faltanteMaximo < base.faltanteMaximo) avisos.push('Te da aire ahora, pero pagas más en total.');
  if (con.cero.fechaContractual && base.cero.fechaContractual && con.cero.fechaContractual > base.cero.fechaContractual) avisos.push('Alarga la fecha en que terminas de pagar.');
  return {
    credito: c, sin: resumenPlan(base), con: resumenPlan(con),
    cuotasTotal, recibido, liquidacion, evitadas, costoPrestamo, costoIncremental,
    ultimaCuota: fin, sustituida: sustituida ? sustituida.alias : null, avisos,
    nota: 'Un préstamo es dinero prestado, no ingreso: crea una deuda nueva.',
  };
}


/* ===================== Cortes mensuales e hitos ===================== */

const CLASE_EVENTO = (e) => {
  if (e.tipo === 'ingreso') return 'ingresos';
  if (e.tipo === 'gasto') return 'vida';
  if (e.tipo === 'deuda') return 'deudas';
  if (e.tipo === 'financiamiento') return 'prestamos';
  if (e.tipo === 'liquidacion') return 'deudas';
  if (e.tipo === 'compra') return 'compras';
  return e.monto >= 0 ? 'otrosMas' : 'otrosMenos'; // movimientos reales
};

/**
 * Corte por mes (desde hoy): saldo al inicio, ingresos, vida, deudas, préstamos,
 * saldo al cierre, punto más bajo y días con faltante.
 * Saldo al cierre = saldo al inicio + ingresos + préstamos − vida − deudas ± otros.
 */
export function monthlyCuts(proj) {
  if (!proj || !proj.ok) return [];
  const dias = proj.dias.filter((d) => d.fecha >= proj.hoy);
  const meses = [];
  let cur = null;
  for (const d of dias) {
    const key = d.fecha.slice(0, 7);
    if (!cur || cur.mes !== key) {
      cur = { mes: key, desde: d.fecha, hasta: d.fecha, inicio: d.apertura, ingresos: 0, vida: 0, deudas: 0, prestamos: 0, compras: 0, otrosMas: 0, otrosMenos: 0, cierre: d.cierre, minimo: d.minIntradia, fechaMinimo: d.fecha, diasFaltante: 0, faltanteMax: 0, pagosDeuda: 0 };
      meses.push(cur);
    }
    for (const e of d.eventos) {
      const k = CLASE_EVENTO(e);
      cur[k] += Math.abs(e.monto);
      if (e.tipo === 'deuda') cur.pagosDeuda++;
    }
    cur.hasta = d.fecha;
    cur.cierre = d.cierre;
    if (d.minIntradia < cur.minimo) { cur.minimo = d.minIntradia; cur.fechaMinimo = d.fecha; }
    if (d.faltante > 0) { cur.diasFaltante++; cur.faltanteMax = Math.max(cur.faltanteMax, d.faltante); }
  }
  for (const m of meses) m.neto = m.cierre - m.inicio;
  return meses;
}

/** Hitos: cuándo termina cada deuda, saldo ese día, punto más bajo y cuándo te recuperas. */
export function milestones(data, proj) {
  if (!proj || !proj.ok) return null;
  const dias = proj.dias.filter((d) => d.fecha >= proj.hoy);
  if (!dias.length) return null;
  const at = (f) => dias.find((d) => d.fecha === f) || null;
  const finDeudas = (data.deudas || []).filter(vigente)
    .map((x) => ({ id: x.id, alias: x.alias, fin: debtEndDate(x), simulado: !!x.simulado, ultimaCuota: x.cuota || null }))
    .sort((a, b) => ((a.fin || '9') < (b.fin || '9') ? -1 : 1));
  const ultima = finDeudas.filter((x) => x.fin).map((x) => x.fin).sort().pop() || null;
  const diaUltima = ultima ? at(ultima) : null;
  const peor = dias.reduce((a, b) => (b.minIntradia < a.minIntradia ? b : a));
  const conFaltante = dias.filter((d) => d.faltante > 0);
  const ultimoFaltante = conFaltante.length ? conFaltante[conFaltante.length - 1].fecha : null;
  const recuperacion = ultimoFaltante && ultimoFaltante < proj.horizonte.hasta ? addDays(ultimoFaltante, 1) : null;
  const fin = dias[dias.length - 1];
  let ritmoDespues = null;
  if (diaUltima && fin.fecha > ultima) {
    const meses = Math.max(1, daysBetween(ultima, fin.fecha) / 30.44);
    ritmoDespues = Math.round((fin.cierre - diaUltima.cierre) / meses);
  }
  return {
    hoy: proj.hoy,
    saldoHoy: proj.liquidoHoy,
    reserva: proj.reserva,
    finDeudas,
    ultimaCuota: ultima,
    saldoUltimaCuota: diaUltima ? diaUltima.cierre : null,
    peor: { fecha: peor.fecha, saldo: peor.minIntradia },
    hayFaltante: conFaltante.length > 0,
    diasConFaltante: conFaltante.length,
    recuperacion,
    sigueNegativoAlFinal: fin.faltante > 0,
    finHorizonte: { fecha: fin.fecha, saldo: fin.cierre },
    ritmoDespues,
  };
}

/* ===================== Informe de libertad ===================== */

/**
 * Responde: ¿cuándo quedo en CERO deudas y cuándo tengo saldo positivo?
 * Supuesto explícito: cada pago se hace completo y en fecha, sin intereses extra,
 * y los faltantes se cubren temporalmente con dinero que después se repone.
 * Fecha de libertad = la más tardía entre "deuda en cero" y "saldo positivo estable".
 */
export function freedomReport(data, proj) {
  const h = milestones(data, proj);
  if (!h) return null;
  const deudaCero = h.ultimaCuota; // null si hay deudas sin fin o no hay deudas
  const sinFin = h.finDeudas.some((x) => !x.fin);
  const saldoPositivoDesde = !h.hayFaltante ? proj.hoy : h.sigueNegativoAlFinal ? null : h.recuperacion;
  let libertad = null;
  if (!sinFin && h.finDeudas.length && saldoPositivoDesde) libertad = deudaCero > saldoPositivoDesde ? deudaCero : saldoPositivoDesde;
  const pf = proj.primerFaltante;
  return {
    hoy: proj.hoy,
    saldoHoy: h.saldoHoy,
    deudaPendiente: proj.deudaPendiente,
    deudasActivas: h.finDeudas.length,
    sinFin,
    deudaCero,
    saldoUltimaCuota: h.saldoUltimaCuota,
    saldoPositivoDesde,
    libertad,
    diasParaLibertad: libertad ? daysBetween(proj.hoy, libertad) : null,
    condicionada: h.hayFaltante, // depende de cubrir faltantes con dinero que se repone
    puente: proj.faltanteMaximo, // máximo dinero temporal necesario (incluye reserva)
    puenteDesde: pf ? pf.fecha : null,
    puenteHasta: h.hayFaltante && !h.sigueNegativoAlFinal ? addDays(h.recuperacion, -1) : null,
    critico: h.peor,
    ritmoDespues: h.ritmoDespues,
    finHorizonte: h.finHorizonte,
    sigueNegativoAlFinal: h.sigueNegativoAlFinal,
    reserva: h.reserva,
  };
}


/* ===================== Metas de compra (adquisiciones aspiracionales) ===================== */

/**
 * ¿Cuándo puedo comprar algo de contado sin provocar faltantes?
 * Para cada meta (en orden de prioridad) busca el primer día D tal que, si pagas
 * el monto ese día, tu saldo en D y en todas las fechas posteriores se mantiene
 * por encima de tu reserva protegida. Cada meta se calcula después de comprar la anterior.
 * Usa la proyección completa del horizonte (por defecto 60 meses).
 */
export function goalSchedule(data, { escenario = 'conservador', hoy } = {}) {
  const proj = project(data, { escenario, hoy, extender: true });
  if (!proj.ok) return null;
  const dias = proj.dias.filter((d) => d.fecha >= proj.hoy);
  const n = dias.length;
  const reserva = proj.reserva;
  const compras = new Array(n).fill(0); // monto comprado en el día i
  const efectivo = () => {
    const eff = new Array(n); let acum = 0;
    for (let i = 0; i < n; i++) { acum += compras[i]; eff[i] = { min: dias[i].minIntradia - acum, cierre: dias[i].cierre - acum }; }
    const suf = new Array(n); let m = Infinity;
    for (let i = n - 1; i >= 0; i--) { m = Math.min(m, eff[i].min); suf[i] = m; }
    return { eff, suf };
  };
  const idx = (f) => dias.findIndex((d) => d.fecha >= f);
  const metas = (data.metas || []).filter((g) => !g.archivado && !g.comprada && Number.isInteger(g.monto) && g.monto > 0);
  const resultados = [];
  for (const g of metas) {
    const { eff, suf } = efectivo();
    let i = -1;
    for (let k = 0; k < n; k++) { if (suf[k] - g.monto >= reserva) { i = k; break; } }
    const disponibleHoy = Math.max(0, suf[0] - reserva);
    const r = { id: g.id, nombre: g.nombre, monto: g.monto, disponibleHoy, avance: Math.min(1, disponibleHoy / g.monto), programada: !!g.programada };
    r.fechaPosible = i >= 0 ? dias[i].fecha : null;
    // Compra programada: se respeta la fecha que fijaste y se avisa si ya no alcanza.
    const jf = g.programada && isValidISO(g.fechaProgramada) ? idx(g.fechaProgramada) : -1;
    if (jf >= 0) {
      r.fecha = dias[jf].fecha;
      r.dias = daysBetween(proj.hoy, r.fecha);
      r.saldoDespues = eff[jf].cierre - g.monto;
      r.sigueAlcanzando = suf[jf] - g.monto >= reserva;
      compras[jf] += g.monto;
    } else if (i >= 0) {
      r.fecha = dias[i].fecha;
      r.dias = daysBetween(proj.hoy, r.fecha);
      r.saldoDespues = eff[i].cierre - g.monto;
      r.sigueAlcanzando = true;
      compras[i] += g.monto;
    } else {
      r.fecha = null;
      r.alcanzaHasta = Math.max(0, suf[n - 1] - reserva);
    }
    if (g.fechaDeseada && isValidISO(g.fechaDeseada)) {
      const j = idx(g.fechaDeseada);
      r.fechaDeseada = g.fechaDeseada;
      if (j < 0) { r.deseadaFueraHorizonte = true; }
      else {
        const tiene = suf[j] - reserva;
        r.alcanzaParaDeseada = tiene >= g.monto;
        if (!r.alcanzaParaDeseada) {
          r.faltaParaDeseada = g.monto - Math.max(0, tiene);
          const meses = Math.max(1, Math.ceil(daysBetween(proj.hoy, g.fechaDeseada) / 30.44));
          r.extraMensual = Math.ceil(r.faltaParaDeseada / meses);
          r.mesesParaDeseada = meses;
        }
      }
    }
    resultados.push(r);
  }
  return { metas: resultados, horizonte: proj.horizonte.hasta, reserva, hoy: proj.hoy };
}


/** Agrega al plan las compras de metas programadas (salida en la fecha que fijaste). */
export function withGoals(data, schedule) {
  if (!schedule) return data;
  const prog = new Set((data.metas || []).filter((g) => g.programada && !g.comprada && !g.archivado).map((g) => g.id));
  const extras = schedule.metas.filter((r) => prog.has(r.id) && r.fecha).map((r) => ({ fecha: r.fecha, monto: -r.monto, tipo: 'compra', refId: r.id, etiqueta: `Compra: ${r.nombre}` }));
  if (!extras.length) return data;
  return { ...data, extras: [...(data.extras || []), ...extras] };
}

/**
 * Si la nota de un gasto del día menciona un pago fijo planeado (por ejemplo «renta», «luz», «Totalplay»),
 * devuelve ese gasto y la fecha programada más cercana que todavía no confirmas. Así el gasto se registra
 * como ese pago del mes y no se cuenta dos veces.
 */
export function pagoFijoDeNota(data, nota, fecha) {
  const txt = normaliza(nota);
  if (!txt || !isValidISO(fecha)) return null;
  const { reales, omitidos } = resolucionesGasto(data);
  for (const g of (data.gastos || []).filter((x) => !x.archivado && controlDe(data, x) === 'confirmar')) {
    const palabras = normaliza(g.nombre).split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 4 && !PALABRAS_VACIAS.has(w));
    const esRentaG = g.categoria === 'renta' && /\b(renta|alquiler)\b/.test(txt);
    if (!esRentaG && !palabras.some((w) => new RegExp(`\\b${w}\\b`).test(txt))) continue;
    const fechas = expandRecurrence(g.rec, addDays(fecha, -40), addDays(fecha, 40));
    const libres = fechas.filter((f) => !reales.has(claveGasto(g.id, f)) && !omitidos.has(claveGasto(g.id, f)));
    const cerca = (xs) => xs.slice().sort((a, b) => Math.abs(daysBetween(a, fecha)) - Math.abs(daysBetween(b, fecha)))[0] || null;
    const libre = cerca(libres);
    const masCercana = cerca(fechas.filter((f) => !omitidos.has(claveGasto(g.id, f))));
    const yaPagada = masCercana && reales.has(claveGasto(g.id, masCercana));
    const futura = libres.filter((f) => f >= (masCercana || fecha)).sort()[0] || null;
    return {
      gasto: g,
      fechaProgramada: yaPagada ? futura : libre,
      confirmado: yaPagada ? { fechaProgramada: masCercana, fecha: reales.get(claveGasto(g.id, masCercana))?.fecha || masCercana } : null,
    };
  }
  return null;
}
const normaliza = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const PALABRAS_VACIAS = new Set(['pago', 'gasto', 'mensual', 'casa', 'para', 'semanal', 'otro', 'otros']);

/* ===================== Historial de gastos ===================== */

/**
 * Todo lo que realmente gastaste en un mes ('AAAA-MM'): gastos fijos confirmados, gastos del día
 * y, si se pide, los pagos de deudas. Con total por día y por categoría.
 */
export function historialGastos(data, mes, { deudas = false } = {}) {
  const desde = mes + '-01', hasta = addDays(addMonthsClamped(desde, 1, 1), -1);
  const gastos = new Map((data.gastos || []).map((g) => [g.id, g]));
  const deus = new Map((data.deudas || []).map((d) => [d.id, d]));
  const items = [];
  for (const t of data.transacciones || []) {
    if (!t.fecha || t.fecha < desde || t.fecha > hasta || !Number.isInteger(t.monto) || t.monto <= 0) continue;
    if (t.tipo === 'gasto_dia') {
      const [icono, catLarga] = CATEGORIAS_DIA[t.categoria] || ['🧾', 'Otro'];
      const cat = catLarga.split(' (')[0];
      const g = t.gastoId ? gastos.get(t.gastoId) : null;
      items.push({ id: t.id, tipo: 'dia', fecha: t.fecha, monto: t.monto, icono, catKey: t.categoria || 'otro', categoria: cat, nombre: t.nota || cat, detalle: g ? `del presupuesto ${g.nombre}` : '' });
    } else if (t.tipo === 'gasto_real') {
      const g = gastos.get(t.gastoId);
      items.push({ id: t.id, tipo: 'fijo', fecha: t.fecha, monto: t.monto, icono: '📌', catKey: g?.categoria || 'fijo', categoria: g ? CATEGORIA_FIJO[g.categoria] || 'Gastos fijos' : 'Gastos fijos', nombre: t.nota || g?.nombre || 'Gasto', detalle: [t.detalle ? `«${t.detalle}»` : '', t.credito ? `pagado a crédito${deus.get(t.credito) ? ` (${deus.get(t.credito).alias})` : ''}` : ''].filter(Boolean).join(' · '), credito: !!t.credito, programado: t.fechaProgramada && t.fechaProgramada !== t.fecha ? t.fechaProgramada : null, recargo: t.recargo || 0 });
    } else if (deudas && t.tipo === 'pago_deuda') {
      const d = deus.get(t.debtId);
      items.push({ id: t.id, tipo: 'deuda', fecha: t.fecha, monto: t.monto, icono: '💳', catKey: 'deuda', categoria: 'Pagos de deudas', nombre: d?.alias || t.nota || 'Pago de deuda', detalle: t.parcial ? 'abono' : '', recargo: t.recargo || 0 });
    }
  }
  // Posible duplicado: un gasto del día cargado al mismo gasto planeado que ya confirmaste, por el mismo monto y en fechas cercanas.
  const confirmados = (data.transacciones || []).filter((t) => t.tipo === 'gasto_real');
  for (const x of items) {
    if (x.tipo !== 'dia') continue;
    const t = (data.transacciones || []).find((y) => y.id === x.id);
    const gemelo = t?.gastoId && confirmados.find((r) => r.gastoId === t.gastoId && r.monto === t.monto && Math.abs(daysBetween(r.fecha, t.fecha)) <= 7);
    if (gemelo) x.duplicado = { id: gemelo.id, nombre: gastos.get(t.gastoId)?.nombre || 'ese gasto', fecha: gemelo.fecha };
  }
  items.sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));
  const dias = [];
  for (const x of items) {
    let d = dias[dias.length - 1];
    if (!d || d.fecha !== x.fecha) { d = { fecha: x.fecha, total: 0, items: [] }; dias.push(d); }
    d.items.push(x); d.total += x.monto;
  }
  const porCat = new Map();
  for (const x of items) {
    const c = porCat.get(x.categoria) || { categoria: x.categoria, icono: x.icono, catKey: x.catKey, total: 0, veces: 0 };
    c.total += x.monto; c.veces += 1; porCat.set(x.categoria, c);
  }
  // Si se incluyen los pagos de deudas, lo pagado a crédito no se suma otra vez: su dinero sale en esos pagos.
  const cuenta = (x) => !(deudas && x.credito);
  const suma = (tipo) => items.filter((x) => x.tipo === tipo && cuenta(x)).reduce((a, x) => a + x.monto, 0);
  return {
    mes, desde, hasta, items, dias,
    categorias: [...porCat.values()].sort((a, b) => b.total - a.total),
    total: items.filter(cuenta).reduce((a, x) => a + x.monto, 0),
    aCredito: items.filter((x) => x.credito).reduce((a, x) => a + x.monto, 0),
    fijos: suma('fijo'), delDia: suma('dia'), deudas: suma('deuda'),
  };
}
const CATEGORIA_FIJO = { renta: 'Renta', vivienda: 'Vivienda', alimentacion: 'Alimentación', transporte: 'Transporte', servicios: 'Servicios', salud: 'Salud', suplementos: 'Suplementos', dependientes: 'Dependientes', educacion: 'Educación', seguros: 'Seguros', mantenimiento: 'Mantenimiento', viajes: 'Viajes', contingencia: 'Contingencia', negocio: 'Negocio', discrecional: 'Gustos y salidas' };

/* ===================== Reconocimientos ===================== */

/**
 * Reconocimientos que el usuario gana solo con lo que hace: pagar en fecha, meses sin recargos,
 * deudas liquidadas, registrar sus gastos del día, sumar ingresos extra y llegar a CERO.
 * Cada uno trae si ya se ganó y, si tiene niveles, el avance al siguiente.
 */
export function reconocimientos(data, hoy) {
  const ini = data.perfil?.fechaInicial || null;
  const txs = data.transacciones || [];
  const pagos = txs.filter((t) => t.tipo === 'pago_deuda' && t.debtId);
  // Una cuota cuenta como pagada cuando se cubrió completa (con uno o varios abonos); su fecha es la del último abono.
  const completas = paidKeys(data);
  const pagoDe = new Map();
  for (const t of pagos.filter((x) => x.fechaProgramada).sort((a, b) => (a.fecha < b.fecha ? -1 : 1))) {
    const k = `${t.debtId}|${t.fechaProgramada}`;
    if (!completas.has(k)) continue;
    const prev = pagoDe.get(k);
    pagoDe.set(k, { ...t, recargo: (Number(prev?.recargo) || 0) + (Number(t.recargo) || 0) });
  }
  const aTiempo = [...pagoDe.values()].filter((t) => t.fecha && t.fecha <= t.fechaProgramada);
  const antes = aTiempo.filter((t) => t.fecha < t.fechaProgramada);
  const deudas = (data.deudas || []).filter((d) => !d.simulado);
  const lista = [];
  const niveles = (id, icono, titulo, valor, metas, textoNivel, textoFalta) => {
    const logrado = metas.filter((m) => valor >= m);
    const sig = metas.find((m) => valor < m) || null;
    lista.push({ id, icono, titulo, ganado: logrado.length > 0, nivel: logrado.length ? logrado[logrado.length - 1] : 0, valor, siguiente: sig,
      detalle: logrado.length ? textoNivel(logrado[logrado.length - 1]) : textoFalta(metas[0]),
      falta: sig ? textoFalta(sig) : null, clave: `${id}:${logrado.length ? logrado[logrado.length - 1] : 0}` });
  };

  lista.push({ id: 'primer_pago', icono: '✓', titulo: 'Primer pago registrado', ganado: pagos.length > 0, detalle: pagos.length ? 'Empezaste a llevar el control de tus pagos.' : 'Marca tu primer pago como pagado.', clave: 'primer_pago' });

  niveles('puntual', '📅', 'Puntual', aTiempo.length, [5, 10, 25],
    (n) => `${aTiempo.length} pagos confirmados a tiempo (nivel ${n}).`,
    (n) => `Llevas ${aTiempo.length} de ${n} pagos a tiempo.`);

  lista.push({ id: 'antes', icono: '⏱', titulo: 'Pagaste antes de la fecha', ganado: antes.length > 0,
    detalle: antes.length ? `${antes.length} ${antes.length === 1 ? 'pago confirmado' : 'pagos confirmados'} antes de su fecha.` : 'Confirma un pago antes del día en que vence.', clave: 'antes' });

  // Meses sin recargos: meses ya cerrados con al menos un pago, todos confirmados a tiempo y sin recargos.
  const mesActual = hoy.slice(0, 7);
  const mesesCerrados = [];
  if (ini) {
    for (let m = ini.slice(0, 7); m < mesActual; m = addMonthsClamped(m + '-01', 1).slice(0, 7)) mesesCerrados.push(m);
  }
  const estadoMes = (m) => {
    const desde = m + '-01', hasta = addDays(addMonthsClamped(desde, 1), -1);
    let cuotas = 0, ok = true;
    for (const d of deudas) {
      for (const c of debtInstallments(d, desde, hasta)) {
        if (ini && c.fecha < ini) continue;
        cuotas++;
        const t = pagoDe.get(`${d.id}|${c.fecha}`);
        if (!t || t.fecha > c.fecha || Number(t.recargo) > 0) ok = false;
      }
      if (Object.keys(d.recargos || {}).some((f) => f >= desde && f <= hasta)) ok = false;
    }
    return cuotas ? (ok ? 'ok' : 'mal') : 'sin';
  };
  let racha = 0, mejor = 0, totalOk = 0;
  for (const m of mesesCerrados) {
    const e = estadoMes(m);
    if (e === 'ok') { racha++; totalOk++; mejor = Math.max(mejor, racha); } else if (e === 'mal') racha = 0;
  }
  niveles('sin_recargos', '🛡', 'Meses sin recargos', totalOk, [1, 3, 6, 12],
    (n) => `${totalOk} ${totalOk === 1 ? 'mes cerrado' : 'meses cerrados'} con todos tus pagos a tiempo y sin recargos.`,
    (n) => totalOk ? `Llevas ${totalOk} de ${n} meses sin recargos.` : 'Cierra un mes con todos tus pagos a tiempo y sin recargos.');
  niveles('racha', '🔥', 'Racha', racha, [2, 3, 6, 12],
    (n) => `${racha} meses seguidos sin recargos${mejor > racha ? ` (tu mejor racha: ${mejor})` : ''}.`,
    (n) => `Llevas ${racha} de ${n} meses seguidos sin recargos.`);

  // Deudas liquidadas: todas sus cuotas ya vencieron y están pagadas (o la marcaste liquidada).
  const liquidadas = [];
  for (const d of deudas) {
    if (d.liquidada) { liquidadas.push(d); continue; }
    const fin = debtEndDate(d);
    if (!fin || fin > hoy) continue;
    const cs = debtInstallments(d, ini || '1900-01-01', fin).filter((c) => !ini || c.fecha >= ini);
    if (cs.length && cs.every((c) => pagoDe.has(`${d.id}|${c.fecha}`))) liquidadas.push(d);
  }
  for (const d of liquidadas) lista.push({ id: 'liquidada', icono: '🎉', titulo: `¡Adiós ${d.alias}!`, ganado: true, detalle: 'Terminaste de pagar esta deuda.', clave: `liquidada:${d.id}` });
  if (!liquidadas.length) lista.push({ id: 'liquidada', icono: '🎉', titulo: 'Deuda liquidada', ganado: false, detalle: 'Se gana el día que terminas de pagar una deuda.', clave: 'liquidada:0' });

  const diasGasto = new Set(txs.filter((t) => t.tipo === 'gasto_dia' && t.fecha).map((t) => t.fecha)).size;
  niveles('consciente', '👀', 'Consciente', diasGasto, [7, 30, 90],
    (n) => `${diasGasto} días registrando tus gastos del día.`,
    (n) => `Llevas ${diasGasto} de ${n} días registrando tus gastos del día.`);

  const extras = [
    ...txs.filter((t) => t.tipo === 'utilidad_extra' || t.tipo === 'venta_articulo'),
    ...(data.ingresos || []).filter((x) => x.rec?.freq === 'unica' && x.rec.inicio <= hoy && x.tipo !== 'fijo' && !/aguinaldo/i.test(x.fuente || '')),
  ];
  lista.push({ id: 'ingreso_extra', icono: '💪', titulo: 'Ingreso extra', ganado: extras.length > 0,
    total: extras.reduce((a, t) => a + t.monto, 0),
    detalle: extras.length ? `Registraste ${extras.length} ${extras.length === 1 ? 'ingreso extra' : 'ingresos extra'}.` : 'Registra un ingreso extra (una venta, horas extra, un trabajo).', clave: 'ingreso_extra' });

  const conDeuda = deudas.length > 0;
  const enCero = conDeuda && deudas.every((d) => liquidadas.includes(d) || d.archivado);
  lista.push({ id: 'cero', icono: '🏁', titulo: '¡Llegaste a CERO!', ganado: enCero, especial: true,
    detalle: enCero ? 'Ya no debes nada. Tu libertad llegó.' : 'El gran reconocimiento: se gana el día de tu último pago.', clave: 'cero' });

  return lista;
}

/* ===================== Simulador: ¿y si gano más? ===================== */

export const FRECUENCIAS_EXTRA = { unica: 'Una sola vez', semanal: 'Cada semana', cada14: 'Cada 14 días', quincenal: 'Cada quincena', mensual: 'Cada mes' };

/**
 * Simula un ingreso extra sin tocar los datos: compara el plan actual contra el plan con el extra.
 * No adelanta pagos ni propone qué deuda pagar: solo muestra faltantes, saldo mes a mes y fechas de compra.
 * base = datos del plan (reales + préstamos simulados), sin compras de metas; extra = { monto, freq, inicio, veces? }.
 */
export function simularIngresoExtra(base, extra, { escenario = 'conservador', hoy, meses = 12 } = {}) {
  if (!extra || !Number.isInteger(extra.monto) || extra.monto <= 0 || !FRECUENCIAS_EXTRA[extra.freq] || !isValidISO(extra.inicio)) return { ok: false, error: 'Escribe cuánto y desde cuándo.' };
  const rec = { freq: extra.freq, inicio: extra.inicio };
  if (extra.freq !== 'unica' && Number.isInteger(extra.veces) && extra.veces > 0) rec.veces = extra.veces;
  const ing = { id: 'sim-ingreso-extra', fuente: 'Ingreso extra (simulado)', monto: extra.monto, certeza: 'confirmado', tipo: 'variable', rec };
  const sim = { ...base, ingresos: [...(base.ingresos || []), ing] };
  const opts = { escenario, hoy };
  const conMetas = (base.metas || []).some((g) => !g.comprada && !g.archivado);
  const metasB = conMetas ? goalSchedule(base, opts) : null;
  const metasS = conMetas ? goalSchedule(sim, opts) : null;
  const ultMeta = [...(metasB?.metas || []), ...(metasS?.metas || [])].map((r) => r.fecha).filter(Boolean).sort().pop();
  const hastaMin = [ultMeta ? addMonthsClamped(ultMeta, 1) : null, addMonthsClamped(hoy, meses)].filter(Boolean).sort().pop();
  const pB = project(withGoals(base, metasB), { ...opts, hastaMin });
  const pS = project(withGoals(sim, metasS), { ...opts, hastaMin });
  if (!pB.ok || !pS.ok) return { ok: false, error: pB.error || pS.error || 'No se pudo simular.' };
  const mB = monthlyCuts(pB).slice(0, meses), mS = monthlyCuts(pS).slice(0, meses);
  const fin = mB.length ? mB[mB.length - 1].hasta : hoy;
  const extraTotal = expandRecurrence(rec, hoy, fin).length * extra.monto;
  const diasRojos = (p) => p.dias.filter((d) => d.fecha >= p.hoy && d.fecha <= fin && d.faltante > 0).length;
  const porMeta = (metasB?.metas || []).map((r) => {
    const s2 = (metasS?.metas || []).find((x) => x.id === r.id);
    return { id: r.id, nombre: r.nombre, monto: r.monto, fechaAntes: r.fecha || null, fechaDespues: s2?.fecha || null };
  });
  return {
    ok: true, ing, fin, extraTotal,
    antes: { proj: pB, faltanteMaximo: pB.faltanteMaximo || 0, primerFaltante: pB.primerFaltante || null, diasRojos: diasRojos(pB), cierre: mB.length ? mB[mB.length - 1].cierre : null, cero: pB.cero },
    despues: { proj: pS, faltanteMaximo: pS.faltanteMaximo || 0, primerFaltante: pS.primerFaltante || null, diasRojos: diasRojos(pS), cierre: mS.length ? mS[mS.length - 1].cierre : null, cero: pS.cero },
    meses: mB.map((m, i) => ({ mes: m.mes, antes: m.cierre, despues: mS[i] ? mS[i].cierre : null, faltaAntes: m.faltanteMax, faltaDespues: mS[i] ? mS[i].faltanteMax : 0 })),
    metas: porMeta,
  };
}

/* ===================== Alertas y recordatorios de pago ===================== */

/**
 * Lista de avisos de pago de deudas, de lo más urgente a lo más lejano.
 * nivel: 'vencido' (ya pasó y no lo confirmaste: riesgo de recargo), 'hoy',
 * 'pronto' (dentro de tus días de anticipación) o 'proximo' (resto del horizonte de aviso).
 * alcanza = false cuando tu proyección muestra faltante ese día.
 */
export function paymentAlerts(data, proj, { hoy, anticipacion = 3, horizonteDias = 30 } = {}) {
  if (!data?.perfil || !isValidISO(hoy)) return [];
  const out = [];
  for (const v of pendingPayments(data, hoy)) {
    const d = (data.deudas || []).find((x) => x.id === v.debtId);
    out.push({ ...v, dias: daysBetween(hoy, v.fecha), nivel: v.fecha < hoy ? 'vencido' : 'hoy', recargo: Number.isInteger(d?.recargo) ? d.recargo : null });
  }
  const pagadas = paidKeys(data);
  const abonos = abonosCuotas(data);
  const hasta = addDays(hoy, Math.max(horizonteDias, anticipacion));
  const desde = addDays(hoy, 1);
  const porDia = new Map((proj?.dias || []).map((x) => [x.fecha, x]));
  for (const d of (data.deudas || []).filter((x) => !x.archivado && !x.simulado)) {
    for (const c of debtInstallments(d, desde, hasta)) {
      if (pagadas.has(`${d.id}|${c.fecha}`)) continue;
      const dias = daysBetween(hoy, c.fecha);
      const ab = abonos.get(`${d.id}|${c.fecha}`) || 0;
      out.push({ debtId: d.id, alias: d.alias, fecha: c.fecha, monto: c.monto - ab, total: c.monto, abonado: ab, dias, nivel: dias <= anticipacion ? 'pronto' : 'proximo', recargo: Number.isInteger(d.recargo) ? d.recargo : null });
    }
  }
  const orden = { vencido: 0, hoy: 1, pronto: 2, proximo: 3 };
  for (const a of out) {
    const dia = porDia.get(a.fecha);
    a.alcanza = a.nivel === 'vencido' ? null : !(dia && dia.faltante > 0);
  }
  return out.sort((a, b) => orden[a.nivel] - orden[b.nivel] || (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
}

/**
 * Pagos de deudas de un mes ('AAAA-MM'): cada cuota con su estado (pagada, vencida, falta),
 * abonos extra, totales del mes, cuánto te queda por deuda al cerrar el mes y lo pagado acumulado.
 * Todo cuadra: pagado + vencido + falta = programado del mes.
 */
export function estadoMesDeudas(data, hoy, mes) {
  if (!isValidISO(hoy)) return null;
  const desde = (mes && /^\d{4}-\d{2}$/.test(mes) ? mes : hoy.slice(0, 7)) + '-01';
  const hasta = addDays(addMonthsClamped(desde, 1, 1), -1);
  const txs = (data.transacciones || []).filter((t) => t.tipo === 'pago_deuda' && t.debtId && Number.isInteger(t.monto));
  const porClave = new Map(); // clave → pagos de esa cuota (uno o varios abonos)
  for (const t of txs) if (t.fechaProgramada) { const k = `${t.debtId}|${t.fechaProgramada}`; porClave.set(k, [...(porClave.get(k) || []), t]); }
  const completas = paidKeys(data);
  const ini = data.perfil?.fechaInicial;
  const cuotas = [], extras = [], deudas = [];
  const tot = { programado: 0, pagado: 0, vencido: 0, pendiente: 0, extra: 0, quedaFinal: 0, quedaInicio: 0 };
  for (const d of (data.deudas || []).filter((x) => vigente(x) && !x.simulado)) {
    const fin = debtEndDate(d);
    const mesC = debtInstallments(d, desde, hasta);
    const fila = { debtId: d.id, alias: d.alias, cuotas: 0, programado: 0, pagado: 0, vencido: 0, pendiente: 0, quedaFinal: 0, quedaInicio: 0, termina: !!(fin && fin >= desde && fin <= hasta), fin };
    for (const c of mesC) {
      const k = `${d.id}|${c.fecha}`;
      const ts = porClave.get(k) || [];
      const pagada = completas.has(k);
      const abonado = ts.reduce((a, t) => a + t.monto, 0);
      const ultimo = ts.slice().sort((a, b) => (a.fecha < b.fecha ? -1 : 1)).pop() || null;
      const estado = pagada ? 'pagado' : c.fecha < hoy && (!ini || c.fecha >= ini) ? 'vencido' : c.fecha < hoy && !ts.length ? 'antes' : 'falta';
      const resta = pagada ? 0 : Math.max(0, c.monto - abonado);
      const item = { debtId: d.id, alias: d.alias, fecha: c.fecha, monto: c.monto, estado, pagadoCon: abonado, pagadoEl: ultimo?.fecha || null, txId: ultimo?.id || null, abonos: ts.length, resta, parcial: !pagada && abonado > 0 };
      cuotas.push(item);
      fila.cuotas += 1; fila.programado += c.monto;
      if (estado === 'pagado') fila.pagado += abonado;
      else if (estado === 'antes') fila.pagado += c.monto;
      else {
        fila.pagado += abonado;
        if (estado === 'vencido') fila.vencido += resta; else fila.pendiente += resta;
      }
    }
    for (const t of txs) {
      if (t.debtId !== d.id || t.fecha < desde || t.fecha > hasta) continue;
      if (t.fechaProgramada && mesC.some((c) => c.fecha === t.fechaProgramada)) continue;
      if (t.fechaProgramada && debtInstallments(d, t.fechaProgramada, t.fechaProgramada).length) continue; // cuota de otro mes pagada aquí
      extras.push({ debtId: d.id, alias: d.alias, fecha: t.fecha, monto: t.monto, txId: t.id, nota: t.nota || '' });
      tot.extra += t.monto;
    }
    if (fin) {
      const despues = fin > hasta ? debtInstallments(d, addDays(hasta, 1), fin) : [];
      fila.quedaFinal = despues.filter((c) => !completas.has(`${d.id}|${c.fecha}`)).reduce((a, c) => a + c.monto - (porClave.get(`${d.id}|${c.fecha}`) || []).reduce((x, t) => x + t.monto, 0), 0) + fila.vencido;
      fila.quedaInicio = fila.quedaFinal + fila.pagado + fila.pendiente;
    }
    if (fila.cuotas || fila.quedaFinal) deudas.push(fila);
    tot.programado += fila.programado; tot.pagado += fila.pagado; tot.vencido += fila.vencido; tot.pendiente += fila.pendiente;
    tot.quedaFinal += fila.quedaFinal; tot.quedaInicio += fila.quedaInicio;
  }
  const acumulado = txs.filter((t) => t.fecha <= hasta && (!ini || t.fecha >= ini)).reduce((a, t) => a + t.monto, 0);
  return {
    desde, hasta, mes: desde.slice(0, 7), ...tot, acumulado,
    cuotas: cuotas.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.alias.localeCompare(b.alias))),
    extras: extras.sort((a, b) => (a.fecha < b.fecha ? -1 : 1)),
    deudas: deudas.sort((a, b) => b.programado - a.programado),
    terminan: deudas.filter((x) => x.termina).map((x) => x.alias),
  };
}

/** Resumen de alertas para la campana y los avisos. */
export function alertSummary(alerts) {
  const n = (k) => alerts.filter((a) => a.nivel === k);
  const v = n('vencido'), h = n('hoy'), p = n('pronto');
  return {
    vencidos: v.length, hoy: h.length, pronto: p.length,
    urgentes: v.length + h.length + p.length,
    montoUrgente: [...v, ...h, ...p].reduce((a, x) => a + x.monto, 0),
    recargoEnRiesgo: v.reduce((a, x) => a + (x.recargo || 0), 0),
    sinFondos: [...h, ...p].filter((x) => x.alcanza === false).length,
  };
}

/* ===================== Calendario mensual (almanaque) ===================== */

/** Número de cuota, total, saldo de cuotas después de esta y siguiente pago. */
export function installmentInfo(debt, fecha) {
  const fin = debtEndDate(debt);
  const todas = debtInstallments(debt, '1900-01-01', fin || addDays(fecha, 366 * 5));
  const i = todas.findIndex((c) => c.fecha === fecha);
  if (i < 0) return null;
  const despues = todas.slice(i + 1);
  return {
    numero: i + 1,
    total: fin ? todas.length : null,
    restanteDespues: fin ? despues.reduce((a, c) => a + c.monto, 0) : null,
    siguiente: despues[0] || null,
    esUltima: !!fin && i === todas.length - 1,
  };
}

/**
 * Almanaque de un mes ('AAAA-MM'): semanas de domingo a sábado con los pagos de deuda
 * (y los ingresos) de cada día, su estado y el saldo proyectado.
 * Estado del pago: pagado | vencido | hoy | pendiente | previo (antes de tu última conciliación).
 */
export function monthCalendar(data, proj, mes, hoy) {
  const [y, m] = mes.split('-').map(Number);
  const primero = `${mes}-01`;
  const ultimo = `${mes}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
  const pagadas = new Map((data.transacciones || []).filter((t) => t.tipo === 'pago_deuda').map((t) => [`${t.debtId}|${t.fechaProgramada}`, t]));
  const inicio = data.perfil.fechaInicial;
  const porDia = new Map();
  const add = (f, k, v) => { if (!porDia.has(f)) porDia.set(f, { pagos: [], ingresos: [] }); porDia.get(f)[k].push(v); };

  for (const d of (data.deudas || []).filter((x) => vigente(x) && !x.simulado)) {
    for (const c of debtInstallments(d, primero, ultimo)) {
      const tx = pagadas.get(`${d.id}|${c.fecha}`);
      let estado;
      if (tx) estado = 'pagado';
      else if (inicio && c.fecha < inicio) estado = 'previo';
      else if (c.fecha < hoy) estado = 'vencido';
      else if (c.fecha === hoy) estado = 'hoy';
      else estado = 'pendiente';
      add(c.fecha, 'pagos', { debtId: d.id, alias: d.alias, tipo: d.tipo, calendario: d.calendario, fecha: c.fecha, monto: c.monto, estado, recargo: Number.isInteger(d.recargo) ? d.recargo : null, pago: tx ? { fecha: tx.fecha, monto: tx.monto, id: tx.id } : null });
    }
  }
  for (const i of (data.ingresos || []).filter((x) => !x.archivado && Number.isInteger(x.monto))) {
    for (const f of expandRecurrence(i.rec, primero, ultimo)) add(f, 'ingresos', { id: i.id, fuente: i.fuente, monto: i.monto, certeza: i.certeza });
  }

  const dias = new Map((proj?.dias || []).map((x) => [x.fecha, x]));
  const prioridad = ['vencido', 'hoy', 'pendiente', 'pagado', 'previo'];
  const semanas = [];
  const dow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  let semana = new Array(dow).fill(null);
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    const f = `${mes}-${String(d).padStart(2, '0')}`;
    const e = porDia.get(f) || { pagos: [], ingresos: [] };
    const pd = dias.get(f);
    const estado = e.pagos.length ? prioridad.find((p) => e.pagos.some((x) => x.estado === p)) : null;
    semana.push({
      fecha: f, dia: d, hoy: f === hoy, pagos: e.pagos, ingresos: e.ingresos, estado,
      totalPagos: e.pagos.reduce((a, x) => a + x.monto, 0),
      totalIngresos: e.ingresos.reduce((a, x) => a + x.monto, 0),
      saldo: pd ? pd.cierre : null, faltante: pd ? pd.faltante : 0,
    });
    if (semana.length === 7) { semanas.push(semana); semana = []; }
  }
  if (semana.length) { while (semana.length < 7) semana.push(null); semanas.push(semana); }

  const pagos = [...porDia.values()].flatMap((x) => x.pagos).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  const suma = (fn) => pagos.filter(fn).reduce((a, x) => a + x.monto, 0);
  const diaMayor = semanas.flat().filter(Boolean).reduce((a, b) => (!a || b.totalPagos > a.totalPagos ? b : a), null);
  return {
    mes, primero, ultimo, semanas, pagos,
    resumen: {
      total: suma(() => true), n: pagos.length,
      pagado: suma((x) => x.estado === 'pagado'), nPagados: pagos.filter((x) => x.estado === 'pagado').length,
      pendiente: suma((x) => x.estado === 'pendiente' || x.estado === 'hoy'), nPendientes: pagos.filter((x) => x.estado === 'pendiente' || x.estado === 'hoy').length,
      vencido: suma((x) => x.estado === 'vencido'), nVencidos: pagos.filter((x) => x.estado === 'vencido').length,
      ingresos: [...porDia.values()].flatMap((x) => x.ingresos).reduce((a, x) => a + x.monto, 0),
      diaMayor: diaMayor && diaMayor.totalPagos ? { fecha: diaMayor.fecha, monto: diaMayor.totalPagos } : null,
      diasConFaltante: semanas.flat().filter((x) => x && x.pagos.length && x.faltante > 0).length,
    },
  };
}

/* ------------------------- Consulta a una fecha ------------------------- */

/**
 * ¿Cuánto pago desde hoy hasta una fecha y cuánto me queda ese día?
 * Usa la misma proyección diaria del plan (mismo escenario y supuestos).
 * Incluye los movimientos de hoy: parte del saldo con el que empiezas el día.
 * Devuelve totales por tipo, la lista de pagos y el saldo al cierre de la fecha.
 */
export function consultaFecha(data, { escenario = 'conservador', hoy, fecha } = {}) {
  if (!isValidISO(fecha)) return { ok: false, error: 'Elige una fecha válida.' };
  if (!isValidISO(hoy)) return { ok: false, error: 'Falta la fecha de hoy.' };
  if (fecha < hoy) return { ok: false, error: 'Elige una fecha de hoy en adelante.' };
  const p = project(data, { escenario, hoy, hastaMin: fecha });
  if (!p.ok) return p;
  const tramo = p.dias.filter((d) => d.fecha >= hoy && d.fecha <= fecha);
  if (!tramo.length) return { ok: false, error: 'La fecha está fuera de tu plan.' };

  const eventos = tramo.flatMap((d) => d.eventos.map((e) => ({ ...e, fecha: d.fecha })));
  const suma = (f) => eventos.filter(f).reduce((a, e) => a + e.monto, 0);
  const pagos = eventos
    .filter((e) => e.tipo === 'deuda' && e.monto < 0)
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.monto - b.monto));
  // Pagos agrupados por deuda (para "cuánto le pago a cada quien").
  const porDeuda = new Map();
  for (const e of pagos) {
    const k = e.refId || e.etiqueta;
    const x = porDeuda.get(k) || { refId: e.refId, etiqueta: e.etiqueta.replace(/^Pago(do:)? /, ''), monto: 0, pagos: 0 };
    x.monto += -e.monto; x.pagos += 1;
    porDeuda.set(k, x);
  }
  const nombres = new Map((data.deudas || []).map((d) => [d.id, d.alias]));
  for (const x of porDeuda.values()) if (nombres.has(x.refId)) x.etiqueta = nombres.get(x.refId);

  const inicio = tramo[0].apertura;
  const final = tramo[tramo.length - 1];
  const minimo = tramo.reduce((m, d) => (d.minIntradia < m.monto ? { monto: d.minIntradia, fecha: d.fecha } : m), { monto: Infinity, fecha: null });
  const diasFaltante = tramo.filter((d) => d.faltante > 0);
  return {
    ok: true,
    hoy,
    fecha,
    dias: daysBetween(hoy, fecha),
    saldoInicio: inicio,
    totalPagosDeuda: -suma((e) => e.tipo === 'deuda' && e.monto < 0),
    numPagosDeuda: pagos.length,
    totalGastos: -suma((e) => e.tipo === 'gasto'),
    totalIngresos: suma((e) => e.monto > 0),
    totalOtros: Math.abs(suma((e) => e.monto < 0 && e.tipo !== 'deuda' && e.tipo !== 'gasto')),
    totalSalidas: -suma((e) => e.monto < 0),
    saldoFinal: final.cierre,
    reserva: p.reserva,
    disponibleFinal: final.cierre - p.reserva,
    minimo: Number.isFinite(minimo.monto) ? minimo : null,
    primerFaltante: diasFaltante[0] ? { fecha: diasFaltante[0].fecha, monto: diasFaltante[0].faltante } : null,
    faltanteMaximo: diasFaltante.reduce((m, d) => Math.max(m, d.faltante), 0),
    pagos,
    porDeuda: [...porDeuda.values()].sort((a, b) => b.monto - a.monto),
    movimientosDelDia: final.eventos,
    movimientos: eventos,
    escenario: p.escenario,
  };
}

/**
 * Por qué el gasto de vida de un mes es distinto a otros meses:
 * gastos semanales o cada 14 días que caen más veces de lo normal, y gastos
 * bimestrales, trimestrales, semestrales, anuales o únicos que tocan ese mes.
 */
export function porQueVida(data, { desde, hasta, hoy }) {
  const nivel = data.perfil?.nivelPresupuesto || 'habitual';
  const out = [];
  const inicioMes = `${desde.slice(0, 7)}-01`;
  for (const g of (data.gastos || []).filter((x) => !x.archivado)) {
    const monto = budgetAmount(g, nivel);
    if (!monto || !g.rec) continue;
    const n = expandRecurrence(g.rec, desde, hasta).length;
    if (!n) continue;
    const f = g.rec.freq;
    if (['semanal', 'cada14', 'diaria'].includes(f)) {
      const normal = f === 'semanal' ? 4 : f === 'cada14' ? 2 : 30;
      if (desde === inicioMes && n > normal) out.push({ nombre: g.nombre, motivo: `${n} veces este mes (lo normal son ${normal})`, extra: (n - normal) * monto });
    } else if (['bimestral', 'trimestral', 'semestral', 'anual', 'unica', 'fechas'].includes(f)) {
      out.push({ nombre: g.nombre, motivo: f === 'unica' ? 'gasto de una sola vez' : `le toca este mes (${FRECUENCIAS[f].split(' (')[0].toLowerCase()})`, extra: n * monto });
    }
  }
  out.sort((a, b) => b.extra - a.extra);
  return { razones: out, parcial: desde !== inicioMes ? desde : null };
}
