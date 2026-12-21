/**
 * CERO · núcleo de la interfaz: estado, formato, persistencia, formularios y diálogos.
 * Las vistas NO calculan: todo número sale de engine.js.
 */
import * as E from '../engine.js';
import * as S from '../schema.js';
import * as store from '../store.js';

export { E, S, store };

/* ------------------------------ Estado ------------------------------ */

function leer(k, def) { try { return localStorage.getItem(k) || def; } catch { return def; } }
export function guardarPref(k, v) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } }

export const state = {
  modo: null,
  data: null,
  hoy: E.todayLocal(),
  proj: null,
  metas: null,
  cambio: null,
  onboarding: null,
  periodo: leer('cero.periodo', 'mes'),
  tema: leer('cero.tema', 'confianza'),
  vista: leer('cero.vista', 'sencilla'),
};

/* ---------------------- Organización en 5 secciones ---------------------- */

/** Cada sección responde una pregunta y agrupa sus pantallas como pestañas. */
export const SECCIONES = [
  { id: 'inicio', icono: 'home', nombre: 'Inicio', pregunta: '¿Cómo voy?', tabs: [['inicio', 'Resumen'], ['agenda', 'Mes a mes'], ['consulta', 'Consultar fecha'], ['informe', 'Cómo se calcula']] },
  { id: 'pagos', icono: 'bell', nombre: 'Pagos', pregunta: '¿Qué tengo que pagar y cuándo?', tabs: [['alertas', 'Próximos pagos'], ['pagosmes', 'Mes a mes'], ['calendario', 'Calendario']] },
  { id: 'dinero', icono: 'wallet', nombre: 'Mi dinero', pregunta: '¿Cuánto gano, gasto y debo?', tabs: [['deudas', 'Deudas'], ['ingresos', 'Ingresos'], ['vida', 'Gastos'], ['diario', 'Del día'], ['historial', 'Historial'], ['planreal', 'Plan vs real']] },
  { id: 'planes', icono: 'target', nombre: 'Mis planes', pregunta: '¿Qué quiero lograr?', tabs: [['metas', 'Metas'], ['simular', '¿Y si gano más?'], ['prestamos', 'Préstamos'], ['misiones', 'Logros']] },
  { id: 'perfil', icono: 'user', nombre: 'Perfil', pregunta: 'Tus datos y ajustes', tabs: [['perfil', 'Perfil']] },
];
export const seccionDe = (ruta) => SECCIONES.find((s) => s.tabs.some(([r]) => r === ruta)) || SECCIONES[0];
/** Pestañas de la sección a la que pertenece la ruta. */
export const tabsDe = (ruta) => { const s = seccionDe(ruta); return s.tabs.length > 1 ? tabs(s.tabs, ruta) : ''; };

/** Vista sencilla (frases y pocos números) o detallada (tablas, gráficas y cálculos). */
export function aplicarVista(v) {
  state.vista = v === 'detallada' ? 'detallada' : 'sencilla';
  document.body.classList.toggle('vista-sencilla', state.vista === 'sencilla');
  document.body.classList.toggle('vista-detallada', state.vista === 'detallada');
}

/** Registro de acciones: cada vista agrega las suyas. data-act="nombre" en un botón las dispara. */
export const actions = {};
/** Registro de vistas por ruta. */
export const views = {};
/** Re-render: lo define app.js. */
export const ui = { render: () => {} };

