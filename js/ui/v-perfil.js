/**
 * CERO · Perfil y ajustes (apariencia, parámetros, conciliación, datos) y bienvenida.
 */
import {
  E, S, store, state, views, actions, ui, esc, money, fdate, icon, pageHead, field, rMoney, rText, rDate, rInt,
  showErrs, ask, notify, showExport, commit, recompute, nowISO, guardarPref, keepScroll, openSheet, openDialog, closeDialog, SECCIONES, seg, tabsDe,
} from './core.js';
import { TEMAS, aplicarTema, iniciales } from './shell.js';
import { buildDemo } from '../demo.js';
import * as nube from '../nube.js';
import { tarjetaCuenta } from './v-cuenta.js';
import { arranque } from './v-arranque.js';

export const forms = {};

/* ------------------------------ Bienvenida ------------------------------ */

export function onboarding() {
  if (state.onboarding === 'cargando') return `<div class="onb"><div class="onb-hero"><span class="logo big">0</span><h1>CERO</h1><p class="lead">${state.errorCarga ? esc(state.errorCarga) : 'Cargando tu cuenta…'}</p></div>${state.errorCarga ? '<p class="center"><button class="btn primary" data-act="reintentar-carga">Reintentar</button> <button class="btn ghost" data-act="salir">Cerrar sesión</button></p>' : ''}</div>`;
  if (state.onboarding === 'bienvenida') {
    return `<div class="onb">
      <div class="onb-hero"><span class="logo big">0</span><h1>CERO</h1><p class="lead">Tu libertad tiene una fecha.</p></div>
      <div class="card">
        <p>CERO te ayuda a ver <strong>cuándo puedes quedar libre de deudas</strong> sin dejar de cubrir lo esencial, a anticipar los días en que te faltará dinero y a convertir eso en acciones concretas.</p>
        <ul class="ticks">
          <li>No es una financiera ni presta dinero.</li>
          <li>No garantiza resultados ni sustituye asesoría financiera o legal.</li>
          <li>${nube.activa() ? 'Con tu cuenta, tus datos se guardan en línea y los ves desde cualquier dispositivo.' : 'Tus datos se guardan <strong>solo en este dispositivo</strong>.'} No te pediremos claves bancarias.</li>
        </ul>
        <label class="check"><input type="checkbox" id="consent"> Entiendo y acepto usar CERO como herramienta de planeación.</label>
        <div class="stack">
          <button class="btn primary" data-act="onb-real">Capturar mis datos</button>
          <button class="btn" data-act="onb-demo">Explorar con un ejemplo ficticio</button>
        </div>
        <p class="error" id="consent-err" hidden>Marca la casilla para continuar.</p>
      </div>
    </div>`;
  }
  if (String(state.onboarding).startsWith('arr-')) return arranque();
  const p = state.data.perfil;
  return `<div class="onb">
    <p class="step">Paso 1 de 4 · Punto de partida</p>
    <div class="arr-barra" aria-hidden="true"><span class="on"></span><span></span><span></span><span></span></div>
    <h2>¿Con cuánto dinero cuentas hoy?</h2>
    <p class="muted">Solo efectivo y dinero en cuentas. <strong>No incluyas líneas de crédito</strong> ni dinero ya comprometido.</p>
    <form class="card form" data-form="onb-perfil">
      ${field({ name: 'nombre', label: 'Tu nombre (opcional)', type: 'text', value: p.nombre })}
      ${field({ name: 'fechaInicial', label: 'Fecha de este saldo', type: 'date', value: p.fechaInicial || state.hoy, required: true })}
      ${field({ name: 'saldoInicial', label: 'Dinero disponible hoy', type: 'money', value: p.saldoInicial, required: true })}
      ${field({ name: 'reservaProtegida', label: 'Reserva que NO quieres tocar', type: 'money', value: p.reservaProtegida, help: 'Por ejemplo, un colchón para emergencias. Puede ser 0.' })}
      <button class="btn primary" type="submit">Continuar</button>
    </form>
    <p class="muted small">Después: lo que ganas (paso 2), lo que debes (paso 3) y cuánto gastas al mes (paso 4). En 5 minutos ves tu fecha de libertad.</p>
  </div>`;
}

