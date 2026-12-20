/**
 * CERO · Historial de gastos: todo lo que gastaste en un mes, día por día, con montos y totales.
 * Junta los gastos fijos que confirmaste y los gastos del día; opcionalmente los pagos de deudas.
 */
import { E, state, views, actions, ui, esc, money, fdate, pageHead, tabsDe, keepScroll, catIcon } from './core.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const mesMas = (ym, n) => E.addMonthsClamped(ym + '-01', n, 1).slice(0, 7);
const nombreMes = (ym) => `${MESES[Number(ym.slice(5, 7)) - 1]}${ym.slice(0, 4) !== state.hoy.slice(0, 4) ? ' ' + ym.slice(0, 4) : ''}`;
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const FILTROS = [['todo', 'Todo'], ['fijo', 'Gastos fijos'], ['dia', 'Del día']];

actions['hist-mes'] = (b) => keepScroll(() => {
  const v = b.dataset.v;
  state.histMes = v === 'hoy' ? null : /^\d{4}-\d{2}$/.test(v) ? v : mesMas(state.histMes || state.hoy.slice(0, 7), Number(v));
  ui.render();
});
actions['hist-filtro'] = (b) => keepScroll(() => { state.histFiltro = b.dataset.v; ui.render(); });
actions['hist-deudas'] = () => keepScroll(() => { state.histDeudas = !state.histDeudas; ui.render(); });

function fila(x) {
  const editar = x.tipo === 'dia' ? `data-act="editar-gasto-dia" data-id="${esc(x.id)}"` : x.tipo === 'fijo' ? `data-act="gasto-deshacer" data-id="${esc(x.id)}"` : '';
  const etiqueta = { dia: 'Del día', fijo: 'Gasto fijo', deuda: 'Pago de deuda' }[x.tipo];
  return `<li class="hi-i hi-${x.tipo}">
    <span class="hi-ic" aria-hidden="true">${catIcon(x.catKey)}</span>
    <div class="hi-t"><strong>${esc(x.nombre)}</strong><small>${etiqueta} · ${esc(x.categoria)}${x.detalle ? ` · ${esc(x.detalle)}` : ''}${x.programado ? ` · programado para el ${fdate(x.programado)}` : ''}${x.recargo ? ` · incluye ${money(x.recargo)} de recargo` : ''}</small></div>
    <span class="hi-m num">${money(x.monto)}</span>
    ${x.tipo === 'dia' ? `<button class="btn xs ghost" ${editar} aria-label="Editar">Editar</button>` : ''}
    ${x.duplicado ? `<div class="hi-dup">⚠️ Parece repetido: ya confirmaste <strong>${esc(x.duplicado.nombre)}</strong> por ${money(x.monto)} el ${fdate(x.duplicado.fecha)}, así que se está contando dos veces. <button class="btn xs" data-act="borrar-gasto-dia" data-id="${esc(x.id)}">Borrar este gasto del día</button></div>` : ''}
  </li>`;
}