/* ------------------------------ Formato ------------------------------ */

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
/** En vista sencilla se redondea al peso y no se muestran centavos ($6,259); en detallada, exacto ($6,259.00). */
export const money = (c) => {
  const m = state.data?.perfil?.moneda || 'MXN';
  if (!Number.isFinite(c)) return E.formatMoney(c, m);
  // Estilo fintech: los centavos solo aparecen cuando existen (y en vista sencilla, nunca).
  const v = state.vista === 'sencilla' ? Math.round(c / 100) * 100 : c;
  return E.formatMoney(v, m).replace(/[.,]00(?=\D*$)/, '');
};
export const signed = (c) => `${c < 0 ? '−' : ''}${money(Math.abs(c))}`;
export const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const MESES_L = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export function fdate(iso, conDia = false) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${conDia ? DIAS[dow] + ' ' : ''}${d} ${MESES[m - 1]} ${y}`;
}
/** Texto del motor con fechas ISO convertidas a formato legible. */
export const tx = (s) => esc(String(s ?? '').replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (m) => fdate(m)));
export const nowISO = () => new Date().toISOString();
export const freqCorta = (rec) => (E.FRECUENCIAS[rec?.freq] || '').split(' (')[0];

/* --------------------------- Plan y cálculo --------------------------- */

export function simulados() {
  return (state.data?.creditos || []).filter((c) => c.simular && !c.archivado).map((c) => c.id);
}
/** Datos reales + préstamos en simulación. */
export function planBase() {
  return E.withCredits(state.data, simulados());
}
/** Plan vigente: datos reales + préstamos simulados + compras de metas programadas. */
export function planData() {
  return E.withGoals(planBase(), state.metas);
}

export function recompute() {
  if (!state.data || !state.data.perfil.fechaInicial) { state.proj = null; state.metas = null; return; }
  const opts = { escenario: state.data.perfil.escenario, hoy: state.hoy };
  state.metas = (state.data.metas || []).some((g) => !g.comprada && !g.archivado) ? E.goalSchedule(planBase(), opts) : null;
  const ultimaMeta = (state.metas?.metas || []).map((r) => r.fecha).filter(Boolean).sort().pop();
  state.proj = E.project(planData(), { ...opts, hastaMin: ultimaMeta ? E.addMonthsClamped(ultimaMeta, 1) : null });
}

export function totals() {
  return E.sectionTotals(planData(), state.hoy, state.periodo);
}

const ESTADOS = {
  viable: 'Ruta financiada', no_financiada: 'Hay meses en que te falta dinero', incompleta: 'Diagnóstico incompleto',
  fuera_horizonte: 'Fuera del horizonte', sin_deudas: 'Sin deudas registradas',
};
export const estadoCorto = (k) => ESTADOS[k] || k;

function resumen() {
  const p = state.proj;
  if (!p || !p.ok) return null;
  const inf = E.freedomReport(planData(), p);
  return { faltante: p.faltanteMaximo, libre: p.libreHoy, libertad: inf?.libertad || p.cero.fecha || null };
}

/** Guarda, recalcula y explica qué cambió. */
export function commit(accion, detalle = {}) {
  const antes = resumen();
  // Cambios que deben aplicarse después de medir «antes» (p. ej. pausar una deuda).
  if (typeof detalle.aplicar === 'function') { const f = detalle.aplicar; delete detalle.aplicar; f(); }
  store.audit(state.data, accion, detalle);
  store.save(state.modo, state.data);
  recompute();
  const despues = resumen();
  state.cambio = describeChange(antes, despues);
  if (detalle.mensaje && state.cambio) state.cambio = { texto: `${detalle.mensaje}. ${state.cambio.texto}` };
  const nuevos = logrosNuevos();
  if (nuevos.length && state.cambio) state.cambio = { texto: `🏆 Nuevo reconocimiento: ${nuevos.map((x) => x.titulo).join(', ')}. ${state.cambio.texto}`, logro: true };
  ui.render();
}

/** Reconocimientos recién ganados (se recuerdan por usuario en este teléfono para avisar una sola vez). */
export function logrosNuevos() {
  if (!state.data || state.modo !== 'real') return [];
  let lista;
  try { lista = E.reconocimientos(state.data, state.hoy).filter((x) => x.ganado); } catch { return []; }
  const k = `cero.logros.${state.cuenta?.usuario || 'local'}`;
  let vistos = null;
  try { vistos = JSON.parse(localStorage.getItem(k) || 'null'); } catch { vistos = null; }
  const claves = lista.map((x) => x.clave);
  try { localStorage.setItem(k, JSON.stringify(claves)); } catch { /* sin almacenamiento */ }
  if (!Array.isArray(vistos)) return []; // primera vez: se guardan sin avisar
  return lista.filter((x) => !vistos.includes(x.clave));
}

function describeChange(a, b) {
  if (!a || !b) return null;
  const partes = [];
  if (a.libertad !== b.libertad) partes.push(`fecha de libertad ${fdate(a.libertad)} → ${fdate(b.libertad)}`);
  if (a.faltante !== b.faltante) partes.push(`dinero que necesitas conseguir ${money(a.faltante)} → ${money(b.faltante)}`);
  if (a.libre !== b.libre) partes.push(`puedes gastar hoy ${money(a.libre)} → ${money(b.libre)}`);
  return { texto: partes.length ? partes.join(' · ') : 'Guardado. Tu proyección no cambió.' };
}

/** Mantiene el scroll al volver a pintar (para controles dentro de la página). */
export function keepScroll(fn) {
  const y = window.scrollY;
  fn();
  window.scrollTo(0, y);
}

/* ------------------------------ Íconos ------------------------------ */

const P = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  report: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  income: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>',
  life: '<path d="M4 20V10l8-6 8 6v10"/><path d="M10 20v-6h4v6"/>',
  debt: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
  loan: '<path d="M4 10l8-5 8 5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
  backup: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 19h14"/>',
  spark: '<path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',
  wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4z"/><path d="M4 7V5h12v2M16 13h2"/>',
  plan: '<path d="M4 18l5-6 4 3 7-9"/><path d="M15 6h5v5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  // Categorías (un solo juego de íconos de línea)
  cart: '<path d="M3 4h2l2.4 11h10.2L20 8H6.2"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  food: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10"/><path d="M17 21V3c-2.2 1.2-3 3.6-3 7h3"/>',
  store: '<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9"/><path d="M5 11v9h14v-9M10 20v-5h4v5"/>',
  sweet: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M9 6.5l.5 1M14.5 6.5l-.5 1M17 11l-1 .3"/>',
  car: '<path d="M5 16V12l2-5h10l2 5v4"/><path d="M3 16h18v2H3zM7 12h10"/><circle cx="7.5" cy="18.5" r="1.3"/><circle cx="16.5" cy="18.5" r="1.3"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>',
  tv: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M9 21h6M9 2.5l3 3 3-3"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>',
  pill: '<rect x="3.5" y="9" width="17" height="6" rx="3" transform="rotate(-35 12 12)"/><path d="M9.6 8.6l4.8 6.8"/>',
  cup: '<path d="M7 4h10l-1.2 16H8.2z"/><path d="M6.5 9h11M13 4l2-2"/>',
  shirt: '<path d="M9 4l3 2 3-2 5 3-2 4-2-1v10H8V10l-2 1-2-4z"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3 9h18v-0M12 9v11M12 9c-2-4-6-4-6-1.5S10 9 12 9zM12 9c2-4 6-4 6-1.5S14 9 12 9z"/>',
  paw: '<circle cx="7" cy="10" r="1.7"/><circle cx="10.5" cy="6.5" r="1.7"/><circle cx="14.5" cy="6.5" r="1.7"/><circle cx="18" cy="10" r="1.7"/><path d="M8.5 17.5c0-3 1.7-5 3.5-5s3.5 2 3.5 5c0 1.7-1.6 2.3-3.5 1.6-1.9.7-3.5.1-3.5-1.6z"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 12h18"/>',
  dots: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2 2M14 9l2 2"/>',
  pin: '<path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2"/>',
};

/** Ícono de línea de cada categoría (gastos del día, gastos fijos y deudas). */
const ICONO_CAT = {
  super: 'cart', comida_fuera: 'food', tiendita: 'store', antojos: 'sweet', transporte: 'car', servicios: 'bolt', entretenimiento: 'film',
  suscripciones: 'tv', celular: 'phone', salud: 'pill', suplementos: 'cup', hogar: 'home', ropa: 'shirt', regalos: 'gift', mascotas: 'paw',
  negocio: 'briefcase', otro: 'dots', renta: 'key', vivienda: 'home', alimentacion: 'cart', educacion: 'report', seguros: 'check',
  dependientes: 'user', mantenimiento: 'home', contingencia: 'alert', discrecional: 'sweet', deuda: 'debt', fijo: 'pin',
};
const EMOJI_FIJO = { renta: '🔑', vivienda: '🏠', alimentacion: '🛒', transporte: '🚗', servicios: '💡', salud: '💊', suplementos: '🥤', dependientes: '👪', educacion: '📚', seguros: '🛡️', mantenimiento: '🔧', viajes: '✈️', contingencia: '🧯', negocio: '💼', discrecional: '🎉', deuda: '💳', fijo: '📌' };
/** Ícono de cada categoría: los emojis de siempre, sobre un círculo de color suave. */
export const catIcon = (k, size = 18) => `<span class="cat-svg cat-emoji c-${esc(String(k))}" style="font-size:${Math.round(size * 1.05)}px">${(E.CATEGORIAS_DIA[k] || [])[0] || EMOJI_FIJO[k] || '🧾'}</span>`;
export const icon = (k, size = 20) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k] || ''}</svg>`;

