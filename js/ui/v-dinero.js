/**
 * CERO · Dinero: Ingresos y Presupuesto de vida.
 */
import {
  E, S, state, views, actions, esc, money, fdate, icon, stat, pill, pageHead, tabs, table, empty, seg,
  barRows, periodSeg, balanceStrip, totals, field, recFields, rMoney, rText, rRec, upsert,
  openDialog, openSheet, commit, freqCorta, tabsDe, info, listaPorMes,
  cabeceraLista,
} from './core.js';
import { bloqueControl } from './v-confirmar.js';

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
      <div><p class="eyebrow">Lo que gastas · ${esc(t.rango.etiqueta.toLowerCase())}</p><p class="big-num">${money(g.total)}</p>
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

views.vida = () => {
  const nivel = state.data.perfil.nivelPresupuesto;
  const list = state.data.gastos.filter((x) => !x.archivado);
  const cols = [{ t: 'Concepto' }, { t: 'Frecuencia', hideSm: true }, { t: 'Lo mínimo', num: true, hideSm: true, det: true }, { t: 'En tu plan', num: true }];
  const rows = list.map((x) => ({
    id: x.id, aria: x.nombre, buscar: [x.nombre, x.notas, S.CATEGORIAS_GASTO[x.categoria], x.esencial ? 'esencial' : 'no esencial', freqCorta(x.rec)].join(' '),
    cells: [`<strong>${esc(x.nombre)}</strong><small>${esc((S.CATEGORIAS_GASTO[x.categoria] || '').split(' (')[0])} ${x.esencial ? pill('esencial', 'ok') : pill('no esencial')}</small>${(() => { const st = E.estadoSobre(state.data, x, state.hoy); return st.ventana && st.usado > 0 ? `<small class="sobre-mini ${st.queda < 0 ? 'danger-t' : ''}">Llevas ${money(st.usado)} de ${money(st.planeado)}${st.queda >= 0 ? ` · te quedan ${money(st.queda)}` : ` · te pasaste ${money(-st.queda)}`}</small>` : ''; })()}${x.notas ? `<small class="nota-corta">${esc(x.notas.length > 70 ? x.notas.slice(0, 70) + '…' : x.notas)}</small>` : ''}`, esc(freqCorta(x.rec)), money(x.minimo), money(E.budgetAmount(x, nivel))],
  }));
  return `
    ${pageHead({ crumb: 'Mi dinero', title: 'Lo que gasto', sub: 'Tus gastos para vivir: casa, comida, transporte, negocio. CERO nunca recorta debajo de tu mínimo.', actions: `<button class="btn primary" data-act="nuevo-gasto">${icon('plus', 18)} Agregar gasto</button>` })}
    ${tabsDe('vida')}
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
    const auto = () => { if (!sel.dataset.tocado && S.esSuplemento(nom.value)) sel.value = 'suplementos'; };
    nom.addEventListener('input', auto);
    if (!x.id) auto();
  }
}
actions['nuevo-gasto'] = () => dlgGasto();
actions['editar-gasto'] = (b) => dlgGasto(findGas(b.dataset.id));
