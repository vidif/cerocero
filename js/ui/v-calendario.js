/**
 * CERO · Calendario de pagos (almanaque mensual). Toca un día para ver el resumen del pago.
 */
import { E, S, state, views, actions, ui, esc, money, signed, fdate, icon, stat, pill, pageHead, tabs, openSheet, keepScroll, MESES_L , tabsDe } from './core.js';
import { googleCalendarLink } from '../ics.js';

const DIAS_C = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const EST = {
  pagado: ['Pagado', 'ok'], vencido: ['Vencido', 'alerta'], hoy: ['Vence hoy', 'alerta'],
  pendiente: ['Por pagar', 'neutro'], previo: ['Antes de tu conciliación', ''],
};

function leer(k, d) { try { return sessionStorage.getItem(k) || d; } catch { return d; } }
function guardar(k, v) { try { sessionStorage.setItem(k, v); } catch { /* */ } }
const mesActual = () => leer('cero.cal.mes', state.hoy.slice(0, 7));
function moverMes(mes, n) { return E.addMonthsClamped(`${mes}-01`, n).slice(0, 7); }
/** "Faltan N días", "Hoy" o "Hace N días", como en las alertas. */
function faltan(fecha, pagado = false) {
  const n = E.daysBetween(state.hoy, fecha);
  if (n === 0) return { t: 'Hoy', tono: pagado ? 'ok' : 'alerta' };
  if (n === 1) return { t: 'Mañana', tono: pagado ? 'ok' : 'alerta' };
  if (n > 1) return { t: `Faltan ${n} días`, tono: n <= 3 && !pagado ? 'alerta' : 'neutro' };
  return { t: `Hace ${-n} ${-n === 1 ? 'día' : 'días'}`, tono: pagado ? 'ok' : 'alerta' };
}
const corto = (c) => { const v = c / 100; return v >= 10000 ? `$${Math.round(v / 1000)}k` : v >= 1000 ? `$${(v / 1000).toFixed(1).replace('.0', '')}k` : `$${Math.round(v)}`; };

function celda(c, conIngresos) {
  if (!c) return '<div class="cal-c vacio" aria-hidden="true"></div>';
  const tiene = c.pagos.length || (conIngresos && c.ingresos.length);
  const etiqueta = `${fdate(c.fecha, true)}${c.pagos.length ? `: ${c.pagos.length} ${c.pagos.length === 1 ? 'pago' : 'pagos'} por ${money(c.totalPagos)}` : ''}${conIngresos && c.ingresos.length ? `, ingresos ${money(c.totalIngresos)}` : ''}`;
  return `<button type="button" class="cal-c ${c.hoy ? 'hoy' : ''} ${c.estado ? 'e-' + c.estado : ''} ${c.faltante > 0 && c.pagos.length ? 'sin-fondos' : ''} ${tiene ? 'con' : ''}" data-act="cal-dia" data-fecha="${c.fecha}" aria-label="${esc(etiqueta)}">
    <span class="cal-n">${c.dia}</span>
    ${c.pagos.length ? `<span class="cal-chips">${c.pagos.slice(0, 2).map((p) => `<span class="cal-chip e-${p.estado}">${esc(p.alias)}</span>`).join('')}${c.pagos.length > 2 ? `<span class="cal-more">+${c.pagos.length - 2}</span>` : ''}</span>
      <span class="cal-amt">${corto(c.totalPagos)}</span>` : ''}
    ${conIngresos && c.ingresos.length ? `<span class="cal-in" title="Ingresos">+${corto(c.totalIngresos)}</span>` : ''}
    ${c.pagos.length || (conIngresos && c.ingresos.length) ? `<span class="cal-dots">${c.pagos.slice(0, 3).map((p) => `<i class="e-${p.estado}"></i>`).join('')}${conIngresos && c.ingresos.length ? '<i class="ing"></i>' : ''}</span>` : ''}
  </button>`;
}

