/**
 * CERO · Inicio (3 niveles: tu fecha, tu siguiente acción, tus secciones) e Informe de ruta.
 */
import {
  E, state, views, actions, esc, money, signed, fdate, tx, icon, seg, stat, pill, pageHead, tabs,
  planData, totals, periodSeg, balanceStrip, keepScroll, commit, simulados, estadoCorto, ui, MESES_L, tabsDe,
} from './core.js';
import { tarjetaCierre } from './v-cierre.js';
import { alertas, avisosCfg } from './v-alertas.js';
import { porConfirmar } from './v-confirmar.js';


/* ------------------------------ Nivel 1 ------------------------------ */

function hero(p, inf) {
  const d = state.data;
  let eyebrow, fecha, sub, tono, nota = '';
  if (p.cero.estado === 'viable') {
    eyebrow = 'Tu fecha de libertad'; fecha = fdate(p.cero.fecha); tono = 'ok';
    sub = `${p.cero.diasRestantes} días · ${pill('financiada', 'ok')}`;
    nota = `Tus ingresos ${d.perfil.escenario === 'conservador' ? 'confirmados' : 'confirmados y estimados'} alcanzan para todos tus pagos.`;
  } else if (inf && inf.libertad) {
    eyebrow = 'Libre de deudas y con saldo positivo'; fecha = fdate(inf.libertad); tono = 'cond';
    sub = `${inf.diasParaLibertad} días · ${pill('condicionada', 'alerta')}`;
    nota = `Si consigues temporalmente hasta <strong>${money(inf.puente)}</strong>${inf.puenteDesde ? ` entre el ${fdate(inf.puenteDesde)} y el ${fdate(inf.puenteHasta)}` : ''} y lo repones con tus ingresos.`;
  } else {
    eyebrow = 'Fecha de libertad'; fecha = 'Aún sin fecha'; tono = 'neutro';
    sub = pill(estadoCorto(p.cero.estado), 'neutro');
    nota = inf && inf.sigueNegativoAlFinal
      ? `Con tus datos actuales el saldo no vuelve a ser positivo (al ${fdate(inf.finHorizonte.fecha)}: ${signed(inf.finHorizonte.saldo)}). Hace falta más ingreso o menos gasto.`
      : tx(p.cero.mensaje);
  }
  let hitos = '';
  if (inf && inf.deudaCero) {
    const pts = [{ f: inf.hoy, t: 'Hoy', s: signed(inf.saldoHoy), c: '' }];
    if (inf.condicionada) pts.push({ f: inf.critico.fecha, t: 'Punto crítico', s: fdate(inf.critico.fecha), c: 'warn' });
    if (inf.saldoPositivoDesde && inf.saldoPositivoDesde !== inf.hoy) pts.push({ f: inf.saldoPositivoDesde, t: 'Saldo positivo', s: fdate(inf.saldoPositivoDesde), c: 'ok' });
    pts.push({ f: inf.deudaCero, t: 'Deuda en cero', s: fdate(inf.deudaCero), c: 'ok' });
    pts.sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : 0));
    hitos = `<ol class="mini-tl" aria-label="Tu ruta">${pts.map((x) => `<li class="${x.c}"><span class="dot"></span><b>${x.t}</b><small>${x.s}</small></li>`).join('')}</ol>`;
  }
  return `<section class="hero ${tono}" aria-label="Tu fecha de libertad">
    <div class="hero-main">
      <p class="hero-eyebrow">${eyebrow}</p>
      <p class="hero-date">${fecha}</p>
      <p class="hero-sub">${sub}</p>
      <p class="hero-note">${nota}</p>
      ${hitos}
    </div>
    <div class="hero-stats">
      ${stat('Tienes hoy <button type="button" class="mini-edit" data-act="editar-saldo">Cambiar</button>', money(p.liquidoHoy), 'efectivo y cuentas', '', 'El dinero en efectivo y en tus cuentas que registraste, más lo que entró y salió hasta hoy según tu plan.')}
      ${stat('Puedes gastar hoy', money(p.libreHoy), p.libreHoy === 0 ? 'si gastas, después te faltará' : 'sin afectar tus pagos', p.libreHoy === 0 ? 'warn' : 'good', 'Lo que puedes gastar hoy sin que después te falte dinero para tus pagos, tus gastos de vida y tu reserva.')}
      ${stat('Te falta por pagar', money(p.deudaPendiente), `${(state.data.deudas || []).filter((x) => !x.archivado).length} deudas activas`)}
    </div>
  </section>`;
}

