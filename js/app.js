/**
 * CERO · arranque de la interfaz v0.2 (plataforma).
 * La interfaz está dividida por pantallas en js/ui/. Aquí solo se enruta y se escuchan eventos.
 */
import { state, views, actions, ui, recompute, store, E, aplicarVista, closeDialog, icon, keepScroll } from './ui/core.js';
import { shell, aplicarTema } from './ui/shell.js';
import { onboarding, forms, importar, tour, tourPendiente } from './ui/v-perfil.js';
import * as nube from './nube.js';
import { pantallaCuenta, prepararSesion, bajarDeNube, formsCuenta } from './ui/v-cuenta.js';
Object.assign(forms, formsCuenta);
import { buildDemo, DEMO_VERSION } from './demo.js';
import './ui/v-inicio.js';
import './ui/v-dinero.js';
import { programarFinPausa } from './ui/v-deudas.js';
import './ui/v-plan.js';
import './ui/v-calendario.js';
import './ui/v-diario.js';
import './ui/v-confirmar.js';
import './ui/v-pagosmes.js';
import './ui/v-simular.js';
import './ui/v-cierre.js';
import './ui/v-historial.js';
import { formConsulta } from './ui/v-consulta.js';
forms.consulta = formConsulta;
import { revisarAvisos } from './ui/v-alertas.js';

const RUTAS = ['historial', 'cierre', 'simular', 'pagosmes', 'admin', 'diario', 'planreal', 'inicio', 'consulta', 'alertas', 'informe', 'ingresos', 'vida', 'deudas', 'prestamos', 'calendario', 'agenda', 'metas', 'misiones', 'perfil'];
const ALIAS = { fecha: 'consulta', gastos: 'vida', ajustes: 'perfil', creditos: 'prestamos', avisos: 'alertas', recordatorios: 'alertas', almanaque: 'calendario', mesames: 'pagosmes' };

function route() {
  let r = (location.hash || '#inicio').replace(/^#\/?/, '') || 'inicio';
  r = ALIAS[r] || r;
  return RUTAS.includes(r) ? r : 'inicio';
}

let ultimaRuta = null;
ui.render = () => {
  const app = document.getElementById('app');
  if (state.onboarding === 'cuenta') { app.innerHTML = pantallaCuenta(); return; }
  if (state.onboarding) { app.innerHTML = onboarding(); return; }
  const r = route();
  app.innerHTML = shell(r, views[r]());
  nube.pintarEstado();
  if (r !== ultimaRuta) { window.scrollTo(0, 0); ultimaRuta = r; }
  pestanas();
  programarFinPausa();
  state.firmaPausa = state.data ? E.deudasEnPausa(state.data).map((d) => d.id).join() : '';
  if (tourPendiente() && !document.getElementById('dlg').open) setTimeout(() => tourPendiente() && !state.onboarding && !document.getElementById('dlg').open && tour(0), 400);
};

/** Pestañas deslizables: la activa siempre a la vista y una sombra indica que hay más. */
/** Atajos flotantes: un botón pequeño que se despliega al tocarlo y se cierra al elegir o tocar fuera. */
actions.atajos = () => keepScroll(() => { state.atajosAbiertos = !state.atajosAbiertos; ui.render(); });
// Al elegir una opción de la hoja «+», se cierra antes de abrir lo elegido.
document.addEventListener('click', (e) => {
  if (!state.atajosAbiertos || !e.target.closest?.('[data-cerrar-rapida], a[href^="#"]')) return;
  state.atajosAbiertos = false;
  document.querySelectorAll('.rapida, .rapida-fondo').forEach((n) => n.remove());
  document.querySelector('.nav-mas')?.classList.remove('abierto');
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.atajosAbiertos) actions.atajos(); });