views.calendario = () => {
  const mes = mesActual();
  const conIngresos = leer('cero.cal.ing', '1') === '1';
  const cal = E.monthCalendar(state.data, state.proj, mes, state.hoy);
  const r = cal.resumen;
  const [y, m] = mes.split('-').map(Number);
  return `
    ${pageHead({ crumb: 'Pagos', title: 'Calendario de pagos', sub: 'Tus pagos en el almanaque. Toca un día para ver qué se paga y cuántos días faltan.' })}
    ${tabsDe('calendario')}
    <section class="card cal-card">
      <header class="cal-head">
        <button class="icon-btn" data-act="cal-mes" data-n="-1" aria-label="Mes anterior">${icon('chev', 20).replace('<svg', '<svg style="transform:rotate(180deg)"')}</button>
        <h2 class="cal-title">${MESES_L[m - 1]} <span>${y}</span></h2>
        <button class="icon-btn" data-act="cal-mes" data-n="1" aria-label="Mes siguiente">${icon('chev', 20)}</button>
        <div class="cal-tools">
          ${mes !== state.hoy.slice(0, 7) ? '<button class="btn xs" data-act="cal-hoy">Hoy</button>' : ''}
          <label class="cal-tog"><input type="checkbox" data-act="cal-ing" ${conIngresos ? 'checked' : ''}> Ingresos</label>
        </div>
      </header>
      <div class="stats four cal-stats">
        ${stat('Pagos del mes', money(r.total), `${r.n} ${r.n === 1 ? 'pago' : 'pagos'}`)}
        ${stat('Pagado', money(r.pagado), `${r.nPagados} confirmados`, r.nPagados ? 'good' : '')}
        ${stat('Por pagar', money(r.pendiente), `${r.nPendientes} pendientes`)}
        ${stat(r.nVencidos ? 'Vencido' : 'Día más pesado', r.nVencidos ? money(r.vencido) : r.diaMayor ? money(r.diaMayor.monto) : '—', r.nVencidos ? `${r.nVencidos} sin confirmar` : r.diaMayor ? fdate(r.diaMayor.fecha) : 'sin pagos', r.nVencidos ? 'warn' : '')}
      </div>
      <div class="cal-grid" role="grid" aria-label="${MESES_L[m - 1]} ${y}">
        ${DIAS_C.map((d) => `<div class="cal-dow" role="columnheader">${d}</div>`).join('')}
        ${cal.semanas.flat().map((c) => celda(c, conIngresos)).join('')}
      </div>
      <div class="cal-legend">
        <span><i class="e-pendiente"></i>Por pagar</span><span><i class="e-hoy"></i>Hoy / vencido</span><span><i class="e-pagado"></i>Pagado</span>
        ${conIngresos ? '<span><i class="ing"></i>Ingresos</span>' : ''}<span><i class="falt"></i>No te alcanza ese día</span>
      </div>
      ${r.diasConFaltante ? `<p class="small danger-t">${r.diasConFaltante} ${r.diasConFaltante === 1 ? 'día con pago' : 'días con pago'} en que no te alcanza el dinero. Revisa tus retos para juntarlo.</p>` : ''}
    </section>
    <section class="card"><div class="card-h"><h2>Pagos de ${MESES_L[m - 1].toLowerCase()}</h2><span class="muted small">${r.n} · ${money(r.total)}</span></div>
      ${cal.pagos.length ? `<ul class="al-list">${cal.pagos.map((p) => `<li class="al-i ${p.estado === 'vencido' || p.estado === 'hoy' ? 'hoy' : ''}">
        <div class="al-date"><b>${Number(p.fecha.slice(8))}</b><small>${DIAS_C[new Date(p.fecha + 'T12:00:00Z').getUTCDay()]}</small></div>
        <div class="al-txt"><p class="al-t">${esc(p.alias)} ${pill(EST[p.estado][0], EST[p.estado][1])} ${p.estado !== 'pagado' && p.estado !== 'previo' ? `<span class="muted small">${faltan(p.fecha).t.toLowerCase()}</span>` : ''}</p><p class="al-s">${p.pago ? `Pagaste ${money(p.pago.monto)} el ${fdate(p.pago.fecha)}` : p.recargo ? `Recargo si se atrasa: ${money(p.recargo)}` : esc(S.TIPOS_DEUDA[p.tipo] || '')}</p></div>
        <div class="al-r"><span class="amount">${money(p.monto)}</span><button class="btn xs" data-act="cal-dia" data-fecha="${p.fecha}">Ver día</button></div></li>`).join('')}</ul>`
      : '<p class="muted small">Sin pagos de deuda este mes.</p>'}
    </section>`;
};

/* ---------------------------- Detalle del día ---------------------------- */

