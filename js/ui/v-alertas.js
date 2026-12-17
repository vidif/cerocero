/**
 * CERO · Alertas y recordatorios de pago: centro de avisos, anticipación configurable,
 * calendario (.ics y Google Calendar), resumen por WhatsApp y avisos del navegador.
 */
import { E, state, views, actions, ui, esc, money, fdate, icon, stat, pill, pageHead, tabs, empty, seg, keepScroll, commit, notify, tabsDe, openSheet, openDialog, field, rText, closeDialog } from './core.js';
import { buildICS, googleCalendarLink, whatsappText, whatsappLink } from '../ics.js';
import { listaPorConfirmar } from './v-confirmar.js';


export function avisosCfg() {
  const a = state.data?.perfil?.avisos || {};
  return { anticipacion: Number.isInteger(a.anticipacion) ? a.anticipacion : 3, navegador: !!a.navegador, correo: !!a.correo, nivel: ['tranquilo', 'normal', 'pendiente'].includes(a.nivel) ? a.nivel : 'normal', contactos: Array.isArray(a.contactos) ? a.contactos : [] };
}

/** Alertas vigentes (se calculan sobre tus datos reales, sin préstamos simulados). */
export function alertas() {
  if (!state.data?.perfil?.fechaInicial) return [];
  return E.paymentAlerts(state.data, state.proj, { hoy: state.hoy, anticipacion: avisosCfg().anticipacion, horizonteDias: 30 });
}

export const enMarco = () => { try { return window.top !== window.self; } catch { return true; } };

const cuando = (a) => (a.nivel === 'vencido' ? `venció hace ${-a.dias} ${-a.dias === 1 ? 'día' : 'días'}` : a.dias === 0 ? 'hoy' : a.dias === 1 ? 'mañana' : `en ${a.dias} días`);

function fila(a) {
  const tono = { vencido: 'alerta', hoy: 'alerta', pronto: 'neutro', proximo: '' }[a.nivel];
  return `<li class="al-i ${a.nivel}">
    <div class="al-date"><b>${Number(a.fecha.slice(8))}</b><small>${fdate(a.fecha).split(' ')[1]}</small></div>
    <div class="al-txt"><p class="al-t">${esc(a.alias)} ${tono ? pill(cuando(a), tono) : `<span class="muted small">${cuando(a)}</span>`}</p>
      <p class="al-s">${a.nivel === 'vencido' ? `Si no lo has pagado, págalo hoy${a.recargo ? `: el recargo es de ${money(a.recargo)}` : ' para evitar recargos'}. Si ya lo pagaste, confírmalo.` : a.alcanza === false ? '<span class="danger-t">Ese día no te alcanza el dinero: revisa tu reto para juntarlo o mueve gastos.</span>' : a.recargo ? `Recargo si se atrasa: ${money(a.recargo)}.` : 'Con tu proyección, ese día te alcanza.'}</p></div>
    <div class="al-r"><span class="amount">${money(a.monto)}${a.abonado ? `<small class="abono-nota">abonaste ${money(a.abonado)} de ${money(a.total)}</small>` : ''}</span>
      <span class="al-b"><button class="btn xs ${a.nivel === 'vencido' || a.nivel === 'hoy' ? 'primary' : ''}" data-act="pagar" data-id="${esc(a.debtId)}" data-fecha="${a.fecha}" data-monto="${a.monto}">Pagado</button>
      ${a.nivel !== 'vencido' ? `<a class="btn xs ghost" href="${esc(googleCalendarLink(a))}" target="_blank" rel="noopener" aria-label="Agregar a Google Calendar">${icon('calendar', 14)}</a>` : ''}</span></div>
  </li>`;
}

