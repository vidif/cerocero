/**
 * CERO · marco de la plataforma: barra lateral (escritorio), barra inferior (teléfono),
 * encabezado con perfil y estilos visuales.
 */
import { state, esc, icon, E, money, fdate, SECCIONES, seccionDe, seg } from './core.js';
import { alertas } from './v-alertas.js';
import { bandaPausa } from './v-deudas.js';
import { porConfirmar } from './v-confirmar.js';

export const TEMAS = {
  confianza: { nombre: 'Confianza', desc: 'Azul de banco, verde agua y naranja. Claro y sereno.' },
  elegante: { nombre: 'Elegante', desc: 'Verde profundo con dorado. Sobrio, de despacho.' },
  vibrante: { nombre: 'Vibrante', desc: 'Morado con amarillo y magenta. Energía y motivación.' },
};

export function aplicarTema(t) {
  const tema = TEMAS[t] ? t : 'confianza';
  document.documentElement.dataset.tema = tema;
  const color = { confianza: '#123a6b', elegante: '#145a3a', vibrante: '#2a1470' }[tema];
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', color);
}

export function iniciales(nombre) {
  const p = (nombre || '').replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return 'TÚ';
  return (p[0][0] + (p[1]?.[0] || '')).toUpperCase();
}

function perfilChip() {
  const n = state.data?.perfil?.nombre || 'Tu perfil';
  return `<a class="who" href="#perfil" aria-label="Perfil y ajustes">
    <span class="avatar">${esc(iniciales(state.data?.perfil?.nombre))}</span>
    <span class="who-t"><strong>${esc(n)}</strong><small>${state.modo === 'demo' ? 'Ejemplo ficticio' : 'Mis datos'} · ${esc(TEMAS[state.tema]?.nombre || '')}</small></span>
  </a>`;
}

function franja(route, al) {
  if (route === 'alertas') return '';
  const urg = al.filter((a) => a.nivel === 'vencido' || a.nivel === 'hoy');
  if (!urg.length) return '';
  const v = urg.filter((a) => a.nivel === 'vencido').length;
  const primero = urg[0];
  const txt = v
    ? `${v} ${v === 1 ? 'pago vencido' : 'pagos vencidos'} sin confirmar: ${esc(primero.alias)} del ${fdate(primero.fecha)} (${money(primero.monto)}).`
    : `Hoy pagas ${esc(primero.alias)}: ${money(primero.monto)}${urg.length > 1 ? ` y ${urg.length - 1} más` : ''}.`;
  return `<div class="alert-strip" role="alert">${icon('bell', 18)}<span>${txt} Pagar a tiempo evita recargos.</span><a class="btn xs" href="#alertas">Ver</a></div>`;
}

/** Botón central «+»: hoja con lo que más se registra, a un toque desde cualquier pantalla. */
const RAPIDAS = [
  ['gasto-rapido', 'plus', 'Gasto del día', 'La tiendita, la cena, la recarga…', 'destacada'],
  ['pagar-gasto-fijo', 'life', 'Pagar un gasto fijo', 'Renta, luz, internet… con tu dinero o a crédito'],
  ['nueva-deuda', 'debt', 'Nueva deuda o préstamo', 'Tarjeta, crédito, préstamo de alguien'],
  ['nuevo-ingreso', 'income', 'Nuevo ingreso', 'Sueldo, pensión, ventas'],
  ['editar-saldo', 'wallet', 'Actualizar cuánto tengo hoy', 'Si tu dinero real no coincide con CERO'],
  ['resumen-pagos', 'bell', 'Enviar resumen de pagos', 'Por WhatsApp o copiar'],
  ['nuevo-gasto', 'plus', 'Programar un gasto fijo nuevo', 'Algo que pagarás cada mes, semana…'],
];
function hojaRapida() {
  if (!state.atajosAbiertos) return '';
  return `<div class="rapida-fondo" data-act="atajos" aria-hidden="true"></div>
  <section class="rapida" role="dialog" aria-label="Registrar algo">
    <div class="rapida-h"><strong>¿Qué quieres registrar?</strong><button type="button" class="btn xs ghost" data-act="atajos" aria-label="Cerrar">${icon('close', 18)}</button></div>
    ${RAPIDAS.map(([act, ic, t, d, cls]) => `<button type="button" class="rapida-i ${cls || ''}" data-act="${act}" data-cerrar-rapida="1"><span class="rapida-ic">${icon(ic, 20)}</span><span><strong>${t}</strong><small>${d}</small></span></button>`).join('')}
  </section>`;
}

