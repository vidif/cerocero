/**
 * CERO · Pagos mes a mes: navega entre meses y ve cada cuota de tus deudas,
 * qué ya pagaste, qué falta, cuánto te queda por deuda y lo pagado acumulado.
 */
import { E, state, views, actions, ui, esc, money, pageHead, tabsDe, keepScroll, info, empty } from './core.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const nombreMes = (ym) => `${MESES[Number(ym.slice(5, 7)) - 1]}${ym.slice(0, 4) !== state.hoy.slice(0, 4) ? ' ' + ym.slice(0, 4) : ''}`;
const mesMas = (ym, n) => E.addMonthsClamped(ym + '-01', n, 1).slice(0, 7);
const diaMes = (iso) => `${Number(iso.slice(8))} ${MESES[Number(iso.slice(5, 7)) - 1].slice(0, 3)}`;
const diaSem = (iso) => DIAS[new Date(iso + 'T12:00:00Z').getUTCDay()];
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const sum = (xs, k = 'monto') => xs.reduce((a, x) => a + (x[k] || 0), 0);

actions['mes-pagos'] = (b) => keepScroll(() => {
  const v = b.dataset.v;
  state.mesPagos = v === 'hoy' ? null : /^\d{4}-\d{2}$/.test(v) ? v : mesMas(state.mesPagos || state.hoy.slice(0, 7), Number(v));
  ui.render();
});

function filaCuota(c) {
  const est = {
    pagado: `<span class="pm-est est-ok">✓ Pagado${c.pagadoEl && c.pagadoEl !== c.fecha ? ` el ${diaMes(c.pagadoEl)}` : ''}</span>`,
    antes: '<span class="pm-est est-omit">Antes de empezar en CERO</span>',
    vencido: '<span class="pm-est est-conf">Vencido · sin confirmar</span>',
    falta: `<span class="pm-est est-pend">${c.fecha === state.hoy ? 'Hoy' : 'Falta'}</span>`,
  }[c.estado] + (c.parcial ? `<span class="pm-est est-ok">Abonaste ${money(c.pagadoCon)} · falta ${money(c.resta)}</span>` : '');
  const btn = c.estado === 'vencido' || c.estado === 'falta'
    ? `<button class="btn xs ${c.estado === 'vencido' ? 'primary' : ''}" data-act="pagar" data-id="${esc(c.debtId)}" data-fecha="${c.fecha}" data-monto="${c.resta || c.monto}">${c.parcial ? 'Pagar resto' : 'Pagado'}</button>`
    : c.txId && c.abonos <= 1 ? `<button class="btn xs ghost" data-act="deshacer-pago" data-id="${esc(c.txId)}">Deshacer</button>` : '';
  const monto = c.estado === 'pagado' && c.pagadoCon !== c.monto ? `${money(c.pagadoCon)}<small>programado ${money(c.monto)}</small>` : c.parcial ? `${money(c.monto)}<small>falta ${money(c.resta)}</small>` : money(c.monto);
  return `<li class="pm-i pm-${c.estado}">
    <div class="pm-d"><b>${Number(c.fecha.slice(8))}</b><small>${diaSem(c.fecha)}</small></div>
    <div class="pm-t"><strong>${esc(c.alias)}</strong>${est}</div>
    <div class="pm-r"><span class="num">${monto}</span>${btn}</div>
  </li>`;
}