/** Lo primero que se ve: el pago más urgente, grande y con su botón. */
function siguiente(al) {
  const a = al.find((x) => x.nivel === 'vencido') || al[0];
  if (!a) return '';
  const urgente = a.nivel === 'vencido' || a.nivel === 'hoy';
  return `<section class="card next-pay ${urgente ? 'urgente' : ''}" aria-label="Tu próximo pago">
    <p class="eyebrow">${a.nivel === 'vencido' ? 'Pago vencido' : 'Tu próximo pago'}</p>
    <div class="row-between"><div><p class="np-name">${esc(a.alias)}</p><p class="np-when">${fdate(a.fecha, true)} · <strong>${cuando(a)}</strong></p></div>
      <p class="np-amount">${money(a.monto)}${a.abonado ? `<small class="abono-nota">te falta · ya abonaste ${money(a.abonado)}</small>` : ''}</p></div>
    ${a.alcanza === false ? '<p class="small danger-t">Ese día no te alcanza el dinero.</p>' : a.recargo ? `<p class="small muted">Si se atrasa, el recargo es de ${money(a.recargo)}.</p>` : ''}
    <button class="btn primary block" data-act="pagar" data-id="${esc(a.debtId)}" data-fecha="${a.fecha}" data-monto="${a.monto}">Ya lo pagué</button>
  </section>`;
}

/** Contadores: en vista sencilla solo los que tienen algo; en detallada, los cuatro. */
function resumenTiles(s, de, cfg) {
  const tiles = [
    ['Vencidos', s.vencidos, stat('Vencidos', String(s.vencidos), s.recargoEnRiesgo ? `${money(s.recargoEnRiesgo)} en recargos` : 'sin confirmar', s.vencidos ? 'warn' : '')],
    ['Hoy', s.hoy, stat('Hoy', String(s.hoy), s.hoy ? money(de('hoy').reduce((a, x) => a + x.monto, 0)) : 'sin pagos', s.hoy ? 'warn' : '')],
    ['Pronto', s.pronto, stat(`Próximos ${cfg.anticipacion} días`, String(s.pronto), s.pronto ? money(de('pronto').reduce((a, x) => a + x.monto, 0)) : 'sin pagos')],
    ['Sin fondos', s.sinFondos, stat('No te alcanza', String(s.sinFondos), s.sinFondos ? 'pagos sin dinero suficiente' : 'todos alcanzan', s.sinFondos ? 'warn' : 'good')],
  ];
  const conAlgo = tiles.filter((t) => t[1] > 0);
  const sen = conAlgo.length > 1 ? `<section class="card summary sen"><div class="stats">${conAlgo.map((t) => t[2]).join('')}</div></section>` : '';
  return `${sen}<section class="card summary det"><div class="stats four">${tiles.map((t) => t[2]).join('')}</div></section>`;
}

function grupo(titulo, lista, nota = '') {
  if (!lista.length) return '';
  return `<section class="card"><div class="card-h"><h2>${titulo}</h2><span class="muted small">${lista.length} · ${money(lista.reduce((a, x) => a + x.monto, 0))}</span></div>
    ${nota ? `<p class="small muted">${nota}</p>` : ''}<ul class="al-list">${lista.map(fila).join('')}</ul></section>`;
}

