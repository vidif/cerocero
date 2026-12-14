/**
 * CERO · Simulador «¿Y si gano más?»: compara tu plan con y sin un ingreso extra.
 * Solo simula: no cambia tus datos, no adelanta pagos ni dice qué deuda pagar.
 * Muestra si dejas de tener faltantes, cuánto te sobra mes a mes y si tus compras se adelantan.
 */
import { E, state, views, actions, ui, esc, money, signed, fdate, pageHead, tabsDe, planBase, keepScroll, info } from './core.js';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const mesCorto = (ym) => `${MESES[Number(ym.slice(5, 7)) - 1]}${ym.slice(0, 4) !== state.hoy.slice(0, 4) ? ' ' + ym.slice(2, 4) : ''}`;
const DURACION = [['0', 'Siempre'], ['3', '3 meses'], ['6', '6 meses'], ['12', '12 meses']];

function entrada() {
  return state.simExtra || { monto: '', freq: 'mensual', inicio: E.addDays(state.hoy, 1), duracion: '0' };
}

actions.simular = () => {
  const v = (id) => document.getElementById(id)?.value ?? '';
  state.simExtra = { monto: v('sx_monto'), freq: v('sx_freq'), inicio: v('sx_inicio'), duracion: v('sx_dur') };
  state.simResultado = calcular(state.simExtra);
  keepScroll(() => ui.render());
  setTimeout(() => document.getElementById('sim-res')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
};
actions['simular-limpiar'] = () => { state.simExtra = null; state.simResultado = null; keepScroll(() => ui.render()); };

function calcular(x) {
  const monto = E.toCents(x.monto);
  if (!Number.isInteger(monto) || monto <= 0) return { ok: false, error: 'Escribe cuánto dinero extra entraría.' };
  if (!E.isValidISO(x.inicio)) return { ok: false, error: 'Elige desde qué fecha.' };
  const extra = { monto, freq: x.freq, inicio: x.inicio < state.hoy ? state.hoy : x.inicio };
  const meses = Number(x.duracion) || 0;
  if (meses && x.freq !== 'unica') {
    const hasta = E.addDays(E.addMonthsClamped(extra.inicio, meses), -1);
    extra.veces = Math.max(1, E.expandRecurrence({ freq: x.freq, inicio: extra.inicio }, extra.inicio, hasta).length);
  }
  return E.simularIngresoExtra(planBase(), extra, { escenario: state.data.perfil.escenario, hoy: state.hoy, meses: 12 });
}

function veredicto(r) {
  const a = r.antes, d = r.despues;
  if (a.faltanteMaximo > 0 && d.faltanteMaximo === 0) return { luz: 'luz-verde', t: 'Con este extra ya no te falta dinero', f: `Cubres todos tus pagos a tiempo. Hoy te llegaría a faltar ${money(a.faltanteMaximo)}; con el extra, nada.` };
  if (d.faltanteMaximo > 0 && d.faltanteMaximo < a.faltanteMaximo) return { luz: 'luz-amarillo', t: 'Te ayuda, pero todavía te falta', f: `Lo más que te faltaría baja de ${money(a.faltanteMaximo)} a ${money(d.faltanteMaximo)}${d.primerFaltante ? `; el primer apuro sería el ${fdate(d.primerFaltante.fecha)}` : ''}. Necesitarías ${money(d.faltanteMaximo)} más para cubrirlo todo.` };
  if (d.faltanteMaximo > 0) return { luz: 'luz-rojo', t: 'Este extra llega tarde para tu faltante', f: `Tu primer faltante es el ${fdate(a.primerFaltante?.fecha)}, antes de que entre el extra. Prueba con una fecha más cercana o un monto mayor.` };
  return { luz: 'luz-verde', t: 'Ya cubres tus pagos; con el extra te sobra más', f: `En 12 meses te entrarían ${money(r.extraTotal)} más y cerrarías ${mesCorto(r.meses.at(-1)?.mes || state.hoy.slice(0, 7))} con ${signed(d.cierre)} en lugar de ${signed(a.cierre)}.` };
}

function fechaLibre(c) {
  if (!c) return '—';
  const f = c.fecha || c.fechaContractual;
  if (c.estado === 'viable') return `${fdate(f)} <small class="ok-t">asegurada</small>`;
  if (f) return `${fdate(f)} <small class="danger-t">en riesgo</small>`;
  return '<small class="muted">sin calcular</small>';
}

function resultado(r) {
  if (!r) return '';
  if (!r.ok) return `<section class="card" id="sim-res"><p class="error">${esc(r.error)}</p></section>`;
  const v = veredicto(r);
  const fila = (label, a, d, ayuda = '') => `<div class="sim-tr"><span>${label}${ayuda ? info(ayuda, label) : ''}</span><span class="num">${a}</span><span class="num">${d}</span></div>`;
  const dif = (x) => (x > 0 ? `<small class="ok-t">+${money(x)}</small>` : x < 0 ? `<small class="danger-t">−${money(-x)}</small>` : '');
  const ultimo = r.meses.at(-1)?.mes;
  return `
  <section class="card sim-veredicto ${v.luz}" id="sim-res">
    <p class="eyebrow">Resultado de la simulación</p>
    <h2>${v.t}</h2>
    <p>${v.f}</p>
  </section>

  <section class="card">
    <div class="card-h"><h2>Sin extra y con extra</h2></div>
    <div class="sim-tabla">
      <div class="sim-tr sim-th"><span></span><span>Sin extra</span><span>Con extra</span></div>
      ${fila('Lo más que te faltaría', a(r.antes.faltanteMaximo), a(r.despues.faltanteMaximo), 'El momento más apretado: cuánto dinero te faltaría para cubrir tus pagos a tiempo.')}
      ${fila('Días en números rojos', r.antes.diasRojos, r.despues.diasRojos, 'Días de los próximos 12 meses en que no te alcanzaría.')}
      ${ultimo ? fila(`Saldo a favor al cerrar ${mesCorto(ultimo)}`, signed(r.antes.cierre), signed(r.despues.cierre)) : ''}
      ${fila('Tu fecha de libertad', fechaLibre(r.antes.cero), fechaLibre(r.despues.cero), 'Es el día de tu último pago. Pagando en fecha no cambia; el extra la asegura cuando cubre tus faltantes.')}
    </div>
    <p class="tiny">En 12 meses el extra suma ${money(r.extraTotal)}.</p>
  </section>

  ${r.metas.length ? `<section class="card"><div class="card-h"><h2>Tus compras planeadas</h2></div>
    <ul class="plain cm-lista sim-metas">${r.metas.map((m) => {
      const antes = m.fechaAntes ? fdate(m.fechaAntes) : 'sin fecha';
      const desp = m.fechaDespues ? fdate(m.fechaDespues) : 'sin fecha';
      const dias = m.fechaAntes && m.fechaDespues ? E.daysBetween(m.fechaDespues, m.fechaAntes) : null;
      return `<li><span class="cm-n">${esc(m.nombre)}<small>${money(m.monto)}</small></span><span class="sim-fechas">${antes} → <strong>${desp}</strong>${dias > 0 ? `<small class="ok-t">${dias >= 60 ? `${Math.round(dias / 30)} meses antes` : `${dias} días antes`}</small>` : ''}</span></li>`;
    }).join('')}</ul></section>` : ''}

  <section class="card">
    <div class="card-h"><h2>Mes a mes</h2><span class="muted small">saldo al cerrar cada mes</span></div>
    <div class="sim-tabla sim-meses">
      <div class="sim-tr sim-th"><span>Mes</span><span>Sin extra</span><span>Con extra</span></div>
      ${r.meses.map((m) => `<div class="sim-tr"><span>${mesCorto(m.mes)}${m.faltaAntes && !m.faltaDespues ? ' <small class="ok-t">ya no falta</small>' : ''}</span><span class="num ${m.antes < 0 || m.faltaAntes ? 'danger-t' : ''}">${signed(m.antes)}</span><span class="num">${signed(m.despues)} ${dif(m.despues - m.antes)}</span></div>`).join('')}
    </div>
  </section>

  <section class="card sim-nota">
    <p class="small"><strong>Es solo una simulación:</strong> no cambia tus datos. Si este ingreso se vuelve real, regístralo en Ingresos y entra a tu plan.</p>
    <div class="row-wrap"><a class="btn primary" href="#ingresos">Ir a Ingresos</a><button class="btn ghost" data-act="simular-limpiar">Simular otro</button></div>
  </section>`;
  function a(c) { return c > 0 ? `<span class="danger-t">${money(c)}</span>` : '<span class="ok-t">$0</span>'; }
}

views.simular = () => {
  const x = entrada();
  const head = pageHead({ crumb: 'Mis planes', title: '¿Y si gano más?', sub: 'Simula un ingreso extra (ventas, horas extra, un trabajo nuevo) y ve cómo cambia tu plan. Solo simula: no cambia tus datos.' });
  if (!state.data?.perfil?.fechaInicial || !state.proj?.ok) {
    return `${head}${tabsDe('simular')}<div class="card"><p>Primero registra tu saldo, ingresos y deudas para poder simular.</p></div>`;
  }
  const opciones = Object.entries(E.FRECUENCIAS_EXTRA).map(([k, t]) => `<option value="${k}" ${x.freq === k ? 'selected' : ''}>${t}</option>`).join('');
  return `
    ${head}
    ${tabsDe('simular')}
    <section class="card sim-form">
      <div class="grid-2">
        <div class="field"><label for="sx_monto">¿Cuánto dinero extra?</label><input id="sx_monto" inputmode="decimal" placeholder="por ejemplo, 2,000" value="${esc(x.monto)}"></div>
        <div class="field"><label for="sx_freq">¿Cada cuándo?</label><select id="sx_freq">${opciones}</select></div>
        <div class="field"><label for="sx_inicio">¿Desde cuándo?</label><input id="sx_inicio" type="date" min="${state.hoy}" value="${esc(x.inicio)}"></div>
        <div class="field"><label for="sx_dur">¿Por cuánto tiempo?</label><select id="sx_dur">${DURACION.map(([k, t]) => `<option value="${k}" ${x.duracion === k ? 'selected' : ''}>${t}</option>`).join('')}</select><small class="help">No aplica si es una sola vez.</small></div>
      </div>
      <button class="btn primary block" data-act="simular">Simular</button>
    </section>
    ${resultado(state.simResultado)}`;
};
