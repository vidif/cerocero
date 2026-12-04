/**
 * CERO · Consultar una fecha: "¿Cómo voy a estar el día X?"
 * Total de pagos desde hoy hasta esa fecha y el dinero que tendrías ese día.
 */
import { E, state, views, actions, esc, money, signed, fdate, stat, pill, pageHead, tabsDe, planData, ui, keepScroll } from './core.js';

const KEY = 'cero.consulta.fecha';

function fechaGuardada() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
function guardar(f) {
  try { localStorage.setItem(KEY, f); } catch { /* sin almacenamiento */ }
}

/** Fecha por defecto: el próximo 15 o fin de mes, lo que llegue primero después de hoy. */
function fechaDefault(hoy) {
  const [y, m, d] = hoy.split('-').map(Number);
  const quince = `${y}-${String(m).padStart(2, '0')}-15`;
  return d < 15 ? quince : finDeMes(hoy);
}
function finDeMes(iso) {
  const [y, m] = iso.split('-').map(Number);
  const ult = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(ult).padStart(2, '0')}`;
}

function atajos(hoy) {
  const [y, m, d] = hoy.split('-').map(Number);
  const mesSig = E.addMonthsClamped(`${y}-${String(m).padStart(2, '0')}-01`, 1);
  const lista = [];
  if (d < 15) lista.push(['Este 15', `${y}-${String(m).padStart(2, '0')}-15`]);
  lista.push(['Fin de mes', finDeMes(hoy)]);
  lista.push(['15 del próximo mes', mesSig.slice(0, 8) + '15']);
  lista.push(['En 30 días', E.addDays(hoy, 30)]);
  lista.push(['En 3 meses', E.addMonthsClamped(hoy, 3)]);
  return lista;
}

function veredicto(r) {
  if (r.primerFaltante) {
    return {
      luz: 'luz-rojo',
      titulo: `Antes del ${fdate(r.fecha)} te falta dinero`,
      frase: `El ${fdate(r.primerFaltante.fecha)} te faltarían ${money(r.primerFaltante.monto)}${r.reserva > 0 ? ' (contando tu reserva)' : ''}. Lo más que te llegaría a faltar en este tramo es ${money(r.faltanteMaximo)}.`,
    };
  }
  const holgura = r.minimo ? r.minimo.monto - r.reserva : r.disponibleFinal;
  if (r.disponibleFinal < r.totalPagosDeuda * 0.1 || holgura < 100000) {
    return {
      luz: 'luz-amarillo',
      titulo: `Llegas al ${fdate(r.fecha)}, pero justo`,
      frase: `Cubres todo, aunque el día más apretado (${fdate(r.minimo?.fecha)}) te quedarían ${money(Math.max(0, holgura))} libres.`,
    };
  }
  return {
    luz: 'luz-verde',
    titulo: `Llegas bien al ${fdate(r.fecha)}`,
    frase: `Pagas todo lo que vence y ese día te quedan ${money(r.disponibleFinal)} disponibles${r.reserva > 0 ? `, sin tocar tu reserva de ${money(r.reserva)}` : ''}.`,
  };
}

function faltan(f) {
  const n = E.daysBetween(state.hoy, f);
  return n === 0 ? 'hoy' : n === 1 ? 'mañana' : `en ${n} días`;
}

function listaPagos(r) {
  if (!r.pagos.length) return '<p class="muted">No vence ningún pago de deuda en estas fechas.</p>';
  return `<ul class="plain consulta-pagos">${r.pagos.map((e) => `
    <li class="row-between">
      <span><strong>${esc(e.etiqueta.replace(/^Pago /, ''))}</strong><br><span class="tiny">${fdate(e.fecha, true)} · ${faltan(e.fecha)}${e.real ? ' · ya pagado' : ''}</span></span>
      <span class="num">${money(-e.monto)}</span>
    </li>`).join('')}
    <li class="row-between total"><span>Total de pagos</span><span class="num">${money(r.totalPagosDeuda)}</span></li>
  </ul>`;
}

function cuentas(r) {
  const fila = (l, v, cls = '') => `<li class="row-between ${cls}"><span>${l}</span><span class="num">${v}</span></li>`;
  return `<ul class="plain consulta-cuenta">
    ${fila('Empiezas hoy con', money(r.saldoInicio))}
    ${fila('+ Te entra', money(r.totalIngresos), 'pos')}
    ${fila('− Pagos de deudas', money(r.totalPagosDeuda), 'neg')}
    ${fila('− Gastos de vida y negocio', money(r.totalGastos), 'neg')}
    ${r.totalOtros ? fila('− Otros (compras de metas, préstamos)', money(r.totalOtros), 'neg') : ''}
    ${fila(`= Tendrías el ${fdate(r.fecha)}`, signed(r.saldoFinal), 'total')}
    ${r.reserva ? fila('− Tu reserva (no se toca)', money(r.reserva)) : ''}
    ${r.reserva ? fila('= Disponible para gastar', signed(r.disponibleFinal), 'total') : ''}
  </ul>`;
}

function elDia(r) {
  const ev = r.movimientosDelDia || [];
  if (!ev.length) return `<p class="muted">Ese día no tienes pagos ni ingresos programados. Amaneces y terminas con ${signed(r.saldoFinal)}.</p>`;
  return `<ul class="plain">${ev.map((e) => `<li class="row-between"><span>${esc(e.etiqueta)}</span><span class="num ${e.monto < 0 ? 'neg' : 'pos'}">${e.monto < 0 ? '−' : '+'}${money(Math.abs(e.monto))}</span></li>`).join('')}</ul>
    <p class="tiny">Terminas ese día con ${signed(r.saldoFinal)}.</p>`;
}

views.consulta = () => {
  const hoy = state.hoy;
  let fecha = state.consultaFecha || fechaGuardada();
  if (!fecha || fecha < hoy) fecha = fechaDefault(hoy);
  state.consultaFecha = fecha;
  const r = E.consultaFecha(planData(), { escenario: state.data.perfil.escenario, hoy, fecha });

  const form = `
    <section class="card consulta-form">
      <form data-form="consulta" class="form inline">
        <div class="field" data-field="fecha"><label for="f_cfecha">¿Qué fecha quieres revisar?</label>
          <input id="f_cfecha" name="fecha" type="date" min="${hoy}" value="${fecha}" required><small class="ferr" hidden></small></div>
        <button class="btn primary" type="submit">Consultar</button>
      </form>
      <div class="chips">${atajos(hoy).map(([l, f]) => `<button type="button" class="chip ${f === fecha ? 'on' : ''}" data-act="consulta-ir" data-f="${f}">${l}</button>`).join('')}</div>
    </section>`;

  if (!r.ok) {
    return `${pageHead({ crumb: 'Inicio', title: 'Consultar una fecha', sub: 'Cómo vas a estar el día que tú elijas.' })}${tabsDe('consulta')}${form}<section class="card"><p>${esc(r.error)}</p></section>`;
  }
  const v = veredicto(r);
  return `
    ${pageHead({ crumb: 'Inicio', title: 'Consultar una fecha', sub: 'Elige un día y te digo cuánto vas a pagar de aquí a ese día y con cuánto dinero llegas.' })}
    ${tabsDe('consulta')}
    ${form}
    <section class="hero simple ${v.luz}" aria-label="Resultado de la consulta">
      <div class="hero-main">
        <p class="hero-eyebrow">Del ${fdate(hoy)} al ${fdate(fecha)} · ${r.dias} ${r.dias === 1 ? 'día' : 'días'}</p>
        <p class="semaforo"><span class="foco"></span>${v.titulo}</p>
        <p class="hero-note big">${v.frase}</p>
      </div>
      <div class="hero-stats">
        ${stat('Total de pagos de deudas', money(r.totalPagosDeuda), `${r.numPagosDeuda} ${r.numPagosDeuda === 1 ? 'pago' : 'pagos'}`, '', 'Suma de todas las cuotas de tus deudas que vencen desde hoy hasta la fecha que elegiste, incluidos esos dos días.')}
        ${stat(`Dinero disponible el ${fdate(fecha)}`, signed(r.disponibleFinal), r.reserva ? `ya sin tu reserva de ${money(r.reserva)}` : 'al terminar ese día', r.disponibleFinal < 0 ? 'warn' : 'good', 'Lo que tendrías al cierre de ese día si todo pasa como está en tu plan: tu dinero de hoy, más lo que te entra, menos pagos y gastos. Si tienes reserva, ya está descontada.')}
        ${stat('Todo lo que sale', money(r.totalSalidas), 'deudas + gastos', '', 'Todo el dinero que sale en esas fechas, no solo las deudas: también tus gastos de vida y de negocio.')}
      </div>
    </section>
    <div class="grid-2">
      <section class="card"><div class="card-h"><h2>Pagos que vencen en estas fechas</h2></div>${listaPagos(r)}</section>
      <div>
        <section class="card"><div class="card-h"><h2>Cómo llegas a ese número</h2></div>${cuentas(r)}
          ${r.minimo ? `<p class="tiny">Tu punto más bajo en este tramo: ${signed(r.minimo.monto)} el ${fdate(r.minimo.fecha)}.</p>` : ''}
          <p class="tiny">Escenario ${esc(r.escenario)}: solo cuenta ingresos ${r.escenario === 'conservador' ? 'confirmados' : 'confirmados y estimados'}. Supone que cada pago se hace completo y en su fecha.</p></section>
        <section class="card"><div class="card-h"><h2>Lo que pasa el ${fdate(fecha, true)}</h2></div>${elDia(r)}</section>
      </div>
    </div>`;
};

actions['consulta-ir'] = (b) => keepScroll(() => { state.consultaFecha = b.dataset.f; guardar(b.dataset.f); ui.render(); });

/** Se registra en forms desde app.js para no crear dependencia circular. */
export function formConsulta(form) {
  const f = new FormData(form).get('fecha');
  const err = form.querySelector('[data-field="fecha"] .ferr');
  if (!f || !E.isValidISO(f) || f < state.hoy) { err.textContent = 'Elige una fecha de hoy en adelante.'; err.hidden = false; return; }
  state.consultaFecha = f; guardar(f);
  keepScroll(() => ui.render());
}
