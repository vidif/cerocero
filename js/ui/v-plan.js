/**
 * CERO · Planeación: Agenda (corte por mes y día por día), Metas de compra y Misiones.
 */
import {
  E, S, state, views, actions, ui, esc, money, signed, fdate, tx, icon, stat, pill, pageHead, tabs, empty, seg,
  planData, field, rMoney, rText, rDate, upsert, openDialog, ask, notify, commit, nowISO, keepScroll, MESES, MESES_L, tabsDe,
} from './core.js';

function leer(k, d) { try { return sessionStorage.getItem(k) || d; } catch { return d; } }
function guardar(k, v) { try { sessionStorage.setItem(k, v); } catch { /* */ } }

/* ------------------------------ Agenda ------------------------------ */

function hitos(p) {
  const h = E.milestones(planData(), p);
  if (!h) return '';
  return `<section class="card summary"><div class="sum-top"><div>
      <p class="eyebrow">${h.ultimaCuota ? `El día de tu última cuota · ${fdate(h.ultimaCuota, true)}` : 'Última cuota'}</p>
      <p class="big-num ${h.saldoUltimaCuota < 0 ? 'neg' : 'pos'}">${h.ultimaCuota ? signed(h.saldoUltimaCuota) : '—'}</p>
      <p class="muted small">${!h.ultimaCuota ? 'Hay deudas sin fecha final.' : h.saldoUltimaCuota < 0 ? 'Quedarías en negativo: es lo que tendrías que conseguir para pagar todo en fecha y luego reponer.' : 'Terminas de pagar y te queda ese saldo.'}</p></div></div>
    <div class="stats">
      ${stat('Saldo hoy', money(h.saldoHoy))}
      ${(() => { const res = p.reserva || 0; const falta = Math.max(0, res - h.peor.saldo);
        return falta > 0
          ? stat('Lo más que te falta', money(falta), `${fdate(h.peor.fecha)}${res ? ` · incluye tu reserva de ${money(res)}` : ''}`, 'warn', 'Es el dinero que tendrías que conseguir ese día para pagar todo en fecha sin tocar tu reserva. Es el mismo número que ves en Inicio.')
          : stat('Tu punto más bajo', money(h.peor.saldo), fdate(h.peor.fecha), '', 'El día en que menos dinero te queda. Aun así te alcanza.'); })()}
      ${stat(h.hayFaltante ? 'Sales de números rojos' : '¿Te falta dinero?', h.hayFaltante ? (h.sigueNegativoAlFinal ? 'No en la proyección' : fdate(h.recuperacion)) : 'Nunca', h.hayFaltante ? `${h.diasConFaltante} días en que te falta` : 'te alcanza siempre', h.hayFaltante ? '' : 'good')}
    </div>
    ${h.ritmoDespues !== null ? `<p class="small">Después de tu última cuota tu saldo ${h.ritmoDespues >= 0 ? 'crece' : 'baja'} en promedio <strong>${money(Math.abs(h.ritmoDespues))} al mes</strong>.</p>` : ''}
    <details class="more"><summary>Cuándo termina cada deuda y cada meta</summary>
      <ul class="fin-list">${h.finDeudas.map((x) => `<li><span>${esc(x.alias)}${x.simulado ? ` ${pill('simulado', 'alerta')}` : ''}</span><strong>${x.fin ? fdate(x.fin) : 'sin fecha final'}</strong></li>`).join('')}
      ${(state.metas?.metas || []).map((r) => `<li><span>${icon('target', 16)} ${esc(r.nombre)}</span><strong>${r.fecha ? fdate(r.fecha) : 'fuera de proyección'}</strong></li>`).join('')}</ul>
    </details></section>`;
}

function metasDelMes(mes) {
  return (state.metas?.metas || []).filter((r) => r.fecha && r.fecha.startsWith(mes)).map((r) => `<a class="meta-aviso ${r.programada ? 'prog' : ''}" href="#metas">${icon('target', 18)}<span><strong>Este mes puedes comprar ${esc(r.nombre)}</strong> (${money(r.monto)}) desde el ${fdate(r.fecha, true)}.<br><span class="tiny">${r.programada ? 'Programada: ya está descontada de tu saldo.' : 'Aún no está descontada. Prográmala en Metas.'}</span></span></a>`).join('');
}