/* --------------------------- Piezas visuales --------------------------- */

export function seg(name, val, opts, extra = '') {
  return `<div class="seg" role="group" ${extra}>${opts.map(([v, l]) => `<button type="button" class="${val === v ? 'on' : ''}" aria-pressed="${val === v}" data-act="set-${name}" data-v="${esc(v)}">${l}</button>`).join('')}</div>`;
}
export function stat(label, value, note = '', tone = '', ayuda = '') {
  return `<div class="stat ${tone}"><p class="stat-l">${label}${ayuda ? info(ayuda, label) : ''}</p><p class="stat-v">${value}</p>${note ? `<p class="stat-n">${note}</p>` : ''}</div>`;
}
/** Botón ⓘ que explica en una línea qué significa un dato. */
export function info(texto, titulo = '') {
  return `<button type="button" class="info" data-act="info" data-t="${esc(texto)}" data-h="${esc(String(titulo).replace(/<[^>]*>/g, ''))}" aria-label="Qué significa${titulo ? ' ' + esc(String(titulo).replace(/<[^>]*>/g, '')) : ''}">i</button>`;
}
actions['set-vista'] = (b) => keepScroll(() => { aplicarVista(b.dataset.v); guardarPref('cero.vista', state.vista); ui.render(); });
actions.info = (b) => openSheet(b.dataset.h || '¿Qué significa?', `<p class="info-txt">${esc(b.dataset.t)}</p><div class="sheet-actions"><button class="btn primary" data-close-sheet>Entendido</button></div>`, { eyebrow: 'Ayuda' });
export function pill(texto, tono = 'neutro') {
  return `<span class="pill ${tono}">${texto}</span>`;
}
export function empty(t, s, accion = '') {
  return `<div class="empty"><span class="empty-ic" aria-hidden="true">${icon('spark', 26)}</span><p class="empty-t">${t}</p><p class="muted small">${s}</p>${accion}</div>`;
}
export function pageHead({ crumb, title, sub = '', actions: acts = '' }) {
  return `<header class="page-head"><div class="ph-text"><p class="crumb">${crumb}</p><h1>${title}</h1>${sub ? `<p class="ph-sub">${sub}</p>` : ''}</div>${acts ? `<div class="ph-actions">${acts}</div>` : ''}</header>`;
}
export function tabs(items, actual) {
  return `<nav class="tabs" aria-label="Secciones">${items.map(([r, l]) => `<a href="#${r}" class="${r === actual ? 'on' : ''}" ${r === actual ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
}
export function barRows(items, total, { tono = 'pri', vacio = 'Sin montos en este periodo.', clase = () => '', act = 'ver-item' } = {}) {
  const max = Math.max(...items.map((x) => x.monto), 0);
  if (!items.length || max === 0) return `<p class="tiny">${vacio}</p>`;
  return `<div class="bars">${items.map((x) => {
    const pct = total > 0 ? Math.round((x.monto / total) * 100) : 0;
    const w = Math.max(2, Math.round((x.monto / max) * 100));
    return `<button type="button" class="bar-row" ${x.id ? `data-act="${act}" data-id="${esc(x.id)}" data-col="${esc(x.col || '')}"` : 'disabled'}>
      <span class="bar-top"><span class="bar-l">${esc(x.etiqueta)}</span><span class="bar-v">${money(x.monto)} <small>${pct}%</small></span></span>
      <span class="bar-track"><span class="bar-fill ${tono} ${clase(x)}" style="width:${x.monto ? w : 0}%"></span></span>
    </button>`;
  }).join('')}</div>`;
}
/** Cambia el periodo de los totales (30 días, por mes o hasta el final) y lo recuerda. */
actions['set-periodo'] = (b) => keepScroll(() => {
  state.periodo = b.dataset.v;
  try { localStorage.setItem('cero.periodo', state.periodo); } catch { /* sin almacenamiento */ }
  ui.render();
});

export function periodSeg(t) {
  const opts = [['30d', '30 días'], ['mes', 'Por mes'], ['todo', 'Hasta el final']];
  return `<div class="period">${seg('periodo', state.periodo, opts)}<p class="tiny">${esc(t.rango.etiqueta)}: ${fdate(t.rango.desde)} – ${fdate(t.rango.hasta)}${t.rango.sinFin ? ' (hay deudas sin fecha final)' : ''}${t.rango.divisor > 1 ? ' ÷ 12' : ''}</p></div>`;
}
export function balanceStrip(t) {
  const b = t.balance;
  const ok = b.queda >= 0;
  const cell = (href, l, v, s) => `<a class="bal-c" href="${href}"><span class="bal-l">${l}</span><span class="bal-v">${s}${money(Math.abs(v))}</span></a>`;
  return `<div class="balance" aria-label="Balance del periodo">
    ${cell('#ingresos', t.escenario === 'conservador' ? 'Ingresos confirmados' : 'Ingresos conf. + est.', b.ingresos, '+')}
    ${cell('#vida', 'Vida', b.gastos, '−')}
    ${cell('#deudas', 'Deudas', b.deudas, '−')}
    ${b.prestamos ? cell('#prestamos', 'Préstamo (prestado)', b.prestamos, '+') : ''}
    ${b.liquidaciones ? cell('#prestamos', 'Liquidaciones', b.liquidaciones, '−') : ''}
    <div class="bal-c res ${ok ? 'ok' : 'falta'}"><span class="bal-l">${ok ? 'Te queda' : 'Te falta'}</span><span class="bal-v">${money(Math.abs(b.queda))}</span></div>
  </div>`;
}

/** Tabla responsiva: en el teléfono cada fila se vuelve una tarjeta compacta. */
/* ------------------------------ Buscador de listas ------------------------------ */
// Prueba: lupa discreta que aparece solo cuando la lista tiene más de 8 elementos.
export const BUSCAR_DESDE = 9;
export const normalizar = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

/** Encabezado de una lista con su lupa (si la lista es larga) y la casilla de búsqueda escondida. */
export function cabeceraLista(titulo, n, palabra = 'elementos') {
  const lupa = n >= BUSCAR_DESDE;
  return `<div class="card-h pad"><h2>${titulo}</h2><span class="card-h-r"><span class="muted small lista-n">${n}</span>${lupa ? `<button type="button" class="icon-btn lupa" data-act="lista-buscar" aria-label="Buscar en ${esc(titulo.toLowerCase())}" aria-expanded="false">${icon('search', 20)}</button>` : ''}</span></div>
    ${lupa ? `<div class="lista-buscar pad" hidden><input type="search" placeholder="Buscar por nombre, descripción o categoría…" aria-label="Buscar en ${esc(titulo.toLowerCase())}" autocomplete="off" enterkeyhint="search"><button type="button" class="icon-btn" data-act="lista-buscar-cerrar" aria-label="Cerrar búsqueda">${icon('close', 18)}</button></div>
    <p class="lista-vacia pad muted small" hidden>No encontramos ${esc(palabra)} con esa búsqueda.</p>` : ''}`;
}

function filtrarLista(input) {
  const card = input.closest('.card');
  const q = normalizar(input.value);
  const filas = [...card.querySelectorAll('tr[data-buscar]')];
  let n = 0;
  for (const tr of filas) { const ok = !q || tr.dataset.buscar.includes(q); tr.hidden = !ok; if (ok) n++; }
  card.querySelector('.lista-vacia').hidden = n > 0;
  card.querySelector('.lista-n').textContent = q ? `${n} de ${filas.length}` : String(filas.length);
  return filas.filter((tr) => !tr.hidden);
}

actions['lista-buscar'] = (b) => {
  const card = b.closest('.card');
  const caja = card.querySelector('.lista-buscar');
  const abrir = caja.hidden;
  if (!abrir) return actions['lista-buscar-cerrar'](b);
  caja.hidden = false; b.setAttribute('aria-expanded', 'true');
  caja.querySelector('input').focus();
};
actions['lista-buscar-cerrar'] = (b) => {
  const card = b.closest('.card');
  const caja = card.querySelector('.lista-buscar');
  const input = caja.querySelector('input');
  input.value = ''; filtrarLista(input);
  caja.hidden = true; card.querySelector('.lupa')?.setAttribute('aria-expanded', 'false');
};
document.addEventListener('input', (e) => { if (e.target.closest?.('.lista-buscar')) filtrarLista(e.target); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.closest?.('.lista-buscar')) return;
  e.preventDefault();
  const visibles = filtrarLista(e.target);
  if (visibles.length === 1) visibles[0].click();
  else e.target.blur();
});

