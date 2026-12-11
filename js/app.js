/**
 * CERO · arranque de la interfaz v0.2 (plataforma).
 * La interfaz está dividida por pantallas en js/ui/. Aquí solo se enruta y se escuchan eventos.
 */
import { state, views, actions, ui, recompute, store, E, aplicarVista, closeDialog, icon } from './ui/core.js';
import { shell, aplicarTema } from './ui/shell.js';
import { onboarding, forms, importar, tour, tourPendiente } from './ui/v-perfil.js';
import * as nube from './nube.js';
import { pantallaCuenta, prepararSesion, bajarDeNube, formsCuenta } from './ui/v-cuenta.js';
Object.assign(forms, formsCuenta);
import { buildDemo, DEMO_VERSION } from './demo.js';
import './ui/v-inicio.js';
import './ui/v-dinero.js';
import './ui/v-deudas.js';
import './ui/v-plan.js';
import './ui/v-calendario.js';
import './ui/v-diario.js';
import './ui/v-confirmar.js';
import './ui/v-pagosmes.js';
import { formConsulta } from './ui/v-consulta.js';
forms.consulta = formConsulta;
import { revisarAvisos } from './ui/v-alertas.js';

const RUTAS = ['pagosmes', 'admin', 'diario', 'planreal', 'inicio', 'consulta', 'alertas', 'informe', 'ingresos', 'vida', 'deudas', 'prestamos', 'calendario', 'agenda', 'metas', 'misiones', 'perfil'];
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
  if (tourPendiente() && !document.getElementById('dlg').open) setTimeout(() => tourPendiente() && !state.onboarding && !document.getElementById('dlg').open && tour(0), 400);
};

/** Pestañas deslizables: la activa siempre a la vista y una sombra indica que hay más. */
/** Atajos flotantes: un botón pequeño que se despliega al tocarlo y se cierra al elegir o tocar fuera. */
actions.atajos = () => {
  state.atajosAbiertos = !state.atajosAbiertos;
  const f = document.querySelector('.flotante');
  if (!f) return;
  f.classList.toggle('abierto', state.atajosAbiertos);
  const b = f.querySelector('.fl-toggle');
  b.setAttribute('aria-expanded', String(state.atajosAbiertos));
  b.setAttribute('aria-label', state.atajosAbiertos ? 'Cerrar atajos' : 'Abrir atajos');
  b.innerHTML = state.atajosAbiertos ? icon('close', 18) : icon('plus', 20);
};
document.addEventListener('click', (e) => {
  if (!state.atajosAbiertos) return;
  const dentro = e.target.closest('.flotante');
  const eligio = e.target.closest('.fl-menu a, .fl-menu button');
  if (!dentro || eligio) { state.atajosAbiertos = false; document.querySelector('.flotante')?.classList.remove('abierto'); const b = document.querySelector('.fl-toggle'); if (b) { b.setAttribute('aria-expanded', 'false'); b.innerHTML = icon('plus', 20); } }
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.atajosAbiertos) actions.atajos(); });

function pestanas() {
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
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revisarHoy(); });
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