/** Semáforo y frase en palabras sencillas (vista sencilla). */
function heroSencillo(p, inf) {
  let luz, frase, detalle, fecha = '', boton = '';
  const faltanDatos = [
    [!state.data.deudas.some((x) => !x.archivado), 'tus deudas'],
    [!state.data.ingresos.some((x) => !x.archivado), 'tus ingresos'],
    [!state.data.gastos.some((x) => !x.archivado), 'tus gastos'],
  ].filter((x) => x[0]).map((x) => x[1]);
  if (p.cero.estado === 'viable') {
    luz = 'verde'; frase = 'Vas bien.'; fecha = fdate(p.cero.fecha);
    detalle = `Quedas libre de deudas el <strong>${fdate(p.cero.fecha)}</strong>, en ${p.cero.diasRestantes} días. Te alcanza para todos tus pagos.`;
  } else if (inf && inf.libertad && inf.condicionada) {
    const [y, m] = inf.puenteDesde.split('-').map(Number);
    luz = 'amarillo'; frase = 'Vas a llegar, pero hay un momento difícil.'; fecha = fdate(inf.libertad);
    detalle = `En ${MESES_L[m - 1].toLowerCase()} de ${y} te van a faltar <strong>${money(inf.puente)}</strong>. Si consigues ese dinero y lo repones después, quedas libre de deudas el <strong>${fdate(inf.libertad)}</strong>.`;
    boton = '<a class="btn primary" href="#misiones">Ver cómo juntarlo</a>';
  } else if (inf && inf.libertad) {
    luz = 'verde'; frase = 'Vas bien.'; fecha = fdate(inf.libertad);
    detalle = `Quedas libre de deudas y con saldo positivo el <strong>${fdate(inf.libertad)}</strong>.`;
  } else if (faltanDatos.length) {
    luz = 'gris'; frase = 'Faltan datos para calcular tu fecha.';
    detalle = `Agrega ${faltanDatos.join(', ').replace(/, ([^,]*)$/, ' y $1')} para saber cuándo quedas libre.`;
    boton = `<a class="btn primary" href="#${!state.data.deudas.some((x) => !x.archivado) ? 'deudas' : !state.data.ingresos.some((x) => !x.archivado) ? 'ingresos' : 'vida'}">Agregar ahora</a>`;
  } else if (p.cero.estado === 'incompleta') {
    luz = 'gris'; frase = 'Falta un dato en alguna deuda.';
    detalle = 'Hay una deuda sin número de pagos, sin fecha final o una tarjeta cuyo pago no alcanza a cubrir los intereses.';
    boton = '<a class="btn primary" href="#deudas">Revisar mis deudas</a>';
  } else {
    luz = 'rojo'; frase = 'Con tus números de hoy no alcanzas a quedar libre.';
    detalle = 'Gastas y pagas más de lo que ganas. Revisa tus gastos o suma ingresos para que aparezca tu fecha.';
    boton = '<a class="btn primary" href="#vida">Revisar mis gastos</a>';
  }
  const nombre = (state.data.perfil.nombre || '').split(' ')[0];
  // Lo más importante según el color: verde → tu fecha; amarillo → cuánto te falta y cuándo; rojo/gris → qué hacer.
  let grande = '';
  if (luz === 'amarillo' && inf) {
    const [y, m] = inf.puenteDesde.split('-').map(Number);
    grande = `<p class="hero-eyebrow">Te falta en ${MESES_L[m - 1].toLowerCase()} ${y}</p><p class="hero-date warn-num">${money(inf.puente)}</p>
      <p class="hero-note big">Si lo consigues y lo repones después, quedas libre de deudas el <strong>${fecha}</strong>.</p>`;
  } else if (fecha) {
    grande = `<p class="hero-eyebrow">Quedas libre de deudas el</p><p class="hero-date">${fecha}</p><p class="hero-note big">${detalle.replace(/^Quedas libre de deudas[^.]*\.\s*/, '') || 'Te alcanza para todos tus pagos.'}</p>`;
  } else {
    grande = `<p class="hero-note big">${detalle}</p>`;
  }
  return `<section class="hero simple luz-${luz}" aria-label="Cómo vas">
    <div class="hero-main">
      <p class="hero-hola">${nombre ? `Hola, ${esc(nombre)} · ` : ''}${fdate(state.hoy, true)}</p>
      <p class="semaforo"><span class="foco"></span>${frase}</p>
      ${grande}
      ${boton ? `<div class="hero-cta">${boton}</div>` : ''}
    </div>
    <div class="hero-stats uno">
      ${stat('Tienes hoy <button type="button" class="mini-edit" data-act="editar-saldo">Cambiar</button>', money(p.liquidoHoy), '', '', 'El dinero en efectivo y en tus cuentas que registraste, más lo que entró y salió hasta hoy según tu plan. Si no coincide con lo que tienes, toca Cambiar.')}
    </div>
  </section>`;
}