function agendaMeses(p) {
  const ms = E.monthlyCuts(p);
  const ult = E.milestones(planData(), p)?.ultimaCuota;
  const fila = (l, v, cls = '') => (v ? `<tr class="${cls}"><th scope="row">${l}</th><td>${money(v)}</td></tr>` : '');
  const max = Math.max(1, ...ms.map((m) => Math.abs(m.cierre)));
  return `
    <section class="card"><div class="card-h"><h2>Lo que te queda al cierre de cada mes</h2></div>
      <div class="mbars">${ms.map((m) => { const [y, mm] = m.mes.split('-').map(Number); const h = Math.round((Math.abs(m.cierre) / max) * 100); return `<a href="#cut-${m.mes}" data-act="ir-corte" data-mes="${m.mes}" class="mbar ${m.cierre < 0 ? 'neg' : 'pos'}" aria-label="${MESES_L[mm - 1]} ${y}: ${money(m.cierre)}"><span class="mbar-col"><span style="height:${Math.max(3, h)}%"></span></span><span class="mbar-l">${MESES[mm - 1]}</span></a>`; }).join('')}</div>
      <p class="tiny">Te queda al cierre = lo que traes del mes anterior + ingresos − vida − pagos de deuda. Ese monto pasa al mes siguiente como punto de partida (± préstamos simulados, compras programadas y movimientos reales).</p>
    </section>
    <div class="cuts">${ms.map((m) => {
      const [y, mm] = m.mes.split('-').map(Number);
      const esUlt = ult && ult.startsWith(m.mes);
      const pq = E.porQueVida(planData(), { desde: m.desde, hasta: m.hasta, hoy: state.hoy });
      const porque = pq.razones.length || pq.parcial ? `<div class="porque"><p class="porque-t">¿Por qué cambia el gasto de vida este mes?</p><ul class="plain">
        ${pq.parcial ? `<li>Solo cuenta del ${fdate(pq.parcial)} a fin de mes: los días anteriores ya pasaron.</li>` : ''}
        ${pq.razones.slice(0, 4).map((r) => `<li><strong>${esc(r.nombre)}</strong>: ${esc(r.motivo)} · <span class="danger-t">+${money(r.extra)}</span></li>`).join('')}
      </ul></div>` : '';
      const cuerpo = `${metasDelMes(m.mes)}
        <table class="stmt"><tbody>
          <tr><th scope="row">${m.desde.slice(8) === '01' ? `Traes del mes anterior<small class="stmt-n">lo que te quedó en ${MESES_L[(mm + 10) % 12].toLowerCase()}</small>` : `Tu dinero al ${fdate(m.desde)}<small class="stmt-n">con lo que empiezas · <button type="button" class="link" data-act="editar-saldo">¿No es lo que tienes? Actualízalo</button></small>`}</th><td>${signed(m.inicio)}</td></tr>
          ${fila('+ Ingresos', m.ingresos, 'pos')}${fila('+ Préstamo (prestado)', m.prestamos, 'pos')}${fila('+ Movimientos reales', m.otrosMas, 'pos')}
          ${fila('− Vida', m.vida)}${fila(`− Deudas${m.pagosDeuda ? ` (${m.pagosDeuda} pago${m.pagosDeuda > 1 ? 's' : ''})` : ''}`, m.deudas)}${fila('− Compras programadas', m.compras)}${fila('− Movimientos reales', m.otrosMenos)}
          <tr class="tot saldo-fin"><th scope="row">= ${m.cierre < 0 ? 'Te falta' : 'Saldo a favor'} al cerrar ${MESES_L[mm - 1].toLowerCase()}<small class="stmt-n">${m.cierre < 0 ? 'te hace falta para cubrir el mes' : `esto pasa a ${MESES_L[mm % 12].toLowerCase()} como punto de partida`}</small></th><td class="${m.cierre < 0 ? 'neg' : 'pos'}">${signed(m.cierre)}</td></tr>
        </tbody></table>

        ${porque}
        <p class="tiny">${m.diasFaltante ? `<span class="danger-t">Te falta hasta ${money(m.faltanteMax)}${p.reserva ? ' (incluye tu reserva)' : ''} · ${m.diasFaltante} día${m.diasFaltante > 1 ? 's' : ''} en que no te alcanza</span>` : `Lo menos que llegas a tener en el mes: ${signed(m.minimo)} el ${fdate(m.fechaMinimo)}${m.minimo < m.cierre && m.fechaMinimo === m.hasta ? ' (ese día primero salen los pagos y después entra tu ingreso)' : ''}.`}</p>`;
      if (state.vista === 'sencilla') {
        // Una línea por mes; el detalle se abre al tocar.
        return `<details class="card cut cut-d ${m.cierre < 0 ? 'neg' : ''}" id="cut-${m.mes}">
          <summary><span class="cut-mes"><strong>${MESES_L[mm - 1]} ${y}</strong>${esUlt ? ` ${pill('última cuota', 'ok')}` : ''}${m.diasFaltante ? ` ${pill(`te falta ${money(m.faltanteMax)}`, 'alerta')}` : ''}${metasDelMes(m.mes) ? ` ${pill('compra', 'ok')}` : ''}</span>
            <span class="cut-end"><span class="tiny">Te queda</span><strong class="${m.cierre < 0 ? 'neg' : 'pos'}">${signed(m.cierre)}</strong></span></summary>
          ${cuerpo}</details>`;
      }
      return `<article class="card cut ${m.cierre < 0 ? 'neg' : ''}" id="cut-${m.mes}">
        <header class="row-between"><div><h3>${MESES_L[mm - 1]} ${y}</h3><p class="tiny">del ${Number(m.desde.slice(8))} al ${Number(m.hasta.slice(8))}${esUlt ? ` · ${pill('última cuota', 'ok')}` : ''}</p></div>
</header>
        ${cuerpo}
      </article>`;
    }).join('')}</div>`;
}

