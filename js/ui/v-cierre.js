/**
 * CERO · Cierre de mes: un resumen positivo de lo que lograste y lo que viene.
 * Lo que pagaste a tiempo, tus reconocimientos, tus gastos y el siguiente mes. Tú decides si ajustas algo.
 */
import { E, state, views, actions, ui, esc, money, signed, pageHead, keepScroll, commit } from './core.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = (ym) => MESES[Number(ym.slice(5, 7)) - 1];
const mesMas = (ym, n) => E.addMonthsClamped(ym + '-01', n, 1).slice(0, 7);
const mesPasado = () => mesMas(state.hoy.slice(0, 7), -1);

/** ¿Mostrar en Inicio la tarjeta del cierre? Del 1 al 10 del mes, si usaste CERO el mes pasado y no lo has visto. */
export function cierrePendiente() {
  const d = state.data;
  if (!d?.perfil?.fechaInicial) return null;
  const mes = mesPasado();
  if (Number(state.hoy.slice(8)) > 10) return null;
  if (d.perfil.fechaInicial.slice(0, 7) > mes) return null;
  if (d.perfil.cierreVisto === mes) return null;
  return mes;
}

export function tarjetaCierre() {
  const mes = cierrePendiente();
  if (!mes) return '';
  return `<section class="card cierre-aviso"><div><p class="eyebrow">Tu cierre de ${nombreMes(mes)} está listo 🎉</p>
    <p class="small">Mira lo que lograste el mes pasado y lo que viene este mes.</p></div>
    <div class="row-wrap"><a class="btn primary" href="#cierre">Ver mi cierre</a><button class="btn ghost" data-act="cierre-visto" data-v="${mes}">Ahora no</button></div></section>`;
}

actions['cierre-visto'] = (b) => {
  state.data.perfil.cierreVisto = b.dataset.v;
  commit('cierre_visto', {});
};
actions['cierre-mes'] = (b) => keepScroll(() => { state.cierreMes = mesMas(state.cierreMes || mesPasado(), Number(b.dataset.v)); ui.render(); });

