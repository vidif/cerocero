/**
 * CERO · Arranque en 5 minutos para usuarios nuevos.
 * Después del saldo de hoy: 2) lo que ganas, 3) lo que debes, 4) cuánto gastas al mes, y listo:
 * tu fecha de libertad. Todo lo demás (detalle de gastos, avisos, gastos del día) se afina después.
 */
import { E, S, state, actions, ui, esc, money, fdate, commit, recompute, nowISO, keepScroll } from './core.js';

const FREQ = [['semanal', 'Cada semana'], ['cada14', 'Cada 14 días'], ['quincenal', 'Cada quincena (15 y fin de mes)'], ['mensual', 'Cada mes']];
const PASOS = { 'arr-ingreso': 2, 'arr-deudas': 3, 'arr-gastos': 4 };
const sel = (id, val) => `<select id="${id}">${FREQ.map(([k, t]) => `<option value="${k}" ${val === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
const val = (id) => document.getElementById(id)?.value?.trim() ?? '';
const err = (msg) => { const e = document.getElementById('arr-err'); if (e) { e.textContent = msg; e.hidden = !msg; } };
const sello = (o) => ({ ...o, creado: nowISO(), actualizado: nowISO(), version: 1 });
const FREQ_TXT = Object.fromEntries(FREQ);

function cabeza(paso, titulo, sub) {
  return `<p class="step">Paso ${paso} de 4</p>
    <div class="arr-barra" aria-hidden="true">${[1, 2, 3, 4].map((n) => `<span class="${n <= paso ? 'on' : ''}"></span>`).join('')}</div>
    <h2>${titulo}</h2><p class="muted">${sub}</p>`;
}
const saltar = '<p class="center small"><button type="button" class="link" data-act="arr-salir">Prefiero capturar todo con detalle</button></p>';

export function arranque() {
  const d = state.data;
  const paso = state.onboarding;
  const manana = E.addDays(state.hoy, 1);
  if (paso === 'arr-ingreso') {
    const ings = d.ingresos.filter((x) => !x.archivado);
    return `<div class="onb arr">
      ${cabeza(2, '¿Cuánto ganas y cada cuándo?', 'Tu sueldo, pensión o lo que te entra seguido. Si tienes varios, agrégalos uno por uno.')}
      ${ings.length ? `<ul class="plain arr-lista">${ings.map((x) => `<li><span>${esc(x.fuente)}</span><span>${money(x.monto)} · ${esc((FREQ_TXT[x.rec.freq] || '').toLowerCase())}</span></li>`).join('')}</ul>` : ''}
      <div class="card form">
        <div class="field"><label for="a_ing_n">¿De dónde viene?</label><input id="a_ing_n" placeholder="Mi sueldo" value=""></div>
        <div class="field"><label for="a_ing_m">¿Cuánto te llega cada vez?</label><input id="a_ing_m" inputmode="decimal" placeholder="por ejemplo, 8,500"></div>
        <div class="field"><label for="a_ing_f">¿Cada cuándo?</label>${sel('a_ing_f', 'cada14')}</div>
        <div class="field"><label for="a_ing_d">¿Cuándo te llega el próximo?</label><input id="a_ing_d" type="date" min="${state.hoy}" value="${manana}"></div>
        <p class="error" id="arr-err" hidden></p>
        <div class="stack">
          <button class="btn primary" data-act="arr-ingreso" data-v="seguir">${ings.length ? 'Agregar y continuar' : 'Continuar'}</button>
          <button class="btn" data-act="arr-ingreso" data-v="otro">Agregar y anotar otro ingreso</button>
          ${ings.length ? '<button class="btn ghost" data-act="arr-ir" data-v="arr-deudas">Ya están todos, continuar</button>' : '<button class="btn ghost" data-act="arr-ir" data-v="arr-deudas">No tengo un ingreso fijo</button>'}
        </div>
      </div>${saltar}</div>`;
  }
  if (paso === 'arr-deudas') {
    const ds = d.deudas.filter((x) => !x.archivado);
    return `<div class="onb arr">
      ${cabeza(3, '¿Qué pagos de deudas tienes?', 'Una por una: tarjeta, Coppel, préstamo, app, tanda… Solo lo básico: cuánto pagas, cada cuándo y cuántos pagos te faltan.')}
      ${ds.length ? `<ul class="plain arr-lista">${ds.map((x) => `<li><span>${esc(x.alias)}</span><span>${money(x.cuota)} · ${esc((FREQ_TXT[x.rec?.freq] || '').toLowerCase())} · ${x.rec?.veces || '?'} pagos</span></li>`).join('')}</ul>` : ''}
      <div class="card form">
        <div class="field"><label for="a_deu_n">¿A quién le debes?</label><input id="a_deu_n" placeholder="por ejemplo, Coppel"></div>
        <div class="field"><label for="a_deu_m">¿Cuánto pagas cada vez?</label><input id="a_deu_m" inputmode="decimal" placeholder="por ejemplo, 950"></div>
        <div class="field"><label for="a_deu_f">¿Cada cuándo?</label>${sel('a_deu_f', 'mensual')}</div>
        <div class="field"><label for="a_deu_d">¿Cuándo es tu próximo pago?</label><input id="a_deu_d" type="date" min="${state.hoy}" value="${manana}"></div>
        <div class="field"><label for="a_deu_v">¿Cuántos pagos te faltan, contando ese?</label><input id="a_deu_v" inputmode="numeric" placeholder="por ejemplo, 12"></div>
        <p class="error" id="arr-err" hidden></p>
        <div class="stack">
          <button class="btn primary" data-act="arr-deuda" data-v="otra">Agregar esta deuda</button>
          ${ds.length ? '<button class="btn" data-act="arr-deuda" data-v="fin">Ya están todas, continuar</button>' : '<button class="btn ghost" data-act="arr-ir" data-v="arr-gastos">No tengo deudas</button>'}
        </div>
        <p class="tiny">Si no sabes cuántos pagos te faltan, pon un aproximado; luego lo corriges en Deudas.</p>
      </div>${saltar}</div>`;
  }
  if (paso === 'arr-gastos') {
    return `<div class="onb arr">
      ${cabeza(4, '¿Cuánto gastas al mes para vivir?', 'Un número aproximado: renta, comida, luz, agua, transporte, celular… Sin contar tus pagos de deudas. Después lo puedes detallar.')}
      <div class="card form">
        <div class="field"><label for="a_gas_m">Más o menos, al mes</label><input id="a_gas_m" inputmode="decimal" placeholder="por ejemplo, 12,000"></div>
        <p class="error" id="arr-err" hidden></p>
        <div class="stack"><button class="btn primary" data-act="arr-gasto">Ver mi fecha de libertad</button>
        <button class="btn ghost" data-act="arr-ir" data-v="arr-listo">Lo detallo después</button></div>
      </div>${saltar}</div>`;
  }
  // arr-listo: el resultado
  const p = state.proj;
  const c = p?.ok ? p.cero : null;
  let titulo = 'Listo, ya tienes tu plan', frase = '';
  if (c?.estado === 'sin_deudas') { titulo = 'No registraste deudas'; frase = 'CERO te ayuda a mantenerte así: tus ingresos, tus gastos y tus compras planeadas, todo en un lugar.'; }
  else if (c?.estado === 'viable') { titulo = `Quedas libre de deudas el ${fdate(c.fecha, true)}`; frase = `Faltan ${c.diasRestantes} días. Pagando en tus fechas, sin recargos, llegas.`; }
  else if (c?.fechaContractual || c?.fecha) { titulo = `Tu último pago es el ${fdate(c.fechaContractual || c.fecha, true)}`; frase = p.primerFaltante ? `Ojo: el ${fdate(p.primerFaltante.fecha)} te faltarían ${money(p.primerFaltante.montoEpisodio)}. Te avisaremos con tiempo y en CERO verás cómo juntarlo.` : ''; }
  else if (c?.mensaje) frase = c.mensaje;
  return `<div class="onb arr">
    <div class="onb-hero"><span class="logo big">0</span></div>
    <section class="card arr-listo"><p class="eyebrow">Tu libertad tiene una fecha</p><h2>${esc(titulo)}</h2>${frase ? `<p>${esc(frase)}</p>` : ''}</section>
    <section class="card"><p><strong>Lo que sigue, cuando quieras:</strong></p>
      <ul class="ticks">
        <li>Activa tus avisos para no pagar recargos por olvido (Pagos).</li>
        <li>Detalla tus gastos: renta, luz, comida… (Mi dinero → Gastos).</li>
        <li>Registra tus gastos del día con el botón + de abajo.</li>
      </ul>
      <button class="btn primary block" data-act="arr-fin">Entrar a CERO</button></section>
  </div>`;
}

function ir(paso) { state.onboarding = paso; recompute(); ui.render(); window.scrollTo(0, 0); }
actions['arr-ir'] = (b) => ir(b.dataset.v);
actions['arr-salir'] = () => { state.onboarding = null; state.cambio = null; location.hash = '#deudas'; recompute(); ui.render(); };
actions['arr-fin'] = () => { state.onboarding = null; state.cambio = null; location.hash = '#inicio'; recompute(); ui.render(); };

actions['arr-ingreso'] = (b) => {
  const monto = E.toCents(val('a_ing_m'));
  const inicio = val('a_ing_d');
  const yaHay = state.data.ingresos.some((x) => !x.archivado);
  if (!val('a_ing_m') && b.dataset.v === 'seguir' && yaHay) return ir('arr-deudas');
  if (!Number.isInteger(monto) || monto <= 0) return err('Escribe cuánto te llega cada vez.');
  if (!E.isValidISO(inicio)) return err('Elige la fecha de tu próximo ingreso.');
  state.data.ingresos.push(sello({ id: S.uid('ing'), fuente: val('a_ing_n') || 'Mi sueldo', monto, certeza: 'confirmado', tipo: 'fijo', rec: { freq: val('a_ing_f'), inicio } }));
  commit('arranque_ingreso', {});
  ir(b.dataset.v === 'otro' ? 'arr-ingreso' : 'arr-deudas');
};

actions['arr-deuda'] = (b) => {
  const alias = val('a_deu_n');
  if (b?.dataset.v === 'fin' && !alias && !val('a_deu_m')) return ir('arr-gastos');
  const cuota = E.toCents(val('a_deu_m'));
  const inicio = val('a_deu_d');
  const veces = Number(val('a_deu_v'));
  if (!alias) return err('Escribe a quién le debes.');
  if (!Number.isInteger(cuota) || cuota <= 0) return err('Escribe cuánto pagas cada vez.');
  if (!E.isValidISO(inicio)) return err('Elige la fecha de tu próximo pago.');
  if (!Number.isInteger(veces) || veces < 1 || veces > 600) return err('Escribe cuántos pagos te faltan (un número, por ejemplo 12).');
  state.data.deudas.push(sello({ id: S.uid('deu'), alias: alias.slice(0, 40), acreedor: '', tipo: 'otro', calendario: 'recurrente', cuota, saldoCapital: null, rec: { freq: val('a_deu_f'), inicio, veces } }));
  commit('arranque_deuda', {});
  ir(b?.dataset.v === 'fin' ? 'arr-gastos' : 'arr-deudas');
};

actions['arr-gasto'] = () => {
  const mes = E.toCents(val('a_gas_m'));
  if (!Number.isInteger(mes) || mes <= 0) return err('Escribe un número aproximado, por ejemplo 12,000.');
  // Se reparte por semana para que la proyección no cargue todo un solo día.
  const semana = Math.round((mes * 12) / 52);
  const inicio = E.addDays(state.hoy, 1);
  state.data.gastos.push(sello({ id: S.uid('gas'), categoria: 'vivienda', nombre: 'Gasto para vivir (aproximado)', esencial: true, habitual: semana, optimizado: semana, minimo: semana, rec: { freq: 'semanal', inicio }, notas: `Calculado de ${money(mes)} al mes. Puedes detallarlo en renta, comida, luz…` }));
  commit('arranque_gasto', {});
  ir('arr-listo');
};
