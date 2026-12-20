/**
 * CERO · Gastos del día (etapa 1): registro rápido de lo que gastas día a día
 * (la tiendita, la cena, la recarga…) y cuánto mueve tu plan.
 * Un gasto puede salir de un «sobre» planeado (por ejemplo, el súper de la semana):
 * entonces solo cuenta lo que te pases de ese sobre.
 */
import {
  E, S, state, views, actions, esc, money, fdate, icon, stat, pill, pageHead, tabsDe, seg, barRows, empty, info,
  openDialog, commit, ask, closeDialog, keepScroll, ui, nowISO, rMoney, rDate, catIcon,
} from './core.js';

const CAT = E.CATEGORIAS_DIA;
const KEY_ULTIMA = 'cero.dia.ultimaCat';
const ultimaCat = () => { try { return localStorage.getItem(KEY_ULTIMA) || 'tiendita'; } catch { return 'tiendita'; } };

/** Rango del periodo elegido. */
function rango(per) {
  const h = state.hoy;
  if (per === 'hoy') return { desde: h, hasta: h, etiqueta: 'hoy' };
  if (per === 'semana') return { desde: E.addDays(h, -6), hasta: h, etiqueta: 'los últimos 7 días' };
  return { desde: `${h.slice(0, 7)}-01`, hasta: h, etiqueta: 'este mes' };
}

const sobresActivos = () => (state.data.gastos || []).filter((g) => !g.archivado);

/**
 * Sugerencia de sobre: solo si el NOMBRE del gasto planeado coincide con la categoría
 * (por ejemplo, «Súper» o «Despensa» para el súper). Si no hay coincidencia clara,
 * queda como «No estaba planeado»: es mejor que el usuario lo elija a que se cargue mal.
 */
/** Si la nota dice luz, agua, internet, gas… se marca Servicios. */
const ES_SERVICIO = /\b(luz|cfe|agua|japac|internet|totalplay|telmex|izzi|megacable|gas|recibo)\b/i;

const PALABRAS_SOBRE = {
  super: /s[uú]per|despensa|mandado|comida|abarrote/i,
  comida_fuera: /restaurante|comida fuera|salidas|cena|antojo/i,
  tiendita: /comida|tiendita|tienda|abarrote|despensa|mandado/i,
  antojos: /antojo|salidas|dulce|caf[eé]/i,
  transporte: /gasolina|transporte|cami[oó]n|uber|didi|taxi|pasaje|auto|carro/i,
  servicios: /\bluz\b|cfe|\bagua\b|japac|internet|totalplay|telmex|izzi|megacable|\bgas\b|cable|servicio/i,
  viajes: /viaje|vacaci|hotel|vuelo|pasaje|cami[oó]n|caseta/i,
  entretenimiento: /entretenimiento|salidas|cine|diversi[oó]n/i,
  suscripciones: /suscrip|netflix|spotify|streaming|disney|prime|hbo|max|youtube/i,
  celular: /celular|recarga|tel[eé]fono|plan de datos|telcel|at&t|movistar|bait/i,
  salud: /salud|m[eé]dic|farmacia|doctor|consulta|dentist|an[aá]lisis/i,
  suplementos: /suplement|herbalife|prote[ií]na|vitamina|batido|nutrici/i,
  hogar: /hogar|casa|limpieza|mantenimiento/i,
  ropa: /ropa|calzado|cuidado personal|est[eé]tica|corte/i,
  regalos: /regalo/i,
  mascotas: /mascota|perro|gato|veterinari/i,
  negocio: /negocio|insumo|local|mercanc/i,
};
function sobreSugerido(cat) {
  const re = PALABRAS_SOBRE[cat];
  if (!re) return '';
  const g = sobresActivos().filter((x) => E.controlDe(state.data, x) === 'sobre').find((x) => re.test(x.nombre || ''));
  return g?.id || '';
}

/* --------------------------- Registro rápido --------------------------- */