export function table(cols, rows, { act, col, vacio = '' } = {}) {
  if (!rows.length) return vacio;
  return `<div class="tbl-wrap"><table class="tbl">
    <thead><tr>${cols.map((c) => `<th scope="col" class="${c.num ? 'num' : ''} ${c.hideSm ? 'hide-sm' : ''} ${c.det ? 'det' : ''}">${c.t}</th>`).join('')}<th class="chev-col"><span class="sr">Abrir</span></th></tr></thead>
    <tbody>${rows.map((r) => `<tr class="${r.clase || ''}" ${r.buscar ? `data-buscar="${esc(normalizar(r.buscar))}"` : ''} ${act ? `data-act="${act}" data-id="${esc(r.id)}" data-col="${esc(col || '')}" tabindex="0" role="button" aria-label="Abrir ${esc(r.aria || '')}"` : ''}>${r.cells.map((c, i) => `<td class="${cols.at(i).num ? 'num' : ''} ${cols.at(i).hideSm ? 'hide-sm' : ''} ${cols.at(i).det ? 'det' : ''} ${i === 0 ? 'lead' : ''}" data-l="${esc(cols.at(i).t)}">${c}</td>`).join('')}<td class="chev-col">${icon('chev', 16)}</td></tr>`).join('')}</tbody>
  </table></div>`;
}

