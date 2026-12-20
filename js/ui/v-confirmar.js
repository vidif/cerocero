/**
 * CERO · Confirmar gastos planeados.
 * Cuando llega la fecha de un gasto planeado (renta, luz, internet…), el usuario confirma qué pasó:
 * se hizo como se planeó, se gastó otra cantidad, no se hizo o se pospuso.
 * Mientras no se confirme, el plan lo sigue contando como hecho, pero CERO lo recuerda.
 * También: «Plan contra real» por gasto.
 */
import {
  E, S, state, views, actions, esc, money, fdate, icon, stat, pill, pageHead, tabsDe, seg,
  openDialog, commit, ask, closeDialog, keepScroll, ui, nowISO, rMoney, rDate, field, empty, info,
} from './core.js';

export const porConfirmar = () => (state.modo === 'real' || state.data?.perfil?.fechaInicial ? E.gastosPorConfirmar(state.data, state.hoy) : []);

const buscar = (gastoId, fp) => porConfirmar().find((x) => x.gastoId === gastoId && x.fechaProgramada === fp)
  || (() => { const g = (state.data.gastos || []).find((x) => x.id === gastoId); return g ? { gasto: g, gastoId, nombre: g.nombre, fechaProgramada: fp, fecha: fp, monto: E.budgetAmount(g, state.data.perfil.nivelPresupuesto || 'habitual'), recargo: 0 } : null; })();

const cuando = (x) => (x.dias === 0 ? 'hoy' : x.dias === 1 ? 'ayer' : `hace ${x.dias} días`);

/** Lista para Pagos (y la usa Inicio). */
export function listaPorConfirmar(max = 50) {
  const pc = porConfirmar();
  if (!pc.length) return '';
  return `<section class="card gpc"><div class="card-h"><h2>Gastos por confirmar</h2><span class="muted small">${pc.length}</span></div>
    <p class="small muted">Ya llegó su fecha. Dinos qué pasó para que tu plan siga a la realidad. Mientras no lo confirmes, se cuenta como hecho.</p>
    <ul class="plain gpc-lista">${pc.slice(0, max).map((x) => `
      <li class="gpc-item">
        <div class="gpc-txt"><strong>${esc(x.nombre)}</strong><small>${x.pospuesto ? `pospuesto al ${fdate(x.fecha, true)}` : fdate(x.fecha, true)} · ${cuando(x)}${x.recargo ? ` · incluye ${money(x.recargo)} de recargo` : ''}</small></div>
        <span class="num">${money(x.monto)}</span>
        <div class="gpc-acc">
          <button class="btn primary sm" data-act="gasto-si" data-id="${esc(x.gastoId)}" data-f="${x.fechaProgramada}">Sí, ${money(x.monto)}</button>
          <button class="btn sm" data-act="gasto-otra" data-id="${esc(x.gastoId)}" data-f="${x.fechaProgramada}">Otra cantidad</button>
          <button class="btn sm" data-act="gasto-otra" data-credito="1" data-id="${esc(x.gastoId)}" data-f="${x.fechaProgramada}">Lo pagué a crédito</button>
          <button class="btn ghost sm" data-act="gasto-no" data-id="${esc(x.gastoId)}" data-f="${x.fechaProgramada}">No lo gasté</button>
        </div>
      </li>`).join('')}</ul>
    ${pc.length > max ? `<p class="small"><a href="#alertas">Ver los ${pc.length}</a></p>` : ''}</section>`;
}

function quitarPrevios(gastoId, fp) {
  state.data.transacciones = state.data.transacciones.filter((t) => !((t.tipo === 'gasto_real' || t.tipo === 'gasto_omitido') && t.gastoId === gastoId && t.fechaProgramada === fp));
}

actions['gasto-si'] = (b) => {
  const x = buscar(b.dataset.id, b.dataset.f);
  if (!x) return;
  quitarPrevios(x.gastoId, x.fechaProgramada);
  const fecha = x.fecha <= state.hoy ? x.fecha : state.hoy;
  state.data.transacciones.push({ id: S.uid('gr'), tipo: 'gasto_real', gastoId: x.gastoId, fechaProgramada: x.fechaProgramada, fecha, monto: x.monto, ...(x.recargo ? { recargo: x.recargo } : {}), nota: x.nombre, creado: nowISO(), version: 1 });
  commit('confirmar_gasto', { id: x.gastoId, mensaje: `Confirmaste ${x.nombre}: ${money(x.monto)}` });
};