function agendaDias(p) {
  const verTodo = leer('cero.agenda.todo', '0') === '1';
  const futuros = p.dias.filter((d) => d.fecha >= p.hoy);
  const marcas = new Map();
  for (const r of state.metas?.metas || []) if (r.fecha && !r.programada) marcas.set(r.fecha, [...(marcas.get(r.fecha) || []), r]);
  const pagadas = E.paidKeys(state.data);
  const dias = futuros.slice(0, verTodo ? futuros.length : 92).filter((d) => d.eventos.length || d.faltante > 0 || marcas.has(d.fecha));
  return `
    <div class="row-between wrap"><p class="muted small">En un mismo día primero salen los pagos y después entran los ingresos. "Saldo" es lo que te va quedando.</p>
    <button class="btn sm ghost" data-act="agenda-toggle">${verTodo ? 'Ver 3 meses' : `Ver hasta ${fdate(p.horizonte.hasta)}`}</button></div>
    <div class="days">${dias.map((d) => `<article class="day ${d.faltante > 0 ? 'red' : ''}">
      <header class="row-between"><strong>${fdate(d.fecha, true)}</strong><span class="small">Saldo <strong class="${d.cierre < 0 ? 'neg' : ''}">${signed(d.cierre)}</strong></span></header>
      <ul class="plain">${d.eventos.map((e) => `<li class="ev"><span>${e.real ? `${icon('check', 14)} ` : ''}${esc(e.etiqueta)}${e.certeza && e.certeza !== 'confirmado' ? ` ${pill(esc(e.certeza))}` : ''}${e.simulado ? ` ${pill('simulado', 'alerta')}` : ''}</span>
        <span class="ev-r">${e.tipo === 'deuda' && !e.real && !e.simulado && !pagadas.has(`${e.refId}|${d.fecha}`) && !String(e.refId).startsWith('cred:') ? `<button class="btn xs" data-act="pagar" data-id="${esc(e.refId)}" data-fecha="${d.fecha}" data-monto="${-e.monto}">Pagado</button>` : ''}<span class="amount ${e.monto < 0 ? '' : 'pos'}">${e.monto < 0 ? '−' : '+'}${money(Math.abs(e.monto))}</span></span></li>`).join('')}</ul>
      ${(marcas.get(d.fecha) || []).map((r) => `<p class="meta-dia">${icon('target', 14)} Desde hoy puedes comprar <strong>${esc(r.nombre)}</strong> (${money(r.monto)})</p>`).join('')}
      ${d.faltante > 0 ? `<p class="small danger-t">Te falta: ${money(d.faltante)}</p>` : ''}
    </article>`).join('') || empty('Sin movimientos próximos.', '')}</div>`;
}