views.alertas = () => {
  const cfg = avisosCfg();
  const al = alertas();
  const s = E.alertSummary(al);
  const prim = al.find((x) => x.nivel === 'vencido') || al[0];
  // En vista sencilla el pago destacado arriba no se repite en la lista.
  const de = (k, todos = false) => al.filter((a) => a.nivel === k && (todos || state.vista !== 'sencilla' || a !== prim));
  const proximos = al.filter((a) => a.nivel !== 'vencido' && a.dias <= 7);
  const txt = whatsappText(proximos.length ? proximos : al.slice(0, 6), (f) => fdate(f, true));
  const notifOk = 'Notification' in window && !enMarco();
  const permiso = notifOk ? Notification.permission : 'no';
  return `
    ${pageHead({ crumb: 'Pagos', title: 'Próximos pagos', sub: 'Lo que tienes que pagar y cuándo, con tiempo para no generar recargos.' })}
    ${tabsDe('alertas')}
    ${siguiente(al)}
    ${listaPorConfirmar()}
    <section class="card compartir-card"><div class="row-between"><div><strong>Resumen de tus pagos</strong><p class="small muted">Los de hoy, la semana o el mes, listo para mandarte o mandárselo a quien quieras.</p></div>
      <button class="btn primary" data-act="resumen-pagos">Enviar resumen</button></div></section>
    ${resumenTiles(s, (k) => de(k, true), cfg)}
    ${al.length ? '' : `<div class="card">${empty('Sin pagos en los próximos 30 días.', 'Cuando agregues deudas, aquí verás cada pago con anticipación.')}</div>`}
    ${grupo('Vencidos: confirma o paga hoy', de('vencido'), 'Pagos cuya fecha ya pasó y no marcaste como pagados.')}
    ${grupo('Hoy', de('hoy'))}
    ${grupo(`Próximos ${cfg.anticipacion} días`, de('pronto'))}
    ${grupo('Más adelante (30 días)', de('proximo'))}
    <section class="card row-between"><div><strong>¿Quieres ver enero o más adelante?</strong><p class="small muted">Ve tus pagos de cualquier mes, con totales y lo que te queda de cada deuda.</p></div><a class="btn" href="#pagosmes">Mes a mes</a></section>
    <div class="grid-2">
      <section class="card"><div class="card-h"><h2>${icon('alert', 18)} Cómo te avisamos</h2></div>
        <p class="small"><strong>¿Qué tanto quieres que te avisemos?</strong></p>
        ${seg('nivelaviso', cfg.nivel, [['tranquilo', 'Tranquilo'], ['normal', 'Normal'], ['pendiente', 'Muy pendiente']], 'aria-label="Qué tanto avisarte"')}
        <p class="tiny nivel-txt">${{
          tranquilo: 'Solo el día del pago y el resumen de los lunes.',
          normal: 'Un día antes y el mismo día, más el resumen de los lunes.',
          pendiente: `Desde ${cfg.anticipacion} ${cfg.anticipacion === 1 ? 'día' : 'días'} antes hasta el día del pago, más el resumen de los lunes.`,
        }[cfg.nivel]} Si un pago se te pasa, te preguntamos una sola vez si ya quedó.</p>
        ${cfg.nivel === 'pendiente' ? `<div class="lever"><span>Empezar a avisarme</span>${seg('anticipacion', String(cfg.anticipacion), [['2', '2 días antes'], ['3', '3 días'], ['5', '5 días'], ['7', '7 días']])}</div>` : ''}
        ${bloqueCorreo(cfg)}
        <ul class="plain small">
          <li>${icon('check', 14)} Aviso en todas las pantallas cuando un pago vence hoy o ya venció.</li>
          <li>${icon('check', 14)} Campana arriba con el número de pagos urgentes.</li>
          <li>${icon('check', 14)} Tu siguiente acción en Inicio te recuerda el pago más cercano.</li>
        </ul>
        ${notifOk ? `<div class="notif-box"><p class="small"><strong>Avisos del navegador</strong>: una notificación al día con tus pagos urgentes, cuando abras CERO.</p>
          ${permiso === 'granted' && cfg.navegador ? `<p class="small ok-t">${icon('check', 14)} Activados</p><button class="btn sm ghost" data-act="notif-off">Desactivar</button>` : permiso === 'denied' ? '<p class="small danger-t">Bloqueados en este navegador. Actívalos en la configuración del sitio.</p>' : '<button class="btn sm primary" data-act="notif-on">Activar avisos</button>'}</div>`
        : '<p class="tiny">Los avisos del navegador funcionan en la versión publicada en tu sitio (Netlify) instalada en el teléfono. Aquí usa el calendario o WhatsApp.</p>'}
      </section>
      <section class="card"><div class="card-h"><h2>${icon('calendar', 18)} Llévalo a tu calendario</h2></div>
        <p class="small">Agrega todos tus pagos de los próximos 12 meses a tu calendario, con un aviso ${cfg.anticipacion} ${cfg.anticipacion === 1 ? 'día' : 'días'} antes y otro el mismo día a las 9:00. Así te avisa tu teléfono aunque no abras CERO.</p>
        <div class="stack">
          <button class="btn primary" data-act="descargar-ics">${icon('backup', 18)} Descargar calendario (.ics)</button>
          <button class="btn" data-act="resumen-pagos">Enviar resumen por WhatsApp</button>
        </div>
        <p class="tiny">El archivo .ics se abre con Google Calendar, Calendario de iPhone u Outlook. Si cambias tus deudas, descárgalo de nuevo. También puedes agregar un pago suelto con el ícono de calendario de cada fila.</p>
      </section>
    </div>`;
};

/* ------------------------- Resumen para compartir ------------------------- */