/* ----------------------------- Formularios ----------------------------- */

export function field(f) {
  const id = `f_${f.name}`;
  const req = f.required ? 'required' : '';
  const help = f.help ? `<small class="help">${esc(f.help)}</small>` : '';
  let input;
  switch (f.type) {
    case 'money':
      input = `<div class="money-in"><span>$</span><input id="${id}" name="${f.name}" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${Number.isInteger(f.value) ? E.fromCents(f.value) : ''}" ${req}></div>`;
      break;
    case 'select':
      input = `<select id="${id}" name="${f.name}" ${req}>${Object.entries(f.options).map(([v, l]) => `<option value="${esc(v)}" ${String(f.value ?? '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      break;
    case 'checkbox':
      return `<label class="check"><input type="checkbox" name="${f.name}" ${f.value ? 'checked' : ''}> ${esc(f.label)}</label>${help}`;
    case 'textarea':
      input = `<textarea id="${id}" name="${f.name}" rows="${f.rows || 3}" placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`;
      break;
    default:
      input = `<input id="${id}" name="${f.name}" type="${f.type}" value="${esc(f.value ?? '')}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${f.type === 'tel' || f.name === 'tel' ? 'inputmode="tel" autocomplete="tel"' : ''} ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.max !== undefined ? `max="${f.max}"` : ''} ${f.step ? `step="${f.step}"` : ''} ${req}>`;
  }
  return `<div class="field" data-field="${f.name}"><label for="${id}">${esc(f.label)}${f.required ? ' <span aria-hidden="true">*</span>' : ''}</label>${input}${help}<p class="ferr" hidden></p></div>`;
}

const filaFecha = (f, i, conMonto = false, m = null) => `<div class="fecha-row"><input type="date" name="fechas_l" value="${f || ''}" aria-label="Fecha ${i + 1}">${conMonto ? `<span class="money-in fecha-monto"><span aria-hidden="true">$</span><input name="fechas_m" inputmode="decimal" placeholder="Igual" value="${Number.isInteger(m) ? (m / 100).toFixed(2) : ''}" aria-label="Monto del pago ${i + 1} (vacío = el mismo)"></span>` : ''}<button type="button" class="icon-btn" data-fecha-del aria-label="Quitar esta fecha">${icon('close')}</button></div>`;

/** Muestra u oculta las partes del calendario según la frecuencia (y si es tarjeta revolvente). */
export function syncRec(form, { revolvente = false } = {}) {
  const freq = form.querySelector('[name=freq]');
  if (!freq) return;
  const v = revolvente ? 'mensual' : freq.value;
  const q = form.querySelector('.qdays'); if (q) q.hidden = v !== 'quincenal';
  const no = form.querySelector('.not-once'); if (no && !no.dataset.sinfin) no.hidden = v === 'unica' || v === 'fechas';
  const fc = form.querySelector('.fechas-custom'); if (fc) fc.hidden = v !== 'fechas';
  const ini = form.querySelector('[data-field=inicio]'); if (ini) ini.hidden = v === 'fechas';
  const nota = form.querySelector('.rec-nota'); if (nota) nota.hidden = v === 'fechas';
}

/** Resumen en orden de las fechas capturadas, para revisar mes y día antes de guardar. */
function resumenFechas(form) {
  const out = form.querySelector('.fechas-resumen');
  if (!out) return;
  const fs = [...form.querySelectorAll('[name=fechas_l]')].map((x) => x.value).filter(E.isValidISO);
  const unicas = [...new Set(fs)].sort();
  if (!unicas.length) { out.innerHTML = ''; return; }
  const rep = fs.length - unicas.length;
  out.innerHTML = `<strong>${unicas.length} ${unicas.length === 1 ? 'pago' : 'pagos'}, en este orden:</strong> ${unicas.map((f) => fdate(f, true)).join(' · ')}${rep ? ` <span class="danger-t">(${rep} fecha repetida, se cuenta una vez)</span>` : ''}`;
}

/** Agregar o quitar filas de fechas personalizadas. */
function clicFechas(form, e) {
  const add = e.target.closest('[data-fecha-add]');
  const del = e.target.closest('[data-fecha-del]');
  if (!add && !del) return;
  const lista = form.querySelector('.fechas-lista');
  if (add) {
    const filas = lista.querySelectorAll('.fecha-row');
    if (filas.length >= 120) return;
    lista.insertAdjacentHTML('beforeend', filaFecha('', filas.length, lista.dataset.monto === '1'));
    const nueva = lista.lastElementChild.querySelector('input');
    nueva.focus();
    try { nueva.showPicker?.(); } catch { /* algunos navegadores no lo permiten */ }
  } else if (lista.querySelectorAll('.fecha-row').length > 1) {
    del.closest('.fecha-row').remove();
  } else {
    del.closest('.fecha-row').querySelectorAll('input').forEach((x) => { x.value = ''; });
  }
  resumenFechas(form);
}

export function recFields(rec = {}, labels = {}) {
  const freq = rec.freq || 'mensual';
  return `<fieldset class="rec"><legend>${labels.legend || 'Calendario'}</legend>
    ${field({ name: 'freq', label: 'Frecuencia', type: 'select', options: E.FRECUENCIAS, value: freq })}
    ${field({ name: 'inicio', label: labels.inicio || 'Primera fecha', type: 'date', value: rec.inicio || state.hoy, required: true })}
    <div class="fechas-custom field" data-field="fechas" ${freq === 'fechas' ? '' : 'hidden'}>
      <p class="small">${labels.montoPorFecha ? 'Escribe cada fecha en que se paga. Todas usan el monto de arriba; si algún pago es distinto, escribe su monto al lado.' : 'Escribe cada fecha en que se paga. El monto es el mismo en todas; lo capturas una sola vez.'}</p>
      <div class="fechas-lista" data-monto="${labels.montoPorFecha ? '1' : ''}">${(rec.freq === 'fechas' && rec.fechas?.length ? E.fechasDe(rec) : [rec.inicio || state.hoy, '']).map((f, i) => filaFecha(f, i, !!labels.montoPorFecha, rec.montos?.[f])).join('')}</div>
      <button type="button" class="btn sm" data-fecha-add>+ Agregar otra fecha</button>
      <p class="fechas-resumen small" aria-live="polite"></p>
      <p class="ferr" hidden></p>
    </div>
    <div class="qdays" ${freq === 'quincenal' ? '' : 'hidden'}>
      ${field({ name: 'dia1', label: 'Primer día del mes', type: 'number', value: rec.dia1 && rec.dia1 !== 'fin' ? rec.dia1 : 15, min: 1, max: 31 })}
      ${field({ name: 'dia2', label: 'Segundo día (vacío = fin de mes)', type: 'number', value: rec.dia2 && rec.dia2 !== 'fin' ? rec.dia2 : '', min: 1, max: 31 })}
    </div>
    <div class="row2 not-once" ${freq === 'unica' || labels.sinFin ? 'hidden' : ''}>
      ${field({ name: 'veces', label: labels.veces || 'Número de veces', type: 'number', value: rec.veces ?? '', min: 1 })}
      ${field({ name: 'fin', label: 'o hasta la fecha', type: 'date', value: rec.fin || '' })}
    </div>
    ${labels.nota ? `<small class="help rec-nota">${labels.nota}</small>` : ''}
  </fieldset>`;
}

export function rMoney(fd, k, errs, { required = false, min = 0 } = {}) {
  const raw = (fd.get(k) || '').toString().trim();
  if (!raw) { if (required) errs[k] = 'Requerido.'; return null; }
  const c = E.toCents(raw);
  if (c === null) { errs[k] = 'Escribe un monto válido (ej. 1500 o 1,500.50).'; return null; }
  if (c < min) { errs[k] = 'No puede ser negativo.'; return null; }
  return c;
}
export function rText(fd, k, errs, required = false) {
  const v = (fd.get(k) || '').toString().trim().slice(0, 120);
  if (required && !v) errs[k] = 'Requerido.';
  return v;
}
export function rDate(fd, k, errs, required = false) {
  const v = (fd.get(k) || '').toString();
  if (!v) { if (required) errs[k] = 'Requerido.'; return null; }
  if (!E.isValidISO(v)) { errs[k] = 'Fecha inválida.'; return null; }
  return v;
}
export function rInt(fd, k, errs, { min, max } = {}) {
  const v = (fd.get(k) || '').toString().trim();
  if (!v) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || (min !== undefined && n < min) || (max !== undefined && n > max)) { errs[k] = `Número entero${min !== undefined ? ` desde ${min}` : ''}${max !== undefined ? ` hasta ${max}` : ''}.`; return null; }
  return n;
}
export function rNum(fd, k, errs, { min = 0, max = 1000, required = false } = {}) {
  const v = (fd.get(k) || '').toString().trim().replace('%', '').replace(',', '.');
  if (!v) { if (required) errs[k] = 'Requerido.'; return null; }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) { errs[k] = `Número entre ${min} y ${max}.`; return null; }
  return n;
}
export function rRec(fd, errs) {
  const freq = fd.get('freq');
  if (freq === 'fechas') {
    const fs = fd.getAll('fechas_l').map(String);
    const ms = fd.getAll('fechas_m').map((x) => String(x).trim());
    const montos = {};
    fs.forEach((f, i) => {
      if (!E.isValidISO(f) || !ms[i]) return;
      const c = E.toCents(ms[i]);
      if (c === null || c <= 0) errs.fechas = `El monto del pago del ${f.split('-').reverse().join('/')} no es válido.`;
      else if (montos[f] === undefined) montos[f] = c;
    });
    const fechas = [...new Set(fs.filter(E.isValidISO))].sort();
    if (!fechas.length) { errs.fechas = 'Agrega al menos una fecha.'; return { freq, inicio: state.hoy, fechas: [] }; }
    if (fechas.length > 120) errs.fechas = 'Máximo 120 fechas.';
    const rec = { freq, inicio: fechas[0], fechas };
    if (Object.keys(montos).length) rec.montos = montos;
    return rec;
  }
  const rec = { freq, inicio: rDate(fd, 'inicio', errs, true) };
  if (freq !== 'unica') {
    const veces = rInt(fd, 'veces', errs, { min: 1, max: 2000 });
    const fin = rDate(fd, 'fin', errs);
    if (veces) rec.veces = veces;
    if (fin) { if (rec.inicio && fin < rec.inicio) errs.fin = 'Debe ser posterior a la primera fecha.'; else rec.fin = fin; }
  }
  if (freq === 'quincenal') {
    rec.dia1 = rInt(fd, 'dia1', errs, { min: 1, max: 31 }) || 15;
    rec.dia2 = rInt(fd, 'dia2', errs, { min: 1, max: 31 }) || 'fin';
  }
  return rec;
}