/* -------------------------------- Perfil -------------------------------- */

function temaCard(k, t) {
  const on = state.tema === k;
  return `<button type="button" class="theme-card ${on ? 'on' : ''}" data-act="set-tema" data-v="${k}" aria-pressed="${on}">
    <span class="theme-prev tp-${k}"><span class="tp-side"></span><span class="tp-hero"></span><span class="tp-row"></span><span class="tp-row short"></span></span>
    <span class="theme-t"><strong>${t.nombre}</strong>${on ? ' <span class="pill ok">en uso</span>' : ''}</span>
    <span class="theme-d">${t.desc}</span>
  </button>`;
}

views.perfil = () => {
  const p = state.data.perfil;
  const d = state.data;
  return `
    ${pageHead({ crumb: 'Perfil', title: 'Perfil y ajustes', sub: 'Tu información, cómo se ve CERO y tus datos.' })}
    ${tabsDe('perfil')}
    ${tarjetaCuenta()}
    <section class="card profile-card">
      <span class="avatar lg">${esc(iniciales(p.nombre))}</span>
      <div><h2>${esc(p.nombre || 'Sin nombre')}</h2><p class="muted small">${state.modo === 'demo' ? 'Ejemplo ficticio' : 'Mis datos'} · saldo de ${money(p.saldoInicial)} al ${fdate(p.fechaInicial)}</p></div>
    </section>
    <section class="card"><div class="card-h"><h2>Cómo quieres ver CERO</h2></div>
      <div class="vista-opts">
        <button type="button" class="vista-opt ${state.vista === 'sencilla' ? 'on' : ''}" data-act="set-vista" data-v="sencilla" aria-pressed="${state.vista === 'sencilla'}"><strong>Sencilla</strong><span>Frases claras, semáforo y pocos números. Ideal para el día a día.</span></button>
        <button type="button" class="vista-opt ${state.vista === 'detallada' ? 'on' : ''}" data-act="set-vista" data-v="detallada" aria-pressed="${state.vista === 'detallada'}"><strong>Detallada</strong><span>Tablas, gráficas, desgloses y cómo se calcula cada cosa.</span></button>
      </div>
      <p class="tiny">También puedes cambiarla arriba en cualquier pantalla. <button class="link" data-act="tour" data-n="0">Ver el recorrido de nuevo</button></p></section>
    <section class="card"><div class="card-h"><h2>Apariencia</h2></div>
      <div class="themes">${Object.entries(TEMAS).map(([k, t]) => temaCard(k, t)).join('')}</div>
      <p class="tiny">El estilo se guarda en este dispositivo. Los cálculos no cambian.</p></section>
    <div class="grid-2">
      <section class="card"><div class="card-h"><h2>Actualizar cuánto tengo</h2></div>
        <p class="small">¿Cambió tu dinero? Escribe cuánto tienes realmente hoy. La proyección se recalcula desde ahí y lo anterior queda como historial.</p>
        <form class="form inline" data-form="conciliar">${field({ name: 'saldo', label: 'Dinero real hoy', type: 'money', value: null, required: true })}<button class="btn primary" type="submit">Actualizar</button></form>
        <p class="tiny">Último saldo: ${money(p.saldoInicial)} al ${fdate(p.fechaInicial)}.</p></section>
      <section class="card"><div class="card-h"><h2>Tus datos</h2></div>
        <div class="stack">
          <button class="btn" data-act="exportar">${icon('backup', 18)} Exportar respaldo</button>
          <button class="btn" data-act="pegar-respaldo">Pegar respaldo copiado</button>
          <label class="btn file">Importar archivo de respaldo<input type="file" accept="application/json,.json,text/plain,.txt" id="import-file" hidden></label>
          ${store.hasBackup() ? '<button class="btn ghost" data-act="restaurar-respaldo">Restaurar respaldo automático anterior</button>' : ''}
          ${state.modo === 'demo' ? '<button class="btn" data-act="ir-real">Cambiar a mis datos reales</button><button class="btn ghost" data-act="reiniciar-demo">Reiniciar ejemplo</button>' : '<button class="btn" data-act="ir-demo">Ver el ejemplo ficticio</button>'}
          <button class="btn danger" data-act="borrar">Borrar datos de este modo</button>
        </div>
        <p class="tiny">${d.ultimoRespaldo ? `Último respaldo: ${fdate(d.ultimoRespaldo)}.` : 'Aún no has hecho respaldo.'}</p></section>
    </div>
    <form class="card form" data-form="perfil">
      <div class="card-h"><h2>Perfil y parámetros</h2></div>
      <div class="form-grid">
        ${field({ name: 'nombre', label: 'Nombre', type: 'text', value: p.nombre })}
        ${field({ name: 'fechaInicial', label: 'Fecha del saldo inicial', type: 'date', value: p.fechaInicial, required: true })}
        ${field({ name: 'saldoInicial', label: 'Saldo inicial', type: 'money', value: p.saldoInicial, required: true })}
        ${field({ name: 'reservaProtegida', label: 'Reserva protegida', type: 'money', value: p.reservaProtegida })}
        ${field({ name: 'horizonteMeses', label: 'Horizonte (meses)', type: 'number', value: p.horizonteMeses, min: 1, max: 120 })}
        ${field({ name: 'horasLibresSemana', label: 'Horas libres por semana', type: 'number', value: p.horasLibresSemana, min: 0, max: 80 })}
      </div>
      ${field({ name: 'habilidades', label: 'Habilidades u oficios (para sugerirte cómo juntar dinero)', type: 'text', value: p.habilidades })}
      <div><button class="btn primary" type="submit">Guardar</button></div>
    </form>
    <section class="card small"><div class="card-h"><h2>Privacidad y límites</h2></div>
      <ul class="plain">
        <li>Tus datos viven solo en este navegador, sin cifrado. No uses un equipo compartido.</li>
        <li>CERO no pide claves bancarias, contactos ni identificaciones.</li>
        <li>Los cálculos son deterministas y no usan inteligencia artificial.</li>
        <li>No es asesoría financiera, legal ni fiscal; no garantiza resultados.</li>
      </ul>
      <p class="tiny">CERO v0.2 · motor ${E.ENGINE_VERSION} · esquema v${S.SCHEMA_VERSION}</p></section>`;
};