const PERIODOS_RES = [['hoy', 'Hoy', 0], ['semana', 'Esta semana', 6], ['quince', '15 días', 14], ['mes', '30 días', 30]];

/** Texto claro para WhatsApp: vencidos primero, luego por día, con total y aviso si no alcanza. */
export function textoResumen(per = 'semana') {
  const [, nombre, dias] = PERIODOS_RES.find((p) => p[0] === per) || PERIODOS_RES[1];
  const al = alertas();
  const venc = al.filter((a) => a.nivel === 'vencido');
  const prox = al.filter((a) => a.nivel !== 'vencido' && a.dias <= dias);
  const nombreU = (state.data.perfil.nombre || '').split(' ')[0];
  const titulo = per === 'hoy' ? `pagos de hoy (${fdate(state.hoy, true)})` : `pagos de ${nombre.toLowerCase()} (${fdate(state.hoy)} al ${fdate(E.addDays(state.hoy, dias))})`;
  const L = [`*CERO · ${titulo.charAt(0).toUpperCase() + titulo.slice(1)}*${nombreU ? ` — ${nombreU}` : ''}`];
  if (venc.length) {
    L.push('', '⚠️ *Vencidos (pagar cuanto antes):*');
    venc.forEach((a) => L.push(`• ${a.alias}: ${money(a.monto)} (venció el ${fdate(a.fecha)})`));
  }
  if (prox.length) {
    const porDia = new Map();
    prox.forEach((a) => { if (!porDia.has(a.fecha)) porDia.set(a.fecha, []); porDia.get(a.fecha).push(a); });
    for (const [f, xs] of porDia) {
      L.push('', `📅 *${f === state.hoy ? 'Hoy' : f === E.addDays(state.hoy, 1) ? 'Mañana' : fdate(f, true)}*`);
      xs.forEach((a) => L.push(`• ${a.alias}: ${money(a.monto)}${a.alcanza === false ? ' ❗ no alcanza ese día' : ''}`));
    }
  }
  if (!venc.length && !prox.length) L.push('', per === 'hoy' ? '✅ Hoy no hay pagos de deudas.' : `✅ No hay pagos de deudas en ${nombre.toLowerCase()}.`);
  const total = [...venc, ...prox].reduce((a, x) => a + x.monto, 0);
  if (total) L.push('', `*Total: ${money(total)}* en ${venc.length + prox.length} ${venc.length + prox.length === 1 ? 'pago' : 'pagos'}`);
  if (state.proj?.ok) L.push(`Dinero hoy: ${money(state.proj.liquidoHoy)}`);
  if (prox.some((a) => a.alcanza === false)) L.push('❗ Hay pagos en los que no alcanza el dinero: hay que prever.');
  L.push('', 'Pagar a tiempo evita recargos.');
  return L.join('\n');
}

const telWa = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length === 10 ? `52${d}` : d; };
const linkWa = (txt, tel = '') => `https://wa.me/${tel ? telWa(tel) : ''}?text=${encodeURIComponent(txt)}`;