export function dlgGastoDia(pre = {}) {
  const editando = pre.id ? state.data.transacciones.find((x) => x.id === pre.id && x.tipo === 'gasto_dia') : null;
  if (editando) pre = { ...editando };
  const cat0 = pre.categoria || ultimaCat();
  // Solo presupuestos que se van gastando (súper, gasolina…). Los pagos fijos como la renta se confirman en Gastos, no aquí.
  const opcionesSobre = sobresActivos().filter((g) => E.controlDe(state.data, g) === 'sobre' || g.id === editando?.gastoId).map((g) => {
    const st = E.estadoSobre(state.data, g, state.hoy);
    return `<option value="${esc(g.id)}">${esc(g.nombre)} · ${st.ventana ? (st.queda >= 0 ? `te quedan ${money(st.queda)} hasta el ${fdate(st.ventana.hasta)}` : `te pasaste ${money(-st.queda)}`) : 'ya terminó'}</option>`;
  }).join('');
  openDialog(editando ? 'Editar gasto' : 'Registrar gasto', `
    <div class="field gd-monto" data-field="monto"><label for="f_monto">¿Cuánto gastaste?</label>
      <div class="money-in big"><span>$</span><input id="f_monto" name="monto" inputmode="decimal" autocomplete="off" placeholder="0" value="${editando ? E.fromCents(editando.monto) : ''}" required></div><p class="ferr" hidden></p></div>
    <div class="field gd-fecha" data-field="fecha"><label for="f_fecha">¿Cuándo?</label>
      <div class="gd-fecha-row"><input id="f_fecha" name="fecha" type="date" value="${editando?.fecha || state.hoy}" max="${state.hoy}" required>
        <button type="button" class="chip on" data-gd-dia="0">Hoy</button><button type="button" class="chip" data-gd-dia="1">Ayer</button></div>
      <p class="ferr" hidden></p></div>
    <fieldset class="field gd-cats" data-field="categoria"><legend>¿En qué?</legend>
      <div class="cat-grid">${Object.entries(CAT).map(([k, [ico, nom]]) => `<label class="cat-chip"><input type="radio" name="categoria" value="${k}" ${k === cat0 ? 'checked' : ''}><span class="cat-ico" aria-hidden="true">${catIcon(k, 20)}</span><span class="cat-nom">${nom.split(' (')[0]}</span></label>`).join('')}</div>
    </fieldset>
    <div class="field" data-field="nota"><label for="f_nota">Nota (opcional)</label><input id="f_nota" name="nota" maxlength="140" placeholder="Por ejemplo: cena con la familia" value="${esc(editando?.nota || '')}"></div>
    <div class="field" data-field="sobre"><label for="f_sobre">¿Estaba en tu plan?${info('Si este gasto sale de algo que ya planeaste (por ejemplo, el súper de la semana), elígelo: solo cuenta si te pasas de lo planeado. Si no estaba planeado, se resta completo de tu dinero.', '¿Estaba en tu plan?')}</label>
      <select id="f_sobre" name="sobre"><option value="">No, fue extra (no estaba planeado)</option>${opcionesSobre}</select></div>
`,
  (fd, errs) => {
    const monto = rMoney(fd, 'monto', errs, { required: true });
    if (monto === 0) errs.monto = 'Escribe cuánto gastaste.';
    const fecha = rDate(fd, 'fecha', errs, true) || state.hoy;
    if (fecha > state.hoy) errs.fecha = 'Solo se registran gastos ya hechos.';
    const categoria = String(fd.get('categoria') || 'otro');
    if (Object.keys(errs).length) return false;
    const gastoId = String(fd.get('sobre') || '') || null;
    const nota = String(fd.get('nota') || '').trim().slice(0, 140);
    try { localStorage.setItem(KEY_ULTIMA, categoria); } catch { /* nada */ }
    // ¿La nota habla de un pago fijo planeado (renta, luz, internet…)? Entonces se registra como ese pago del mes.
    if (!editando) {
      const fijo = E.pagoFijoDeNota(state.data, nota, fecha);
      if (fijo && fijo.fechaProgramada) {
        setTimeout(() => preguntarPagoFijo(fijo, { fecha, monto, categoria, nota, gastoId }), 0);
        return;
      }
    }
    let t;
    if (editando) {
      t = Object.assign(editando, { fecha, monto, categoria, gastoId, editado: nowISO() });
      if (nota) t.nota = nota; else delete t.nota;
    } else {
      t = { id: S.uid('gd'), tipo: 'gasto_dia', fecha, monto, categoria, gastoId, creado: nowISO(), version: 1 };
      if (nota) t.nota = nota;
      state.data.transacciones.push(t);
    }
    const g = gastoId ? sobresActivos().find((x) => x.id === gastoId) : null;
    let mensaje = `${editando ? 'Corregiste el gasto: ahora es' : 'Registraste'} ${money(monto)} en ${CAT[categoria][1].toLowerCase()}`;
    if (g) {
      const st = E.estadoSobre(state.data, g, fecha);
      mensaje += st.queda >= 0 ? `. Te quedan ${money(st.queda)} de ${g.nombre}` : `. Te pasaste ${money(-st.queda)} de ${g.nombre}`;
    } else mensaje += ' (fuera de tu plan)';
    commit(editando ? 'editar_gasto_dia' : 'gasto_dia', { id: t.id, monto, categoria, mensaje });
  }, { submitLabel: editando ? 'Guardar cambios' : 'Registrar' });
  // Al cambiar la categoría, sugiere el sobre que le corresponde.
  const form = document.querySelector('#dlg form');
  const sel = form?.querySelector('[name=sobre]');
  const sugerir = () => { const c = form.querySelector('[name=categoria]:checked')?.value; if (sel && !sel.dataset.tocado) sel.value = sobreSugerido(c); };
  sel?.addEventListener('change', () => { sel.dataset.tocado = '1'; });
  // Si en la nota escribes Herbalife, proteína, vitaminas… se marca Suplementos (si no elegiste otra categoría a mano).
  let catTocada = !!pre.categoria || !!editando;
  form?.querySelectorAll('[name=categoria]').forEach((r) => r.addEventListener('click', () => { catTocada = true; }));
  form?.querySelector('#f_nota')?.addEventListener('input', (e) => {
    if (catTocada) return;
    const t = e.target.value;
    const cat = S.esSuplemento(t) ? 'suplementos' : ES_SERVICIO.test(t) ? 'servicios' : null;
    const r = cat && form.querySelector(`[name=categoria][value=${cat}]`);
    if (r && !r.checked) { r.checked = true; sugerir(); }
  });
  form?.querySelectorAll('[name=categoria]').forEach((r) => r.addEventListener('change', sugerir));
  if (editando && sel) { sel.value = editando.gastoId || ''; sel.dataset.tocado = '1'; }
  else if (pre.gastoId && sel) { sel.value = pre.gastoId; sel.dataset.tocado = '1'; } else sugerir();
  // Fecha visible: «Hoy» y «Ayer» a un toque; cualquier otra, con el calendario.
  const fIn = form?.querySelector('#f_fecha');
  const marcar = () => form.querySelectorAll('[data-gd-dia]').forEach((c) => c.classList.toggle('on', E.addDays(state.hoy, -Number(c.dataset.gdDia)) === fIn.value));
  form?.querySelectorAll('[data-gd-dia]').forEach((c) => c.addEventListener('click', () => { fIn.value = E.addDays(state.hoy, -Number(c.dataset.gdDia)); marcar(); }));
  fIn?.addEventListener('change', marcar);
  marcar();
  setTimeout(() => form?.querySelector('#f_monto')?.focus(), 50);
}