actions['gasto-otra'] = (b) => {
  const x = buscar(b.dataset.id, b.dataset.f);
  if (!x) return;
  const aCredito = b.dataset.credito === '1';
  const deudas = (state.data.deudas || []).filter((d) => !d.archivado && !d.simulado);
  openDialog(aCredito ? `${x.nombre}: pagado a crédito` : `¿Cuánto fue ${x.nombre}?`, `
    <p class="small muted">Planeado: ${money(x.monto)} para el ${fdate(x.fechaProgramada, true)}.</p>
    ${field({ name: 'monto', label: 'Lo que pagaste en total', type: 'money', value: x.monto, required: true })}
    ${field({ name: 'fecha', label: 'Día en que lo pagaste', type: 'date', value: x.fecha <= state.hoy ? x.fecha : state.hoy, required: true })}
    <fieldset class="field" data-field="como"><legend>¿Con qué lo pagaste?</legend>
      <label class="radio"><input type="radio" name="como" value="dinero" ${aCredito ? '' : 'checked'}> <span>Con mi dinero (efectivo, débito, transferencia)</span></label>
      <label class="radio"><input type="radio" name="como" value="credito" ${aCredito ? 'checked' : ''}> <span>Con un crédito o préstamo: el servicio quedó pagado y yo pago la deuda después</span></label>
    </fieldset>
    <div class="field" data-field="credito" id="campo-credito" ${aCredito ? '' : 'hidden'}><label for="f_cred">¿Con cuál deuda?</label>
      <select id="f_cred" name="credito">${deudas.map((d) => `<option value="${esc(d.id)}">${esc(d.alias)}</option>`).join('')}<option value="pendiente">Todavía no la registro en Deudas</option></select>
      <small class="help">Tu dinero no se resta hoy: sale en los pagos que tengas programados para esa deuda.</small></div>
    ${field({ name: 'recargo', label: 'De ese total, ¿cuánto fue recargo o multa? (opcional)', type: 'money', value: x.recargo || '', help: 'Solo si te cobraron por pagar tarde.' })}`,
  (fd, errs) => {
    const monto = rMoney(fd, 'monto', errs, { required: true });
    const fecha = rDate(fd, 'fecha', errs, true);
    const recargo = rMoney(fd, 'recargo', errs);
    if (monto === 0) errs.monto = 'Si no lo pagaste, usa «No lo gasté».';
    if (fecha && fecha > state.hoy) errs.fecha = 'Solo se confirma lo que ya pagaste.';
    if (recargo && monto && recargo > monto) errs.recargo = 'No puede ser mayor al total.';
    if (Object.keys(errs).length) return false;
    const credito = fd.get('como') === 'credito' ? String(fd.get('credito') || 'pendiente') : null;
    quitarPrevios(x.gastoId, x.fechaProgramada);
    state.data.transacciones.push({ id: S.uid('gr'), tipo: 'gasto_real', gastoId: x.gastoId, fechaProgramada: x.fechaProgramada, fecha, monto, ...(recargo ? { recargo } : {}), ...(credito ? { credito } : {}), nota: x.nombre, creado: nowISO(), version: 1 });
    const dif = monto - E.budgetAmount(x.gasto, state.data.perfil.nivelPresupuesto || 'habitual');
    const deuda = credito && credito !== 'pendiente' ? deudas.find((d) => d.id === credito) : null;
    commit('confirmar_gasto', { id: x.gastoId, mensaje: credito
      ? `${x.nombre} pagado a crédito (${money(monto)})${deuda ? `: tu dinero sale en los pagos de ${deuda.alias}` : '. Registra esa deuda en Deudas para que tu plan la tome en cuenta'}`
      : `${x.nombre}: ${money(monto)} (${dif === 0 ? 'igual a lo planeado' : dif > 0 ? `${money(dif)} más de lo planeado` : `${money(-dif)} menos de lo planeado`})` });
  }, {
    submitLabel: 'Confirmar',
    onReady: (form) => {
      const campo = form.querySelector('#campo-credito');
      form.querySelectorAll('[name=como]').forEach((r) => r.addEventListener('change', () => { campo.hidden = form.querySelector('[name=como]:checked')?.value !== 'credito'; }));
    },
  });
};