views.historial = () => {
  const mes = state.histMes || state.hoy.slice(0, 7);
  const filtro = state.histFiltro || 'todo';
  const h = E.historialGastos(state.data, mes, { deudas: !!state.histDeudas });
  const items = h.items.filter((x) => filtro === 'todo' || x.tipo === filtro || (x.tipo === 'deuda' && filtro === 'todo'));
  const dias = h.dias.map((d) => ({ ...d, items: d.items.filter((x) => items.includes(x)) })).map((d) => ({ ...d, total: d.items.reduce((a, x) => a + x.monto, 0) })).filter((d) => d.items.length);
  const total = items.filter((x) => !(state.histDeudas && x.credito)).reduce((a, x) => a + x.monto, 0);
  const cats = h.categorias.map((c) => ({ ...c, total: items.filter((x) => x.categoria === c.categoria).reduce((a, x) => a + x.monto, 0) })).filter((c) => c.total > 0);
  const maxCat = Math.max(1, ...cats.map((c) => c.total));
  const chips = Array.from({ length: 7 }, (_, i) => mesMas(state.hoy.slice(0, 7), i - 5));
  const esHoy = mes === state.hoy.slice(0, 7);
  const dups = h.items.filter((x) => x.duplicado);
  return `
    ${pageHead({ crumb: 'Mi dinero', title: 'Historial de gastos', sub: 'Todo lo que gastaste cada mes, día por día: tus gastos fijos confirmados y tus gastos del día.' })}
    ${tabsDe('historial')}
    <div class="pm-chips" role="tablist" aria-label="Elegir mes">${chips.map((ym) => `<button class="chip ${ym === mes ? 'on' : ''}" data-act="hist-mes" data-v="${ym}" aria-pressed="${ym === mes}">${cap(MESES[Number(ym.slice(5, 7)) - 1].slice(0, 3))}${ym.slice(0, 4) !== state.hoy.slice(0, 4) ? ` ${ym.slice(2, 4)}` : ''}</button>`).join('')}</div>
    <section class="card mes-gastos">
      <div class="mes-nav">
        <button class="btn ghost sm" data-act="hist-mes" data-v="-1" aria-label="Mes anterior">‹</button>
        <div><p class="eyebrow">Gastado en</p><h2 class="mes-t">${cap(nombreMes(mes))}</h2></div>
        <button class="btn ghost sm" data-act="hist-mes" data-v="1" aria-label="Mes siguiente" ${esHoy ? 'disabled' : ''}>›</button>
      </div>
      ${esHoy ? '' : '<p class="center"><button class="btn sm" data-act="hist-mes" data-v="hoy">Volver a este mes</button></p>'}
      <p class="hi-total num">${money(total)}</p>
      <p class="center small muted">${items.length} ${items.length === 1 ? 'gasto' : 'gastos'}${esHoy ? ' hasta hoy' : ''}</p>
      <div class="cuadre">
        <div><span>Gastos fijos confirmados</span><span class="num">${money(h.fijos)}</span></div>
        <div><span>+ Gastos del día</span><span class="num">${money(h.delDia)}</span></div>
        ${state.histDeudas ? `<div><span>+ Pagos de deudas</span><span class="num">${money(h.deudas)}</span></div>` : ''}
        <div class="cuadre-t"><span>= Total de ${nombreMes(mes)}</span><span class="num">${money(h.total)}</span></div>
      </div>
      ${dups.length ? `<p class="mes-ajuste warn">⚠️ ${dups.length === 1 ? 'Hay un gasto que parece repetido' : `Hay ${dups.length} gastos que parecen repetidos`} (${money(dups.reduce((a, x) => a + x.monto, 0))}). Revísalo abajo en Día por día.</p>` : ''}
      ${h.aCredito ? `<p class="small muted">Incluye ${money(h.aCredito)} que pagaste a crédito.${state.histDeudas ? ' Como estás sumando los pagos de deudas, no se cuentan dos veces.' : ''}</p>` : ''}
      <label class="check hi-deudas"><input type="checkbox" data-act="hist-deudas" ${state.histDeudas ? 'checked' : ''}> <span>Incluir pagos de deudas</span></label>
    </section>

    ${cats.length ? `<section class="card"><div class="card-h"><h2>En qué se fue</h2><span class="muted small">toca una para ver el detalle</span></div>
      <div class="hi-cats">${cats.map((c) => {
        const suyos = items.filter((x) => x.categoria === c.categoria);
        return `<details class="hi-cat">
          <summary><span class="hi-cn">${catIcon(c.catKey, 16)} ${esc(c.categoria)} <small class="muted">· ${suyos.length} ${suyos.length === 1 ? 'vez' : 'veces'}</small></span><span class="num">${money(c.total)}</span><span class="hi-barra" aria-hidden="true"><span style="width:${Math.round((c.total / maxCat) * 100)}%"></span></span></summary>
          <ul class="plain hi-cat-lista">${suyos.map((x) => `<li><span class="hi-cf">${Number(x.fecha.slice(8))} ${MESES[Number(x.fecha.slice(5, 7)) - 1].slice(0, 3)}</span><span class="hi-cd"><strong>${esc(x.nombre)}</strong>${x.detalle ? `<small>${esc(x.detalle)}</small>` : ''}</span><span class="num">${money(x.monto)}</span>${x.tipo === 'dia' ? `<button class="btn xs ghost" data-act="editar-gasto-dia" data-id="${esc(x.id)}">Editar</button>` : '<span></span>'}</li>`).join('')}
            <li class="hi-cat-tot"><span></span><span>Total de ${esc(c.categoria.toLowerCase())} en ${nombreMes(mes)}</span><span class="num">${money(c.total)}</span><span></span></li></ul>
        </details>`;
      }).join('')}</div></section>` : ''}

    <section class="card">
      <div class="card-h"><h2>Día por día</h2></div>
      <div class="seg-wrap">${FILTROS.map(([k, t]) => `<button class="chip ${filtro === k ? 'on' : ''}" data-act="hist-filtro" data-v="${k}">${t}</button>`).join('')}</div>
      ${dias.length ? dias.map((d) => `<div class="hi-dg">
        <p class="hi-dh"><span>${cap(DIAS[new Date(d.fecha + 'T12:00:00Z').getUTCDay()])} ${Number(d.fecha.slice(8))}${d.fecha === state.hoy ? ' · hoy' : ''}</span><span class="num">${money(d.total)}</span></p>
        <ul class="plain">${d.items.map(fila).join('')}</ul></div>`).join('')
        : `<p class="small muted">No hay gastos registrados en ${nombreMes(mes)}. Los gastos fijos aparecen aquí cuando los confirmas, y los del día cuando los registras con el botón +.</p>`}
    </section>`;
};