actions['gasto-rapido'] = (b) => dlgGastoDia({ categoria: b?.dataset?.cat, gastoId: b?.dataset?.sobre });
/** El gasto parece ser un pago fijo planeado: se pregunta antes de registrarlo para no contarlo dos veces. */
async function preguntarPagoFijo(fijo, x) {
  const g = fijo.gasto;
  const mes = (f) => ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(f.slice(5, 7)) - 1];
  const msg = fijo.confirmado
    ? `Ya confirmaste tu ${g.nombre} de ${mes(fijo.confirmado.fechaProgramada)} el ${fdate(fijo.confirmado.fecha)}. ¿Este pago es tu ${g.nombre} de ${mes(fijo.fechaProgramada)} (programado para el ${fdate(fijo.fechaProgramada)})?`
    : `¿Este pago es tu ${g.nombre} de ${mes(fijo.fechaProgramada)} (programado para el ${fdate(fijo.fechaProgramada)})? Si es así, lo registramos como ${g.nombre} pagada y no se cuenta dos veces.`;
  const es = await ask(msg, { ok: `Sí, es mi ${g.nombre}`, cancel: 'No, es otro gasto' });
  if (es) {
    state.data.transacciones.push({ id: S.uid('gr'), tipo: 'gasto_real', gastoId: g.id, fechaProgramada: fijo.fechaProgramada, fecha: x.fecha, monto: x.monto, nota: g.nombre, ...(x.nota && x.nota.toLowerCase() !== g.nombre.toLowerCase() ? { detalle: x.nota } : {}), creado: nowISO(), version: 1 });
    commit('gasto_real', { mensaje: `${g.nombre} de ${mes(fijo.fechaProgramada)} registrada como pagada (${money(x.monto)})` });
    return;
  }
  const t = { id: S.uid('gd'), tipo: 'gasto_dia', fecha: x.fecha, monto: x.monto, categoria: x.categoria, gastoId: x.gastoId || null, creado: nowISO(), version: 1 };
  if (x.nota) t.nota = x.nota;
  state.data.transacciones.push(t);
  commit('gasto_dia', { id: t.id, monto: x.monto, categoria: x.categoria, mensaje: `Registraste ${money(x.monto)} en ${CAT[x.categoria][1].toLowerCase()}${x.gastoId ? '' : ' (fuera de tu plan)'}` });
}