actions['resumen-pagos'] = () => {
  const per = state.resumenPer || 'semana';
  const txt = textoResumen(per);
  const cfg = avisosCfg();
  openSheet('Resumen de pagos', `
    <div class="chips res-chips">${PERIODOS_RES.map(([k, l]) => `<button type="button" class="chip ${k === per ? 'on' : ''}" data-act="resumen-per" data-v="${k}">${l}</button>`).join('')}</div>
    <pre class="res-preview">${esc(txt.replace(/\*/g, ''))}</pre>
    <div class="stack">
      ${cfg.contactos.map((c) => `<a class="btn primary" href="${esc(linkWa(txt, c.tel))}" target="_blank" rel="noopener">Enviar a ${esc(c.nombre)}</a>`).join('')}
      <a class="btn ${cfg.contactos.length ? '' : 'primary'}" href="${esc(linkWa(txt))}" target="_blank" rel="noopener">Enviar por WhatsApp (elegir a quién)</a>
      <div class="row-wrap"><button type="button" class="btn ghost" data-act="resumen-copiar">Copiar texto</button>${'share' in navigator ? '<button type="button" class="btn ghost" data-act="resumen-compartir">Compartir…</button>' : ''}</div>
    </div>
    <p class="eyebrow">A quién se lo mandas seguido</p>
    ${cfg.contactos.length ? `<ul class="plain">${cfg.contactos.map((c) => `<li class="row-between"><span>${esc(c.nombre)} <span class="muted small">${esc(c.tel)}</span></span><button type="button" class="link danger-t" data-act="resumen-quitar" data-id="${esc(c.id)}">Quitar</button></li>`).join('')}</ul>` : '<p class="small muted">Guarda el WhatsApp de tu pareja o de quien te ayude, para mandárselo con un toque.</p>'}
    ${cfg.contactos.length < 3 ? '<button type="button" class="btn sm" data-act="resumen-contacto">+ Agregar contacto</button>' : ''}`, { eyebrow: 'Pagos' });
};
actions['resumen-per'] = (b) => { state.resumenPer = b.dataset.v; actions['resumen-pagos'](); };
actions['resumen-copiar'] = async () => {
  const txt = textoResumen(state.resumenPer || 'semana');
  try { await navigator.clipboard.writeText(txt); await notify('Resumen copiado. Pégalo donde quieras.'); }
  catch { await notify('No se pudo copiar automáticamente. Mantén presionado el texto del resumen para copiarlo.'); }
};
actions['resumen-compartir'] = async () => {
  try { await navigator.share({ title: 'Resumen de pagos', text: textoResumen(state.resumenPer || 'semana') }); } catch { /* cancelado */ }
};
actions['resumen-contacto'] = () => openDialog('Agregar contacto', `
  ${field({ name: 'nombre', label: 'Nombre', type: 'text', required: true, placeholder: 'Por ejemplo: Yaneth' })}
  ${field({ name: 'tel', label: 'WhatsApp (10 dígitos)', type: 'text', required: true, placeholder: '667 123 4567', help: 'Número de México a 10 dígitos. Si es de otro país, escríbelo con su clave.' })}`,
(fd, errs) => {
  const nombre = rText(fd, 'nombre', errs, true);
  const tel = String(fd.get('tel') || '').trim();
  const dig = tel.replace(/\D/g, '');
  if (dig.length < 10 || dig.length > 15) errs.tel = 'Escribe un número válido (10 dígitos en México).';
  if (Object.keys(errs).length) return false;
  const cfg = avisosCfg();
  state.data.perfil.avisos = { ...(state.data.perfil.avisos || {}), contactos: [...cfg.contactos, { id: `c${Date.now().toString(36)}`, nombre, tel }].slice(0, 3) };
  commit('contacto_resumen', { nombre });
  setTimeout(() => actions['resumen-pagos'](), 0);
}, { submitLabel: 'Guardar' });
actions['resumen-quitar'] = (b) => {
  const cfg = avisosCfg();
  state.data.perfil.avisos = { ...(state.data.perfil.avisos || {}), contactos: cfg.contactos.filter((c) => c.id !== b.dataset.id) };
  commit('quitar_contacto_resumen', {});
  setTimeout(() => actions['resumen-pagos'](), 0);
};

/* ------------------------------ Acciones ------------------------------ */

function guardarCfg(cambios) {
  state.data.perfil.avisos = { ...avisosCfg(), ...cambios };
  commit('configurar_avisos', cambios);
}

actions['set-anticipacion'] = (b) => keepScroll(() => guardarCfg({ anticipacion: Number(b.dataset.v) }));
actions['set-nivelaviso'] = (b) => keepScroll(() => guardarCfg({ nivel: b.dataset.v }));