views.agenda = () => {
  const p = state.proj;
  if (!p || !p.ok) return `${pageHead({ crumb: 'Inicio', title: 'Mes a mes' })}${empty('Sin proyección.', 'Completa tu punto de partida en Perfil.')}`;
  const modo = leer('cero.agenda.modo', 'meses');
  return `
    ${pageHead({ crumb: 'Inicio', title: 'Mes a mes', sub: 'Cuánto dinero te queda al final de cada mes, hasta después de tu último pago.' })}
    ${tabsDe('agenda')}
    ${hitos(p)}
    <div class="vista-lista"><span class="muted small">Ver por</span>${seg('agenda', modo, [['meses', 'Mes'], ['dias', 'Día']])}</div>
    ${modo === 'meses' ? agendaMeses(p) : agendaDias(p)}`;
};

actions['set-agenda'] = (b) => { guardar('cero.agenda.modo', b.dataset.v); ui.render(); };
actions['agenda-toggle'] = () => keepScroll(() => { guardar('cero.agenda.todo', leer('cero.agenda.todo', '0') === '1' ? '0' : '1'); ui.render(); });
actions['ir-corte'] = (b, e) => { e.preventDefault(); const el = document.getElementById(`cut-${b.dataset.mes}`); if (!el) return; if (el.tagName === 'DETAILS') el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

/* --------------------------- Metas de compra --------------------------- */

function metaCard(g, r, i) {
  const pct = r ? Math.round(r.avance * 100) : 0;
  let cuando;
  if (!r) cuando = '<p class="small muted">Completa tu diagnóstico para calcularla.</p>';
  else if (r.fecha) {
    const meses = Math.round(r.dias / 30.44);
    const aviso = g.programada && !r.sigueAlcanzando ? `<p class="small danger-t">Con tus datos actuales ya no alcanza en esa fecha. ${r.fechaPosible ? `La primera fecha posible ahora es el ${fdate(r.fechaPosible)}.` : 'No alcanza dentro de la proyección.'} <button class="link" data-act="reprogramar-meta" data-id="${esc(g.id)}">Mover a esa fecha</button></p>` : '';
    cuando = `<div class="goal-when ${g.programada && !r.sigueAlcanzando ? 'warn' : ''}"><p class="eyebrow">${g.programada ? 'Compra programada para' : 'Puedes comprarlo de contado desde'}</p>
      <p class="goal-date">${r.dias === 0 ? 'Hoy' : fdate(r.fecha, true)}</p>
      <p class="small">${r.dias === 0 ? 'Ya tienes el dinero sin poner en riesgo tus pagos.' : `En ${r.dias} días${meses >= 1 ? ` (unos ${meses} ${meses === 1 ? 'mes' : 'meses'})` : ''}.`} Después de comprarlo te quedarían ${signed(r.saldoDespues)} ese día.</p></div>${aviso}`;
  } else {
    cuando = `<div class="goal-when warn"><p class="eyebrow">No alcanza dentro de tu proyección</p><p class="goal-date">Después del ${fdate(state.metas.horizonte)}</p>
      <p class="small">Lo más que podrías apartar en ese plazo es ${money(r.alcanzaHasta)}.</p></div>`;
  }
  let deseada = '';
  if (r && r.fechaDeseada) {
    if (r.deseadaFueraHorizonte) deseada = `<p class="small">Tu fecha deseada (${fdate(r.fechaDeseada)}) está fuera de la proyección.</p>`;
    else if (r.alcanzaParaDeseada) deseada = `<p class="small ok-t">Llegas a tu fecha deseada (${fdate(r.fechaDeseada)}).</p>`;
    else deseada = `<p class="small danger-t">Para comprarlo el ${fdate(r.fechaDeseada)} te faltarían ${money(r.faltaParaDeseada)}: unos <strong>${money(r.extraMensual)} extra al mes</strong> durante ${r.mesesParaDeseada} ${r.mesesParaDeseada === 1 ? 'mes' : 'meses'}.</p>`;
  }
  return `<article class="card goal" id="item-${esc(g.id)}">
    <div class="row-between"><div><p class="eyebrow">Prioridad ${i + 1}${g.programada ? ` · ${pill('programada', 'ok')}` : ''}</p><h3>${esc(g.nombre)}</h3></div><p class="big-num sm">${money(g.monto)}</p></div>
    ${r ? `<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Disponible hoy para esta meta"><span style="width:${pct}%"></span></div>
    <p class="tiny">Hoy podrías destinarle ${money(r.disponibleHoy)} sin afectar tus pagos (${pct}%).</p>` : ''}
    ${cuando}${deseada}
    ${g.notas ? `<p class="small muted">${esc(g.notas)}</p>` : ''}
    <div class="actions">
      ${r && (r.fecha || g.programada) ? `<button class="btn sm ${g.programada ? '' : 'primary'}" data-act="programar-meta" data-id="${esc(g.id)}">${g.programada ? 'Quitar de mi plan' : 'Programar compra en mi plan'}</button>` : ''}
      <button class="btn sm" data-act="editar-meta" data-id="${esc(g.id)}">Editar</button>
      ${i > 0 ? `<button class="btn sm" data-act="subir-meta" data-id="${esc(g.id)}">Subir prioridad</button>` : ''}
      <button class="btn sm" data-act="comprada-meta" data-id="${esc(g.id)}">Ya lo compré</button>
      <button class="btn sm danger" data-act="eliminar" data-col="metas" data-id="${esc(g.id)}">Eliminar</button>
    </div>
  </article>`;
}

views.metas = () => {
  const metas = (state.data.metas || []).filter((g) => !g.archivado && !g.comprada);
  const hechas = (state.data.metas || []).filter((g) => g.comprada);
  const res = new Map((state.metas?.metas || []).map((r) => [r.id, r]));
  return `
    ${pageHead({ crumb: 'Mis planes', title: 'Metas de compra', sub: 'CERO calcula el primer día en que puedes pagarlo de contado sin que después te falte para tus pagos, tu vida ni tu reserva.', actions: `<button class="btn primary" data-act="nueva-meta">${icon('plus', 18)} Agregar meta</button>` })}
    ${tabsDe('metas')}
    <div class="goals">${metas.length ? metas.map((g, i) => metaCard(g, res.get(g.id), i)).join('') : `<div class="card">${empty('Sin metas todavía.', 'Ejemplo: "Vehículo, $180,000". Te digo en qué fecha tendrías el dinero.', `<button class="btn primary sm" data-act="nueva-meta">Agregar la primera</button>`)}</div>`}</div>
    ${metas.length > 1 ? '<p class="tiny">Se calculan en orden: cada meta supone que ya compraste las de arriba.</p>' : ''}
    ${hechas.length ? `<details class="card"><summary>Compradas (${hechas.length})</summary><ul class="plain">${hechas.map((g) => `<li class="row-between"><span>${esc(g.nombre)}</span><span>${money(g.monto)} <button class="link danger-t" data-act="eliminar" data-col="metas" data-id="${esc(g.id)}">Eliminar</button></span></li>`).join('')}</ul></details>` : ''}`;
};

const findMeta = (id) => (state.data.metas || []).find((x) => x.id === id);
function dlgMeta(x = {}) {
  openDialog(x.id ? 'Editar meta' : 'Nueva meta de compra', `
    ${field({ name: 'nombre', label: '¿Qué quieres comprar?', type: 'text', value: x.nombre, required: true })}
    ${field({ name: 'monto', label: 'Precio total (de contado)', type: 'money', value: x.monto, required: true, help: 'Incluye impuestos, trámites o lo que cueste tenerlo listo.' })}
    ${field({ name: 'fechaDeseada', label: 'Fecha en que te gustaría comprarlo (opcional)', type: 'date', value: x.fechaDeseada || '' })}
    ${field({ name: 'notas', label: 'Notas', type: 'textarea', value: x.notas, rows: 2 })}
  `, (fd, errs) => {
    const obj = { id: x.id || S.uid('met'), nombre: rText(fd, 'nombre', errs, true), monto: rMoney(fd, 'monto', errs, { required: true }), fechaDeseada: rDate(fd, 'fechaDeseada', errs) || null, notas: (fd.get('notas') || '').toString().slice(0, 500) };
    if (obj.monto === 0) errs.monto = 'Debe ser mayor a 0.';
    if (obj.fechaDeseada && obj.fechaDeseada < state.hoy) errs.fechaDeseada = 'Debe ser hoy o después.';
    if (Object.keys(errs).length) return false;
    commit(`${upsert('metas', obj)}_meta`, { id: obj.id });
  });
}
actions['nueva-meta'] = () => dlgMeta();
actions['editar-meta'] = (b) => dlgMeta(findMeta(b.dataset.id));
actions['programar-meta'] = (b) => keepScroll(() => {
  const g = findMeta(b.dataset.id);
  const r = (state.metas?.metas || []).find((x) => x.id === g.id);
  g.programada = !g.programada;
  g.fechaProgramada = g.programada ? (r?.fecha || null) : null; // la fecha queda fija
  g.actualizado = nowISO();
  commit(g.programada ? 'programar_meta' : 'quitar_meta_plan', { id: g.id, fecha: g.fechaProgramada });
});
actions['reprogramar-meta'] = (b) => keepScroll(() => {
  const g = findMeta(b.dataset.id);
  const r = (state.metas?.metas || []).find((x) => x.id === g.id);
  if (r?.fechaPosible) { g.fechaProgramada = r.fechaPosible; } else { g.programada = false; g.fechaProgramada = null; }
  commit('reprogramar_meta', { id: g.id });
});
actions['subir-meta'] = (b) => keepScroll(() => {
  const arr = state.data.metas; const i = arr.findIndex((y) => y.id === b.dataset.id);
  const act = arr.map((y, k) => [y, k]).filter(([y]) => !y.archivado && !y.comprada).map(([, k]) => k);
  const pos = act.indexOf(i);
  if (pos > 0) { const j = act.at(pos - 1); [arr[i], arr[j]] = [arr[j], arr[i]]; commit('prioridad_meta', { id: b.dataset.id }); }
});
actions['comprada-meta'] = async (b) => {
  const g = findMeta(b.dataset.id);
  if (!await ask(`¿Ya compraste "${g.nombre}"? Se mueve a Compradas. Después concilia tu saldo en Perfil para que tu plan parta del dinero que te quedó.`, { ok: 'Sí, ya lo compré' })) return;
  Object.assign(g, { comprada: true, compradaEn: state.hoy, actualizado: nowISO() });
  commit('meta_comprada', { id: g.id });
};

/* ------------------------------ Misiones ------------------------------ */

function missionCard(m) {
  const avance = E.missionProgress(m, state.data.transacciones);
  const pct = m.objetivo > 0 ? Math.min(100, Math.round((avance / m.objetivo) * 100)) : 0;
  const vencida = m.fechaLimite < state.hoy;
  const pf = state.proj?.primerFaltante;
  const tx_ = state.data.transacciones.filter((t) => t.misionId === m.id);
  return `<article class="card mission">
    <p class="eyebrow">Reto para juntar dinero · ${pill(vencida ? 'fecha vencida' : m.estado.replace('_', ' '), vencida ? 'alerta' : 'neutro')}</p>
    <h3>${tx(m.titulo)}</h3>
    <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Avance de la misión"><span style="width:${pct}%"></span></div>
    <p class="row-between small"><span>${money(avance)} de ${money(m.objetivo)}</span><span>${pct}% · límite ${fdate(m.fechaLimite)}</span></p>
    <p class="tiny">${pf ? `Según tu plan, te faltan ${money(pf.montoEpisodio)} para el ${fdate(pf.fecha)}.` : 'Tu plan ya no muestra meses en que te falte dinero.'}</p>
    <div class="actions">
      <button class="btn primary sm" data-act="avance" data-id="${esc(m.id)}">Registrar avance real</button>
      <button class="btn sm" data-act="reprogramar" data-id="${esc(m.id)}">Reprogramar</button>
      <button class="btn sm" data-act="completar" data-id="${esc(m.id)}">Completar</button>
      <button class="btn sm ghost" data-act="cancelar-mision" data-id="${esc(m.id)}">Cancelar</button></div>
    ${tx_.length ? `<ul class="pay-list">${tx_.map((t) => `<li><div><strong>${fdate(t.fecha)}</strong><small>${esc(E.TIPOS_TRANSACCION[t.tipo]?.etiqueta || t.tipo)}${t.nota ? ' — ' + esc(t.nota) : ''}</small></div><span class="amount pos">${money(t.monto)}</span><button class="link danger-t" data-act="borrar-tx" data-id="${esc(t.id)}">Corregir</button></li>`).join('')}</ul>` : ''}
  </article>`;
}

views.misiones = () => {
  const d = state.data, p = state.proj;
  const activas = d.misiones.filter((m) => ['aceptada', 'en_progreso', 'reprogramada'].includes(m.estado));
  const cerradas = d.misiones.filter((m) => ['completada', 'cancelada'].includes(m.estado));
  const pr = p && p.ok ? E.proposePreventionMission(planData(), p) : null;
  const logros = E.reconocimientos(d, state.hoy);
  const ganados = logros.filter((x) => x.ganado), pendientes = logros.filter((x) => !x.ganado);
  return `
    ${pageHead({ crumb: 'Mis planes', title: 'Logros y retos', sub: 'Tus reconocimientos por pagar a tiempo y llevar tu control. Si un mes te va a faltar dinero, aquí te proponemos un reto para juntarlo.' })}
    ${tabsDe('misiones')}
    ${activas.map(missionCard).join('')}
    ${pr && !activas.some((m) => m.tipo === 'prevencion') ? `<article class="card mission proposal">
      <p class="eyebrow">Reto sugerido para que no te falte dinero</p><h3>${tx(pr.titulo)}</h3><p>${tx(pr.proposito)}</p>
      <div class="stats">${stat('Fecha límite', fdate(pr.fechaLimite, true))}${stat('Ritmo', `${money(pr.porSemana)}/sem`, `${pr.semanas} semanas`)}${stat('Objetivo', money(pr.objetivo))}</div>
      <p class="small">${tx(pr.impacto)}</p>
      <p class="eyebrow">Alternativas (elige las que te sirvan)</p><ol class="steps">${pr.acciones.map((a) => `<li>${tx(a.texto)}</li>`).join('')}</ol>
      <p class="tiny">${esc(pr.nota)}</p><button class="btn primary" data-act="aceptar-mision">Acepto el reto</button></article>` : ''}
    ${!pr && !activas.length ? `<div class="card ok-card"><p class="eyebrow">No te falta dinero en ningún mes</p><p>Por ahora no necesitas un reto. Sigue pagando en tus fechas: abajo van tus reconocimientos.</p></div>` : ''}
    <section class="card logros"><div class="card-h"><h2>Tus reconocimientos</h2><span class="muted small">${ganados.length} de ${logros.length}</span></div>
      <p class="small"><a class="link" href="#cierre">Ver el cierre de mes →</a></p>
      ${ganados.length ? `<ul class="plain logros-lista">${ganados.map(logro).join('')}</ul>` : '<p class="small muted">Aún no tienes reconocimientos. El primero llega cuando marques un pago como pagado.</p>'}
      ${pendientes.length ? `<p class="eyebrow logros-sig">Por ganar</p><ul class="plain logros-lista">${pendientes.map(logro).join('')}</ul>` : ''}
    </section>
    ${cerradas.length ? `<details class="card"><summary>Historial (${cerradas.length})</summary><ul class="plain">${cerradas.map((m) => `<li class="row-between small"><span>${tx(m.titulo)}</span>${pill(m.estado, m.estado === 'completada' ? 'ok' : 'neutro')}</li>`).join('')}</ul></details>` : ''}`;
};

function logro(x) {
  const pct = x.siguiente ? Math.min(100, Math.round((x.valor / x.siguiente) * 100)) : 100;
  return `<li class="logro ${x.ganado ? 'ganado' : 'pendiente'} ${x.especial ? 'especial' : ''}">
    <span class="logro-ic" aria-hidden="true">${x.icono}</span>
    <div><strong>${esc(x.titulo)}${x.nivel ? ` <small class="pill ok">${x.nivel}</small>` : ''}</strong><small>${esc(x.detalle)}</small>
      ${x.ganado && x.falta ? `<small class="muted">Siguiente: ${esc(x.falta)}</small>` : ''}
      ${x.siguiente && (x.valor > 0 || x.ganado) ? `<span class="logro-barra"><span style="width:${pct}%"></span></span>` : ''}</div>
  </li>`;
}

const findMis = (id) => state.data.misiones.find((x) => x.id === id);
actions['aceptar-mision'] = () => {
  const pr = E.proposePreventionMission(planData(), state.proj);
  if (!pr) return;
  state.data.misiones.push({ id: S.uid('mis'), ...pr, escenario: state.data.perfil.escenario, estado: 'aceptada', creado: nowISO(), version: 1 });
  commit('aceptar_mision');
};
actions.avance = (b) => {
  const m = findMis(b.dataset.id);
  const gastos = state.data.gastos.filter((g) => !g.archivado);
  const nivel = state.data.perfil.nivelPresupuesto;
  openDialog('Registrar avance real', `
    <p class="small">Registra solo dinero que ya existe. Marcar una casilla no prueba que el dinero está ahí.</p>
    ${field({ name: 'monto', label: 'Monto', type: 'money', value: null, required: true })}
    ${field({ name: 'tipo', label: 'Origen', type: 'select', options: { utilidad_extra: 'Utilidad adicional (neta)', venta_articulo: 'Venta de artículo prescindible', gasto_evitado: 'Gasto evitado' }, value: 'utilidad_extra' })}
    <div class="g-evit" hidden>${field({ name: 'gastoId', label: '¿Qué gasto evitaste?', type: 'select', options: Object.fromEntries(gastos.map((g) => [g.id, `${g.nombre} (${money(E.budgetAmount(g, nivel))})`])), value: gastos[0]?.id || '' })}
      <small class="help">Cuenta hasta el monto de una vez de ese gasto. Si además bajas el presupuesto, no lo registres aquí: sería doble conteo.</small></div>
    ${field({ name: 'fecha', label: 'Fecha', type: 'date', value: state.hoy, required: true })}
    ${field({ name: 'nota', label: 'Nota', type: 'text', value: '' })}
  `, (fd, errs) => {
    const monto = rMoney(fd, 'monto', errs, { required: true });
    if (monto === 0) errs.monto = 'Debe ser mayor a 0.';
    const tipo = fd.get('tipo');
    let gastoId = null;
    if (tipo === 'gasto_evitado') {
      gastoId = fd.get('gastoId');
      const g = gastos.find((x) => x.id === gastoId);
      if (!g) errs.gastoId = 'Elige el gasto que evitaste.';
      else if (monto && monto > E.budgetAmount(g, nivel)) errs.monto = `No puede ser mayor a lo que tenías previsto para "${g.nombre}" (${money(E.budgetAmount(g, nivel))}).`;
    }
    const fecha = rDate(fd, 'fecha', errs, true);
    if (fecha && fecha < state.data.perfil.fechaInicial) errs.fecha = 'Es anterior a tu última conciliación: ya está incluido en tu saldo.';
    if (fecha && fecha > state.hoy) errs.fecha = 'Solo se registran hechos ya ocurridos.';
    if (Object.keys(errs).length) return false;
    state.data.transacciones.push({ id: S.uid('mov'), misionId: m.id, tipo, gastoId, monto, fecha, nota: rText(fd, 'nota', errs), creado: nowISO(), version: 1 });
    if (m.estado === 'aceptada') m.estado = 'en_progreso';
    commit('avance_mision', { id: m.id, monto });
  }, { onReady: (form) => { const t = form.querySelector('[name=tipo]'); const sync = () => { form.querySelector('.g-evit').hidden = t.value !== 'gasto_evitado'; }; t.addEventListener('change', sync); sync(); } });
};
actions.reprogramar = (b) => {
  const m = findMis(b.dataset.id);
  openDialog('Cambiar fecha del reto', `
    ${field({ name: 'fechaLimite', label: 'Nueva fecha límite', type: 'date', value: m.fechaLimite, required: true })}
    ${field({ name: 'objetivo', label: 'Objetivo', type: 'money', value: m.objetivo, required: true })}
    <p class="tiny">Sin castigos: ajustar es parte del plan. Tu plan sigue mostrando lo que realmente te falta.</p>
  `, (fd, errs) => {
    const f = rDate(fd, 'fechaLimite', errs, true);
    const o = rMoney(fd, 'objetivo', errs, { required: true });
    if (Object.keys(errs).length) return false;
    Object.assign(m, { fechaLimite: f, objetivo: o, estado: 'reprogramada', actualizado: nowISO() });
    commit('reprogramar_mision', { id: m.id });
  });
};
actions.completar = async (b) => {
  const m = findMis(b.dataset.id);
  const av = E.missionProgress(m, state.data.transacciones);
  if (av < m.objetivo) { await notify(`Llevas ${money(av)} de ${money(m.objetivo)}. Registra el avance real primero: completar no crea dinero.`); return; }
  m.estado = 'completada'; m.actualizado = nowISO(); commit('completar_mision', { id: m.id });
};
actions['cancelar-mision'] = async (b) => {
  if (!await ask('¿Cancelar este reto? Lo que ya juntaste se queda en tu saldo.', { ok: 'Cancelar reto', cancel: 'Volver' })) return;
  findMis(b.dataset.id).estado = 'cancelada'; commit('cancelar_mision', { id: b.dataset.id });
};
actions['borrar-tx'] = async (b) => {
  if (!await ask('¿Eliminar este movimiento? (corrección)', { ok: 'Eliminar', peligro: true })) return;
  state.data.transacciones = state.data.transacciones.filter((t) => t.id !== b.dataset.id);
  commit('corregir_movimiento', { id: b.dataset.id });
};