export function upsert(col, obj) {
  if (!state.data[col]) state.data[col] = [];
  const arr = state.data[col];
  const now = nowISO();
  const i = arr.findIndex((x) => x.id === obj.id);
  if (i >= 0) arr[i] = { ...arr[i], ...obj, actualizado: now, version: (arr[i].version || 1) + 1 };
  else arr.push({ ...obj, creado: now, actualizado: now, version: 1 });
  return i >= 0 ? 'editar' : 'crear';
}

export function showErrs(form, errs) {
  const keys = Object.keys(errs);
  for (const k of keys) {
    const fe = form.querySelector(`[data-field="${k}"] .ferr`);
    if (fe) { fe.textContent = errs[k]; fe.hidden = false; }
  }
  return keys.length > 0;
}

/* ------------------------------ Diálogos ------------------------------ */

const $dlg = () => document.getElementById('dlg');

/** Formulario en hoja inferior. onSubmit(fd, errs) → false para mantenerlo abierto. */
export function openDialog(title, bodyHTML, onSubmit, { submitLabel = 'Guardar', onReady } = {}) {
  const dlg = $dlg();
  dlg.innerHTML = `<form method="dialog" class="dlg-form" novalidate>
    <header class="dlg-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button></header>
    <div class="dlg-body">${bodyHTML}</div>
    <p class="error form-err" hidden></p>
    <footer class="dlg-foot"><button type="button" class="btn ghost" data-close>Cancelar</button><button type="submit" class="btn primary">${esc(submitLabel)}</button></footer>
  </form>`;
  const form = dlg.querySelector('form');
  form.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) dlg.close(); clicFechas(form, e); });
  const freq = form.querySelector('[name=freq]');
  if (freq) { freq.addEventListener('change', () => syncRec(form)); syncRec(form); }
  // Al corregir un campo, su aviso de error desaparece (antes se quedaba hasta volver a guardar).
  const limpiarError = (e) => {
    const f = e.target.closest?.('[data-field]');
    const err = f?.querySelector(':scope > .ferr, .ferr');
    if (err && !err.hidden) { err.hidden = true; f.classList.remove('has-err'); e.target.removeAttribute('aria-invalid'); }
  };
  form.addEventListener('input', limpiarError);
  form.addEventListener('change', limpiarError);
  form.addEventListener('change', (e) => { if (e.target.name === 'fechas_l') resumenFechas(form); });
  form.addEventListener('input', (e) => { if (e.target.name === 'fechas_l') resumenFechas(form); });
  resumenFechas(form);
  if (onReady) onReady(form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    form.querySelectorAll('.ferr').forEach((x) => (x.hidden = true));
    const g = form.querySelector('.form-err'); g.hidden = true;
    const errs = {};
    const res = onSubmit(new FormData(form), errs);
    const keys = Object.keys(errs);
    if (keys.length) {
      for (const k of keys) {
        const fe = form.querySelector(`[data-field="${k}"] .ferr`);
        if (fe) { fe.textContent = errs[k]; fe.hidden = false; } else { g.textContent = errs[k]; g.hidden = false; }
      }
      form.querySelector(`[data-field="${keys[0]}"] input, [data-field="${keys[0]}"] select, [data-field="${keys[0]}"] textarea`)?.focus();
      return;
    }
    if (res !== false && dlg.open) dlg.close();
  });
  dlg.showModal();
  form.querySelector('input,select,textarea')?.focus();
}

