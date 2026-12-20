/**
 * CERO · Dinero: Ingresos y Presupuesto de vida.
 */
import {
  E, S, state, views, actions, esc, money, fdate, icon, stat, pill, pageHead, tabs, table, empty, seg,
  barRows, periodSeg, balanceStrip, totals, field, recFields, rMoney, rText, rRec, upsert,
  openDialog, openSheet, commit, freqCorta, tabsDe, info, listaPorMes,
  cabeceraLista, keepScroll, ui,
} from './core.js';
import { bloqueControl, listaPorConfirmar } from './v-confirmar.js';

const proxima = (rec) => E.expandRecurrence(rec, state.hoy, E.addDays(state.hoy, 800))[0] || null;
const CERT = { confirmado: 'ok', estimado: 'neutro', potencial: 'alerta' };

/* ------------------------------ Ingresos ------------------------------ */

function resumenIngresos() {
  const t = totals(), i = t.ingresos;
  if (!i.items.length) return '';
  const pc = i.porCerteza, tot = Math.max(1, pc.confirmado + pc.estimado + pc.potencial);
  const s3 = (k, cls) => (pc[k] ? `<span class="sb ${cls}" style="width:${(pc[k] / tot) * 100}%"></span>` : '');
  return `<section class="card summary" aria-label="Resumen de tus ingresos">
    <div class="sum-top">
      <div><p class="eyebrow">Ingresos que cuentan en tu plan · ${esc(t.rango.etiqueta.toLowerCase())}</p><p class="big-num pos">${money(i.base)}</p>
      <p class="muted small">${t.escenario === 'conservador' ? 'Solo ingresos seguros' : 'Ingresos seguros y posibles'}. Todo lo registrado suma ${money(i.total)}.</p></div>
      ${periodSeg(t)}
    </div>
    <p class="sen sum-frase">En tu plan cuentan <strong>${money(i.base)}</strong> ${t.rango.divisor > 1 ? 'al mes' : 'en este periodo'}${pc.potencial ? `. Hay ${money(pc.potencial)} más que son posibles pero no seguros, por eso no se cuentan` : ''}.</p>
    <div class="stackbar det" role="img" aria-label="Confirmado ${money(pc.confirmado)}, estimado ${money(pc.estimado)}, potencial ${money(pc.potencial)}">${s3('confirmado', 'c1')}${s3('estimado', 'c2')}${s3('potencial', 'c3')}</div>
    <div class="stats det">
      ${stat('<i class="dot c1"></i>Confirmado', money(pc.confirmado))}
      ${stat('<i class="dot c2"></i>Estimado', money(pc.estimado))}
      ${stat('<i class="dot c3"></i>Potencial', money(pc.potencial), 'nunca cuenta como seguro')}
    </div>
    <details class="more det"><summary>Desglose por fuente y balance</summary>
      ${barRows(i.items.map((x) => ({ ...x, col: 'ingresos' })), i.total, { tono: 'pos', clase: (x) => x.certeza, act: 'ver-ingreso', vacio: 'Ningún ingreso cae en este periodo.' })}
      ${balanceStrip(t)}
    </details>
  </section>`;
}