function detalleDia(fecha) {
  const cal = E.monthCalendar(state.data, state.proj, fecha.slice(0, 7), state.hoy);
  const c = cal.semanas.flat().find((x) => x && x.fecha === fecha);
  if (!c) return '';
  const pagos = c.pagos.map((p) => {
    const d = state.data.deudas.find((x) => x.id === p.debtId);
    const info = d ? E.installmentInfo(d, p.fecha) : null;
    const [txt, tono] = EST[p.estado];
    return `<article class="day-pay e-${p.estado}">
      <div class="row-between"><div><p class="eyebrow">${esc(S.TIPOS_DEUDA[p.tipo] || 'Deuda')}${d?.acreedor ? ' · ' + esc(d.acreedor) : ''}</p><h3>${esc(p.alias)}</h3></div><p class="big-num sm">${money(p.monto)}</p></div>
      <p>${pill(txt, tono)} ${p.estado !== 'previo' ? pill(faltan(p.fecha, p.estado === 'pagado').t, faltan(p.fecha, p.estado === 'pagado').tono) : ''} ${info ? `<span class="muted small">Cuota ${info.numero}${info.total ? ` de ${info.total}` : ''}${info.esUltima ? ' · ¡la última!' : ''}</span>` : ''}</p>
      <dl class="facts">
        ${p.pago ? `<div><dt>Pagaste</dt><dd>${money(p.pago.monto)} el ${fdate(p.pago.fecha)}</dd></div>` : ''}
        <div><dt>Recargo si se atrasa</dt><dd>${p.recargo ? money(p.recargo) : '—'}</dd></div>
        <div><dt>Te quedará por pagar</dt><dd>${info && info.restanteDespues !== null ? money(info.restanteDespues) : '—'}</dd></div>
        <div><dt>Siguiente pago</dt><dd>${info?.siguiente ? `${fdate(info.siguiente.fecha)} · ${money(info.siguiente.monto)}` : info?.esUltima ? 'Ninguno: terminas' : '—'}</dd></div>
      </dl>
      <div class="actions">
        ${p.pago ? `<button class="btn sm" data-act="deshacer-pago" data-id="${esc(p.pago.id)}">Deshacer pago</button>`
          : p.estado !== 'previo' ? `<button class="btn sm primary" data-act="pagar" data-id="${esc(p.debtId)}" data-fecha="${p.fecha}" data-monto="${p.monto}">Marcar pagado</button>` : ''}
        ${p.estado === 'pendiente' || p.estado === 'hoy' ? `<a class="btn sm ghost" href="${esc(googleCalendarLink(p))}" target="_blank" rel="noopener">${icon('calendar', 16)} Google Calendar</a>` : ''}
        <button class="btn sm ghost" data-act="ver-deuda" data-id="${esc(p.debtId)}">Ver deuda</button>
      </div>
    </article>`;
  }).join('');
  const ingresos = c.ingresos.length ? `<p class="eyebrow">Ingresos ese día</p><ul class="pay-list">${c.ingresos.map((i) => `<li><div><strong>${esc(i.fuente)}</strong><small>${esc(i.certeza)}</small></div><span class="amount pos">+${money(i.monto)}</span><span></span></li>`).join('')}</ul>` : '';
    const n = E.daysBetween(state.hoy, fecha);
  return `
    <div class="day-count ${c.pagos.some((p) => p.estado === 'vencido' || p.estado === 'hoy') || (n >= 0 && n <= 3 && c.pagos.some((p) => p.estado === 'pendiente')) ? 'urg' : ''}">
      <span class="dc-n">${n > 0 ? n : n === 0 ? 'Hoy' : -n}</span>
      <span class="dc-t">${n > 1 ? 'días faltan para esta fecha' : n === 1 ? 'día falta: es mañana' : n === 0 ? 'es el día de pago' : `${-n === 1 ? 'día' : 'días'} desde esta fecha`}</span>
    </div>
    <div class="stats">
      ${stat('Pagos del día', money(c.totalPagos), `${c.pagos.length} ${c.pagos.length === 1 ? 'pago' : 'pagos'}`)}
      ${stat('Ingresos', money(c.totalIngresos), c.ingresos.length ? `${c.ingresos.length} entrada${c.ingresos.length > 1 ? 's' : ''}` : 'ninguno', c.totalIngresos ? 'good' : '')}
      ${stat('Saldo al cierre', c.saldo === null ? '—' : signed(c.saldo), c.saldo === null ? 'fuera de la proyección' : 'proyectado', c.faltante > 0 ? 'warn' : '')}
    </div>
    ${c.faltante > 0 && c.pagos.length ? `<div class="callout warn">Ese día no te alcanza: te faltan ${money(c.faltante)}. Mira tu <a href="#misiones">reto para juntar dinero</a> o mueve gastos.</div>` : ''}
    ${pagos || '<p class="muted">Sin pagos de deuda este día.</p>'}
    ${ingresos}`;
}

/* ------------------------------ Acciones ------------------------------ */

actions['cal-dia'] = (b) => openSheet(fdate(b.dataset.fecha, true), detalleDia(b.dataset.fecha), { eyebrow: 'Calendario de pagos' });
actions['cal-mes'] = (b) => keepScroll(() => { guardar('cero.cal.mes', moverMes(mesActual(), Number(b.dataset.n))); ui.render(); });
actions['cal-hoy'] = () => keepScroll(() => { guardar('cero.cal.mes', state.hoy.slice(0, 7)); ui.render(); });
actions['cal-ing'] = (b) => keepScroll(() => { guardar('cero.cal.ing', b.checked ? '1' : '0'); ui.render(); });