/** Hoja de detalle (sin formulario). Los botones dentro usan data-act normales. */
export function openSheet(title, bodyHTML, { eyebrow = '' } = {}) {
  const dlg = $dlg();
  dlg.innerHTML = `<div class="dlg-form sheet">
    <header class="dlg-head"><div>${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}<h2>${esc(title)}</h2></div><button type="button" class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button></header>
    <div class="dlg-body">${bodyHTML}</div>
  </div>`;
  dlg.querySelectorAll('[data-close], [data-close-sheet]').forEach((b) => b.addEventListener('click', () => dlg.close()));
  if (!dlg.open) dlg.showModal();
}
export function closeDialog() {
  const d = $dlg(); if (d?.open) d.close();
}

export function ask(msg, { ok = 'Aceptar', cancel = 'Cancelar', peligro = false } = {}) {
  return new Promise((resolve) => {
    const dlg = $dlg();
    dlg.innerHTML = `<div class="dlg-form confirm"><div class="dlg-body"><p>${esc(msg)}</p></div>
      <footer class="dlg-foot"><button type="button" class="btn ghost" data-r="0">${esc(cancel)}</button><button type="button" class="btn ${peligro ? 'danger-fill' : 'primary'}" data-r="1">${esc(ok)}</button></footer></div>`;
    const done = (v) => { dlg.close(); resolve(v); };
    dlg.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', (ev) => { ev.stopPropagation(); done(b.dataset.r === '1'); }));
    dlg.addEventListener('cancel', () => resolve(false), { once: true });
    if (!dlg.open) dlg.showModal();
  });
}
export const notify = (msg) => ask(msg, { ok: 'Entendido', cancel: 'Cerrar' });