views.cierre = () => {
  const d = state.data;
  const head = pageHead({ crumb: 'Inicio', title: 'Cierre del mes', sub: 'Lo que lograste y lo que viene. Tú decides si ajustas algo.' });
  if (!d?.perfil?.fechaInicial) return `${head}<div class="card"><p>Cuando captures tus datos, aquí verás el cierre de cada mes.</p></div>`;
  const ultimoCerrado = mesPasado();
  const mes = state.cierreMes && state.cierreMes <= ultimoCerrado ? state.cierreMes : ultimoCerrado;
  const primerMes = d.perfil.fechaInicial.slice(0, 7);
  const sig = mesMas(mes, 1);
  const nav = `<div class="mes-nav card">
      <button class="btn ghost sm" data-act="cierre-mes" data-v="-1" ${mes <= primerMes ? 'disabled' : ''} aria-label="Mes anterior">‹</button>
      <div><p class="eyebrow">Cierre de</p><h2 class="mes-t">${nombreMes(mes)[0].toUpperCase() + nombreMes(mes).slice(1)} ${mes.slice(0, 4)}</h2></div>
      <button class="btn ghost sm" data-act="cierre-mes" data-v="1" ${mes >= ultimoCerrado ? 'disabled' : ''} aria-label="Mes siguiente">›</button></div>`;
  if (mes < primerMes) {
    return `${head}${nav}<div class="card"><p>Empezaste a usar CERO en ${nombreMes(primerMes)}. Tu primer cierre estará listo el 1 de ${nombreMes(mesMas(primerMes, 1))}.</p></div>`;
  }
  const deu = E.estadoMesDeudas(d, state.hoy, mes);
  const pagadas = deu ? deu.cuotas.filter((c) => c.estado === 'pagado') : [];
  const aTiempo = pagadas.filter((c) => (c.pagadoEl || c.fecha) <= c.fecha);
  const sinConfirmar = deu ? deu.cuotas.filter((c) => c.estado === 'vencido') : [];
  const gas = E.estadoMesGastos(d, state.hoy, mes);
  const desde = mes + '-01', hasta = E.addDays(E.addMonthsClamped(desde, 1), -1);
  const delDia = (d.transacciones || []).filter((t) => t.tipo === 'gasto_dia' && t.fecha >= desde && t.fecha <= hasta);
  const diasDia = new Set(delDia.map((t) => t.fecha)).size;
  const logros = E.reconocimientos(d, state.hoy).filter((x) => x.ganado);
  const prox = E.estadoMesDeudas(d, state.hoy, sig);
  const corte = state.proj?.ok ? E.monthlyCuts(state.proj).find((m) => m.mes === sig) : null;
  const terminadas = deu?.terminan || [];

  const frase = !deu?.cuotas.length ? `En ${nombreMes(mes)} no tuviste pagos de deudas.`
    : !sinConfirmar.length && aTiempo.length === pagadas.length ? `Pagaste <strong>todo a tiempo</strong>: ${aTiempo.length} de ${deu.cuotas.length} pagos. ¡Así se construye tu libertad!`
    : `Confirmaste ${pagadas.length} de ${deu.cuotas.length} pagos${aTiempo.length < pagadas.length ? `, ${aTiempo.length} a tiempo` : ''}.`;

  return `
    ${head}
    ${nav}
    <section class="card cierre-hero">
      <p class="eyebrow">Lo que lograste</p>
      <p class="cierre-frase">${frase}</p>
      ${terminadas.length ? `<p class="mes-ajuste ok">🎉 Terminaste de pagar: <strong>${terminadas.map(esc).join(', ')}</strong>.</p>` : ''}
      <div class="mes-cifras">
        ${deu?.cuotas.length ? `<div class="mc mc-ok"><span>Pagaste en deudas</span><strong>${money(deu.pagado)}</strong><small>${pagadas.length} ${pagadas.length === 1 ? 'pago' : 'pagos'}</small></div>` : ''}
        ${gas.planeado || gas.confirmado ? `<div class="mc mc-plan"><span>Gastos para vivir</span><strong>${money(gas.confirmado)}</strong><small>plan ${money(gas.planeado)}</small></div>` : ''}
        ${delDia.length ? `<div class="mc mc-pend"><span>Gastos del día</span><strong>${money(delDia.reduce((a, t) => a + t.monto, 0))}</strong><small>${diasDia} ${diasDia === 1 ? 'día registrado' : 'días registrados'}</small></div>` : ''}
      </div>
      ${sinConfirmar.length ? `<p class="small muted">Te quedaron ${sinConfirmar.length} ${sinConfirmar.length === 1 ? 'pago' : 'pagos'} sin confirmar. Si ya los hiciste, márcalos en <a href="#pagosmes">Pagos mes a mes</a>.</p>` : ''}
    </section>

    ${logros.length ? `<section class="card"><div class="card-h"><h2>Tus reconocimientos</h2><a class="link small" href="#misiones">Ver todos</a></div>
      <div class="cierre-logros">${logros.map((x) => `<span class="cierre-logro"><span aria-hidden="true">${x.icono}</span> ${esc(x.titulo)}${x.nivel ? ` · ${x.nivel}` : ''}</span>`).join('')}</div></section>` : ''}

    <section class="card">
      <div class="card-h"><h2>Lo que viene en ${nombreMes(sig)}</h2></div>
      <div class="cuadre">
        <div><span>Pagos de deudas</span><span class="num">${prox?.cuotas.length || 0} · ${money(prox?.programado || 0)}</span></div>
        ${corte ? `<div class="cuadre-t"><span>Saldo a favor al cerrar ${nombreMes(sig)}</span><span class="num">${signed(corte.cierre)}</span></div>` : ''}
      </div>
      ${corte && corte.faltanteMax > 0 ? `<p class="mes-ajuste warn">En ${nombreMes(sig)} te llegaría a faltar ${money(corte.faltanteMax)}. Te avisaremos con tiempo.</p>` : ''}
    </section>

    <section class="card cierre-ajuste">
      <p><strong>¿Quieres ajustar algo?</strong></p>
      <p class="small muted">Si algo cambió este mes, actualízalo para que tu fecha siga siendo real.</p>
      <div class="row-wrap">
        <a class="btn" href="#vida">Revisar mis gastos</a>
        <a class="btn" href="#pagosmes">Ver pagos del mes</a>
        <a class="btn" href="#simular">¿Y si gano más?</a>
      </div>
      ${d.perfil.cierreVisto !== ultimoCerrado ? `<button class="btn primary block" data-act="cierre-visto" data-v="${ultimoCerrado}">Listo, todo en orden</button>` : '<p class="small ok-t">✓ Ya revisaste tu cierre.</p>'}
    </section>`;
};
