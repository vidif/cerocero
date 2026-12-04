/**
 * CERO · Alertas y recordatorios de pago: centro de avisos, anticipación configurable,
 * calendario (.ics y Google Calendar), resumen por WhatsApp y avisos del navegador.
 */
import { E, state, views, actions, ui, esc, money, fdate, icon, stat, pill, pageHead, tabs, empty, seg, keepScroll, commit, notify , tabsDe } from './core.js';
import { buildICS, googleCalendarLink, whatsappText, whatsappLink } from '../ics.js';


export function avisosCfg() {
  const a = state.data?.perfil?.avisos || {};
  return { anticipacion: Number.isInteger(a.anticipacion) ? a.anticipacion : 3, navegador: !!a.navegador };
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
    <div class="al-r"><span class="amount">${money(a.monto)}</span>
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
      <p class="np-amount">${money(a.monto)}</p></div>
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
    ${pageHead({ crumb: 'Pagos', title: 'Próximos pagos', sub: 'Lo que tienes que pagar y cuándo, con tiempo para no generar recargos.', actions: `<a class="btn sm" href="#calendario">${icon('calendar', 16)} Ver en calendario</a>` })}
    ${tabsDe('alertas')}
    ${siguiente(al)}
    ${resumenTiles(s, (k) => de(k, true), cfg)}
    ${al.length ? '' : `<div class="card">${empty('Sin pagos en los próximos 30 días.', 'Cuando agregues deudas, aquí verás cada pago con anticipación.')}</div>`}
    ${grupo('Vencidos: confirma o paga hoy', de('vencido'), 'Pagos cuya fecha ya pasó y no marcaste como pagados.')}
    ${grupo('Hoy', de('hoy'))}
    ${grupo(`Próximos ${cfg.anticipacion} días`, de('pronto'))}
    ${grupo('Más adelante (30 días)', de('proximo'))}
    <div class="grid-2">
      <section class="card"><div class="card-h"><h2>${icon('alert', 18)} Cómo te avisamos</h2></div>
        <div class="lever"><span>Avisarme con</span>${seg('anticipacion', String(cfg.anticipacion), [['1', '1 día'], ['3', '3 días'], ['5', '5 días'], ['7', '7 días']])}</div>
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
          <a class="btn" href="${esc(whatsappLink(txt))}" target="_blank" rel="noopener">Enviarme el resumen por WhatsApp</a>
        </div>
        <p class="tiny">El archivo .ics se abre con Google Calendar, Calendario de iPhone u Outlook. Si cambias tus deudas, descárgalo de nuevo. También puedes agregar un pago suelto con el ícono de calendario de cada fila.</p>
      </section>
    </div>`;
};

/* ------------------------------ Acciones ------------------------------ */

function guardarCfg(cambios) {
  state.data.perfil.avisos = { ...avisosCfg(), ...cambios };
  commit('configurar_avisos', cambios);
}

actions['set-anticipacion'] = (b) => keepScroll(() => guardarCfg({ anticipacion: Number(b.dataset.v) }));

actions['descargar-ics'] = async () => {
  const fin = E.addMonthsClamped(state.hoy, 12);
  const pagadas = E.paidKeys(state.data);
  const pagos = [];
  for (const d of state.data.deudas.filter((x) => !x.archivado)) {
    for (const c of E.debtInstallments(d, state.hoy, fin)) if (!pagadas.has(`${d.id}|${c.fecha}`)) pagos.push({ debtId: d.id, alias: d.alias, fecha: c.fecha, monto: c.monto, recargo: d.recargo || null });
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