/* ------------------------------ Nivel 2 ------------------------------ */

function siguienteAccion(p, max = 4) {
  const d = state.data;
  const items = [];
  const pend = E.pendingPayments(d, state.hoy);
  if (pend.length) {
    const tot = pend.reduce((a, x) => a + x.monto, 0);
    items.push({ ic: 'check', tono: 'alerta', t: `${pend.length} ${pend.length === 1 ? 'pago por confirmar' : 'pagos por confirmar'}`, s: `${money(tot)} que ya debieron pagarse. Confírmalos para que tu plan siga a la realidad.`, b: `<button class="btn primary sm" data-act="confirmar-pagos">Confirmar</button>` });
  }
  const gpc = porConfirmar();
  if (gpc.length) {
    items.push({ ic: 'check', tono: 'alerta', t: `${gpc.length} ${gpc.length === 1 ? 'gasto por confirmar' : 'gastos por confirmar'}`, s: `${gpc.slice(0, 3).map((x) => esc(x.nombre)).join(', ')}${gpc.length > 3 ? '…' : ''}: ya llegó su fecha. Dinos si se hizo y por cuánto.`, b: '<a class="btn primary sm" href="#alertas">Confirmar</a>' });
  }
  const pronto = alertas().filter((a) => a.nivel === 'pronto');
  if (pronto.length) {
    const a = pronto[0];
    items.push({ ic: 'bell', tono: a.alcanza === false ? 'alerta' : 'neutro', t: `${a.dias === 1 ? 'Mañana' : `En ${a.dias} días`} pagas ${esc(a.alias)}: ${money(a.monto)}`, s: `${pronto.length > 1 ? `Y ${pronto.length - 1} ${pronto.length - 1 === 1 ? 'pago más' : 'pagos más'} en los próximos ${avisosCfg().anticipacion} días. ` : ''}${a.alcanza === false ? 'Ese día tu proyección no alcanza.' : 'Ten el dinero listo para no generar recargos.'}`, b: `<a class="btn sm" href="#alertas">Ver alertas</a>` });
  }
  const pf = p.primerFaltante;
  const activa = (d.misiones || []).find((m) => ['aceptada', 'en_progreso', 'reprogramada'].includes(m.estado));
  if (pf) {
    items.push({ ic: 'alert', tono: 'alerta', t: `Faltan ${money(pf.montoEpisodio)} para el ${fdate(pf.fecha, true)}`, s: `Causa: ${pf.causas.map((c) => esc(c.etiqueta)).join(', ') || 'salidas programadas'}.`, b: `<a class="btn sm" href="#misiones">${activa ? 'Ver mi reto' : 'Cómo juntarlo'}</a>` });
  }
  const faltaDiag = [
    [!Number.isInteger(d.perfil.saldoInicial), 'Registra tu saldo de hoy', '#perfil'],
    [!d.deudas.some((x) => !x.archivado), 'Agrega tus deudas', '#deudas'],
    [!d.ingresos.some((x) => !x.archivado), 'Agrega tus ingresos', '#ingresos'],
    [!d.gastos.some((x) => !x.archivado), 'Agrega tu presupuesto de vida', '#vida'],
  ].filter((x) => x[0]);
  if (faltaDiag.length) items.push({ ic: 'report', tono: 'neutro', t: 'Completa tu diagnóstico', s: faltaDiag.map((x) => x[1]).join(' · '), b: `<a class="btn sm" href="${faltaDiag[0][2]}">Continuar</a>` });
  if (state.modo === 'real' && (d.deudas.length || d.ingresos.length)) {
    const dias = d.ultimoRespaldo ? E.daysBetween(d.ultimoRespaldo, state.hoy) : null;
    if (dias === null || dias > 7) items.push({ ic: 'backup', tono: 'neutro', t: 'Respalda tus datos', s: dias === null ? 'Aún no tienes respaldo. Tus datos viven solo en este navegador.' : `Tu último respaldo fue hace ${dias} días.`, b: `<button class="btn sm" data-act="exportar">Respaldar</button>` });
  }
  const lista = (state.metas?.metas || []).find((r) => r.fecha && r.dias === 0 && !r.programada);
  if (lista) items.push({ ic: 'target', tono: 'ok', t: `Ya puedes comprar ${esc(lista.nombre)}`, s: `${money(lista.monto)} de contado sin poner en riesgo tus pagos.`, b: `<a class="btn sm" href="#metas">Ver meta</a>` });
  const sims = (d.creditos || []).filter((c) => c.simular && !c.archivado);
  if (sims.length) items.push({ ic: 'loan', tono: 'alerta', t: 'Simulación de préstamo activa', s: `Tu plan incluye ${sims.map((c) => esc(c.proveedor)).join(', ')}. Es dinero prestado, no ingreso.`, b: `<a class="btn sm" href="#prestamos">Revisar</a>` });
  if (!items.length) items.push({ ic: 'check', tono: 'ok', t: 'Todo en orden', s: 'No hay pagos pendientes ni meses en que te falte dinero. Revisa tus pagos una vez por semana.', b: `<a class="btn sm" href="#agenda">Ver agenda</a>` });
  return `<section class="card" aria-labelledby="sig-t"><div class="card-h"><h2 id="sig-t">Lo que te toca hacer</h2></div>
    <ul class="actions-list">${items.slice(0, max).map((x) => `<li class="act-i ${x.tono}"><span class="act-ico">${icon(x.ic)}</span><div class="act-txt"><p class="act-t">${x.t}</p><p class="act-s">${x.s}</p></div><div class="act-b">${x.b}</div></li>`).join('')}</ul></section>`;
}