actions['gasto-no'] = (b) => {
  const x = buscar(b.dataset.id, b.dataset.f);
  if (!x) return;
  openDialog(`${x.nombre}: no lo gasté`, `
    <p class="small muted">Planeado: ${money(x.monto)} para el ${fdate(x.fechaProgramada, true)}.</p>
    <fieldset class="field" data-field="motivo"><legend>¿Qué pasó?</legend>
      <label class="radio"><input type="radio" name="motivo" value="no_se_hizo" checked> <span><strong>No se hizo.</strong> Ese dinero queda libre en tu plan.</span></label>
      <label class="radio"><input type="radio" name="motivo" value="despues"> <span><strong>Lo voy a pagar después.</strong> Sigue pendiente en otra fecha.</span></label>
    </fieldset>
    <div class="gpc-despues" hidden>
      ${field({ name: 'fechaNueva', label: '¿Cuándo lo vas a pagar?', type: 'date', value: E.addDays(state.hoy, 1), required: false })}
      ${field({ name: 'recargo', label: 'Recargo o multa por pagar tarde (opcional)', type: 'money', value: '', help: 'Se suma a lo que pagarás en la nueva fecha.' })}
    </div>`,
  (fd, errs) => {
    const motivo = fd.get('motivo') === 'despues' ? 'despues' : 'no_se_hizo';
    let fechaNueva = null, recargo = null;
    if (motivo === 'despues') {
      fechaNueva = rDate(fd, 'fechaNueva', errs, true);
      recargo = rMoney(fd, 'recargo', errs);
      if (fechaNueva && fechaNueva < state.hoy) errs.fechaNueva = 'Elige hoy o un día después.';
    }
    if (Object.keys(errs).length) return false;
    quitarPrevios(x.gastoId, x.fechaProgramada);
    state.data.transacciones.push({ id: S.uid('go'), tipo: 'gasto_omitido', gastoId: x.gastoId, fechaProgramada: x.fechaProgramada, fecha: state.hoy, monto: 0, motivo, ...(fechaNueva ? { fechaNueva } : {}), ...(recargo ? { recargo } : {}), nota: x.nombre, creado: nowISO(), version: 1 });
    commit('omitir_gasto', { id: x.gastoId, mensaje: motivo === 'despues' ? `${x.nombre} pasa al ${fdate(fechaNueva)}${recargo ? ` con ${money(recargo)} de recargo` : ''}` : `${x.nombre} no se hizo: ${money(x.monto)} quedan libres` });
  }, { submitLabel: 'Guardar' });
  const form = document.querySelector('#dlg form');
  const caja = form?.querySelector('.gpc-despues');
  form?.querySelectorAll('[name=motivo]').forEach((r) => r.addEventListener('change', () => { caja.hidden = form.querySelector('[name=motivo]:checked').value !== 'despues'; }));
};

actions['gasto-deshacer'] = async (b) => {
  const t = state.data.transacciones.find((x) => x.id === b.dataset.id);
  if (!t || !await ask('¿Deshacer esta confirmación? La fecha vuelve a quedar por confirmar.', { ok: 'Deshacer' })) return;
  state.data.transacciones = state.data.transacciones.filter((x) => x.id !== t.id);
  closeDialog();
  commit('deshacer_confirmacion_gasto', { id: t.gastoId });
};

actions['gasto-control'] = (b) => {
  const g = (state.data.gastos || []).find((x) => x.id === b.dataset.id);
  if (!g) return;
  g.control = b.dataset.v;
  closeDialog();
  commit('control_gasto', { id: g.id, mensaje: g.control === 'confirmar' ? `${g.nombre}: lo confirmarás en cada fecha` : `${g.nombre}: lo llevarás con Gasto diario` });
};