export function showExport(json) {
  const dlg = $dlg();
  dlg.innerHTML = `<div class="dlg-form"><header class="dlg-head"><h2>Respaldo de tus datos</h2><button type="button" class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></header>
    <div class="dlg-body"><p class="small">Si no se descargó un archivo, copia este texto y guárdalo (por ejemplo, en tus notas) como <strong>cero-respaldo.json</strong>. Para restaurar, ve a Perfil y toca <strong>Pegar respaldo copiado</strong>.</p>
    <textarea readonly rows="10" id="exp-txt"></textarea><p class="small ok-t" id="exp-ok" hidden>✓ Copiado</p></div>
    <footer class="dlg-foot"><button type="button" class="btn ghost" data-x>Cerrar</button><button type="button" class="btn primary" id="exp-copy">Copiar</button></footer></div>`;
  dlg.querySelector('#exp-txt').value = json;
  dlg.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', () => dlg.close()));
  dlg.querySelector('#exp-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(json); } catch { dlg.querySelector('#exp-txt').select(); }
    dlg.querySelector('#exp-ok').hidden = false;
  });
  if (!dlg.open) dlg.showModal();
}

/**
 * Lista de pagos o cobros agrupada por mes (encabezado con número y total).
 * Los primeros `abiertos` meses se ven; el resto queda en "Ver más" para no perder ninguno.
 */
export function listaPorMes(rows, fila, { abiertos = 6, palabra = ['pago', 'pagos'] } = {}) {
  if (!rows.length) return '';
  const grupos = [];
  for (const r of rows) {
    const k = r.fecha.slice(0, 7);
    if (!grupos.length || grupos.at(-1).k !== k) grupos.push({ k, items: [] });
    grupos.at(-1).items.push(r);
  }
  const bloque = (g) => {
    const [y, m] = g.k.split('-').map(Number);
    const tot = g.items.reduce((a, x) => a + x.monto, 0);
    return `<div class="mes-g"><p class="mes-h"><span>${MESES_L[m - 1]} ${y}</span><span>${g.items.length} ${g.items.length === 1 ? palabra[0] : palabra[1]} · ${money(tot)}</span></p><ul class="pay-list">${g.items.map(fila).join('')}</ul></div>`;
  };
  const vis = grupos.slice(0, abiertos), resto = grupos.slice(abiertos);
  const nResto = resto.reduce((a, g) => a + g.items.length, 0);
  return vis.map(bloque).join('') + (resto.length ? `<details class="more"><summary>Ver ${resto.length} ${resto.length === 1 ? 'mes' : 'meses'} más (${nResto} ${nResto === 1 ? palabra[0] : palabra[1]})</summary>${resto.map(bloque).join('')}</details>` : '');
}

/* ---------------------- Cambiar cuánto dinero tengo hoy ---------------------- */

actions['editar-saldo'] = () => {
  const p = state.data.perfil;
  const actual = state.proj?.ok ? state.proj.liquidoHoy : p.saldoInicial;
  openDialog('¿Cuánto dinero tienes hoy?', `
    <p class="small muted">Escribe lo que tienes realmente hoy entre efectivo y cuentas (sin tarjetas de crédito). Tu plan se recalcula desde hoy con este monto.</p>
    <p class="small muted">¿Tienes dinero en inversiones (acciones, cripto)? Súmalo solo si lo puedes sacar y usar cuando lo necesites.</p>
    ${field({ name: 'saldo', label: 'Dinero que tengo hoy', type: 'money', value: actual, required: true })}
    ${field({ name: 'reserva', label: 'De eso, cuánto quieres guardar sin tocar (reserva)', type: 'money', value: p.reservaProtegida || 0, help: 'Puede ser 0. CERO no cuenta este dinero para gastar.' })}
    <p class="tiny">Según CERO tienes ${money(actual)} hoy. Último saldo que escribiste: ${money(p.saldoInicial)} el ${fdate(p.fechaInicial)}.</p>
    <p class="small saldo-dif" aria-live="polite"></p>
  `, (fd, errs) => {
    const saldo = rMoney(fd, 'saldo', errs, { required: true });
    const reserva = rMoney(fd, 'reserva', errs) || 0;
    if (Object.keys(errs).length) return false;
    Object.assign(p, { saldoInicial: saldo, reservaProtegida: reserva, fechaInicial: state.hoy, conciliadoEn: nowISO() });
    commit('conciliar_saldo', { saldo });
  }, { submitLabel: 'Guardar', onReady: (form) => {
    const inp = form.querySelector('[name=saldo]'); const out = form.querySelector('.saldo-dif');
    const ver = () => {
      const c = E.toCents(inp.value);
      if (c === null || !Number.isInteger(actual) || c === actual) { out.textContent = ''; return; }
      out.innerHTML = c < actual
        ? `Tienes <strong>${money(actual - c)} menos</strong> de lo que CERO calculaba. Pasa cuando hay gastos que no se registraron. Desde hoy se cuenta con lo real.`
        : `Tienes <strong>${money(c - actual)} más</strong> de lo que CERO calculaba. Desde hoy se cuenta con lo real.`;
    };
    inp.addEventListener('input', ver);
    inp.select?.();
  } });
};