/* ------------------------------ Nivel 3 ------------------------------ */

function secciones(p, inf) {
  const t = E.sectionTotals(planData(), state.hoy, 'mes');
  const prox = p.proximoVencimiento;
  const meta = (state.metas?.metas || [])[0];
  const card = (href, ic, titulo, valor, linea) => `<a class="sec-card" href="${href}"><span class="sec-ico">${icon(ic)}</span><span class="sec-t">${titulo}</span><span class="sec-v">${valor}</span><span class="sec-s">${linea}</span></a>`;
  return `<section aria-label="Tus secciones"><div class="sec-grid">
    ${card('#ingresos', 'wallet', t.balance.queda < 0 ? 'Te falta al mes' : 'Te queda al mes', `${t.balance.queda < 0 ? '−' : '+'}${money(Math.abs(t.balance.queda))}`, `Ganas ${money(t.balance.ingresos)}, gastas ${money(t.balance.gastos)} y pagas ${money(t.balance.deudas)} de deudas`)}
    ${card('#deudas', 'debt', 'Te falta por pagar', money(p.deudaPendiente), prox ? `Tu próximo pago: ${esc(prox.etiqueta.replace(/^Pago /, ''))}, el ${fdate(prox.fecha)}` : 'Sin pagos próximos')}
    ${card('#agenda', 'calendar', 'Tu día más difícil', inf?.condicionada ? signed(inf.critico.saldo) : 'Te alcanza', inf?.condicionada ? `El ${fdate(inf.critico.fecha)} es cuando menos dinero tendrías` : 'Tu saldo se mantiene positivo')}
    ${card('#metas', 'target', 'Tu próxima compra', meta ? (meta.fecha ? fdate(meta.fecha) : 'Fuera de proyección') : 'Sin metas', meta ? `${esc(meta.nombre)} · ${money(meta.monto)}` : 'Agrega lo que quieres comprar')}
  </div></section>`;
}