views.pagosmes = () => {
  const m = E.estadoMesDeudas(state.data, state.hoy, state.mesPagos);
  const head = pageHead({ crumb: 'Pagos', title: 'Pagos mes a mes', sub: 'Cada pago de tus deudas por mes: lo que ya pagaste, lo que falta y cuánto te va quedando.' });
  if (!m || !(state.data.deudas || []).some((d) => !d.archivado && !d.simulado)) {
    return `${head}${tabsDe('pagosmes')}<div class="card">${empty('Aún no tienes deudas registradas.', 'Cuando las agregues, aquí verás sus pagos mes por mes.', '<a class="btn primary sm" href="#deudas">Agregar deuda</a>')}</div>`;
  }
  const esHoy = m.mes === state.hoy.slice(0, 7);
  const mes = nombreMes(m.mes);
  const pagadas = m.cuotas.filter((c) => c.estado === 'pagado' || c.estado === 'antes');
  const difPagos = m.cuotas.filter((c) => c.estado === 'pagado').reduce((a, c) => a + c.pagadoCon - c.monto, 0);
  const base = Math.max(1, m.programado + Math.max(0, difPagos));
  const pc = (v) => Math.round((v / base) * 100);
  const porSemana = new Map();
  for (const c of m.cuotas) {
    const sem = Math.ceil(Number(c.fecha.slice(8)) / 7);
    if (!porSemana.has(sem)) porSemana.set(sem, []);
    porSemana.get(sem).push(c);
  }
  const chips = Array.from({ length: 7 }, (_, i) => mesMas(state.hoy.slice(0, 7), i - 1));
  return `
    ${head}
    ${tabsDe('pagosmes')}
    <div class="pm-chips" role="tablist" aria-label="Elegir mes">${chips.map((ym) => `<button class="chip ${ym === m.mes ? 'on' : ''}" data-act="mes-pagos" data-v="${ym}" aria-pressed="${ym === m.mes}">${cap(MESES[Number(ym.slice(5, 7)) - 1].slice(0, 3))}${ym.slice(0, 4) !== state.hoy.slice(0, 4) ? ` ${ym.slice(2, 4)}` : ''}</button>`).join('')}</div>
    <section class="card mes-gastos" aria-label="Pagos de ${mes}">
      <div class="mes-nav">
        <button class="btn ghost sm" data-act="mes-pagos" data-v="-1" aria-label="Mes anterior">‹</button>
        <div><p class="eyebrow">Pagos de deudas</p><h2 class="mes-t">${cap(mes)}</h2></div>
        <button class="btn ghost sm" data-act="mes-pagos" data-v="1" aria-label="Mes siguiente">›</button>
      </div>
      ${esHoy ? '' : '<p class="center"><button class="btn sm" data-act="mes-pagos" data-v="hoy">Volver a este mes</button></p>'}
      <div class="mes-cifras">
        <div class="mc mc-plan"><span>Pagos del mes</span><strong>${money(m.programado)}</strong><small>${m.cuotas.length} ${m.cuotas.length === 1 ? 'pago' : 'pagos'}</small></div>
        <div class="mc mc-ok"><span>Ya pagado</span><strong>${money(m.pagado)}</strong><small>${pagadas.length} ${pagadas.length === 1 ? 'pago' : 'pagos'}</small></div>
        <div class="mc mc-pend"><span>Falta pagar</span><strong>${money(m.pendiente)}</strong><small>${m.cuotas.filter((c) => c.estado === 'falta').length} pagos</small></div>
        ${m.vencido ? `<div class="mc mc-conf"><span>Vencido</span><strong>${money(m.vencido)}</strong><small>sin confirmar</small></div>` : ''}
      </div>
      <div class="mes-barra" aria-hidden="true"><span class="mb-ok" style="width:${pc(m.pagado)}%"></span><span class="mb-conf" style="width:${pc(m.vencido)}%"></span><span class="mb-pend" style="width:${pc(m.pendiente)}%"></span></div>
      <div class="cuadre">
        <div><span>Ya pagado</span><span class="num">${money(m.pagado)}</span></div>
        ${m.vencido ? `<div><span>+ Vencido sin confirmar</span><span class="num">${money(m.vencido)}</span></div>` : ''}
        <div><span>+ Falta pagar</span><span class="num">${money(m.pendiente)}</span></div>
        <div class="cuadre-t"><span>= Total de ${mes}</span><span class="num">${money(m.pagado + m.vencido + m.pendiente)}</span></div>
        ${difPagos ? `<div class="small muted"><span>Lo programado era ${money(m.programado)}; ${difPagos > 0 ? `pagaste ${money(difPagos)} más (recargos o ajustes)` : `pagaste ${money(-difPagos)} menos`}.</span></div>` : ''}
      </div>
      ${m.extras.length ? `<p class="small">Además abonaste <strong>${money(m.extra)}</strong> extra este mes.</p>` : ''}
      ${m.terminan.length ? `<p class="mes-ajuste ok">🎉 Este mes terminas de pagar: <strong>${m.terminan.map(esc).join(', ')}</strong>.</p>` : ''}
    </section>

    <section class="card">
      <div class="card-h"><h2>Pago por pago</h2><span class="muted small">${m.cuotas.length} · ${money(m.programado)}</span></div>
      ${m.cuotas.length ? [...porSemana.entries()].map(([sem, xs]) => `
        <p class="eyebrow pm-sem">Semana ${sem} · ${xs[0].fecha === xs.at(-1).fecha ? diaMes(xs[0].fecha) : `del ${diaMes(xs[0].fecha)} al ${diaMes(xs.at(-1).fecha)}`}<span>${money(sum(xs))}</span></p>
        <ul class="plain pm-lista">${xs.map(filaCuota).join('')}</ul>`).join('')
        : `<p class="small muted">No tienes pagos programados en ${mes}.</p>`}
      ${m.cuotas.length ? `<div class="cm-tot"><span>Total del mes</span><span class="num">${money(m.programado)}</span></div>` : ''}
      ${m.extras.length ? `<p class="eyebrow">Abonos extra</p><ul class="plain cm-lista">${m.extras.map((x) => `<li><span class="cm-f">${diaMes(x.fecha)}</span><span class="cm-n">${esc(x.alias)}${x.nota ? `<small>${esc(x.nota)}</small>` : ''}</span><span class="num">${money(x.monto)}</span></li>`).join('')}</ul>` : ''}
    </section>

    <section class="card">
      <div class="card-h"><h2>Por deuda</h2>${info('«Te queda» es lo que te faltará pagar de esa deuda al terminar el mes, si haces los pagos que faltan del mes. Si tienes pagos vencidos sin confirmar, también se suman.', 'Por deuda')}</div>
      <div class="pm-tabla">
        <div class="pm-th"><span>Deuda</span><span>En ${MESES[Number(m.mes.slice(5, 7)) - 1].slice(0, 3)}</span><span>Pagado</span><span>Te queda</span></div>
        ${m.deudas.map((d) => `<div class="pm-tr ${d.termina ? 'pm-fin' : ''}"><span><strong>${esc(d.alias)}</strong><small>${d.cuotas ? `${d.cuotas} ${d.cuotas === 1 ? 'pago' : 'pagos'}` : 'sin pagos este mes'}${d.termina ? ' · ¡termina! 🎉' : ''}</small></span><span class="num">${money(d.programado)}</span><span class="num ok-t">${money(d.pagado)}</span><span class="num">${money(d.quedaFinal)}</span></div>`).join('')}
        <div class="pm-tr pm-total"><span><strong>Total</strong></span><span class="num">${money(m.programado)}</span><span class="num">${money(m.pagado)}</span><span class="num">${money(m.quedaFinal)}</span></div>
      </div>
    </section>

    <section class="card">
      <div class="card-h"><h2>Cómo va tu deuda</h2></div>
      <div class="cuadre">
        <div><span>Debías al empezar ${mes}</span><span class="num">${money(m.quedaInicio)}</span></div>
        <div><span>− Ya pagado en ${mes}</span><span class="num ok-t">${money(m.pagado)}</span></div>
        ${m.pendiente ? `<div><span>− Lo que falta pagar en ${mes}</span><span class="num">${money(m.pendiente)}</span></div>` : ''}
        <div class="cuadre-t"><span>= Te quedará al cerrar ${mes}</span><span class="num">${money(m.quedaFinal)}</span></div>
      </div>
      <p class="small muted">Pagado en total desde que empezaste en CERO hasta ${mes}: <strong>${money(m.acumulado)}</strong>.</p>
      <p class="tiny">Se cuentan los pagos programados de tus deudas (no incluye préstamos que solo estás simulando).</p>
    </section>`;
};
