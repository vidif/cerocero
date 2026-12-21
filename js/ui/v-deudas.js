/**
 * CERO · Deudas (incluye tarjetas revolventes y pagos reales) y Préstamos posibles.
 */
import {
  E, S, state, views, actions, esc, money, signed, fdate, icon, stat, pill, pageHead, tabs, table, empty,
  barRows, periodSeg, balanceStrip, totals, field, recFields, rMoney, rText, rDate, rNum, rRec, upsert,
  openDialog, openSheet, closeDialog, ask, commit, nowISO, freqCorta, keepScroll, info, listaPorMes, tabsDe,
  syncRec, ui, recompute,
  cabeceraLista,
} from './core.js';

const activas = () => state.data.deudas.filter((x) => !x.archivado);
const findDebt = (id) => state.data.deudas.find((x) => x.id === id);

/* ------------------------------ Resumen ------------------------------ */

function resumen() {
  const t = totals(), d = t.deudas;
  if (!d.activas) return '';
  return `<section class="card summary" aria-label="Resumen de tus deudas">
    <div class="sum-top">
      <div><p class="eyebrow">Pagos de deudas · ${esc(t.rango.etiqueta.toLowerCase())}${info('Cuánto dinero se va en pagos de deuda en el periodo que elijas: 30 días, por mes o hasta tu último pago.', 'Pagos de deuda')}</p><p class="big-num">${money(d.total)}</p>
      <p class="muted small">${d.activas} ${d.activas === 1 ? 'deuda activa' : 'deudas activas'}${d.ultimaFecha ? ` · última cuota ${fdate(d.ultimaFecha)}` : ''}</p></div>
      ${periodSeg(t)}
    </div>
    <p class="sen sum-frase">Tienes <strong>${d.activas} ${d.activas === 1 ? 'deuda' : 'deudas'}</strong>. En total te faltan <strong>${money(d.pendienteTotal === null ? d.pendienteConocido : d.pendienteTotal)}</strong> por pagar${d.ultimaFecha ? ` y tu último pago es el <strong>${fdate(d.ultimaFecha)}</strong>` : ''}.</p>
    <div class="stats det">
      ${stat('Total por pagar', money(d.pendienteTotal === null ? d.pendienteConocido : d.pendienteTotal), d.sinFin ? `+ ${d.sinFin} sin fecha final` : 'pagos restantes con intereses', '', 'La suma de todos los pagos que te quedan, incluyendo los intereses que ya vienen en cada pago.')}
      ${stat('Capital registrado', money(d.capital), d.capitalDesconocido ? `${d.capitalDesconocido} sin dato` : 'lo que capturaste', '', 'Lo que debes sin intereses, según lo que capturaste de cada deuda.')}
      ${stat('Intereses y cargos', d.pendienteTotal !== null && !d.capitalDesconocido ? money(Math.max(0, d.pendienteTotal - d.capital)) : '—', 'pagos − capital', '', 'Cuánto más pagas por encima de lo que te prestaron: es el costo de tus deudas.')}
    </div>
    <details class="more det"><summary>Desglose y balance del periodo</summary>
      ${barRows(d.items.map((x) => ({ ...x, col: 'deudas' })), d.total, { vacio: 'Ninguna deuda tiene pagos en este periodo.', act: 'ver-deuda' })}
      ${balanceStrip(t)}
    </details>
  </section>`;
}

function pendientes() {
  const pend = E.pendingPayments(state.data, state.hoy);
  if (!pend.length) return '';
  return `<section class="card alert-card"><div class="card-h"><h2>${icon('check')} Pagos por confirmar</h2><span class="muted small">${pend.length}</span></div>
    <ul class="pay-list">${pend.map((x) => `<li><div><strong>${esc(x.alias)}</strong><small>${x.vencida ? 'Venció' : 'Vence hoy'} el ${fdate(x.fecha, true)}</small></div><span class="amount">${money(x.monto)}</span><button class="btn sm primary" data-act="pagar" data-id="${esc(x.debtId)}" data-fecha="${x.fecha}" data-monto="${x.monto}">Pagado</button></li>`).join('')}</ul>
    <p class="tiny">Si no lo pagaste, edita la deuda o concilia tu saldo. Confirmar mantiene tu plan igual a la realidad.</p></section>`;
}

function tipoTxt(x) {
  if (x.calendario === 'revolvente') return 'Tarjeta revolvente';
  return S.TIPOS_DEUDA[x.tipo] || 'Compromiso';
}

function filaDeuda(x) {
  const fin = E.debtEndDate(x);
  const pend = E.debtPendingTotal(x, state.data.perfil.fechaInicial && state.data.perfil.fechaInicial < state.hoy ? state.data.perfil.fechaInicial : state.hoy, E.paidKeys(state.data), E.abonosCuotas(state.data));
  const prox = E.debtInstallments(x, state.hoy, fin || E.addDays(state.hoy, 400))[0];
  const pago = x.calendario === 'tabla' ? 'Tabla' : `${money(x.cuota)} <small>${esc(freqCorta(x.rec)).toLowerCase()}</small>`;
  const estado = E.enPausa(x) ? pill('⏸️ en pausa', 'alerta') : !fin ? pill(x.calendario === 'revolvente' ? 'no baja' : 'sin fin', 'alerta') : pill(`termina ${fdate(fin)}`, 'ok');
  return {
    id: x.id, aria: x.alias, buscar: [x.alias, x.acreedor, tipoTxt(x), x.notas, freqCorta(x.rec)].join(' '),
    cells: [`<strong>${esc(x.alias)}</strong><small>${esc(tipoTxt(x))}${x.acreedor ? ' · ' + esc(x.acreedor) : ''}</small>`, pago, prox ? fdate(prox.fecha) : '—', estado, pend === null ? '—' : money(pend)],
  };
}