export function shell(route, content) {
  const al = alertas();
  // La campana suma pagos urgentes y gastos planeados por confirmar.
  const urgentes = E.alertSummary(al).urgentes + porConfirmar().length;
  const sec = seccionDe(route);
  const badge = (id, inline = false) => (id === 'pagos' && urgentes ? `<span class="badge-n ${inline ? 'inline' : ''}">${urgentes > 9 ? '9+' : urgentes}</span>` : '');
  return `
  ${state.modo === 'demo' ? '<div class="demo-banner" role="status">Estás viendo un <strong>ejemplo ficticio</strong>. <button class="link" data-act="ir-real">Usar mis datos</button></div>' : ''}
  <div class="app">
    <aside class="side" aria-label="Navegación principal">
      <a class="brand" href="#inicio" aria-label="CERO, inicio"><span class="logo">0</span><span class="brand-t">CERO<small>Tu libertad tiene una fecha</small></span></a>
      <button type="button" class="btn primary side-mas" data-act="atajos">${icon('plus', 18)} Registrar</button>
      <nav>${SECCIONES.map((x) => {
        const on = x.id === sec.id;
        return `<a href="#${x.tabs[0][0]}" class="nav-i ${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''}>${icon(x.icono)}<span class="nav-t"><span>${x.nombre}</span><small>${x.pregunta}</small></span>${badge(x.id, true)}</a>
          ${on && x.tabs.length > 1 ? `<div class="nav-sub">${x.tabs.map(([r, l]) => `<a href="#${r}" class="${r === route ? 'on' : ''}">${l}</a>`).join('')}</div>` : ''}`;
      }).join('')}</nav>
      <div class="side-foot">${perfilChip()}</div>
    </aside>
    <div class="main">
      <header class="topbar">
        <a class="brand sm" href="#inicio" aria-label="CERO, inicio"><span class="logo">0</span><span class="brand-t">CERO</span></a>
        <div class="tb-info"><span class="vista-seg">${seg('vista', state.vista, [['sencilla', 'Sencilla'], ['detallada', 'Detallada']], 'aria-label="Tipo de vista"')}</span></div>
        ${state.cuenta ? '<span id="nube-estado" class="nube ok" role="status"><span class="nube-i" aria-hidden="true"></span><span class="nube-t sr-only">Guardado en tu cuenta</span></span>' : ''}
        <a class="bell ${urgentes ? 'has' : ''}" href="#alertas" aria-label="Pagos${urgentes ? `: ${urgentes} urgentes` : ''}">${icon('bell', 22)}${urgentes ? `<span class="badge-n">${urgentes > 9 ? '9+' : urgentes}</span>` : ''}</a>
        <a class="avatar sm" href="#perfil" aria-label="Perfil y ajustes">${esc(iniciales(state.data?.perfil?.nombre))}</a>
      </header>
      <main id="main" class="page">${bandaPausa()}${franja(route, al)}${state.cambio && route !== 'inicio' ? `<div class="toast" role="status"><span class="toast-ok" aria-hidden="true">${icon('check', 16)}</span><span><strong>Listo:</strong> ${esc(state.cambio.texto)}</span> <button class="link" data-act="cerrar-cambio" aria-label="Cerrar">×</button></div>` : ''}${content}</main>
      ${hojaRapida()}
    </div>
  </div>
  <nav class="bottomnav" aria-label="Navegación">${SECCIONES.filter((x) => x.id !== 'perfil').map((x, k) => { const on = x.id === sec.id; return `${k === 2 ? `<button type="button" class="nav-mas ${state.atajosAbiertos ? 'abierto' : ''}" data-act="atajos" aria-expanded="${!!state.atajosAbiertos}" aria-label="Registrar algo"><span>${icon(state.atajosAbiertos ? 'close' : 'plus', 24)}</span></button>` : ''}<a href="#${x.tabs[0][0]}" class="${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''}>${icon(x.icono, 22)}<span>${x.nombre === 'Mis planes' ? 'Planes' : x.nombre}</span>${badge(x.id)}</a>`; }).join('')}</nav>`;
}