function pestanas() {
  // Si algún carrusel no cabe, se marca con un desvanecido para que se note que hay más a la derecha.
  document.querySelectorAll('.tabs, .pm-chips, .res-chips, .mbars, .seg').forEach((el) => {
    const revisar = () => {
      const desborda = el.scrollWidth > el.clientWidth + 4;
      el.classList.toggle('desborda', desborda);
      el.classList.toggle('al-final', desborda && el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
    };
    revisar();
    if (!el.dataset.vigilado) { el.dataset.vigilado = '1'; el.addEventListener('scroll', revisar, { passive: true }); }
  });
  const tb = document.querySelector('.topbar');
  if (tb) document.documentElement.style.setProperty('--tb-h', `${tb.offsetHeight}px`);
  for (const t of document.querySelectorAll('.tabs')) {
    const on = t.querySelector('a.on');
    if (on) t.scrollLeft = Math.max(0, on.offsetLeft - (t.clientWidth - on.offsetWidth) / 2);
    const marcar = () => {
      t.classList.toggle('mas-der', t.scrollLeft + t.clientWidth < t.scrollWidth - 4);
      t.classList.toggle('mas-izq', t.scrollLeft > 4);
    };
    marcar();
    t.addEventListener('scroll', marcar, { passive: true });
  }
}

function init() {
  aplicarTema(state.tema);
  aplicarVista(state.vista);
  state.modo = store.getModo();
  // Versión en línea: con sesión, cada usuario trabaja con sus datos de la nube.
  const sesion = nube.activa() ? nube.sesion() : null;
  if (sesion) prepararSesion(sesion);
  else if (state.modo) state.data = store.load(state.modo);
  // El ejemplo se regenera solo cuando gana datos nuevos (no toca los datos reales).
  if (state.modo === 'demo' && (!state.data || state.data.demoVersion !== DEMO_VERSION)) {
    state.data = buildDemo(state.hoy);
    store.save('demo', state.data);
  }
  if (nube.activa() && !sesion && state.modo !== 'demo') state.onboarding = 'cuenta';
  else if (sesion && state.modo === 'real') state.onboarding = state.data?.perfil?.fechaInicial ? null : 'cargando';
  else if (!state.data || !state.data.consentimiento) state.onboarding = 'bienvenida';
  else if (state.modo === 'real' && !state.data.perfil.fechaInicial) state.onboarding = 'inicio';
  recompute();
  window.addEventListener('hashchange', () => { state.cambio = null; closeDialog(); ui.render(); });
  ui.render();
  if (sesion) { nube.escucharConexion(); bajarDeNube(); }

  // "Hoy" se actualiza si la app queda abierta de un día para otro.
  const revisarHoy = () => {
    const h = E.todayLocal();
    if (h !== state.hoy) { state.hoy = h; recompute(); ui.render(); }
    revisarAvisos();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    revisarHoy();
    // Si una pausa terminó mientras la app estaba en segundo plano, se recalcula todo.
    const firma = state.data ? E.deudasEnPausa(state.data).map((d) => d.id).join() : '';
    if (firma !== (state.firmaPausa ?? firma) && !document.getElementById('dlg').open) { recompute(); ui.render(); }
  });
  setInterval(revisarHoy, 60000);
  revisarAvisos();

  if ('serviceWorker' in navigator && location.protocol === 'https:' && !location.hostname.endsWith('claude.ai')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const fn = actions[b.dataset.act];
  if (fn) await fn(b, e);
});
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-act]')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  form.querySelectorAll('.ferr').forEach((x) => (x.hidden = true));
  forms[form.dataset.form]?.(form, form.dataset.form);
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'import-file' && e.target.files[0]) importar(e.target.files[0]);
});

init();

// Ver / ocultar contraseña: cada campo de contraseña lleva un botón de ojo para revisar lo escrito.
const OJO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const OJO_NO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.1 4M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a10.6 10.6 0 0 0 5.4-1.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
function ojosClave(raiz = document) {
  for (const inp of raiz.querySelectorAll('input[type="password"]:not([data-ojo])')) {
    inp.dataset.ojo = '1';
    const caja = document.createElement('span');
    caja.className = 'pw-caja';
    inp.parentNode.insertBefore(caja, inp);
    caja.appendChild(inp);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pw-ojo'; b.innerHTML = OJO;
    b.setAttribute('aria-label', 'Mostrar contraseña'); b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      const ver = inp.type === 'password';
      inp.type = ver ? 'text' : 'password';
      b.innerHTML = ver ? OJO_NO : OJO;
      b.setAttribute('aria-label', ver ? 'Ocultar contraseña' : 'Mostrar contraseña');
      b.setAttribute('aria-pressed', String(ver));
      inp.focus();
    });
    caja.appendChild(b);
  }
}
new MutationObserver(() => ojosClave()).observe(document.documentElement, { childList: true, subtree: true });
ojosClave();