/** Gráfico SVG del saldo proyectado (por cubetas si el horizonte es largo). */
export function chart(p) {
  const futuros = p.dias.filter((d) => d.fecha >= p.hoy);
  if (futuros.length < 2) return '<p class="muted">Sin datos suficientes.</p>';
  const tam = Math.ceil(futuros.length / 120);
  const pts = [];
  for (let i = 0; i < futuros.length; i += tam) {
    const grupo = futuros.slice(i, i + tam);
    const peor = grupo.reduce((a, b) => (b.minIntradia < a.minIntradia ? b : a));
    pts.push({ f: grupo[0].fecha, v: peor.minIntradia, falt: grupo.some((g) => g.faltante > 0) });
  }
  const W = 640, H = 170, pad = 8;
  const vals = pts.map((x) => x.v).concat([0, p.reserva]);
  const max = Math.max(...vals), min = Math.min(...vals), rng = max - min || 1;
  const X = (i) => pad + (i * (W - 2 * pad)) / (pts.length - 1);
  const Y = (v) => pad + ((max - v) * (H - 2 * pad)) / rng;
  const line = pts.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(x.v).toFixed(1)}`).join(' ');
  const area = `${line} L${X(pts.length - 1).toFixed(1)},${Y(Math.max(min, 0)).toFixed(1)} L${X(0).toFixed(1)},${Y(Math.max(min, 0)).toFixed(1)} Z`;
  const bars = pts.map((x, i) => (x.falt ? `<rect x="${(X(i) - W / pts.length / 2).toFixed(1)}" y="0" width="${(W / pts.length + 0.5).toFixed(1)}" height="${H}" class="ch-red"/>` : '')).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Saldo proyectado del ${fdate(pts[0].f)} al ${fdate(pts.at(-1).f)}. Mínimo ${money(min)}.">
    ${bars}<path d="${area}" class="ch-area"/>
    <line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" class="ch-zero"/>
    ${p.reserva ? `<line x1="0" x2="${W}" y1="${Y(p.reserva)}" y2="${Y(p.reserva)}" class="ch-res"/>` : ''}
    <path d="${line}" class="ch-line"/>
  </svg>
  <div class="ch-legend"><span>${fdate(pts[0].f)}</span><span>mín. ${signed(Math.min(...pts.map((x) => x.v)))}</span><span>${fdate(pts.at(-1).f)}</span></div>`;
}

function supuestos() {
  const d = state.data;
  return `<section class="card" aria-labelledby="sup-t"><div class="card-h"><h2 id="sup-t">Supuestos del cálculo</h2></div>
    <div class="levers">
      <div class="lever"><span>Ingresos que cuentan</span>${seg('escenario', d.perfil.escenario, [['conservador', 'Solo ingresos seguros'], ['probable', 'Incluir posibles']])}</div>
      <div class="lever"><span>Presupuesto de vida</span>${seg('nivel', d.perfil.nivelPresupuesto, [['habitual', 'Como siempre'], ['optimizado', 'Ahorrando'], ['intensivo', 'Gastar lo mínimo']])}</div>
    </div>
    <p class="tiny">Cada pago se hace completo y en su fecha. Los ingresos potenciales nunca cuentan como seguros. ${simulados().length ? '<strong>Incluye un préstamo simulado.</strong>' : 'Sin préstamos nuevos.'}</p></section>`;
}