views.ingresos = () => {
  const list = state.data.ingresos.filter((x) => !x.archivado);
  const cols = [{ t: 'Fuente' }, { t: 'Frecuencia', hideSm: true }, { t: 'Próxima', hideSm: true }, { t: 'Monto neto', num: true }];
  const rows = list.map((x) => ({
    id: x.id, aria: x.fuente, buscar: [x.fuente, x.notas, x.tipo, x.certeza, freqCorta(x.rec)].join(' '),
    cells: [`<strong>${esc(x.fuente)}</strong><small>${pill(esc(x.certeza), CERT[x.certeza])}</small>${x.notas ? `<small class="nota-corta">${esc(x.notas.length > 70 ? x.notas.slice(0, 70) + '…' : x.notas)}</small>` : ''}`, esc(freqCorta(x.rec)), fdate(proxima(x.rec)), `<span class="pos">${money(x.monto)}</span>`],
  }));
  return `
    ${pageHead({ crumb: 'Mi dinero', title: 'Lo que gano', sub: 'Tus ingresos: lo que te queda limpio después de costos. Un préstamo no cuenta como ingreso.', actions: `<button class="btn primary" data-act="nuevo-ingreso">${icon('plus', 18)} Agregar ingreso</button>` })}
    ${tabsDe('ingresos')}
    ${resumenIngresos()}
    <section class="card flush">${cabeceraLista('Tus ingresos', list.length, 'ingresos')}
      ${table(cols, rows, { act: 'ver-ingreso', vacio: empty('Aún no registras ingresos.', 'Sueldo, ventas, aguinaldo (anual) o cualquier entrada neta.', `<button class="btn primary sm" data-act="nuevo-ingreso">Agregar el primero</button>`) })}
    </section>`;
};

const findIng = (id) => state.data.ingresos.find((x) => x.id === id);
actions['ver-ingreso'] = (b) => {
  const x = findIng(b.dataset.id); if (!x) return;
  const prox = E.expandRecurrence(x.rec, state.hoy, E.addDays(E.addMonthsClamped(state.hoy, 12), -1)).map((f) => ({ fecha: f, monto: x.monto }));
  openSheet(x.fuente, `
    <div class="stats">${stat('Monto neto', money(x.monto))}${stat('Frecuencia', esc(freqCorta(x.rec)))}${stat('Certeza', esc(x.certeza), x.certeza === 'potencial' ? 'no cuenta en tu plan' : '')}</div>
    <dl class="facts"><div><dt>Desde</dt><dd>${fdate(x.rec?.inicio)}</dd></div><div><dt>Hasta</dt><dd>${x.rec?.fin ? fdate(x.rec.fin) : x.rec?.veces ? `${x.rec.veces} veces` : 'Sigue'}</dd></div></dl>
    ${x.notas ? `<p class="eyebrow">Descripción</p><p class="nota-larga">${esc(x.notas)}</p>` : ''}
    ${prox.length ? `<p class="eyebrow">Cuándo lo recibes (próximos 12 meses)</p><p class="sched-sum">${prox.length} ${prox.length === 1 ? 'vez' : 'veces'} por <strong>${money(prox.length * x.monto)}</strong> en total.</p>${listaPorMes(prox, (r) => `<li><div><strong>${fdate(r.fecha, true)}</strong><small>${E.daysBetween(state.hoy, r.fecha) === 0 ? 'hoy' : `en ${E.daysBetween(state.hoy, r.fecha)} días`}</small></div><span class="amount pos">+${money(r.monto)}</span><span></span></li>`, { abiertos: 4, palabra: ['ingreso', 'ingresos'] })}` : '<p class="muted small">No hay fechas en los próximos 12 meses.</p>'}
    <div class="sheet-actions"><button class="btn primary" data-act="editar-ingreso" data-id="${esc(x.id)}">Editar</button><button class="btn" data-act="archivar" data-col="ingresos" data-id="${esc(x.id)}">Archivar</button><button class="btn danger" data-act="eliminar" data-col="ingresos" data-id="${esc(x.id)}">Eliminar</button></div>`, { eyebrow: 'Ingreso' });
};