actions['editar-gasto-dia'] = (b) => dlgGastoDia({ id: b.dataset.id });
actions['borrar-gasto-dia'] = async (b) => {
  const t = state.data.transacciones.find((x) => x.id === b.dataset.id);
  if (!t || !await ask(`¿Borrar el gasto de ${money(t.monto)} del ${fdate(t.fecha)}?`, { ok: 'Borrar', peligro: true })) return;
  state.data.transacciones = state.data.transacciones.filter((x) => x.id !== t.id);
  closeDialog();
  commit('borrar_gasto_dia', { id: t.id });
};
actions['set-diaper'] = (b) => keepScroll(() => { state.diaPer = b.dataset.v; ui.render(); });

/* ------------------------------- Pantalla ------------------------------- */

function fraseImpacto(r, imp, et) {
  if (!r.fueraDePlan) return `Todo lo que registraste ${et} estaba dentro de tu plan. Así tu fecha no se mueve.`;
  const partes = [`Gastaste <strong>${money(r.fueraDePlan)}</strong> fuera de tu plan ${et}`];
  if (imp?.faltanteExtra > 0) partes.push(`eso suma <strong>${money(imp.faltanteExtra)}</strong> a lo que te va a faltar`);
  else if (imp?.libreMenos > 0) partes.push(`tienes <strong>${money(imp.libreMenos)}</strong> menos para gastar sin problema`);
  if (imp?.diasRecorrida > 0) partes.push(`y sales de números rojos <strong>${imp.diasRecorrida} ${imp.diasRecorrida === 1 ? 'día' : 'días'} después</strong>`);
  return `${partes.join(', ')}.`;
}