views.inicio = () => {
  const p = state.proj;
  if (!p || !p.ok) return `${pageHead({ crumb: 'Inicio', title: 'Tu resumen' })}<div class="card">${esc(p?.error || 'Falta información para proyectar.')} <a class="btn" href="#perfil">Completar perfil</a></div>`;
  const inf = E.freedomReport(planData(), p);
  const nombre = (state.data.perfil.nombre || '').split(' ')[0];
  return `
    <div class="vista-inicio" role="group" aria-label="Cómo quieres ver tu información"><span>Ver:</span>${seg('vista', state.vista, [['sencilla', 'Sencilla'], ['detallada', 'Detallada']], 'aria-label="Tipo de vista"')}</div>
    <div class="det">${pageHead({ crumb: fdate(state.hoy, true), title: nombre ? `Hola, ${esc(nombre)}` : 'Tu resumen', sub: 'Tu ruta para quedar sin deudas, calculada con tus datos.', actions: '<a class="btn ghost sm" href="#informe">Cómo se calcula</a>' })}</div>
    <h1 class="sen sr-only">${nombre ? `Hola, ${esc(nombre)}` : 'Tu resumen'}</h1>
    ${tabsDe('inicio')}
    ${state.cambio ? `<div class="toast" role="status"><strong>Qué cambió:</strong> ${esc(state.cambio.texto)} <button class="link" data-act="cerrar-cambio" aria-label="Cerrar">×</button></div>` : ''}
    ${tarjetaCierre()}
    <div class="sen">${heroSencillo(p, inf)}${siguienteAccion(p, 3)}</div>
    <div class="det">${hero(p, inf)}</div>
    <a class="card consulta-atajo" href="#consulta"><span><strong>¿Cómo vas a estar en una fecha?</strong><br><span class="muted small">Elige un día y ve cuánto pagas hasta entonces y con cuánto llegas.</span></span><span class="btn">Consultar</span></a>
    <div class="grid-2 det">
      ${siguienteAccion(p)}
      <section class="card" aria-labelledby="ch-t"><div class="card-h"><h2 id="ch-t">Saldo proyectado</h2><a class="link small" href="#agenda">Mes a mes</a></div>${chart(p)}<p class="tiny">Franjas naranjas: días en que te falta dinero. Línea punteada: tu reserva.</p></section>
    </div>
    ${secciones(p, inf)}
    <div class="det">${supuestos()}</div>
    <p class="sen tiny center">¿Quieres ver tablas, gráficas y cómo se calcula todo? Cambia a <button class="link" data-act="set-vista" data-v="detallada">vista detallada</button>.</p>`;
};

/* ------------------------------ Informe ------------------------------ */

function informe(r) {
  if (!r || !r.deudasActivas) return '<div class="card"><p>Agrega al menos una deuda para generar tu informe.</p></div>';
  const neg = signed;
  const item = (n, t, v, nota = '', tono = '') => `<li class="inf-i ${tono}"><span class="inf-n">${n}</span><div><p class="inf-t">${t}</p><p class="inf-v">${v}</p>${nota ? `<p class="inf-x">${nota}</p>` : ''}</div></li>`;
  const pasos = [item(1, 'Hoy', `${money(r.saldoHoy)} disponibles`, `${r.deudasActivas} deudas activas · ${money(r.deudaPendiente)} en cuotas por pagar`)];
  if (r.condicionada) {
    pasos.push(item(2, 'Punto más crítico', `${neg(r.critico.saldo)} el ${fdate(r.critico.fecha, true)}`, 'El día en que más dinero te faltaría si pagas todo en fecha.', 'warn'));
    pasos.push(item(3, 'Dinero que necesitas conseguir', `Hasta ${money(r.puente)}`, r.puenteDesde ? `Del ${fdate(r.puenteDesde)} al ${fdate(r.puenteHasta || r.finHorizonte.fecha)}${r.reserva ? `, incluye tu reserva de ${money(r.reserva)}` : ''}. Cúbrelo con ingresos extra (Retos para juntar dinero) o prueba un préstamo para ver cuánto te cuesta.` : '', 'warn'));
  } else {
    pasos.push(item(2, 'Punto más bajo', `${neg(r.critico.saldo)} el ${fdate(r.critico.fecha)}`, 'Tus ingresos alcanzan en todas las fechas.', 'ok'));
  }
  pasos.push(item(pasos.length + 1, 'Deuda en cero', r.sinFin ? 'Sin fecha' : fdate(r.deudaCero, true), r.sinFin ? 'Hay deudas sin número de pagos, sin fecha final o tarjetas que no alcanzan a bajar.' : `Ese día tu saldo queda en ${neg(r.saldoUltimaCuota)}${r.saldoUltimaCuota < 0 ? ' (aún debes el dinero que conseguiste)' : ''}.`));
  pasos.push(item(pasos.length + 1, 'Saldo positivo desde', r.saldoPositivoDesde ? (r.saldoPositivoDesde === r.hoy ? 'Hoy' : fdate(r.saldoPositivoDesde, true)) : 'No dentro de la proyección', r.saldoPositivoDesde ? 'Desde ese día ya no te falta dinero y tu reserva queda completa.' : 'Tus gastos y pagos superan tus ingresos.', r.saldoPositivoDesde ? 'ok' : 'warn'));
  if (r.libertad) pasos.push(item(pasos.length + 1, 'Tu fecha de libertad', `${fdate(r.libertad, true)} · en ${r.diasParaLibertad} días`, 'Sin deudas y con saldo positivo, sin necesidad de más préstamos.', 'ok big'));
  if (r.ritmoDespues !== null) pasos.push(item(pasos.length + 1, 'Después', `${r.ritmoDespues >= 0 ? '+' : '−'}${money(Math.abs(r.ritmoDespues))} al mes`, `Lo que tu saldo ${r.ritmoDespues >= 0 ? 'crece' : 'baja'} cada mes ya sin deudas. Al ${fdate(r.finHorizonte.fecha)}: ${neg(r.finHorizonte.saldo)}.`));
  return `<ol class="inf">${pasos.join('')}</ol>`;
}