function dlgIngreso(x = {}) {
  openDialog(x.id ? 'Editar ingreso' : 'Nuevo ingreso', `
    ${field({ name: 'fuente', label: 'Fuente', type: 'text', value: x.fuente, required: true })}
    ${field({ name: 'notas', label: 'Descripción (opcional)', type: 'textarea', value: x.notas, rows: 2, placeholder: 'De dónde viene, por qué es extra, detalles…' })}
    ${field({ name: 'monto', label: 'Monto neto que recibes', type: 'money', value: x.monto, required: true, help: 'Lo que te queda después de costos directos.' })}
    ${field({ name: 'certeza', label: 'Certeza', type: 'select', options: { confirmado: 'Confirmado', estimado: 'Estimado', potencial: 'Potencial (no se cuenta como seguro)' }, value: x.certeza || 'confirmado' })}
    ${field({ name: 'tipo', label: 'Tipo', type: 'select', options: { fijo: 'Fijo', variable: 'Variable', extraordinario: 'Extraordinario (aguinaldo, PTU, bono)' }, value: x.tipo || 'fijo' })}
    ${recFields(x.rec, { legend: 'Cuándo lo recibes', inicio: 'Próxima fecha', veces: 'Número de veces (vacío = sigue)', nota: 'Aguinaldo o PTU: elige "Anual" y la fecha en que llega.' })}
  `, (fd, errs) => {
    const obj = { id: x.id || S.uid('ing'), fuente: rText(fd, 'fuente', errs, true), monto: rMoney(fd, 'monto', errs, { required: true }), certeza: fd.get('certeza'), tipo: fd.get('tipo'), rec: rRec(fd, errs), notas: String(fd.get('notas') || '').trim().slice(0, 500) };
    if (!obj.notas) delete obj.notas;
    if (obj.monto === 0) errs.monto = 'Debe ser mayor a 0.';
    if (Object.keys(errs).length) return false;
    commit(`${upsert('ingresos', obj)}_ingreso`, { id: obj.id });
  });
}
actions['nuevo-ingreso'] = () => dlgIngreso();
actions['editar-ingreso'] = (b) => dlgIngreso(findIng(b.dataset.id));

/* -------------------------- Presupuesto de vida -------------------------- */