views.diario = () => {
  const per = state.diaPer || 'mes';
  const rg = rango(per);
  const r = E.resumenGastosDia(state.data, rg.desde, rg.hasta);
  const imp = r.total ? E.impactoGastosDia(state.data, { escenario: state.data.perfil.escenario, hoy: state.hoy, desde: rg.desde, hasta: rg.hasta }) : null;
  const head = pageHead({ crumb: 'Mi dinero', title: 'Gastos del día', sub: 'La tiendita, la cena, la recarga… Registrar cada gasto te muestra cuánto mueve tu plan.', actions: `<button class="btn primary" data-act="gasto-rapido">${icon('plus', 18)} Registrar gasto</button>` });

  if (!(state.data.transacciones || []).some((t) => t.tipo === 'gasto_dia')) {
    return `${head}${tabsDe('diario')}<section class="card">${empty('Aún no registras gastos del día.', 'Cada vez que gastes algo, regístralo aquí en segundos: monto, en qué y listo. Así ves en qué se va tu dinero y cuánto te aleja de quedar libre.', '<button class="btn primary" data-act="gasto-rapido">Registrar mi primer gasto</button>')}</section>`;
  }

  // Sobres con movimiento en su periodo actual.
  const sobres = sobresActivos().map((g) => ({ g, st: E.estadoSobre(state.data, g, state.hoy) })).filter((x) => x.st.ventana && x.st.usado > 0);

  // Lista por día.
  const porDia = new Map();
  for (const t of r.movimientos) { if (!porDia.has(t.fecha)) porDia.set(t.fecha, []); porDia.get(t.fecha).push(t); }
  const nombreSobre = (id) => sobresActivos().find((g) => g.id === id)?.nombre;
  const lista = [...porDia.entries()].map(([f, ts]) => `
    <li class="gd-dia"><div class="gd-dia-h"><strong>${f === state.hoy ? 'Hoy' : fdate(f, true)}</strong><span>${money(ts.reduce((a, t) => a + t.monto, 0))}</span></div>
      <ul class="plain">${ts.map((t) => {
        const [ico, nom] = CAT[t.categoria] || CAT.otro;
        const sob = nombreSobre(t.gastoId);
        return `<li class="gd-item"><button type="button" class="gd-edit" data-act="editar-gasto-dia" data-id="${esc(t.id)}" aria-label="Editar gasto de ${money(t.monto)} en ${esc(nom)}"><span class="cat-ico" aria-hidden="true">${catIcon(t.categoria in CAT ? t.categoria : 'otro')}</span><span class="gd-txt"><strong>${esc(nom)}</strong>${t.nota ? `<small>${esc(t.nota)}</small>` : ''}<small>${sob ? pill(`de ${esc(sob)}`, 'ok') : pill('fuera de plan', 'alerta')}</small></span><span class="num">${money(t.monto)}</span>${icon('chev', 14)}</button><button type="button" class="icon-btn" data-act="borrar-gasto-dia" data-id="${esc(t.id)}" aria-label="Borrar gasto de ${money(t.monto)}">${icon('close', 16)}</button></li>`;
      }).join('')}</ul></li>`).join('');

  return `${head}${tabsDe('diario')}
    <section class="card summary">
      <div class="sum-top"><div><p class="eyebrow">Gastaste ${esc(rg.etiqueta)}</p><p class="big-num">${money(r.total)}</p>
        <p class="muted small">${r.numero} ${r.numero === 1 ? 'gasto' : 'gastos'} · registraste en ${r.diasConRegistro} ${r.diasConRegistro === 1 ? 'día' : 'días'}</p></div>
        ${seg('diaper', per, [['hoy', 'Hoy'], ['semana', '7 días'], ['mes', 'Mes']])}</div>
      <p class="sum-frase ${r.fueraDePlan ? '' : 'ok-t'}">${fraseImpacto(r, imp, rg.etiqueta)}</p>
      <div class="stats">
        ${stat('Fuera de tu plan', money(r.fueraDePlan), r.excesos ? `incluye ${money(r.excesos)} que te pasaste de lo planeado` : 'no estaba planeado', r.fueraDePlan ? 'warn' : 'good', 'Gastos que no estaban en tu plan, más lo que te pasaste de lo planeado (por ejemplo, del súper). Esto sí reduce tu dinero.')}
        ${stat('Dentro de tu plan', money(r.dentroDePlan), 'ya estaba contado', '', 'Gastos que salieron de algo que ya habías planeado. No mueven tu plan mientras no te pases.')}
      </div>
    </section>
    ${sobres.length ? `<section class="card"><div class="card-h"><h2>Tus sobres</h2><span class="muted small">periodo actual</span></div>
      ${sobres.map(({ g, st }) => { const pct = Math.min(100, Math.round((st.usado / Math.max(1, st.planeado)) * 100)); return `<div class="sobre"><div class="row-between"><strong>${esc(g.nombre)}</strong><span class="${st.queda < 0 ? 'danger-t' : ''}">${st.queda >= 0 ? `te quedan ${money(st.queda)}` : `te pasaste ${money(-st.queda)}`}</span></div>
        <div class="bar-track"><span class="bar-fill ${st.queda < 0 ? 'warn' : 'pos'}" style="width:${pct}%"></span></div>
        <p class="tiny">${money(st.usado)} de ${money(st.planeado)} · ${st.ventana.desde ? `del ${fdate(st.ventana.desde)} ` : ''}hasta el ${fdate(st.ventana.hasta, true)}</p></div>`; }).join('')}</section>` : ''}
    <section class="card"><div class="card-h"><h2>En qué se fue</h2></div>
      ${barRows(r.porCategoria.map((c) => ({ etiqueta: `${(CAT[c.categoria] || CAT.otro)[1].split(' (')[0]}`, monto: c.monto })), r.total, { tono: 'pri2', vacio: `No registraste gastos ${rg.etiqueta}.` })}
    </section>
    <section class="card"><div class="card-h"><h2>Tus registros</h2><span class="muted small">${r.numero}</span></div>
      ${r.numero ? `<ul class="plain gd-lista">${lista}</ul>` : `<p class="muted small">No registraste gastos ${esc(rg.etiqueta)}.</p>`}
    </section>`;
};