/** Avisos por correo: el servidor manda un correo a las 8:00 am cuando hay pagos de hoy, vencidos o cercanos. */
function bloqueCorreo(cfg) {
  if (state.modo !== 'real' || !state.cuenta) return `<div class="aviso-correo"><p class="small"><strong>${icon('mail', 15)} Avisos por correo</strong>: entra con tu cuenta para recibir tus pagos en tu correo.</p></div>`;
  return `<div class="aviso-correo ${cfg.correo ? 'on' : ''}">
    <div class="row-between"><p class="small"><strong>${icon('mail', 15)} Avisarme por correo</strong></p>
      <button type="button" class="switch ${cfg.correo ? 'on' : ''}" role="switch" aria-checked="${cfg.correo}" data-act="aviso-correo" aria-label="Avisarme por correo"><span></span></button></div>
    <p class="tiny">${cfg.correo
      ? `Activado. Los correos llegan a las 8:00 am${state.cuenta.correo ? ` a <strong>${esc(state.cuenta.correo)}</strong>` : ' a tu correo registrado'}, según el nivel que elegiste arriba. El día 1 de cada mes, además, tu cierre del mes. <button type="button" class="link" data-act="cambiar-correo">Cambiar correo</button>`
      : 'Te llega un correo a las 8:00 am según el nivel que elijas arriba, solo los días que tengas algo que pagar.'}</p>
  </div>`;
}
actions['aviso-correo'] = () => {
  const cfg = avisosCfg();
  state.data.perfil.avisos = { ...(state.data.perfil.avisos || {}), correo: !cfg.correo };
  commit('aviso_correo', { mensaje: !cfg.correo ? 'Listo: te avisaremos por correo.' : 'Avisos por correo apagados.' });
};

actions['descargar-ics'] = async () => {
  const fin = E.addMonthsClamped(state.hoy, 12);
  const pagadas = E.paidKeys(state.data);
  const abonos = E.abonosCuotas(state.data);
  const pagos = [];
  for (const d of state.data.deudas.filter((x) => !x.archivado)) {
    for (const c of E.debtInstallments(d, state.hoy, fin)) if (!pagadas.has(`${d.id}|${c.fecha}`)) pagos.push({ debtId: d.id, alias: d.alias, fecha: c.fecha, monto: c.monto - (abonos.get(`${d.id}|${c.fecha}`) || 0), recargo: d.recargo || null });
  }
  if (!pagos.length) { await notify('No hay pagos próximos para agregar.'); return; }
  const ics = buildICS(pagos.slice(0, 500), { anticipacion: avisosCfg().anticipacion, stamp: new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z' });
  let ok = false;
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    a.download = `cero-pagos-${state.hoy}.ics`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    ok = !enMarco();
  } catch { /* descarga bloqueada */ }
  if (!ok) await notify(`Se prepararon ${pagos.length} pagos. Si no se descargó el archivo (aquí dentro de Claude las descargas están bloqueadas), ábrelo desde tu versión de Netlify, o agrega cada pago con el ícono de calendario.`);
};

actions['notif-on'] = async () => {
  try {
    const r = await Notification.requestPermission();
    if (r === 'granted') { guardarCfg({ navegador: true }); revisarAvisos(true); } else ui.render();
  } catch { await notify('Este navegador no permite avisos.'); }
};
actions['notif-off'] = () => guardarCfg({ navegador: false });

/** Una notificación del navegador al día con los pagos urgentes (si el usuario la activó). */
export function revisarAvisos(forzar = false) {
  try {
    const cfg = avisosCfg();
    if (!cfg.navegador || !('Notification' in window) || Notification.permission !== 'granted' || enMarco()) return;
    const clave = `cero.notif.${state.modo}.${state.hoy}`;
    if (!forzar && localStorage.getItem(clave)) return;
    const al = alertas().filter((a) => a.nivel !== 'proximo');
    if (!al.length) return;
    const s = E.alertSummary(al);
    const titulo = s.vencidos ? `CERO: ${s.vencidos} ${s.vencidos === 1 ? 'pago vencido' : 'pagos vencidos'}` : s.hoy ? `CERO: hoy pagas ${al.find((a) => a.nivel === 'hoy').alias}` : `CERO: ${al.length} ${al.length === 1 ? 'pago próximo' : 'pagos próximos'}`;
    const cuerpo = al.slice(0, 4).map((a) => `${a.alias} · ${E.formatMoney(a.monto)} · ${cuando(a)}`).join('\n');
    const opts = { body: cuerpo, icon: 'icons/icon-192.png', tag: 'cero-pagos' };
    navigator.serviceWorker?.getRegistration?.().then((r) => (r ? r.showNotification(titulo, opts) : new Notification(titulo, opts))).catch(() => new Notification(titulo, opts));
    localStorage.setItem(clave, '1');
  } catch { /* sin avisos */ }
}