/* ------------------------------ Acciones ------------------------------ */

actions['set-tema'] = (b) => keepScroll(() => { state.tema = b.dataset.v; guardarPref('cero.tema', state.tema); aplicarTema(state.tema); ui.render(); });

function entrar(modo) {
  if (modo === 'real' && nube.activa() && !state.cuenta) { state.onboarding = 'cuenta'; ui.render(); return; }
  state.modo = modo; store.setModo(modo);
  state.data = store.load(modo);
  if (!state.data) { state.data = modo === 'demo' ? buildDemo(state.hoy) : store.fresh(); if (modo === 'demo') store.save('demo', state.data); }
  state.onboarding = !state.data.consentimiento ? 'bienvenida' : (modo === 'real' && !state.data.perfil.fechaInicial ? 'inicio' : null);
  state.cambio = null; recompute(); location.hash = '#inicio'; ui.render();
}
function onb(modo) {
  if (modo === 'real' && nube.activa() && !state.cuenta) { state.onboarding = 'cuenta'; ui.render(); return; }
  if (!document.getElementById('consent').checked) { document.getElementById('consent-err').hidden = false; return; }
  state.modo = modo; store.setModo(modo);
  state.data = store.load(modo) || (modo === 'demo' ? buildDemo(state.hoy) : store.fresh());
  state.data.consentimiento = { aceptado: true, fecha: nowISO(), version: '0.2' };
  store.save(modo, state.data);
  state.onboarding = modo === 'real' && !state.data.perfil.fechaInicial ? 'inicio' : null;
  recompute(); location.hash = '#inicio'; ui.render();
}
actions['onb-demo'] = () => onb('demo');
actions['onb-real'] = () => onb('real');
actions['ir-real'] = () => entrar('real');
actions['ir-demo'] = () => entrar('demo');
actions['reiniciar-demo'] = async () => {
  if (!await ask('¿Reiniciar el ejemplo ficticio?', { ok: 'Reiniciar' })) return;
  state.data = buildDemo(state.hoy); store.save('demo', state.data); state.cambio = null; recompute(); ui.render();
};
actions.exportar = () => {
  const d = state.data;
  d.ultimoRespaldo = state.hoy;
  store.save(state.modo, d);
  const json = store.exportJSON(d);
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = `cero-respaldo-${state.modo}-${state.hoy}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch { /* algunas vistas bloquean descargas */ }
  showExport(json);
  ui.render();
};
actions['pegar-respaldo'] = () => {
  openDialog('Pegar respaldo', `
    <p class="small">Pega aquí el texto completo que copiaste con <strong>Exportar respaldo</strong>. Empieza con <code>{</code> y termina con <code>}</code>.</p>
    <div class="field" data-field="texto"><label for="f_resp">Texto del respaldo</label>
      <textarea id="f_resp" name="texto" rows="8" required placeholder='{ "version": ...'></textarea><small class="ferr" hidden></small></div>
    <p class="tiny">Tus datos reales actuales se guardan antes en el respaldo automático, por si necesitas regresar.</p>`,
  (fd, errs) => {
    const texto = String(fd.get('texto') || '');
    if (!texto.includes('{')) { errs.texto = 'Pega el texto completo del respaldo.'; return false; }
    setTimeout(() => importarTexto(texto), 0);
  }, { submitLabel: 'Restaurar mis datos' });
};
actions['restaurar-respaldo'] = async () => {
  if (!await ask('¿Restaurar el respaldo automático? Reemplaza tus datos reales actuales.', { ok: 'Restaurar', peligro: true })) return;
  store.restoreBackup(); state.modo = 'real'; store.setModo('real'); state.data = store.load('real'); recompute(); ui.render();
};
actions.borrar = async () => {
  if (!await ask(`¿Borrar todos los datos del modo ${state.modo === 'demo' ? 'ejemplo' : 'REAL'}? ${state.modo === 'real' ? 'Se guarda un respaldo automático.' : ''}`, { ok: 'Borrar', peligro: true })) return;
  store.wipe(state.modo);
  state.data = state.modo === 'demo' ? buildDemo(state.hoy) : store.fresh();
  if (state.modo === 'real' && state.cuenta) { state.data.consentimiento = { aceptado: true, fecha: nowISO(), version: 'cuenta-1' }; store.save('real', state.data); state.onboarding = 'inicio'; }
  else if (state.modo === 'real') state.onboarding = 'bienvenida'; else store.save('demo', state.data);
  recompute(); ui.render();
};

/* ---------------------------- Formularios fijos ---------------------------- */

forms['onb-perfil'] = forms.perfil = (form, kind) => {
  const fd = new FormData(form); const errs = {};
  const p = state.data.perfil;
  const upd = {
    nombre: rText(fd, 'nombre', errs), fechaInicial: rDate(fd, 'fechaInicial', errs, true),
    saldoInicial: rMoney(fd, 'saldoInicial', errs, { required: true }), reservaProtegida: rMoney(fd, 'reservaProtegida', errs) || 0,
  };
  if (kind === 'perfil') {
    upd.horizonteMeses = rInt(fd, 'horizonteMeses', errs, { min: 1, max: 120 }) || 60;
    upd.habilidades = rText(fd, 'habilidades', errs);
    upd.horasLibresSemana = rInt(fd, 'horasLibresSemana', errs, { min: 0, max: 80 });
  }
  if (showErrs(form, errs)) return;
  if (upd.fechaInicial !== p.fechaInicial || upd.saldoInicial !== p.saldoInicial) upd.conciliadoEn = nowISO();
  Object.assign(p, upd);
  if (kind === 'onb-perfil') { state.onboarding = 'arr-ingreso'; location.hash = '#inicio'; }
  commit('editar_perfil');
};
forms.conciliar = (form) => {
  const fd = new FormData(form); const errs = {};
  const saldo = rMoney(fd, 'saldo', errs, { required: true });
  if (showErrs(form, errs)) return;
  Object.assign(state.data.perfil, { saldoInicial: saldo, fechaInicial: state.hoy, conciliadoEn: nowISO() });
  commit('conciliar_saldo', { saldo });
};

export async function importar(file) {
  if (file.size > 5 * 1024 * 1024) { await notify('Archivo demasiado grande.'); return; }
  await importarTexto(await file.text());
}

/** Acepta el texto del respaldo aunque venga con algo extra alrededor (por ejemplo, pegado desde notas o WhatsApp). */
export function limpiarRespaldo(texto) {
  const t = String(texto || '').replace(/[\u201C\u201D]/g, '"').replace(/^\uFEFF/, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  return a >= 0 && b > a ? t.slice(a, b + 1) : t.trim();
}

export async function importarTexto(texto) {
  const r = store.importJSON(limpiarRespaldo(texto));
  if (!r.ok) { await notify('No se importó: ' + r.errores.slice(0, 6).join(' · ')); return; }
  state.modo = 'real'; store.setModo('real'); state.data = r.data; state.onboarding = null;
  recompute(); location.hash = '#inicio'; ui.render();
  await notify('Respaldo importado. Tus datos anteriores quedaron en el respaldo automático.');
}

/* ------------------------- Recorrido para nuevos ------------------------- */

const PASOS = [
  { t: 'Bienvenido a CERO', x: 'Te mostramos en unos pasos dónde está cada cosa. CERO tiene 5 secciones; cada una responde una pregunta.' },
  ...SECCIONES.slice(0, 4).map((s) => ({ t: `${s.nombre}: ${s.pregunta}`, x: {
    inicio: 'Tu fecha de libertad, un semáforo que te dice cómo vas y lo que te toca hacer hoy.',
    pagos: 'Tus próximos pagos con días de anticipación y un calendario. Marca cada pago cuando lo hagas.',
    dinero: 'Lo que debes, lo que ganas y lo que gastas. Aquí capturas y corriges tus datos.',
    planes: 'Lo que quieres comprar, si te conviene un préstamo y retos para juntar dinero cuando falte.',
  }[s.id], ruta: s.tabs[0][0] })),
  { t: 'Sencilla o detallada', x: 'Arriba eliges cómo ver la información. "Sencilla" usa frases y pocos números; "Detallada" muestra tablas y cálculos. Cada ⓘ explica qué significa un dato.' },
];
export function tour(n = 0) {
  const p = PASOS[n];
  const ultimo = n === PASOS.length - 1;
  openSheet(p.t, `<p class="info-txt">${esc(p.x)}</p>
    <div class="tour-dots">${PASOS.map((_, i) => `<i class="${i === n ? 'on' : ''}"></i>`).join('')}</div>
    <div class="sheet-actions">
      ${p.ruta ? `<a class="btn ghost" href="#${p.ruta}" data-act="tour-cerrar">Ir a esta sección</a>` : ''}
      <button class="btn ghost" data-act="tour-cerrar">Saltar</button>
      <button class="btn primary" data-act="${ultimo ? 'tour-cerrar' : 'tour'}" data-n="${n + 1}">${ultimo ? 'Empezar' : 'Siguiente'}</button>
    </div>`, { eyebrow: `Paso ${n + 1} de ${PASOS.length}` });
  document.getElementById('dlg').addEventListener('close', () => guardarPref('cero.tour.v1', '1'), { once: true });
}
actions.tour = (b) => tour(Number(b.dataset.n || 0));
actions['tour-cerrar'] = () => { guardarPref('cero.tour.v1', '1'); closeDialog(); };
export function tourPendiente() { try { return !localStorage.getItem('cero.tour.v1'); } catch { return false; } }