/** Bloque para el detalle de un gasto planeado en Estilo de vida. */
/** Desde el botón «+»: elegir cuál gasto fijo pagaste y registrarlo (con tu dinero o a crédito). */
actions['pagar-gasto-fijo'] = () => {
  const fijos = (state.data.gastos || []).filter((g) => !g.archivado && E.controlDe(state.data, g) === 'confirmar')
    .map((g) => ({ g, f: proximaSinConfirmar(g), monto: E.budgetAmount(g, state.data.perfil.nivelPresupuesto || 'habitual') }))
    .sort((a, b) => (a.f || '9') < (b.f || '9') ? -1 : 1);
  openDialog('¿Cuál gasto fijo pagaste?', fijos.length ? `
    <p class="small muted">Elige el gasto. En el siguiente paso pones cuánto pagaste, el día y si fue con tu dinero o a crédito.</p>
    <ul class="plain pgf-lista">${fijos.map(({ g, f, monto }) => `<li>${f
      ? `<button type="button" class="pgf-i" data-act="gasto-otra" data-id="${esc(g.id)}" data-f="${f}"><span><strong>${esc(g.nombre)}</strong><small>${f < state.hoy ? 'tocaba' : f === state.hoy ? 'toca hoy,' : 'toca'} el ${fdate(f, true)}</small></span><span class="num">${money(monto)}</span></button>`
      : `<div class="pgf-i al-dia"><span><strong>${esc(g.nombre)}</strong><small>al día: no tiene fechas pendientes cercanas</small></span><span class="num">${money(monto)}</span></div>`}</li>`).join('')}</ul>
    <p class="tiny">¿No está en la lista? <button type="button" class="link" data-act="nuevo-gasto">Programa un gasto fijo nuevo</button>.</p>`
    : `<p>Todavía no tienes gastos fijos programados (renta, luz, internet…).</p><button type="button" class="btn primary" data-act="nuevo-gasto">Programar un gasto fijo</button>`,
  () => true, { submitLabel: 'Cerrar' });
};

/** La fecha programada sin confirmar más cercana (pasada o hasta 40 días adelante). */
function proximaSinConfirmar(g) {
  const { reales, omitidos } = E.resolucionesGasto(state.data);
  return E.expandRecurrence(g.rec, E.addDays(state.hoy, -40), E.addDays(state.hoy, 40))
    .filter((f) => !reales.has(`${g.id}|${f}`) && !omitidos.has(`${g.id}|${f}`))
    .sort((a, b) => Math.abs(E.daysBetween(a, state.hoy)) - Math.abs(E.daysBetween(b, state.hoy)))[0] || null;
}