function resumenVida() {
  const t = totals(), g = t.gastos;
  if (!g.items.length) return '';
  const nombres = { habitual: 'Como siempre', optimizado: 'Ahorrando', intensivo: 'Gastar lo mínimo' };
  const maxN = Math.max(1, g.niveles.habitual, g.niveles.optimizado, g.niveles.intensivo);
  return `<section class="card summary" aria-label="Resumen de tu presupuesto de vida">
    <div class="sum-top">
      <div><p class="eyebrow">Lo que gastas · ${esc(t.rango.etiqueta.toLowerCase())}${info('Es el promedio de un mes cualquiera: los gastos semanales se reparten (4.3 semanas por mes) y los anuales se dividen entre 12. Por eso no es igual al Control del mes, que cuenta las fechas reales de ese mes.', 'Promedio de un mes')}</p><p class="big-num">${money(g.total)}</p>
      <p class="muted small">Esencial ${money(g.esencial)} · no esencial ${money(g.noEsencial)}</p></div>
      ${periodSeg(t)}
    </div>
    <p class="sen sum-frase">Para vivir gastas <strong>${money(g.total)}</strong> ${t.rango.divisor > 1 ? 'al mes' : 'en este periodo'}. Si gastaras solo lo mínimo, te ahorrarías hasta <strong>${money(g.ahorroPosible)}</strong>${t.rango.divisor > 1 ? ' al mes' : ''}.</p>
    <p class="eyebrow">Cuánto quieres gastar · toca una opción${info('Como siempre: lo que gastas normalmente. Ahorrando: con algunos recortes. Gastar lo mínimo: solo lo indispensable para vivir bien. CERO nunca baja de tu mínimo.', 'Cuánto quieres gastar')}</p>
    <div class="bars">${Object.entries(nombres).map(([k, l]) => `<button type="button" class="bar-row ${g.nivel === k ? 'sel' : ''}" data-act="set-nivel" data-v="${k}" aria-pressed="${g.nivel === k}">
      <span class="bar-top"><span class="bar-l">${l}${g.nivel === k ? ` ${pill('en uso')}` : ''}</span><span class="bar-v">${money(g.niveles[k])}</span></span>
      <span class="bar-track"><span class="bar-fill ${k === 'intensivo' ? 'pos' : 'pri'}" style="width:${Math.round((g.niveles[k] / maxN) * 100)}%"></span></span></button>`).join('')}</div>
    <div class="stats det">${stat('Margen posible', money(g.ahorroPosible), 'de habitual a mínimo digno', 'good')}${stat('Esencial', money(g.esencial))}${stat('No esencial', money(g.noEsencial))}</div>
    <details class="more det"><summary>Por categoría y balance</summary>
      ${barRows(g.porCategoria.map((c) => ({ etiqueta: S.CATEGORIAS_GASTO[c.categoria] || c.categoria, monto: c.monto })), g.total, { tono: 'pri2' })}
      ${balanceStrip(t)}
    </details>
  </section>`;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const diaMes = (iso) => (iso ? `${Number(iso.slice(8))} ${MESES[Number(iso.slice(5, 7)) - 1].slice(0, 3)}` : '');
const nombreMes = (ym) => `${MESES[Number(ym.slice(5, 7)) - 1]}${ym.slice(0, 4) !== state.hoy.slice(0, 4) ? ' ' + ym.slice(0, 4) : ''}`;
const mesMas = (ym, n) => E.addMonthsClamped(ym + '-01', n, 1).slice(0, 7);

actions['mes-gastos'] = (b) => keepScroll(() => { state.mesGastos = b.dataset.v === 'hoy' ? null : mesMas(state.mesGastos || state.hoy.slice(0, 7), Number(b.dataset.v)); ui.render(); });

/** Control del mes: cuánto llevas, cuánto falta (pago por pago) y cómo cuadra con tu plan. */
function resumenMesGastos(m) {
  if (!m.total && !m.planeado) return '';
  const esHoy = m.mes === state.hoy.slice(0, 7);
  const futuro = m.mes > state.hoy.slice(0, 7);
  const mes = nombreMes(m.mes);
  const base = Math.max(1, m.proyectado, m.planeado);
  const pc = (v) => Math.round((v / base) * 100);
  const dif = m.diferencia;
  const filaFalta = (x) => `<li><span class="cm-f">${x.sobre ? 'todo el mes' : x.fecha ? diaMes(x.fecha) : '—'}</span><span class="cm-n">${esc(x.nombre)}${x.sobre ? `<small>presupuesto del mes · llevas ${money(x.usado)} de ${money(x.planeado)}</small>` : x.pospuesto ? '<small>pospuesto</small>' : ''}</span><span class="num">${money(x.monto)}</span></li>`;
  const pagos = m.faltan.filter((x) => !x.sobre), sobres = m.faltan.filter((x) => x.sobre);
  const sum = (xs) => xs.reduce((a, x) => a + x.monto, 0);
  return `<section class="card mes-gastos" aria-label="Control de ${mes}">
    <div class="mes-nav">
      <button class="btn ghost sm" data-act="mes-gastos" data-v="-1" aria-label="Mes anterior">‹</button>
      <div><p class="eyebrow">Control del mes</p><h2 class="mes-t">${mes[0].toUpperCase() + mes.slice(1)}</h2></div>
      <button class="btn ghost sm" data-act="mes-gastos" data-v="1" aria-label="Mes siguiente">›</button>
    </div>
    ${esHoy ? '' : `<p class="center"><button class="btn sm" data-act="mes-gastos" data-v="hoy">Volver a este mes</button></p>`}
    <div class="mes-cifras">
      <div class="mc mc-plan"><span>Plan del mes</span><strong>${money(m.planeado)}</strong></div>
      <div class="mc mc-ok"><span>Ya gastado</span><strong>${money(m.confirmado)}</strong></div>
      <div class="mc mc-pend"><span>Falta</span><strong>${money(m.pendiente)}</strong></div>
      ${m.porConfirmar ? `<div class="mc mc-conf"><span>Por confirmar</span><strong>${money(m.porConfirmar)}</strong></div>` : ''}
    </div>
    <div class="mes-barra" aria-hidden="true"><span class="mb-ok" style="width:${pc(m.confirmado)}%"></span><span class="mb-conf" style="width:${pc(m.porConfirmar)}%"></span><span class="mb-pend" style="width:${pc(m.pendiente)}%"></span></div>
    <div class="cuadre">
      <div><span>Ya gastado</span><span class="num">${money(m.confirmado)}</span></div>
      ${m.porConfirmar ? `<div><span>+ Por confirmar</span><span class="num">${money(m.porConfirmar)}</span></div>` : ''}
      <div><span>+ Falta</span><span class="num">${money(m.pendiente)}</span></div>
      <div class="cuadre-t"><span>= Así cierra ${mes}</span><span class="num">${money(m.proyectado)}</span></div>
    </div>
    ${Math.abs(dif) < 100 ? `<p class="mes-ajuste ok">Cierra <strong>igual que tu plan</strong> (${money(m.planeado)}).</p>`
      : `<p class="mes-ajuste ${dif > 0 ? 'warn' : 'ok'}">Cierra <strong>${money(Math.abs(dif))} ${dif > 0 ? 'arriba' : 'abajo'}</strong> de tu plan (${money(m.planeado)}). Por esto:</p>
      <ul class="plain cm-lista cm-aj">${m.ajustes.map((x) => `<li><span class="cm-n">${esc(x.nombre)}<small>${esc(x.motivo)}</small></span><span class="num ${x.monto > 0 ? 'danger-t' : 'ok-t'}">${x.monto > 0 ? '+' : '−'}${money(Math.abs(x.monto))}</span></li>`).join('')}</ul>`}
    ${m.faltan.length ? `<details class="cm-det" open><summary>Lo que falta en ${mes} · ${money(m.pendiente)}</summary>
      ${pagos.length ? `<p class="eyebrow">Pagos con fecha (${pagos.length})</p><ul class="plain cm-lista">${pagos.map(filaFalta).join('')}</ul><div class="cm-sub"><span>Subtotal pagos</span><span class="num">${money(sum(pagos))}</span></div>` : ''}
      ${sobres.length ? `<p class="eyebrow">Presupuestos que se van gastando (${sobres.length})${info('Comida, súper, gasolina… no son un solo pago: se van gastando y los registras en Gasto diario. Aquí ves lo que te queda de cada uno este mes.', 'Presupuestos')}</p><ul class="plain cm-lista">${sobres.map(filaFalta).join('')}</ul><div class="cm-sub"><span>Subtotal presupuestos</span><span class="num">${money(sum(sobres))}</span></div>` : ''}
      <div class="cm-tot"><span>Total que falta</span><span class="num">${money(m.pendiente)}</span></div>
    </details>` : `<p class="small muted">${futuro ? 'Nada programado para este mes.' : 'Ya no falta nada este mes.'}</p>`}
    ${m.porConfirmarLista.length ? `<details class="cm-det"><summary>Por confirmar · ${money(m.porConfirmar)}</summary>
      <ul class="plain cm-lista">${m.porConfirmarLista.map(filaFalta).join('')}</ul>
      <p class="small muted">Ya pasó su fecha. Confírmalos en Pagos o en la lista de abajo para que cuenten como gastados.</p></details>` : ''}
    <p class="small"><a class="link" href="#historial" data-act="hist-mes" data-v="${m.mes}">Ver historial día por día →</a></p>
  </section>`;
}

const fechasPend = (f) => {
  const xs = (f._faltan || []);
  if (xs.length > 1) return `Faltan ${xs.length} pagos · ${money(f.pendiente)} (${xs.map((x) => diaMes(x.fecha)).join(' y ')})`;
  return `Falta · ${money(f.pendiente)}${f.proxima ? ' · ' + diaMes(f.proxima) : ''}`;
};

/** Línea de estado de un gasto en el mes. */
function estadoFila(f) {
  if (!f) return { clase: '', txt: '' };
  const prox = f.proxima ? ` · ${Number(f.proxima.slice(8))} ${MESES[Number(f.proxima.slice(5, 7)) - 1].slice(0, 3)}` : '';
  switch (f.estado) {
    case 'hecho': return { clase: 'g-hecho', txt: `<small class="g-est est-ok">✓ Hecho este mes · ${money(f.real)}</small>` };
    case 'parcial': return { clase: 'g-parcial', txt: `<small class="g-est est-ok">✓ ${money(f.real)} hecho</small><small class="g-est est-pend">${fechasPend(f)}</small>` };
    case 'porconfirmar': return { clase: 'g-conf', txt: `<small class="g-est est-conf">⏳ Por confirmar · ${money(f.porConfirmar)}</small>${f.real ? `<small class="g-est est-ok">✓ ${money(f.real)} hecho</small>` : ''}` };
    case 'pendiente': return { clase: 'g-pend', txt: `<small class="g-est est-pend">${fechasPend(f)}</small>` };
    case 'omitido': return { clase: 'g-omit', txt: `<small class="g-est est-omit">No se hizo este mes</small>` };
    case 'nomes': return { clase: 'g-nomes', txt: `<small class="g-est est-omit">No toca este mes</small>` };
    case 'sobre': {
      const lleno = f.planeado && f.real >= f.planeado;
      return { clase: lleno ? 'g-hecho' : f.real ? 'g-parcial' : 'g-pend', txt: `<small class="g-est ${f.real > f.planeado ? 'est-conf' : f.real ? 'est-ok' : 'est-pend'}">${f.real ? `Llevas ${money(f.real)} de ${money(f.planeado)} · te quedan ${money(Math.max(0, f.planeado - f.real))}` : `Presupuesto del mes · ${money(f.planeado)} sin usar`}</small>` };
    }
    default: return { clase: '', txt: '' };
  }
}

views.vida = () => {
  const nivel = state.data.perfil.nivelPresupuesto;
  const list = state.data.gastos.filter((x) => !x.archivado);
  const mes = E.estadoMesGastos(state.data, state.hoy, state.mesGastos);
  for (const [id, f] of mes.filas) f._faltan = mes.faltan.filter((x) => x.gastoId === id && !x.sobre);
  const ORDEN = { porconfirmar: 0, pendiente: 1, parcial: 1, sobre: 2, hecho: 3, omitido: 4, nomes: 5 };
  const cols = [{ t: 'Concepto' }, { t: 'Frecuencia', hideSm: true }, { t: 'Lo mínimo', num: true, hideSm: true, det: true }, { t: `En ${nombreMes(mes.mes)}`, num: true }];
  const rows = list.map((x) => ({ x, f: mes.filas.get(x.id) })).sort((a, b) => ((ORDEN[a.f?.estado] ?? 9) - (ORDEN[b.f?.estado] ?? 9)) || String(a.f?.proxima || '9').localeCompare(String(b.f?.proxima || '9'))).map(({ x, f }) => ({
    clase: estadoFila(f).clase,
    id: x.id, aria: x.nombre, buscar: [x.nombre, x.notas, S.CATEGORIAS_GASTO[x.categoria], x.esencial ? 'esencial' : 'no esencial', freqCorta(x.rec), { hecho: 'hecho confirmado', parcial: 'hecho pendiente', porconfirmar: 'por confirmar', pendiente: 'pendiente', omitido: 'no se hizo', nomes: 'no toca' }[f?.estado] || ''].join(' '),
    cells: [`<strong>${esc(x.nombre)}</strong><small>${esc((S.CATEGORIAS_GASTO[x.categoria] || '').split(' (')[0])} ${x.esencial ? pill('esencial', 'ok') : pill('no esencial')}</small>${estadoFila(mes.filas.get(x.id)).txt}${mes.filas.get(x.id)?.control === 'sobre' ? '' : (() => { const st = E.estadoSobre(state.data, x, state.hoy); return st.ventana && st.usado > 0 ? `<small class="sobre-mini ${st.queda < 0 ? 'danger-t' : ''}">Llevas ${money(st.usado)} de ${money(st.planeado)}${st.queda >= 0 ? ` · te quedan ${money(st.queda)}` : ` · te pasaste ${money(-st.queda)}`}</small>` : ''; })()}${x.notas ? `<small class="nota-corta">${esc(x.notas.length > 70 ? x.notas.slice(0, 70) + '…' : x.notas)}</small>` : ''}`, esc(freqCorta(x.rec)), money(x.minimo), (() => { const f = mes.filas.get(x.id), c = E.budgetAmount(x, nivel); if (!f) return money(c); return `${money(f.planeado)}${f.veces > 1 ? `<small class="muted">${f.veces} × ${money(c)}</small>` : !f.veces ? `<small class="muted">cada vez ${money(c)}</small>` : ''}`; })()],
  }));
  return `
    ${pageHead({ crumb: 'Mi dinero', title: 'Lo que gasto', sub: 'Tus gastos para vivir: casa, comida, transporte, negocio. CERO nunca recorta debajo de tu mínimo.', actions: `<button class="btn primary" data-act="nuevo-gasto">${icon('plus', 18)} Agregar gasto</button>` })}
    ${tabsDe('vida')}
    ${resumenMesGastos(mes)}
    ${listaPorConfirmar(5)}
    ${resumenVida() || `<div class="card">${seg('nivel', nivel, [['habitual', 'Habitual'], ['optimizado', 'Optimizado'], ['intensivo', 'Mínimo digno']])}</div>`}
    <section class="card flush">${cabeceraLista('Tus gastos', list.length, 'gastos')}
      ${table(cols, rows, { act: 'ver-gasto', vacio: empty('Aún no registras tu presupuesto.', 'Vivienda, alimentación, transporte, servicios, negocio, predial (anual)…', `<button class="btn primary sm" data-act="nuevo-gasto">Agregar el primero</button>`) })}
    </section>`;
};

const findGas = (id) => state.data.gastos.find((x) => x.id === id);
actions['ver-gasto'] = (b) => {
  const x = findGas(b.dataset.id); if (!x) return;
  openSheet(x.nombre, `
    <div class="stats">${stat('Habitual', money(x.habitual))}${stat('Optimizado', Number.isInteger(x.optimizado) ? money(x.optimizado) : '—')}${stat('Mínimo digno', money(x.minimo))}</div>
    <dl class="facts"><div><dt>Categoría</dt><dd>${esc(S.CATEGORIAS_GASTO[x.categoria] || '—')}</dd></div><div><dt>Frecuencia</dt><dd>${esc(freqCorta(x.rec))}</dd></div><div><dt>Próxima</dt><dd>${fdate(proxima(x.rec))}</dd></div><div><dt>Tipo</dt><dd>${x.esencial ? 'Esencial' : 'No esencial'}</dd></div></dl>
    ${x.notas ? `<p class="eyebrow">Descripción</p><p class="nota-larga">${esc(x.notas)}</p>` : ''}
    ${(() => {
      const st = E.estadoSobre(state.data, x, state.hoy);
      if (!st.ventana) return '';
      const pct = Math.min(100, Math.round((st.usado / Math.max(1, st.planeado)) * 100));
      return `<div class="sobre sobre-det"><p class="eyebrow">Lo que llevas gastado de este plan</p>
        <div class="row-between"><strong>${money(st.usado)} de ${money(st.planeado)}</strong><span class="${st.queda < 0 ? 'danger-t' : 'ok-t'}">${st.queda >= 0 ? `te quedan ${money(st.queda)}` : `te pasaste ${money(-st.queda)}`}</span></div>
        <div class="bar-track"><span class="bar-fill ${st.queda < 0 ? 'warn' : 'pos'}" style="width:${pct}%"></span></div>
        <p class="tiny">${st.ventana.desde ? `Del ${fdate(st.ventana.desde)} al ${fdate(st.ventana.hasta, true)}` : `Hasta el ${fdate(st.ventana.hasta, true)}`}. Lo que registras en «Gasto diario» y cargas a este plan se descuenta aquí; el plan no cambia.</p>
        <button class="btn sm" data-act="gasto-rapido" data-sobre="${esc(x.id)}">+ Registrar gasto de ${esc(x.nombre)}</button></div>`;
    })()}
    ${bloqueControl(x)}
    <div class="sheet-actions"><button class="btn primary" data-act="editar-gasto" data-id="${esc(x.id)}">Editar</button><button class="btn" data-act="archivar" data-col="gastos" data-id="${esc(x.id)}">Archivar</button><button class="btn danger" data-act="eliminar" data-col="gastos" data-id="${esc(x.id)}">Eliminar</button></div>`, { eyebrow: 'Presupuesto de vida' });
};

function dlgGasto(x = {}) {
  openDialog(x.id ? 'Editar gasto' : 'Nuevo gasto de vida', `
    ${field({ name: 'nombre', label: 'Nombre', type: 'text', value: x.nombre, required: true })}
    ${field({ name: 'notas', label: 'Descripción (opcional)', type: 'textarea', value: x.notas, rows: 2, placeholder: 'Por qué se hizo este gasto, para quién, detalles…' })}
    ${field({ name: 'categoria', label: 'Categoría', type: 'select', options: S.CATEGORIAS_GASTO, value: x.categoria || 'alimentacion' })}
    ${field({ name: 'esencial', label: 'Es esencial (vivienda, comida, salud, trabajo, negocio…)', type: 'checkbox', value: x.id ? x.esencial : true })}
    ${field({ name: 'habitual', label: 'Monto habitual', type: 'money', value: x.habitual, required: true })}
    ${field({ name: 'optimizado', label: 'Monto optimizado (opcional)', type: 'money', value: x.optimizado })}
    ${field({ name: 'minimo', label: 'Mínimo digno', type: 'money', value: x.minimo, required: true, help: 'Lo menos con lo que puedes vivir bien. Para gastos no esenciales puede ser 0.' })}
    ${recFields(x.rec, { legend: 'Frecuencia del gasto', inicio: 'Próxima fecha', nota: 'Predial, tenencia o seguro: elige "Anual".' })}
  `, (fd, errs) => {
    const obj = {
      id: x.id || S.uid('gas'), nombre: rText(fd, 'nombre', errs, true), categoria: fd.get('categoria'), esencial: fd.get('esencial') === 'on',
      habitual: rMoney(fd, 'habitual', errs, { required: true }), optimizado: rMoney(fd, 'optimizado', errs), minimo: rMoney(fd, 'minimo', errs, { required: true }), rec: rRec(fd, errs),
      notas: String(fd.get('notas') || '').trim().slice(0, 500),
    };
    if (!obj.notas) delete obj.notas;
    if (Number.isInteger(obj.minimo) && Number.isInteger(obj.habitual) && obj.minimo > obj.habitual) errs.minimo = 'El mínimo no puede ser mayor al habitual.';
    if (Number.isInteger(obj.optimizado) && Number.isInteger(obj.minimo) && obj.optimizado < obj.minimo) errs.optimizado = `Está debajo de tu mínimo digno (${money(obj.minimo)}).`;
    if (Object.keys(errs).length) return false;
    commit(`${upsert('gastos', obj)}_gasto`, { id: obj.id });
  });
  // Si el nombre menciona Herbalife, proteína, vitaminas… se clasifica como Suplementos (si no la cambiaste tú).
  const form = document.querySelector('#dlg form');
  const sel = form?.querySelector('[name=categoria]');
  const nom = form?.querySelector('[name=nombre]');
  if (sel && nom) {
    sel.addEventListener('change', () => { sel.dataset.tocado = '1'; });
    const auto = () => { if (sel.dataset.tocado) return; if (S.esSuplemento(nom.value)) sel.value = 'suplementos'; else if (S.esRenta(nom.value)) sel.value = 'renta'; };
    nom.addEventListener('input', auto);
    if (!x.id) auto();
  }
}
actions['nuevo-gasto'] = () => dlgGasto();
actions['editar-gasto'] = (b) => dlgGasto(findGas(b.dataset.id));