views.deudas = () => {
  const list = activas();
  const arch = state.data.deudas.filter((x) => x.archivado);
  const cols = [{ t: 'Deuda' }, { t: 'Pago' }, { t: 'Próximo', hideSm: true }, { t: 'Estado', hideSm: true }, { t: 'Por pagar', num: true }];
  return `
    ${pageHead({ crumb: 'Mi dinero', title: 'Lo que debo', sub: 'Tus deudas con su calendario de pagos. Toca una para ver su detalle.', actions: `<button class="btn primary" data-act="nueva-deuda">${icon('plus', 18)} Agregar deuda</button><a class="btn" href="#prestamos">¿Vas a pedir otro préstamo?</a>` })}
    ${tabsDe('deudas')}
    ${pendientes()}
    ${resumen()}
    <section class="card flush">${cabeceraLista('Tus deudas', list.length, 'deudas')}
      ${table(cols, list.map(filaDeuda), { act: 'ver-deuda', vacio: empty('Aún no registras deudas.', 'Tarjetas, préstamos, apps, tandas o compromisos con familiares.', `<button class="btn primary sm" data-act="nueva-deuda">Agregar la primera</button>`) })}
    </section>
    ${arch.length ? `<details class="card"><summary>Archivadas (${arch.length})</summary><ul class="plain">${arch.map((x) => `<li class="row-between"><span>${esc(x.alias)} ${x.liquidada ? pill('liquidada', 'ok') : ''}</span><span><button class="link" data-act="restaurar" data-col="deudas" data-id="${esc(x.id)}">Restaurar</button> <button class="link danger-t" data-act="eliminar" data-col="deudas" data-id="${esc(x.id)}">Eliminar</button></span></li>`).join('')}</ul></details>` : ''}`;
};

/* ------------------------------ Detalle ------------------------------ */

function detalleDeuda(x) {
  const fin = E.debtEndDate(x);
  const pend = E.debtPendingTotal(x, state.data.perfil.fechaInicial && state.data.perfil.fechaInicial < state.hoy ? state.data.perfil.fechaInicial : state.hoy, E.paidKeys(state.data), E.abonosCuotas(state.data));
  const desde = state.data.perfil.fechaInicial || state.hoy;
  const todas = E.debtInstallments(x, '1900-01-01', fin || E.addMonthsClamped(state.hoy, 12));
  // Pagos de cada cuota: uno o varios abonos. Queda «pagada» cuando se cubre completa.
  const completas = E.paidKeys(state.data);
  const porFecha = new Map();
  for (const t of (state.data.transacciones || []).filter((t) => t.tipo === 'pago_deuda' && t.debtId === x.id).sort((a, b) => (a.fecha < b.fecha ? -1 : 1))) {
    const prev = porFecha.get(t.fechaProgramada);
    porFecha.set(t.fechaProgramada, { monto: (prev?.monto || 0) + t.monto, fecha: t.fecha, recargo: (Number(prev?.recargo) || 0) + (Number(t.recargo) || 0) || undefined, abonos: (prev?.abonos || 0) + 1 });
  }
  const pagadas = new Map([...porFecha].filter(([f]) => completas.has(`${x.id}|${f}`)));
  const filas = todas.map((c, i) => ({ ...c, numero: i + 1, pago: pagadas.get(c.fecha) || null, abonado: !pagadas.get(c.fecha) ? porFecha.get(c.fecha)?.monto || 0 : 0, previa: c.fecha < desde && !porFecha.get(c.fecha) }))
    .filter((c) => c.fecha >= desde || c.pago || (c.previa && E.daysBetween(c.fecha, desde) <= 62));
  const faltan = filas.filter((c) => !c.pago && !c.previa);
  const totalFaltan = faltan.reduce((a, c) => a + c.monto - c.abonado, 0);
  const filaPago = (c) => {
    if (c.previa) {
      return `<li class="pl-previa"><div><strong>${fdate(c.fecha, true)}</strong><small>Pago ${c.numero}${fin ? ` de ${todas.length}` : ''} · antes de que registraras tu dinero (${fdate(desde)}): se toma como ya pagado y no se suma a lo que falta</small></div><span class="amount">${money(c.monto)}</span><button class="btn sm" data-act="pagar" data-id="${esc(x.id)}" data-fecha="${c.fecha}" data-monto="${c.monto}">Pagado</button></li>`;
    }
    const n = E.daysBetween(state.hoy, c.fecha);
    const cuando = c.pago ? `pagaste ${money(c.pago.monto)} el ${fdate(c.pago.fecha)}${Number.isInteger(c.pago.recargo) && c.pago.recargo > 0 ? ` (incluye ${money(c.pago.recargo)} de recargo)` : ''}` : n === 0 ? 'vence hoy' : n === 1 ? 'mañana' : n > 1 ? `faltan ${n} días` : `venció hace ${-n} ${-n === 1 ? 'día' : 'días'}`;
    const est = c.pago ? 'pagado' : n < 0 ? 'vencido' : n <= 3 ? 'pronto' : '';
    const notaRec = (!c.pago && c.abonado ? ` · <span class="abono-nota">abonaste ${money(c.abonado)}, te falta ${money(c.monto - c.abonado)}</span>` : '') + (!c.pago && c.recargo ? ` · <span class="danger-t">incluye ${money(c.recargo)} de recargo</span>` : '');
    const botonRec = !c.pago && x.calendario !== 'revolvente' && (est === 'vencido' || c.recargo) ? ` · <button type="button" class="link" data-act="recargo-cuota" data-id="${esc(x.id)}" data-fecha="${c.fecha}">${c.recargo ? 'Cambiar recargo' : '+ Agregar recargo'}</button>` : '';
    return `<li class="pl-${est}"><div><strong>${fdate(c.fecha, true)}</strong><small>Pago ${c.numero}${fin ? ` de ${todas.length}` : ''} · ${cuando}${notaRec}${botonRec}</small></div><span class="amount">${money(c.monto)}</span>${c.pago ? pill('Pagado', 'ok') : `<button class="btn sm ${est === 'vencido' || est === 'pronto' ? 'primary' : ''}" data-act="pagar" data-id="${esc(x.id)}" data-fecha="${c.fecha}" data-monto="${c.monto - c.abonado}">${c.abonado ? 'Pagar el resto' : 'Pagado'}</button>`}</li>`;
  };
  const pagos = (state.data.transacciones || []).filter((t) => t.tipo === 'pago_deuda' && t.debtId === x.id).sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  let rev = '';
  if (x.calendario === 'revolvente') {
    const r = E.revolvingSchedule(x);
    rev = `<div class="callout ${r.termina ? '' : 'warn'}">${r.termina
      ? `Con ${money(x.cuota)} al mes terminas en <strong>${r.pagos.length} pagos</strong> (${fdate(fin)}) y pagas <strong>${money(r.interesTotal)} de intereses</strong> con IVA.`
      : `Con ${money(x.cuota)} al mes <strong>no alcanzas a cubrir los intereses</strong>. Necesitas pagar más de ${money(r.pagoMinimoUtil || 0)} para que el saldo baje.`}</div>`;
  }
  return `
    <div class="stats">
      ${stat('Pago', x.calendario === 'tabla' ? 'Tabla' : money(x.cuota), esc(freqCorta(x.rec) || ''))}
      ${stat('Por pagar', pend === null ? '—' : money(pend), 'cuotas restantes')}
      ${stat('Termina', fin ? fdate(fin) : 'Sin fecha', fin ? '' : 'completa los datos')}
      ${(() => {
        const pagRec = pagos.reduce((a, t) => a + (Number.isInteger(t.recargo) ? t.recargo : 0), 0);
        const penRec = faltan.reduce((a, c) => a + (c.recargo || 0), 0);
        return pagRec || penRec ? stat('Recargos por atraso', money(pagRec + penRec), [pagRec ? `${money(pagRec)} pagados` : '', penRec ? `${money(penRec)} por pagar` : ''].filter(Boolean).join(' · '), 'warn', 'Lo que te han cobrado de más por pagar tarde, sumando cada pago atrasado. Lo registras en cada pago.') : '';
      })()}
    </div>
    ${rev}
    <dl class="facts">
      <div><dt>Tipo</dt><dd>${esc(tipoTxt(x))}</dd></div>
      <div><dt>Acreedor</dt><dd>${esc(x.acreedor || '—')}</dd></div>
      <div><dt>Capital</dt><dd>${Number.isInteger(x.saldoCapital) ? money(x.saldoCapital) : 'desconocido'}</dd></div>
      <div><dt>Recargo si te atrasas</dt><dd>${Number.isInteger(x.recargo) ? money(x.recargo) : '—'}</dd></div>
      <div><dt>Tasa</dt><dd>${x.calendario === 'revolvente' ? `${esc(String(x.tasaAnual))}% anual${x.sinIva ? '' : ' + IVA'}` : esc(x.tasaTexto || '—')}</dd></div>
    </dl>
    ${filas.length ? `<p class="eyebrow">Calendario de pagos</p>
      <p class="sched-sum">${faltan.length ? `Te ${faltan.length === 1 ? 'falta' : 'faltan'} <strong>${faltan.length} ${faltan.length === 1 ? 'pago' : 'pagos'}</strong> por <strong>${money(totalFaltan)}</strong>${fin ? `. El último es el <strong>${fdate(fin)}</strong>.` : '. Esta deuda no tiene fecha final: se muestran los próximos 12 meses.'}` : 'Ya registraste todos los pagos de esta deuda.'}</p>
      ${listaPorMes(filas, filaPago, { abiertos: 6 })}` : ''}
    ${pagos.length ? `<p class="eyebrow">Pagos registrados</p><ul class="pay-list">${pagos.map((t) => `<li><div><strong>${fdate(t.fecha)}</strong><small>cuota del ${fdate(t.fechaProgramada)}${Number.isInteger(t.recargo) && t.recargo > 0 ? ` · incluye ${money(t.recargo)} de recargo` : ''}</small></div><span class="amount">${money(t.monto)}</span><button class="link danger-t" data-act="deshacer-pago" data-id="${esc(t.id)}">Deshacer</button></li>`).join('')}</ul>` : ''}
    ${x.notas ? `<p class="small muted">${esc(x.notas)}</p>` : ''}
    ${cajaPausa(x)}
    <div class="sheet-actions">
      <button class="btn primary" data-act="editar-deuda" data-id="${esc(x.id)}">Editar</button>
      <button class="btn" data-act="archivar" data-col="deudas" data-id="${esc(x.id)}">Archivar</button>
      <button class="btn danger" data-act="eliminar" data-col="deudas" data-id="${esc(x.id)}">Eliminar</button>
    </div>`;
}