views.informe = () => {
  const p = state.proj;
  if (!p || !p.ok) return views.inicio();
  const r = E.freedomReport(planData(), p);
  const t = totals();
  return `
    ${pageHead({ crumb: 'Inicio', title: 'Cómo se calcula tu fecha', sub: 'Qué pasa con tu dinero desde hoy hasta quedar libre, paso por paso.' })}
    ${tabsDe('informe')}
    <div class="grid-2 wide-left">
      <section class="card"><div class="card-h"><h2>Tu ruta en 7 puntos</h2></div>${informe(r)}
        <p class="tiny">Supuestos: cada pago completo y en fecha, sin intereses extra salvo tarjetas revolventes; lo que falte se consigue temporalmente y se repone. Escenario ${esc(state.data.perfil.escenario)}, presupuesto ${esc(state.data.perfil.nivelPresupuesto)}${simulados().length ? ', con préstamo simulado' : ', sin préstamos nuevos'}.</p></section>
      <div>
        <section class="card"><div class="card-h"><h2>Tu plan en totales</h2></div>${periodSeg(t)}${balanceStrip(t)}<p class="tiny">Plan del periodo sin contar tu saldo de hoy.</p></section>
        ${p.excluidos.length ? `<section class="card"><div class="card-h"><h2>No incluidos</h2></div><ul class="plain">${p.excluidos.map((x) => `<li class="row-between"><span>${esc(x.fuente)} ${pill(esc(x.certeza))}</span><span>${money(x.monto)}</span></li>`).join('')}</ul><p class="tiny">Los ingresos potenciales nunca se cuentan como seguros.</p></section>` : ''}
        ${p.advertencias.length ? `<section class="card warn-card"><div class="card-h"><h2>Datos que faltan y supuestos</h2></div><ul class="plain">${p.advertencias.map((a) => `<li>${tx(a)}</li>`).join('')}</ul></section>` : ''}
      </div>
    </div>`;
};

/* ------------------------------ Acciones ------------------------------ */

actions['set-escenario'] = (b) => keepScroll(() => { state.data.perfil.escenario = b.dataset.v; commit('cambiar_escenario'); });
actions['set-nivel'] = (b) => keepScroll(() => { state.data.perfil.nivelPresupuesto = b.dataset.v; commit('cambiar_nivel_presupuesto'); });
actions['cerrar-cambio'] = () => keepScroll(() => { state.cambio = null; ui.render(); });