export function bloqueControl(g) {
  const ctrl = E.controlDe(state.data, g);
  const hist = (state.data.transacciones || []).filter((t) => (t.tipo === 'gasto_real' || t.tipo === 'gasto_omitido') && t.gastoId === g.id)
    .sort((a, b) => (a.fechaProgramada < b.fechaProgramada ? 1 : -1)).slice(0, 6);
  const plan = E.budgetAmount(g, state.data.perfil.nivelPresupuesto || 'habitual');
  const pend = porConfirmar().filter((x) => x.gastoId === g.id);
  return `<div class="ctrl-gasto">
    <p class="eyebrow">¿Cómo llevas el control de este gasto?${info('Confirmar en cada fecha sirve para gastos que pagas de una vez (renta, luz, internet). Gasto diario sirve para lo que vas gastando poco a poco (súper, comida, gasolina): ahí el sobre es el registro.', 'Control del gasto')}</p>
    <div class="seg ctrl-seg"><button type="button" class="${ctrl === 'confirmar' ? 'on' : ''}" data-act="gasto-control" data-id="${esc(g.id)}" data-v="confirmar">Confirmo cada fecha</button><button type="button" class="${ctrl === 'sobre' ? 'on' : ''}" data-act="gasto-control" data-id="${esc(g.id)}" data-v="sobre">Con Gasto diario</button></div>
    ${ctrl === 'confirmar' ? `
      ${pend.length ? `<p class="small danger-t">${pend.length} ${pend.length === 1 ? 'fecha por confirmar' : 'fechas por confirmar'}. <a href="#alertas">Confirmar</a></p>` : ''}
      ${(() => { const f = proximaSinConfirmar(g); return f ? `<p class="small">Próxima fecha: ${fdate(f, true)}. <button type="button" class="link" data-act="gasto-otra" data-id="${esc(g.id)}" data-f="${f}">Ya lo pagué</button> · <button type="button" class="link" data-act="gasto-otra" data-credito="1" data-id="${esc(g.id)}" data-f="${f}">Lo pagué a crédito</button></p>` : ''; })()}
      ${hist.length ? `<ul class="plain ctrl-hist">${hist.map((t) => {
        const txt = t.tipo === 'gasto_real' ? `${money(t.monto)}${t.monto !== plan ? ` <span class="${t.monto > plan ? 'danger-t' : 'ok-t'}">(${t.monto > plan ? '+' : '−'}${money(Math.abs(t.monto - plan))})</span>` : ' <span class="muted">(igual)</span>'}${t.recargo ? ` · ${money(t.recargo)} de recargo` : ''}` : t.motivo === 'despues' ? `pospuesto al ${fdate(t.fechaNueva)}` : 'no se hizo';
        return `<li class="row-between"><span><strong>${fdate(t.fechaProgramada)}</strong> · ${txt}</span><button type="button" class="link" data-act="gasto-deshacer" data-id="${esc(t.id)}">Deshacer</button></li>`;
      }).join('')}</ul>` : '<p class="small muted">Aún no confirmas ninguna fecha de este gasto.</p>'}` : '<p class="small muted">Lo que registras en Gasto diario y cargas a este plan es su registro real.</p>'}
  </div>`;
}

/* ------------------------------ Plan contra real ------------------------------ */