actions['ver-deuda'] = (b) => {
  const id = b.dataset.id;
  if (id.startsWith('cred:')) { location.hash = '#prestamos'; return; }
  const x = findDebt(id);
  if (x) openSheet(x.alias, detalleDeuda(x), { eyebrow: 'Deuda' });
};

/* ------------------------- Pausa (simulación) ------------------------- */

const PAUSAS = [['30m', '30 minutos', 30 * 60e3], ['1h', '1 hora', 60 * 60e3], ['1d', '1 día', 24 * 3600e3], ['7d', '1 semana', 7 * 24 * 3600e3], ['sin', 'Hasta que yo la reactive', null]];

/** Cuánto falta para que una pausa termine, en palabras. */
function faltaPausa(d) {
  if (!d.pausa?.hasta) return 'hasta que la reactives';
  const ms = new Date(d.pausa.hasta).getTime() - Date.now();
  const min = Math.max(1, Math.round(ms / 60e3));
  if (min < 60) return `vuelve en ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `vuelve en ${h} ${h === 1 ? 'hora' : 'horas'}`;
  const dd = Math.round(h / 24);
  return `vuelve en ${dd} ${dd === 1 ? 'día' : 'días'}`;
}

function cajaPausa(x) {
  if (x.archivado || x.simulado) return '';
  if (E.enPausa(x)) {
    return `<div class="callout pausa-caja"><p><strong>⏸️ En pausa (simulación)</strong> · ${esc(faltaPausa(x))}</p>
      <p class="small">CERO hace las cuentas como si ya la hubieras pagado: no cuenta en tu fecha de libertad, el mes a mes ni el calendario. Sus recordatorios de pago siguen, porque en la vida real todavía la debes.</p>
      <button class="btn primary sm" data-act="reactivar-deuda" data-id="${esc(x.id)}">▶️ Reactivar ahora</button></div>`;
  }
  return `<div class="pausa-caja-off"><button class="btn sm" data-act="pausar-deuda" data-id="${esc(x.id)}">⏸️ Pausar (simular que ya la pagué)</button></div>`;
}

/** Aviso arriba de todas las pantallas mientras haya deudas en pausa. */
export function bandaPausa() {
  if (!state.data) return '';
  const ps = E.deudasEnPausa(state.data);
  if (!ps.length) return '';
  const nombres = ps.map((d) => `<strong>${esc(d.alias)}</strong> (${esc(faltaPausa(d))})`).join(', ');
  return `<div class="banda-pausa" role="status"><span>⏸️ Simulación: ${nombres} ${ps.length === 1 ? 'está en pausa' : 'están en pausa'}. Tus fechas se calculan sin ${ps.length === 1 ? 'ella' : 'ellas'}.</span>
    <button class="btn sm" data-act="reactivar-deuda" data-id="${ps.length === 1 ? esc(ps[0].id) : '*'}">Reactivar</button></div>`;
}

actions['pausar-deuda'] = (b) => {
  const x = findDebt(b.dataset.id);
  if (!x) return;
  openDialog(`Pausar «${x.alias}»`, `
    <p>Es una <strong>simulación</strong>: CERO hará tus cuentas como si ya hubieras pagado esta deuda, para que veas cuándo quedas libre de las demás.</p>
    <p class="small">No borra nada. Sus recordatorios de pago siguen llegando, porque en la vida real todavía la debes.</p>
    <fieldset class="field" data-field="duracion"><legend>¿Por cuánto tiempo?</legend>
      ${PAUSAS.map(([k, l], i) => `<label class="check"><input type="radio" name="duracion" value="${k}" ${i === 2 ? 'checked' : ''}> ${l}</label>`).join('')}
      <p class="small muted">Al terminar el tiempo, la deuda vuelve sola a como está programada.</p>
    </fieldset>
  `, (fd) => {
    const op = PAUSAS.find(([k]) => k === fd.get('duracion')) || PAUSAS[2];
    const pausa = { desde: new Date().toISOString(), hasta: op[2] === null ? null : new Date(Date.now() + op[2]).toISOString() };
    commit('pausa_deuda', { id: x.id, aplicar: () => { x.pausa = pausa; }, mensaje: `«${x.alias}» en pausa (${op[1].toLowerCase()}). Mira tu nueva fecha de libertad en Inicio` });
    programarFinPausa();
  }, { submitLabel: 'Pausar' });
};

actions['reactivar-deuda'] = (b) => {
  const ids = b.dataset.id === '*' ? E.deudasEnPausa(state.data).map((d) => d.id) : [b.dataset.id];
  if (document.getElementById('dlg')?.open) closeDialog();
  commit('reactivar_deuda', { aplicar: () => ids.forEach((id) => { const d = findDebt(id); if (d) delete d.pausa; }), mensaje: ids.length === 1 ? 'Deuda reactivada: vuelve a contar en tus fechas' : 'Deudas reactivadas: vuelven a contar en tus fechas' });
};

/** Cuando termina una pausa, la pantalla se vuelve a calcular sola. */
let relojFin = null;
export function programarFinPausa() {
  clearTimeout(relojFin);
  if (!state.data) return;
  const prox = E.deudasEnPausa(state.data).map((d) => d.pausa.hasta).filter(Boolean).sort()[0];
  if (!prox) return;
  const ms = Math.min(Math.max(1000, new Date(prox).getTime() - Date.now() + 500), 2 ** 31 - 1);
  relojFin = setTimeout(() => { recompute(); ui.render(); programarFinPausa(); }, ms);
}

/* ------------------------------ Formulario ------------------------------ */

/** Una fila de la tabla de pagos: fecha (calendario) + monto + quitar. */
function filaTabla(r, i) {
  return `<div class="fecha-row"><input type="date" name="tabla_f" value="${esc(r.fecha || '')}" aria-label="Fecha del pago ${i + 1}"><span class="money-in fecha-monto"><span aria-hidden="true">$</span><input name="tabla_m" inputmode="decimal" placeholder="Monto" value="${Number.isInteger(r.monto) ? E.fromCents(r.monto) : ''}" aria-label="Monto del pago ${i + 1}"></span><button type="button" class="icon-btn" data-tabla-del aria-label="Quitar este pago">${icon('close')}</button></div>`;
}

function dlgDeuda(x = {}) {
  // Pagos de la tabla. Si la deuda venía con pago fijo, se proponen sus próximas fechas para solo ajustarlas.
  let filasTabla = (x.tabla || []).map((r) => ({ fecha: r.fecha, monto: r.monto }));
  if (!filasTabla.length && x.id && x.rec && x.cuota) {
    try { filasTabla = E.debtInstallments(x, '1900-01-01', E.addMonthsClamped(state.hoy, 24)).slice(0, 60).map((c) => ({ fecha: c.fecha, monto: c.monto })); } catch { filasTabla = []; }
  }
  if (!filasTabla.length) filasTabla = [{ fecha: '', monto: null }];
  openDialog(x.id ? 'Editar deuda' : 'Nueva deuda', `
    ${field({ name: 'alias', label: 'Nombre corto', type: 'text', value: x.alias, required: true })}
    ${field({ name: 'acreedor', label: 'Acreedor', type: 'text', value: x.acreedor })}
    ${field({ name: 'tipo', label: 'Tipo', type: 'select', options: S.TIPOS_DEUDA, value: x.tipo || 'tarjeta' })}
    ${field({ name: 'calendario', label: 'Cómo se paga', type: 'select', options: { recurrente: 'Pago fijo que se repite (préstamo, plan de pagos)', revolvente: 'Tarjeta revolvente: saldo con intereses, yo elijo cuánto pagar', tabla: 'Tabla de pagos con montos o fechas distintas' }, value: x.calendario || 'recurrente' })}
    ${field({ name: 'saldoCapital', label: 'Saldo de capital', type: 'money', value: x.saldoCapital, help: 'Lo que debes hoy. En tarjeta revolvente es obligatorio; en las demás, déjalo vacío si no lo sabes.' })}
    <div class="cal-rev">${field({ name: 'tasaAnual', label: 'Tasa de interés anual (%)', type: 'text', value: x.tasaAnual ?? '', help: 'Viene en tu estado de cuenta. Ejemplo: 65. CERO suma el IVA de 16% sobre intereses.' })}
      ${field({ name: 'sinIva', label: 'Mi tarjeta no cobra IVA sobre intereses', type: 'checkbox', value: x.sinIva })}</div>
    <div class="cal-rec">
      ${field({ name: 'cuota', label: 'Monto de cada pago', type: 'money', value: x.cuota, help: 'En tarjeta revolvente: lo que vas a pagar cada mes (no el mínimo, si puedes más).' })}
      ${recFields(x.rec || {}, { legend: 'Calendario de pagos', inicio: 'Próximo pago', veces: 'Pagos restantes', nota: 'Indica pagos restantes o fecha final; sin eso no hay fecha de libertad.', montoPorFecha: true })}
    </div>
    <div class="cal-tabla field" data-field="tabla">
      <label>Pagos</label>
      <p class="small">Toca la fecha para elegirla en el calendario y escribe cuánto pagas ese día.</p>
      <div class="tabla-lista">${filasTabla.map((r, i) => filaTabla(r, i)).join('')}</div>
      <button type="button" class="btn sm" data-tabla-add>${icon('plus')} Agregar pago</button>
      <p class="small tabla-total" aria-live="polite"></p>
      <p class="ferr" hidden></p>
    </div>
    ${field({ name: 'recargo', label: 'Recargo por pago tardío (opcional)', type: 'money', value: x.recargo, help: 'Lo que te cobran si pagas después de la fecha. Aparece en tus alertas para que no se te pase.' })}
    ${field({ name: 'tasaTexto', label: 'Tasa / CAT (informativo)', type: 'text', value: x.tasaTexto })}
    ${field({ name: 'notas', label: 'Notas', type: 'textarea', value: x.notas, rows: 2 })}
  `, (fd, errs) => {
    const obj = {
      id: x.id || S.uid('deu'), recargo: rMoney(fd, 'recargo', errs), alias: rText(fd, 'alias', errs, true), acreedor: rText(fd, 'acreedor', errs), tipo: fd.get('tipo'),
      saldoCapital: rMoney(fd, 'saldoCapital', errs), tasaTexto: rText(fd, 'tasaTexto', errs), calendario: fd.get('calendario'),
      notas: (fd.get('notas') || '').toString().slice(0, 500),
    };
    if (obj.calendario === 'tabla') {
      const fechas = fd.getAll('tabla_f').map(String);
      const montos = fd.getAll('tabla_m').map(String);
      const vistos = new Map();
      fechas.forEach((f, i) => {
        const m = (montos[i] || '').trim();
        if (!f && !m) return; // fila vacía: se ignora
        const c = E.toCents(m);
        if (!E.isValidISO(f)) errs.tabla = `Al pago ${i + 1} le falta la fecha.`;
        else if (c === null || c <= 0) errs.tabla = `Al pago ${i + 1} le falta el monto.`;
        else vistos.set(f, (vistos.get(f) || 0) + c); // misma fecha dos veces: se suman
      });
      const filas = [...vistos].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([fecha, monto]) => ({ fecha, monto }));
      if (!filas.length && !errs.tabla) errs.tabla = 'Agrega al menos un pago.';
      Object.assign(obj, { tabla: filas, cuota: null, rec: null });
    } else {
      obj.cuota = rMoney(fd, 'cuota', errs, { required: true });
      if (obj.cuota === 0) errs.cuota = 'Debe ser mayor a 0.';
      obj.rec = rRec(fd, errs);
      obj.tabla = [];
      if (obj.calendario === 'revolvente') {
        obj.rec = { freq: 'mensual', inicio: obj.rec.inicio };
        obj.tasaAnual = rNum(fd, 'tasaAnual', errs, { min: 0, max: 300, required: true });
        obj.sinIva = fd.get('sinIva') === 'on';
        if (!Number.isInteger(obj.saldoCapital) || obj.saldoCapital <= 0) errs.saldoCapital = 'En tarjeta revolvente necesitamos el saldo de hoy.';
      }
    }
    if (Object.keys(errs).length) return false;
    commit(`${upsert('deudas', obj)}_deuda`, { id: obj.id });
  }, {
    onReady: (form) => {
      const cal = form.querySelector('[name=calendario]');
      const sync = () => {
        form.querySelector('.cal-rec').hidden = cal.value === 'tabla';
        form.querySelector('.cal-tabla').hidden = cal.value !== 'tabla';
        form.querySelector('.cal-rev').hidden = cal.value !== 'revolvente';
        const extra = form.querySelector('.cal-rec .not-once');
        const fr = form.querySelector('[data-field=freq]');
        if (cal.value === 'revolvente') { extra.hidden = true; extra.dataset.sinfin = '1'; fr.hidden = true; } else { delete extra.dataset.sinfin; fr.hidden = false; }
        syncRec(form, { revolvente: cal.value === 'revolvente' });
      };
      cal.addEventListener('change', sync); sync();
      // Filas de la tabla de pagos: agregar, quitar y ver el total.
      const lista = form.querySelector('.tabla-lista');
      const total = () => {
        const filas = [...lista.querySelectorAll('.fecha-row')];
        const suma = filas.reduce((a, r) => a + (E.toCents(r.querySelector('[name=tabla_m]').value) || 0), 0);
        const n = filas.filter((r) => r.querySelector('[name=tabla_f]').value).length;
        form.querySelector('.tabla-total').innerHTML = n ? `<strong>${n} ${n === 1 ? 'pago' : 'pagos'} · total ${money(suma)}</strong>` : '';
      };
      form.addEventListener('click', (e) => {
        if (e.target.closest('[data-tabla-add]')) {
          const filas = lista.querySelectorAll('.fecha-row');
          if (filas.length >= 120) return;
          const ult = filas[filas.length - 1];
          const m = ult ? E.toCents(ult.querySelector('[name=tabla_m]').value) : null;
          lista.insertAdjacentHTML('beforeend', filaTabla({ fecha: '', monto: m }, filas.length));
          const nueva = lista.lastElementChild.querySelector('input[type=date]');
          nueva.focus();
          try { nueva.showPicker?.(); } catch { /* algunos navegadores no lo permiten */ }
          total();
        }
        const del = e.target.closest('[data-tabla-del]');
        if (del) {
          if (lista.querySelectorAll('.fecha-row').length > 1) del.closest('.fecha-row').remove();
          else del.closest('.fecha-row').querySelectorAll('input').forEach((i) => { i.value = ''; });
          total();
        }
      });
      lista.addEventListener('input', total); lista.addEventListener('change', total); total();
    },
  });
}

actions['nueva-deuda'] = () => dlgDeuda();
actions['editar-deuda'] = (b) => dlgDeuda(findDebt(b.dataset.id));

/* --------------------------- Pagos reales --------------------------- */

function dlgPago(debt, fechaProg, montoProg) {
  const fechaDef = fechaProg <= state.hoy ? fechaProg : state.hoy;
  // Cuánto es la cuota completa y cuánto ya abonaste: lo que pagues de menos queda como abono.
  const cuota = E.debtInstallments(debt, fechaProg, fechaProg)[0]?.monto ?? montoProg;
  const yaAbonado = E.abonosCuotas(state.data).get(`${debt.id}|${fechaProg}`) || 0;
  const falta = Math.max(0, cuota - yaAbonado) || montoProg;
  openDialog(`Registrar pago · ${debt.alias}`, `
    <p class="small muted">${yaAbonado
      ? `Pago del ${fdate(fechaProg, true)} por ${money(cuota)}. Ya abonaste ${money(yaAbonado)}; <strong>te falta ${money(falta)}</strong>.`
      : `Cuota programada para el ${fdate(fechaProg, true)} por ${money(cuota)}. Si pagaste otra cantidad u otro día, escríbelo: tu plan se ajusta.`}</p>
    ${field({ name: 'monto', label: 'Monto que pagaste', type: 'money', value: falta, required: true })}
    <fieldset class="field abono-op" id="abono-op" hidden>
      <legend>Pagaste menos de ${money(falta)}. ¿Cómo lo registramos?</legend>
      <label class="radio"><input type="radio" name="tipoPago" value="abono" checked> <span><strong>Es un abono</strong>: todavía me falta pagar el resto en su fecha</span></label>
      <label class="radio"><input type="radio" name="tipoPago" value="completo"> <span><strong>Con esto quedó pagado</strong> (me hicieron descuento o ya no debo más de esta cuota)</span></label>
    </fieldset>
    ${field({ name: 'fecha', label: 'Fecha en que pagaste', type: 'date', value: fechaDef, required: true })}
    ${debt.calendario === 'revolvente' ? '' : field({ name: 'recargo', label: 'De ese monto, ¿cuánto fue recargo o moratorio? (opcional)', type: 'money', value: E.recargoDe(debt, fechaProg) || '', help: 'Solo si te cobraron de más por pagar tarde.' })}
  `, (fd, errs) => {
    const monto = rMoney(fd, 'monto', errs, { required: true });
    if (monto === 0) errs.monto = 'Debe ser mayor a 0.';
    const recargo = debt.calendario === 'revolvente' ? null : rMoney(fd, 'recargo', errs);
    if (recargo && monto && recargo > monto) errs.recargo = 'No puede ser mayor a lo que pagaste.';
    const fecha = rDate(fd, 'fecha', errs, true);
    if (fecha && fecha > state.hoy) errs.fecha = 'Solo se registran pagos ya hechos.';
    if (Object.keys(errs).length) return false;
    const parcial = monto < falta && fd.get('tipoPago') !== 'completo';
    state.data.transacciones.push({ id: S.uid('pag'), tipo: 'pago_deuda', debtId: debt.id, fechaProgramada: fechaProg, fecha, monto, ...(recargo ? { recargo } : {}), ...(parcial ? { parcial: true } : {}), nota: debt.alias, creado: nowISO(), version: 1 });
    commit('pago_deuda', { debtId: debt.id, fechaProg, monto, mensaje: parcial ? `abono guardado, te falta ${money(falta - monto)} de ${debt.alias}` : undefined });
  }, {
    submitLabel: 'Registrar pago',
    onReady: (form) => {
      const inp = form.querySelector('[name=monto]');
      const op = form.querySelector('#abono-op');
      const revisar = () => { const v = E.toCents(inp.value); op.hidden = !(Number.isInteger(v) && v > 0 && v < falta); };
      inp?.addEventListener('input', revisar);
      revisar();
    },
  });
}

/** Recargo o moratorio de una cuota en particular (las demás quedan igual). */
actions['recargo-cuota'] = (b) => {
  const d = findDebt(b.dataset.id);
  if (!d) return;
  const f = b.dataset.fecha;
  const actual = E.recargoDe(d, f);
  openDialog(`Recargo · ${d.alias}`, `
    <p class="small muted">Pago del ${fdate(f, true)}. Escribe lo que te cobran de más por el atraso de <strong>este pago</strong>. Los demás pagos no cambian.</p>
    ${field({ name: 'recargo', label: 'Recargo o moratorio', type: 'money', value: actual || (Number.isInteger(d.recargo) ? d.recargo : ''), required: true, help: actual ? 'Escribe 0 para quitarlo.' : (Number.isInteger(d.recargo) ? 'Te sugerimos el recargo que capturaste para esta deuda.' : '') })}`,
  (fd, errs) => {
    const r = rMoney(fd, 'recargo', errs, { required: true });
    if (Object.keys(errs).length) return false;
    d.recargos = { ...(d.recargos || {}) };
    if (r > 0) d.recargos[f] = r; else delete d.recargos[f];
    if (!Object.keys(d.recargos).length) delete d.recargos;
    commit('recargo_cuota', { id: d.id, fecha: f, recargo: r });
  }, { submitLabel: 'Guardar recargo' });
};

actions.pagar = (b) => {
  const d = findDebt(b.dataset.id);
  if (d) dlgPago(d, b.dataset.fecha, Number(b.dataset.monto));
};
actions['deshacer-pago'] = async (b) => {
  if (!await ask('¿Deshacer este pago registrado? La cuota vuelve a aparecer como pendiente.', { ok: 'Deshacer' })) return;
  state.data.transacciones = state.data.transacciones.filter((t) => t.id !== b.dataset.id);
  closeDialog();
  commit('deshacer_pago', { id: b.dataset.id });
};
actions['confirmar-pagos'] = () => {
  const pend = E.pendingPayments(state.data, state.hoy);
  openSheet('Pagos por confirmar', `<p class="small muted">Cuotas que ya debieron pagarse desde tu última conciliación.</p>
    <ul class="pay-list">${pend.map((x) => `<li><div><strong>${esc(x.alias)}</strong><small>${fdate(x.fecha, true)}</small></div><span class="amount">${money(x.monto)}</span><button class="btn sm primary" data-act="pagar" data-id="${esc(x.debtId)}" data-fecha="${x.fecha}" data-monto="${x.monto}">Pagado</button></li>`).join('')}</ul>`, { eyebrow: 'Deudas' });
};

/* ------------------------- Préstamos posibles ------------------------- */

function filaCredito(c) {
  const cmp = state.proj?.ok ? E.compareCredit(state.data, c.id, { escenario: state.data.perfil.escenario, hoy: state.hoy }) : null;
  const est = { hipotetico: 'neutro', oferta: 'neutro', aprobado: 'ok', recibido: 'ok' }[c.estado] || 'neutro';
  return {
    id: c.id, aria: c.proveedor,
    cells: [
      `<strong>${esc(c.proveedor)}</strong><small>${pill(esc(E.ESTADOS_CREDITO[c.estado] || c.estado), est)} ${c.simular ? pill('simulando', 'alerta') : ''}</small>`,
      `${money(c.montoRecibido)}<small>el ${fdate(c.fechaRecepcion)}</small>`,
      `${money(c.cuota)} <small>${esc(freqCorta(c.rec)).toLowerCase()}</small>`,
      cmp?.costoPrestamo != null ? money(cmp.costoPrestamo) : '—',
    ],
  };
}

views.prestamos = () => {
  const cs = (state.data.creditos || []).filter((c) => !c.archivado);
  const cols = [{ t: 'Préstamo' }, { t: 'Recibes', num: true }, { t: 'Pago', hideSm: true }, { t: 'Costo', num: true }];
  return `
    ${pageHead({ crumb: 'Mis planes', title: '¿Me conviene un préstamo?', sub: 'Antes de pedir un préstamo, mira cuánto te cuesta y qué cambia en tu fecha. No cuenta en tu plan hasta que lo pruebes.', actions: `<button class="btn primary" data-act="nuevo-credito">${icon('plus', 18)} Agregar préstamo</button>` })}
    ${tabsDe('prestamos')}
    <div class="callout">Un préstamo no es ingreso: es dinero prestado que crea una deuda nueva. Aquí ves cuánto te cuesta y qué cambia en tu fecha de libertad.</div>
    <section class="card flush"><div class="card-h pad"><h2>En evaluación</h2><span class="muted small">${cs.length}</span></div>
      ${table(cols, cs.map(filaCredito), { act: 'ver-credito', vacio: empty('Sin préstamos en evaluación.', 'Ejemplo: "Caja popular, me depositan $10,000 el 15 de enero, pago $1,150 quincenal, 12 pagos".') })}
    </section>`;
};

function detalleCredito(c) {
  const cmp = state.proj?.ok ? E.compareCredit(state.data, c.id, { escenario: state.data.perfil.escenario, hoy: state.hoy }) : null;
  const sus = c.sustituyeId ? state.data.deudas.find((d) => d.id === c.sustituyeId) : null;
  const fila = (l, a, b, mejor) => `<tr><th scope="row">${l}</th><td>${a}</td><td class="${mejor === null ? '' : mejor ? 'mejor' : 'peor'}">${b}</td></tr>`;
  const fT = (x) => (x.fechaTermino ? fdate(x.fechaTermino) : '—');
  const pfT = (x) => (x.primerFaltante ? `${fdate(x.primerFaltante.fecha)} · ${money(x.primerFaltante.monto)}` : 'Ninguno');
  return `
    <div class="stats">
      ${stat('Recibes', money(c.montoRecibido), fdate(c.fechaRecepcion, true))}
      ${stat('Pagarías', cmp?.cuotasTotal != null ? money(cmp.cuotasTotal) : '—', `${money(c.cuota)} ${esc(freqCorta(c.rec)).toLowerCase()}`)}
      ${stat('Te cuesta', cmp?.costoPrestamo != null ? money(cmp.costoPrestamo) : '—', 'pagos − lo recibido', 'warn')}
    </div>
    <dl class="facts">
      <div><dt>Primer pago</dt><dd>${fdate(c.rec?.inicio)}</dd></div>
      <div><dt>Último pago</dt><dd>${cmp?.ultimaCuota ? fdate(cmp.ultimaCuota) : '—'}</dd></div>
      ${c.tasaTexto ? `<div><dt>Tasa / CAT</dt><dd>${esc(c.tasaTexto)}</dd></div>` : ''}
      ${sus ? `<div><dt>Liquidaría</dt><dd>${esc(sus.alias)}${Number.isInteger(c.liquidacion) ? ` · ${money(c.liquidacion)}` : ''}</dd></div>` : ''}
    </dl>
    ${cmp ? `<div class="cmp"><p class="eyebrow">Tu plan sin vs con este préstamo</p>
      <table><thead><tr><th></th><th scope="col">Sin</th><th scope="col">Con</th></tr></thead><tbody>
        ${fila('Primera vez que te falta dinero', pfT(cmp.sin), pfT(cmp.con), pfT(cmp.sin) === pfT(cmp.con) ? null : !cmp.con.primerFaltante || (cmp.sin.primerFaltante && cmp.con.primerFaltante.fecha > cmp.sin.primerFaltante.fecha))}
        ${fila('Dinero que necesitas conseguir', money(cmp.sin.faltanteMaximo), money(cmp.con.faltanteMaximo), cmp.con.faltanteMaximo === cmp.sin.faltanteMaximo ? null : cmp.con.faltanteMaximo < cmp.sin.faltanteMaximo)}
        ${fila('Puedes gastar hoy', money(cmp.sin.libreHoy), money(cmp.con.libreHoy), cmp.con.libreHoy === cmp.sin.libreHoy ? null : cmp.con.libreHoy > cmp.sin.libreHoy)}
        ${fila('Terminas de pagar', fT(cmp.sin), fT(cmp.con), cmp.con.fechaTermino === cmp.sin.fechaTermino ? null : (cmp.con.fechaTermino || '9') < (cmp.sin.fechaTermino || '9'))}
        ${fila('Te falta por pagar', money(cmp.sin.deudaPendiente), money(cmp.con.deudaPendiente), cmp.con.deudaPendiente === cmp.sin.deudaPendiente ? null : cmp.con.deudaPendiente < cmp.sin.deudaPendiente)}
      </tbody></table>
      ${cmp.costoIncremental !== null ? `<p class="small"><strong>${cmp.costoIncremental > 0 ? `Te cuesta ${money(cmp.costoIncremental)} más en total` : cmp.costoIncremental < 0 ? `Te ahorra ${money(-cmp.costoIncremental)} en total` : 'Mismo costo total'}</strong>${cmp.sustituida ? ` comparado con seguir pagando ${esc(cmp.sustituida)}` : ''}.</p>` : ''}
    </div>` : ''}
    ${cmp?.avisos.length ? `<ul class="avisos">${cmp.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
    <div class="sheet-actions">
      <button class="btn ${c.simular ? '' : 'primary'}" data-act="simular-credito" data-id="${esc(c.id)}">${c.simular ? 'Quitar simulación' : 'Simular en mi plan'}</button>
      <button class="btn" data-act="editar-credito" data-id="${esc(c.id)}">Editar</button>
      ${c.estado === 'recibido' ? `<button class="btn" data-act="credito-a-deuda" data-id="${esc(c.id)}">Pasar a mis deudas</button>` : ''}
      <button class="btn danger" data-act="eliminar" data-col="creditos" data-id="${esc(c.id)}">Eliminar</button>
    </div>`;
}

const findCred = (id) => (state.data.creditos || []).find((x) => x.id === id);
actions['ver-credito'] = (b) => { const c = findCred(b.dataset.id); if (c) openSheet(c.proveedor, detalleCredito(c), { eyebrow: 'Préstamo posible' }); };

function dlgCredito(x = {}) {
  const opts = { '': 'No, es dinero adicional', ...Object.fromEntries(activas().map((d) => [d.id, `Sí, liquidar "${d.alias}"`])) };
  openDialog(x.id ? 'Editar préstamo posible' : 'Préstamo posible', `
    ${field({ name: 'proveedor', label: '¿Quién te lo daría?', type: 'text', value: x.proveedor, required: true })}
    ${field({ name: 'producto', label: 'Producto (opcional)', type: 'text', value: x.producto })}
    ${field({ name: 'estado', label: 'Estado', type: 'select', options: E.ESTADOS_CREDITO, value: x.estado || 'hipotetico' })}
    ${field({ name: 'fechaRecepcion', label: '¿Qué día lo recibirías?', type: 'date', value: x.fechaRecepcion || state.hoy, required: true })}
    ${field({ name: 'montoRecibido', label: '¿Cuánto te depositan?', type: 'money', value: x.montoRecibido, required: true, help: 'Lo que realmente llega a tu cuenta, ya sin comisiones ni seguros.' })}
    ${field({ name: 'cuota', label: 'Monto de cada pago', type: 'money', value: x.cuota, required: true })}
    ${recFields(x.rec, { legend: 'Pagos del préstamo', inicio: 'Primer pago', veces: 'Número de pagos', nota: 'Indica número de pagos o fecha final.' })}
    ${field({ name: 'tasaTexto', label: 'Tasa / CAT (informativo)', type: 'text', value: x.tasaTexto })}
    ${field({ name: 'sustituyeId', label: '¿Lo usarías para liquidar otra deuda?', type: 'select', options: opts, value: x.sustituyeId || '' })}
    ${field({ name: 'liquidacion', label: 'Monto para liquidar esa deuda', type: 'money', value: x.liquidacion, help: 'Pídelo al acreedor (cotización de liquidación).' })}
    ${field({ name: 'notas', label: 'Notas', type: 'textarea', value: x.notas, rows: 2 })}
  `, (fd, errs) => {
    const obj = {
      id: x.id || S.uid('cre'), proveedor: rText(fd, 'proveedor', errs, true), producto: rText(fd, 'producto', errs), estado: fd.get('estado'),
      fechaRecepcion: rDate(fd, 'fechaRecepcion', errs, true), montoRecibido: rMoney(fd, 'montoRecibido', errs, { required: true }),
      cuota: rMoney(fd, 'cuota', errs, { required: true }), rec: rRec(fd, errs), tasaTexto: rText(fd, 'tasaTexto', errs),
      sustituyeId: fd.get('sustituyeId') || null, liquidacion: rMoney(fd, 'liquidacion', errs), notas: (fd.get('notas') || '').toString().slice(0, 500), simular: !!x.simular,
    };
    if (obj.montoRecibido === 0) errs.montoRecibido = 'Debe ser mayor a 0.';
    if (obj.cuota === 0) errs.cuota = 'Debe ser mayor a 0.';
    if (obj.rec.freq !== 'unica' && !obj.rec.veces && !obj.rec.fin) errs.veces = 'Indica el número de pagos para calcular el costo.';
    if (obj.rec.inicio && obj.fechaRecepcion && obj.rec.inicio < obj.fechaRecepcion) errs.inicio = 'El primer pago no puede ser antes de recibir el dinero.';
    if (obj.sustituyeId && !Number.isInteger(obj.liquidacion)) errs.liquidacion = 'Necesario para comparar contra la deuda que liquidarías.';
    if (Object.keys(errs).length) return false;
    commit(`${upsert('creditos', obj)}_credito`, { id: obj.id });
  });
}
actions['nuevo-credito'] = () => dlgCredito();
actions['editar-credito'] = (b) => dlgCredito(findCred(b.dataset.id));
actions['simular-credito'] = (b) => {
  const c = findCred(b.dataset.id); c.simular = !c.simular; c.actualizado = nowISO();
  commit(c.simular ? 'simular_credito' : 'quitar_simulacion', { id: c.id });
  openSheet(c.proveedor, detalleCredito(c), { eyebrow: 'Préstamo posible' });
};
actions['credito-a-deuda'] = async (b) => {
  const c = findCred(b.dataset.id);
  if (!await ask(`¿Pasar "${c.proveedor}" a tus deudas? Se agregan sus pagos a tu plan real${c.sustituyeId ? ' y la deuda que liquidaste se marca como liquidada' : ''}. Después concilia tu saldo con el dinero que recibiste.`)) return;
  const now = nowISO();
  state.data.deudas.push({ id: S.uid('deu'), alias: c.proveedor, acreedor: c.producto || '', tipo: 'personal', calendario: 'recurrente', cuota: c.cuota, rec: { ...c.rec }, saldoCapital: Number.isInteger(c.montoRecibido) ? c.montoRecibido : null, tasaTexto: c.tasaTexto || '', notas: `Préstamo recibido el ${c.fechaRecepcion} por ${money(c.montoRecibido)}.`, creado: now, actualizado: now, version: 1 });
  if (c.sustituyeId) { const v = findDebt(c.sustituyeId); if (v) Object.assign(v, { archivado: true, liquidada: true, actualizado: now }); }
  Object.assign(c, { archivado: true, simular: false, convertido: true, actualizado: now });
  commit('credito_a_deuda', { id: c.id });
  location.hash = '#perfil';
};

/* --------------------- Archivar / eliminar (genérico) --------------------- */

actions.archivar = async (b) => {
  const col = b.dataset.col; const x = (state.data[col] || []).find((y) => y.id === b.dataset.id);
  if (!x) return;
  let liquidada = false;
  if (col === 'deudas') liquidada = await ask(`¿"${x.alias}" quedó liquidada (saldo en cero, confirmado por el acreedor)?`, { ok: 'Sí, liquidada', cancel: 'Solo archivar' });
  Object.assign(x, { archivado: true, liquidada, simular: false, actualizado: nowISO() });
  closeDialog();
  commit(liquidada ? 'liquidar_deuda' : 'archivar', { col, id: x.id });
};
actions.restaurar = (b) => {
  const x = (state.data[b.dataset.col] || []).find((y) => y.id === b.dataset.id);
  if (!x) return;
  x.archivado = false; x.liquidada = false;
  commit('restaurar', { id: x.id });
};
actions.eliminar = async (b) => {
  const col = b.dataset.col; const x = (state.data[col] || []).find((y) => y.id === b.dataset.id);
  if (!x) return;
  const nombre = x.alias || x.fuente || x.nombre || x.proveedor || 'este registro';
  if (!await ask(`¿Eliminar "${nombre}" definitivamente? Úsalo si lo capturaste por error. Si solo terminó, mejor archívalo.`, { ok: 'Eliminar', peligro: true })) return;
  state.data[col] = state.data[col].filter((y) => y.id !== x.id);
  if (col === 'deudas') {
    for (const c of state.data.creditos || []) if (c.sustituyeId === x.id) { c.sustituyeId = null; c.liquidacion = null; }
    state.data.transacciones = state.data.transacciones.filter((t) => t.debtId !== x.id);
  }
  closeDialog();
  commit('eliminar', { col, id: x.id, nombre });
};