function rangoPR(per) {
  const h = state.hoy;
  if (per === 'anterior') {
    const [y, m] = h.split('-').map(Number);
    const ini = m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`;
    const fin = E.addDays(`${h.slice(0, 7)}-01`, -1);
    return { desde: ini, hasta: fin, et: 'el mes pasado' };
  }
  if (per === '3m') return { desde: E.addDays(h, -90), hasta: h, et: 'los últimos 3 meses' };
  return { desde: `${h.slice(0, 7)}-01`, hasta: h, et: 'este mes (hasta hoy)' };
}
actions['set-prper'] = (b) => keepScroll(() => { state.prPer = b.dataset.v; ui.render(); });
actions['aplicar-sugerencia'] = async (b) => {
  const g = (state.data.gastos || []).find((x) => x.id === b.dataset.id);
  const m = Number(b.dataset.m);
  if (!g || !Number.isInteger(m) || !await ask(`¿Cambiar el plan de ${g.nombre} a ${money(m)}?`, { ok: 'Cambiar plan' })) return;
  g.habitual = m;
  if (Number.isInteger(g.minimo) && g.minimo > m) g.minimo = m;
  if (Number.isInteger(g.optimizado) && g.optimizado > m) g.optimizado = m;
  commit('ajustar_gasto', { id: g.id, mensaje: `Nuevo plan de ${g.nombre}: ${money(m)}` });
};

views.planreal = () => {
  const per = state.prPer || 'mes';
  const rg = rangoPR(per);
  const filas = E.planContraReal(state.data, { desde: rg.desde, hasta: rg.hasta, hoy: state.hoy });
  const head = pageHead({ crumb: 'Mi dinero', title: 'Plan contra real', sub: 'Lo que planeaste gastar contra lo que de verdad gastaste. Sirve para ajustar tu plan.' });
  if (!filas.length) return `${head}${tabsDe('planreal')}<section class="card">${empty('Todavía no hay gastos en este periodo.', 'Cuando lleguen las fechas de tus gastos planeados y los confirmes, aquí verás cómo vas.')}</section>`;
  const conf = filas.filter((f) => f.control === 'confirmar');
  const sob = filas.filter((f) => f.control === 'sobre');
  const totPlan = filas.reduce((a, f) => a + f.comparable, 0);
  const totReal = filas.reduce((a, f) => a + f.real, 0);
  const pend = filas.reduce((a, f) => a + f.pendientes, 0);
  const omit = filas.reduce((a, f) => a + f.omitidas, 0);
  const sugerencias = conf.filter((f) => f.sugerencia);
  const fila = (f) => {
    const dif = f.diferencia;
    const det = f.control === 'confirmar'
      ? [f.confirmadas ? `${f.confirmadas} confirmada${f.confirmadas > 1 ? 's' : ''}` : '', f.omitidas ? `${f.omitidas} no se hizo` : '', f.pospuestas ? `${f.pospuestas} pospuesta${f.pospuestas > 1 ? 's' : ''}` : '', f.pendientes ? `<span class="danger-t">${f.pendientes} por confirmar</span>` : '', f.recargos ? `${money(f.recargos)} de recargos` : ''].filter(Boolean).join(' · ')
      : 'registrado en Gasto diario';
    return `<li class="pr-item"><div><strong>${esc(f.nombre)}</strong><small>${det || '&nbsp;'}</small></div>
      <div class="pr-num"><span class="tiny">Plan ${money(f.control === 'confirmar' ? f.comparable : f.planeado)}</span><strong>${money(f.real)}</strong><span class="tiny ${dif > 0 ? 'danger-t' : dif < 0 ? 'ok-t' : ''}">${f.control === 'confirmar' && !f.confirmadas ? 'sin confirmar' : dif === 0 ? 'igual' : `${dif > 0 ? '+' : '−'}${money(Math.abs(dif))}`}</span></div></li>`;
  };
  return `${head}${tabsDe('planreal')}
    <section class="card summary">
      <div class="sum-top"><div><p class="eyebrow">${esc(rg.et)}</p><p class="big-num">${money(totReal)}</p><p class="muted small">gastado de verdad contra ${money(totPlan)} que habías planeado para esas mismas fechas</p></div>
        ${seg('prper', per, [['mes', 'Este mes'], ['anterior', 'Mes pasado'], ['3m', '3 meses']])}</div>
      <div class="stats">
        ${stat('Por confirmar', String(pend), pend ? 'fechas que ya llegaron' : 'todo al día', pend ? 'warn' : 'good', 'Gastos planeados cuya fecha ya pasó y no has confirmado. Se cuentan como hechos hasta que los confirmes.')}
        ${stat('No se hicieron', String(omit), omit ? 'ese dinero quedó libre' : '')}
      </div>
      ${pend ? '<p class="small"><a class="btn sm" href="#alertas">Confirmar ahora</a></p>' : ''}
    </section>
    ${sugerencias.length ? `<section class="card"><div class="card-h"><h2>Ajustes sugeridos</h2></div>
      ${sugerencias.map((f) => `<div class="sug"><p><strong>${esc(f.nombre)}</strong>: tus últimos 3 pagos salieron ${f.sugerencia.pct}% ${f.sugerencia.tipo === 'subir' ? 'arriba' : 'abajo'} de lo planeado (${money(f.monto)}).</p>
        <button class="btn sm" data-act="aplicar-sugerencia" data-id="${esc(f.gastoId)}" data-m="${f.sugerencia.monto}">Cambiar plan a ${money(f.sugerencia.monto)}</button></div>`).join('')}</section>` : ''}
    ${conf.length ? `<section class="card"><div class="card-h"><h2>Gastos que confirmas</h2><span class="muted small">renta, luz, servicios…</span></div><ul class="plain pr-lista">${conf.map(fila).join('')}</ul>
      <p class="tiny">Se compara solo lo que ya confirmaste. Lo pospuesto o por confirmar se muestra aparte.</p></section>` : ''}
    ${sob.length ? `<section class="card"><div class="card-h"><h2>Gastos con Gasto diario</h2><span class="muted small">súper, comida…</span></div><ul class="plain pr-lista">${sob.map(fila).join('')}</ul></section>` : ''}`;
};
