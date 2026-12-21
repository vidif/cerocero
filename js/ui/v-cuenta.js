/**
 * CERO · Cuentas en línea: entrar, crear cuenta, sincronización con la nube y panel de administración.
 */
import {
  E, S, store, state, views, actions, ui, esc, money, fdate, icon, stat, pill, pageHead, tabsDe, table,
  ask, notify, openDialog, openSheet, closeDialog, recompute, nowISO, SECCIONES, keepScroll,
} from './core.js';
import * as nube from '../nube.js';

const ADMIN_TAB = ['admin', 'Administración'];
const perfilSec = () => SECCIONES.find((s) => s.id === 'perfil');

/** Muestra u oculta la pestaña de administración según el rol. */
export function aplicarRol() {
  const s = perfilSec();
  const tiene = s.tabs.some((t) => t[0] === 'admin');
  const esAdmin = state.cuenta?.rol === 'admin';
  if (esAdmin && !tiene) s.tabs.push(ADMIN_TAB);
  if (!esAdmin && tiene) s.tabs = s.tabs.filter((t) => t[0] !== 'admin');
}

/* ------------------------------ Resumen ------------------------------ */

/** Lo que el administrador ve en la lista sin abrir los datos completos. */
export function resumenDe(data, hoy) {
  const deudas = (data.deudas || []).filter((d) => !d.archivado);
  const pag = E.paidKeys(data);
  const abonos = E.abonosCuotas(data);
  const totalDeuda = deudas.reduce((a, d) => a + (E.debtPendingTotal(d, hoy, pag, abonos) || 0), 0);
  let p = null;
  try { p = data.perfil?.fechaInicial ? E.project(data, { escenario: data.perfil.escenario, hoy }) : null; } catch { p = null; }
  return {
    nombre: data.perfil?.nombre || '',
    deudas: deudas.length,
    totalDeuda,
    ingresos: (data.ingresos || []).filter((x) => !x.archivado).length,
    gastos: (data.vida || []).filter((x) => !x.archivado).length,
    tieneHoy: p?.ok ? p.liquidoHoy : null,
    estado: p?.ok ? p.cero.estado : (data.perfil?.fechaInicial ? 'incompleta' : 'sin_datos'),
    fechaLibre: p?.ok && p.cero.estado === 'viable' ? p.cero.fecha : null,
    faltante: p?.ok ? p.faltanteMaximo : null,
    calculado: hoy,
    aviso: avisoCorreoDe(data, hoy, pag),
  };
}

/** Lo que el servidor necesita para mandar avisos por correo: pagos sin pagar de los últimos 7 días y los próximos 60. */
export function avisoCorreoDe(data, hoy, pag = E.paidKeys(data)) {
  const a = data.perfil?.avisos || {};
  if (!a.correo) return { correo: false };
  const desde = E.addDays(hoy, -7), hasta = E.addDays(hoy, 60);
  const abonos = E.abonosCuotas(data);
  const xs = [];
  for (const d of (data.deudas || []).filter((x) => !x.archivado && !x.simulado)) {
    for (const c of E.debtInstallments(d, desde, hasta)) {
      if (pag.has(`${d.id}|${c.fecha}`)) continue;
      if (data.perfil?.fechaInicial && c.fecha < data.perfil.fechaInicial) continue;
      xs.push([c.fecha, String(d.alias || 'Pago').slice(0, 22), c.monto - (abonos.get(`${d.id}|${c.fecha}`) || 0)]);
    }
  }
  xs.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  const proximos = [];
  for (const x of xs) { if (JSON.stringify(proximos).length > 2400) break; proximos.push(x); }
  return { correo: true, nivel: ['tranquilo', 'normal', 'pendiente'].includes(a.nivel) ? a.nivel : 'normal', anticipacion: Number.isInteger(a.anticipacion) ? a.anticipacion : 3, proximos };
}

/* --------------------------- Conexión inicial --------------------------- */

nube.ganchos.datos = () => state.data;
nube.ganchos.resumen = () => (state.modo === 'real' && state.data ? resumenDe(state.data, state.hoy) : {});
nube.ganchos.sesionTerminada = async (msg) => {
  state.cuenta = null; aplicarRol(); store.setCuenta(null);
  state.onboarding = 'cuenta'; state.data = null;
  ui.render();
  if (msg) await notify(msg);
};
nube.ganchos.conflicto = async () => {
  const usarNube = await ask('Tu cuenta tiene cambios más nuevos hechos desde otro teléfono o computadora. ¿Qué quieres conservar?', { ok: 'Usar los de mi cuenta', cancel: 'Quedarme con los de aquí' });
  if (usarNube) await bajarDeNube(true);
  else await nube.guardarAhora({ forzar: true });
};

/** Prepara CERO para el usuario con sesión: su copia local primero, luego la de la nube. */
export function prepararSesion(s) {
  state.cuenta = s;
  aplicarRol();
  store.setCuenta(s.usuario);
  store.setAlGuardar(() => nube.programarGuardado());
  if (store.getModo() !== 'demo') { state.modo = 'real'; store.setModo('real'); }
  else state.modo = 'demo';
  state.data = store.load(state.modo);
}

/** Trae los datos de la cuenta. Si la cuenta está vacía, sube lo que haya en el teléfono. */
export async function bajarDeNube(forzar = false) {
  const j = await nube.api('cargar');
  if (!j.ok) {
    if (!state.data && state.cuenta) { state.errorCarga = j.error || 'No se pudo cargar tu cuenta.'; state.onboarding = 'cargando'; ui.render(); }
    return j;
  }
  state.errorCarga = null;
  if (j.datos) {
    if (forzar || !nube.pendiente() || !state.data || state.modo !== 'real') {
      const r = S.validateDataset(j.datos);
      if (r.ok) {
        const d = S.migrate(j.datos);
        store.save('real', d, { soloLocal: true });
        nube.setBase(j.actualizado);
        if (state.modo === 'real') { state.data = d; }
      }
    } else {
      // Hay cambios sin subir en este teléfono y también en la nube.
      // guardarAhora reconoce si la copia de la nube la subió este mismo teléfono; solo pregunta si de verdad es de otro.
      nube.guardarAhora();
    }
  } else {
    // Cuenta nueva: datos de este teléfono (de la cuenta) o, si hay, los que tenía sin cuenta.
    const local = store.load('real');
    if (local?.perfil?.fechaInicial) {
      await nube.guardarAhora();
    } else {
      const previos = store.datosSinCuenta();
      if (previos?.perfil?.fechaInicial && await ask('Encontramos datos de CERO guardados en este teléfono antes de que tuvieras cuenta. ¿Son tuyos y quieres pasarlos a tu cuenta?', { ok: 'Sí, pasarlos a mi cuenta', cancel: 'No son míos' })) {
        store.save('real', previos);
        store.olvidarSinCuenta();
        await nube.guardarAhora();
      } else if (!local) {
        const d = store.fresh();
        d.consentimiento = { aceptado: true, fecha: nowISO(), version: 'cuenta-1' };
        if (state.cuenta?.nombre) d.perfil.nombre = state.cuenta.nombre;
        store.save('real', d, { soloLocal: true });
      }
    }
    if (state.modo === 'real') state.data = store.load('real');
  }
  if (state.modo === 'real') {
    if (!state.data.consentimiento) state.data.consentimiento = { aceptado: true, fecha: nowISO(), version: 'cuenta-1' };
    state.onboarding = !state.data.perfil.fechaInicial ? 'inicio' : null;
  }
  recompute();
  ui.render();
  return j;
}

/* ----------------------------- Pantalla de acceso ----------------------------- */

export function pantallaCuenta() {
  const crear = state.cuentaForm === 'crear';
  return `<div class="onb cuenta">
    <div class="onb-hero"><span class="logo big">0</span><h1>CERO</h1><p class="lead">Tu libertad tiene una fecha.</p></div>
    <div class="card">
      ${`<div class="seg cuenta-seg" role="tablist">
        <button type="button" role="tab" class="${!crear ? 'on' : ''}" aria-selected="${!crear}" data-act="cuenta-form" data-v="entrar">Entrar</button>
        <button type="button" role="tab" class="${crear ? 'on' : ''}" aria-selected="${crear}" data-act="cuenta-form" data-v="crear">Crear cuenta</button></div>`}
      ${crear ? `
      <form class="form" data-form="crear-cuenta" autocomplete="on">
        <div class="field" data-field="nombre"><label for="c_nombre">Tu nombre</label><input id="c_nombre" name="nombre" autocomplete="name" required><p class="ferr" hidden></p></div>
        <div class="field" data-field="usuario"><label for="c_usuario">Usuario</label><input id="c_usuario" name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" required placeholder="por ejemplo, laurasolis"><small class="help">Minúsculas, números, punto o guion. Sin espacios.</small><p class="ferr" hidden></p></div>
        <div class="field" data-field="correo"><label for="c_correo">Correo</label><input id="c_correo" name="correo" type="email" autocomplete="email" required><p class="ferr" hidden></p></div>
        <div class="field" data-field="clave"><label for="c_clave">Contraseña</label><input id="c_clave" name="clave" type="password" autocomplete="new-password" minlength="8" required><small class="help">Mínimo 8 caracteres.</small><p class="ferr" hidden></p></div>
        <div class="field" data-field="aviso"><label class="check"><input type="checkbox" name="aviso"> <span>Acepto el <button type="button" class="link" data-act="ver-aviso">aviso de privacidad</button>: mis datos se guardan en línea y el administrador de CERO puede consultarlos para darme apoyo.</span></label><p class="ferr" hidden></p></div>
        <p class="error" id="cuenta-err" hidden></p>
        <button class="btn primary block" type="submit">Crear mi cuenta</button>
      </form>` : `
      <form class="form" data-form="entrar-cuenta" autocomplete="on">
        <div class="field" data-field="usuario"><label for="e_usuario">Usuario o correo</label><input id="e_usuario" name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" required><p class="ferr" hidden></p></div>
        <div class="field" data-field="clave"><label for="e_clave">Contraseña</label><input id="e_clave" name="clave" type="password" autocomplete="current-password" required><p class="ferr" hidden></p></div>
        <p class="error" id="cuenta-err" hidden></p>
        <button class="btn primary block" type="submit">Entrar</button>
        <p class="tiny">¿Olvidaste tu contraseña? Escríbele al administrador de CERO: te da una contraseña temporal para entrar y luego la cambias en Perfil. Tus datos no se pierden.</p>
      </form>`}
    </div>
    <p class="center"><button class="link" data-act="cuenta-demo">Solo quiero ver un ejemplo, sin cuenta</button></p>
  </div>`;
}

const AVISO = `<p>CERO es una herramienta de planeación. <strong>No es una financiera, no presta dinero y no sustituye asesoría financiera o legal.</strong></p>
  <ul class="ticks">
    <li>Guardamos tu usuario, nombre, correo y los datos que captures (deudas, ingresos, gastos y metas) para que los veas desde cualquier dispositivo.</li>
    <li>Tu contraseña no se guarda: solo una huella cifrada.</li>
    <li>El administrador de CERO puede consultar tus datos para darte apoyo y seguimiento. No los vende ni los comparte.</li>
    <li>Nunca te pediremos claves bancarias ni números de tarjeta.</li>
    <li>Puedes pedir que se borre tu cuenta y todos tus datos en cualquier momento.</li>
  </ul>`;
actions['ver-aviso'] = () => openSheet('Aviso de privacidad', AVISO);
actions['cuenta-form'] = (b) => { state.cuentaForm = b.dataset.v; ui.render(); };
actions['cuenta-demo'] = () => { state.onboarding = 'bienvenida'; ui.render(); };

function errorCuenta(msg) {
  const el = document.getElementById('cuenta-err');
  if (el) { el.textContent = msg; el.hidden = false; }
}
function ocupado(form, on, texto) {
  const b = form.querySelector('button[type=submit]');
  if (!b) return;
  if (on) { b.dataset.t = b.textContent; b.textContent = texto; b.disabled = true; } else { b.textContent = b.dataset.t || b.textContent; b.disabled = false; }
}

async function iniciar(j) {
  nube.setSesion({ token: j.token, usuario: j.usuario, nombre: j.nombre, rol: j.rol, expira: j.expira });
  prepararSesion(nube.sesion());
  state.onboarding = state.data?.perfil?.fechaInicial ? null : 'cargando';
  closeDialog();
  if (location.hash !== '#inicio') location.hash = '#inicio'; else ui.render();
  await bajarDeNube();
}

export const formsCuenta = {};
formsCuenta['entrar-cuenta'] = async (form) => {
  const fd = new FormData(form);
  ocupado(form, true, 'Entrando…');
  const j = await nube.api('entrar', { usuario: String(fd.get('usuario') || '').trim(), clave: String(fd.get('clave') || '') });
  ocupado(form, false);
  if (!j.ok) return errorCuenta(j.error);
  await iniciar(j);
};

formsCuenta['crear-cuenta'] = async (form) => {
  const fd = new FormData(form);
  if (!fd.get('aviso')) return errorCuenta('Para crear tu cuenta acepta el aviso de privacidad.');
  ocupado(form, true, 'Creando tu cuenta…');
  const j = await nube.api('registrar', {
    nombre: String(fd.get('nombre') || '').trim(), usuario: String(fd.get('usuario') || '').trim().toLowerCase(),
    correo: String(fd.get('correo') || '').trim(), clave: String(fd.get('clave') || ''), aceptoPrivacidad: true,
  });
  ocupado(form, false);
  if (!j.ok) return errorCuenta(j.error);
  await iniciar(j);
};

/* ------------------------------ Mi cuenta ------------------------------ */

export function tarjetaCuenta() {
  if (!nube.activa()) return '';
  const c = state.cuenta;
  if (!c) return `<section class="card"><div class="card-h"><h2>Tu cuenta</h2></div><p class="small">Crea una cuenta para ver tus datos desde cualquier dispositivo.</p><button class="btn primary" data-act="ir-cuenta">Entrar o crear cuenta</button></section>`;
  return `<section class="card cuenta-card"><div class="card-h"><h2>Tu cuenta</h2>${c.rol === 'admin' ? pill('Administrador', 'ok') : ''}</div>
    <p><strong>${esc(c.usuario)}</strong>${c.nombre ? ` · ${esc(c.nombre)}` : ''}</p>
    <p class="small">${icon('mail', 15)} Tu correo: ${lineaCorreo(c)}</p>
    <p class="small"><span id="nube-estado-perfil">${esc({ ok: 'Tus datos están guardados en tu cuenta.', guardando: 'Guardando en tu cuenta…', pendiente: 'Sin conexión: tus cambios están en este teléfono y se subirán solos.', error: 'No se pudo guardar en tu cuenta. Revisa tu internet.', conflicto: 'Hay cambios desde otro dispositivo.' }[nube.estadoActual()])}</span></p>
    <div class="row-wrap">
      <button class="btn" data-act="sincronizar">Actualizar desde mi cuenta</button>
      <button class="btn" data-act="cambiar-clave">Cambiar contraseña</button>
      <button class="btn" data-act="cambiar-correo">Cambiar correo</button>
      ${c.rol === 'admin' ? '<a class="btn" href="#admin">Panel de administración</a>' : ''}
      <button class="btn ghost" data-act="salir">Cerrar sesión</button>
    </div></section>`;
}

actions['reintentar-carga'] = () => { state.errorCarga = null; ui.render(); bajarDeNube(); };
actions['ir-cuenta'] = () => { state.onboarding = 'cuenta'; ui.render(); };
actions.sincronizar = async () => {
  if (nube.pendiente()) await nube.guardarAhora();
  await bajarDeNube(!nube.pendiente());
  await notify('Listo: tienes la versión más reciente de tu cuenta.');
};
actions.salir = async () => {
  if (nube.pendiente()) {
    const j = await nube.guardarAhora();
    if (!j.ok && !await ask('Hay cambios que todavía no se suben a tu cuenta. Si cierras sesión se quedan solo en este teléfono. ¿Cerrar de todos modos?', { ok: 'Cerrar sesión', peligro: true })) return;
  }
  await nube.api('salir');
  nube.setSesion(null);
  store.setAlGuardar(null);
  store.setCuenta(null);
  state.cuenta = null; aplicarRol();
  state.data = null; state.admin = null;
  state.onboarding = 'cuenta'; state.cuentaForm = 'entrar';
  location.hash = '#inicio';
  ui.render();
};
actions['cambiar-clave'] = () => openDialog('Cambiar contraseña', `
  <div class="field" data-field="actual"><label for="f_act">Contraseña actual</label><input id="f_act" name="actual" type="password" data-ojo="no" autocomplete="current-password" required><p class="ferr" hidden></p></div>
  <div class="field" data-field="nueva"><label for="f_nue">Nueva contraseña</label><input id="f_nue" name="nueva" type="password" autocomplete="new-password" minlength="8" required><small class="help">Mínimo 8 caracteres.</small><p class="ferr" hidden></p></div>`,
(fd, errs) => {
  const nueva = String(fd.get('nueva') || '');
  if (nueva.length < 8) { errs.nueva = 'Mínimo 8 caracteres.'; return false; }
  const actual = String(fd.get('actual') || '');
  setTimeout(async () => {
    const j = await nube.api('cambiarClave', { actual, nueva });
    await notify(j.ok ? 'Listo: tu contraseña cambió.' : j.error);
  }, 0);
}, { submitLabel: 'Cambiar' });

/** Las sesiones viejas no traen el correo: se pide al servidor una vez y se guarda con la sesión. */
let estadoCorreo = 'nada'; // nada · cargando · error
function lineaCorreo(c) {
  if (c.correo) return `<strong>${esc(c.correo)}</strong> <span class="muted">· ahí te llegan los avisos</span>`;
  if (c.correo === '') return '<span class="muted">sin registrar</span> · <button type="button" class="link" data-act="cambiar-correo">Agregar correo</button>';
  if (estadoCorreo === 'error') return '<span class="muted">no se pudo consultar</span> · <button type="button" class="link" data-act="ver-correo">Reintentar</button>';
  if (estadoCorreo === 'nada') setTimeout(() => actions['ver-correo'](), 0);
  return '<span class="muted">consultando…</span>';
}
actions['ver-correo'] = async () => {
  if (estadoCorreo === 'cargando' || !state.cuenta) return;
  estadoCorreo = 'cargando';
  let j = await nube.api('yo');
  if (!j.ok && j.red) { await new Promise((r) => setTimeout(r, 1500)); j = await nube.api('yo'); }
  if (j.ok && state.cuenta) {
    const correo = typeof j.correo === 'string' ? j.correo : '';
    state.cuenta = { ...state.cuenta, correo };
    const ses = nube.sesion(); if (ses) nube.setSesion({ ...ses, correo });
    estadoCorreo = 'nada';
  } else estadoCorreo = 'error';
  keepScroll(() => ui.render());
};

actions['cambiar-correo'] = () => openDialog('Cambiar correo', `
  <p class="small">A este correo te llegan los avisos de pagos. También puedes usarlo para entrar en lugar de tu usuario.</p>
  <div class="field" data-field="correo"><label for="f_cor">Correo nuevo</label><input id="f_cor" name="correo" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" value="${esc(state.cuenta?.correo || '')}" required><p class="ferr" hidden></p></div>
  <div class="field" data-field="clave"><label for="f_cc">Tu contraseña</label><input id="f_cc" name="clave" type="password" data-ojo="no" autocomplete="current-password" required><small class="help">Para confirmar que eres tú.</small><p class="ferr" hidden></p></div>`,
(fd, errs) => {
  const correo = String(fd.get('correo') || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) { errs.correo = 'Escribe un correo válido, por ejemplo nombre@gmail.com.'; return false; }
  const clave = String(fd.get('clave') || '');
  if (!clave) { errs.clave = 'Escribe tu contraseña.'; return false; }
  setTimeout(async () => {
    const j = await nube.api('cambiarCorreo', { correo, clave });
    if (j.ok) {
      state.cuenta = { ...state.cuenta, correo: j.correo };
      const s = nube.sesion(); if (s) nube.setSesion({ ...s, correo: j.correo });
      ui.render();
    }
    await notify(j.ok ? `Listo: tus avisos ahora llegan a ${j.correo}.` : j.error === 'Acción desconocida.' ? 'Esta opción se activa cuando el administrador actualice el servidor de CERO. Intenta más tarde.' : j.error);
  }, 0);
}, { submitLabel: 'Guardar correo' });

/* --------------------------- Panel de administración --------------------------- */

async function cargarAdmin() {
  state.admin = { ...(state.admin || {}), cargando: true, error: null };
  const [u, b] = await Promise.all([nube.api('admin.usuarios'), nube.api('admin.bitacora')]);
  state.admin = {
    ...(state.admin || {}), cargando: false,
    usuarios: u.ok ? u.usuarios : [], eventos: b.ok ? b.eventos : [],
    error: u.ok ? null : u.error, cargadoEn: Date.now(),
  };
  if (location.hash === '#admin') ui.render();
}

const ESTADO_CERO = { viable: ['Va bien', 'ok'], no_financiada: ['Le falta dinero', 'alerta'], fuera_horizonte: ['Tarda más de lo previsto', 'neutro'], sin_deudas: ['Sin deudas', 'ok'], incompleta: ['Faltan datos', 'neutro'], sin_datos: ['Sin capturar', 'neutro'] };
const fechaHora = (iso) => { try { return new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return String(iso || ''); } };
const hace = (iso) => {
  if (!iso) return '—';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`;
};

views.admin = () => {
  if (state.cuenta?.rol !== 'admin') {
    return `${pageHead({ crumb: 'Perfil', title: 'Administración' })}<section class="card"><p>Esta sección es solo para el administrador.</p></section>`;
  }
  const a = state.admin;
  if (!a || (!a.usuarios && !a.cargando)) { setTimeout(cargarAdmin, 0); }
  const head = pageHead({ crumb: 'Perfil', title: 'Administración', sub: 'Usuarios de CERO, su avance y lo que ha pasado en la plataforma.', actions: '<button class="btn" data-act="admin-recargar">Actualizar lista</button>' });
  if (!a?.usuarios) return `${head}${tabsDe('admin')}<section class="card"><p class="muted">${a?.error ? esc(a.error) : 'Cargando usuarios…'}</p></section>`;

  const us = a.usuarios;
  const q = (a.q || '').toLowerCase();
  const filtro = a.filtro || 'todos';
  const lista = us.filter((u) => (!q || `${u.usuario} ${u.nombre} ${u.correo}`.toLowerCase().includes(q))
    && (filtro === 'todos' || (filtro === 'suspendidos' ? u.estado !== 'activo' : filtro === 'faltante' ? (u.resumen?.faltante > 0) : filtro === 'inactivos' ? (Date.now() - new Date(u.ultimoAcceso).getTime() > 14 * 86400000) : true)));
  const sem = (d) => us.filter((u) => u.ultimoAcceso && Date.now() - new Date(u.ultimoAcceso).getTime() <= d * 86400000).length;
  const mes = state.hoy.slice(0, 7);
  const nuevos = us.filter((u) => String(u.creado).slice(0, 7) === mes).length;
  const deudaTotal = us.reduce((s, u) => s + (u.resumen?.totalDeuda || 0), 0);
  const conFaltante = us.filter((u) => u.resumen?.faltante > 0).length;
  const libres = us.filter((u) => u.resumen?.estado === 'viable').length;

  const filas = lista.map((u) => {
    const r = u.resumen || {};
    const [et, tono] = ESTADO_CERO[r.estado] || ESTADO_CERO.sin_datos;
    return {
      id: u.usuario, aria: u.usuario, clase: u.estado !== 'activo' ? 'muted-row' : '',
      cells: [
        `<strong>${esc(u.nombre || u.usuario)}</strong><br><span class="tiny">${esc(u.usuario)} · ${esc(u.correo)}</span>`,
        `${pill(et, tono)}${u.estado !== 'activo' ? ` ${pill('Suspendido', 'alerta')}` : ''}${u.rol === 'admin' ? ` ${pill('Admin', 'ok')}` : ''}`,
        r.deudas != null ? `${r.deudas} · ${money(r.totalDeuda || 0)}` : '—',
        r.fechaLibre ? fdate(r.fechaLibre) : '—',
        r.faltante > 0 ? `<span class="danger-t">${money(r.faltante)}</span>` : '—',
        hace(u.ultimoAcceso),
        u.creado ? fdate(String(u.creado).slice(0, 10)) : '—',
      ],
    };
  });

  return `${head}${tabsDe('admin')}
    <section class="card summary"><div class="stats four">
      ${stat('Usuarios', String(us.length), `${nuevos} nuevos este mes`)}
      ${stat('Activos esta semana', String(sem(7)), `${sem(30)} en los últimos 30 días`, 'good')}
      ${stat('Con dinero faltante', String(conFaltante), `${libres} van bien`, conFaltante ? 'warn' : '')}
      ${stat('Deuda registrada', money(deudaTotal), 'suma de todos los usuarios')}
    </div></section>
    <section class="card">
      <div class="card-h"><h2>Usuarios</h2><span class="muted small">${lista.length} de ${us.length}</span></div>
      <div class="admin-tools">
        <input type="search" id="admin-q" placeholder="Buscar por nombre, usuario o correo" value="${esc(a.q || '')}" aria-label="Buscar usuario">
        <div class="chips">${[['todos', 'Todos'], ['faltante', 'Con faltante'], ['inactivos', 'Sin entrar 14 días'], ['suspendidos', 'Suspendidos']].map(([k, l]) => `<button type="button" class="chip ${filtro === k ? 'on' : ''}" data-act="admin-filtro" data-v="${k}">${l}</button>`).join('')}</div>
      </div>
      ${table([{ t: 'Usuario' }, { t: 'Cómo va' }, { t: 'Deudas' }, { t: 'Fecha libre', hideSm: true }, { t: 'Le falta', hideSm: true }, { t: 'Último acceso' }, { t: 'Registro', det: true }], filas, { act: 'admin-usuario', vacio: '<p class="muted">No hay usuarios con ese filtro.</p>' })}
      <div class="row-wrap"><button class="btn ghost" data-act="admin-csv">Copiar lista para Excel</button></div>
    </section>
    <section class="card"><div class="card-h"><h2>Actividad reciente</h2></div>
      ${(a.eventos || []).length ? `<ul class="plain admin-log">${a.eventos.slice(0, state.vista === 'sencilla' ? 12 : 60).map((e) => `<li class="row-between"><span><strong>${esc(e.usuario)}</strong> · ${esc(ACCIONES[e.accion] || e.accion)}${e.detalle ? ` <span class="muted">(${esc(e.detalle)})</span>` : ''}</span><span class="tiny">${esc(fechaHora(e.fecha))}</span></li>`).join('')}</ul>` : '<p class="muted">Sin actividad todavía.</p>'}
    </section>`;
};

const ACCIONES = {
  registro: 'creó su cuenta', entrada: 'entró', cambio_clave: 'cambió su contraseña', admin_ver_datos: 'consultó los datos de',
  admin_estado: 'cambió el estado de', admin_clave_temporal: 'dio contraseña temporal a', admin_eliminar: 'eliminó la cuenta de',
};

actions['admin-recargar'] = () => { state.admin = { ...(state.admin || {}), usuarios: null }; cargarAdmin(); ui.render(); };
actions['admin-filtro'] = (b) => keepScroll(() => { state.admin.filtro = b.dataset.v; ui.render(); });

document.addEventListener('input', (e) => {
  if (e.target.id !== 'admin-q') return;
  state.admin.q = e.target.value;
  const pos = e.target.selectionStart;
  keepScroll(() => ui.render());
  const el = document.getElementById('admin-q');
  if (el) { el.focus(); el.setSelectionRange(pos, pos); }
});

actions['admin-csv'] = async () => {
  const us = state.admin?.usuarios || [];
  const filas = [['usuario', 'nombre', 'correo', 'estado', 'registro', 'ultimo_acceso', 'deudas', 'total_deuda', 'fecha_libre', 'faltante']]
    .concat(us.map((u) => [u.usuario, u.nombre, u.correo, u.estado, u.creado, u.ultimoAcceso, u.resumen?.deudas ?? '', u.resumen?.totalDeuda != null ? (u.resumen.totalDeuda / 100).toFixed(2) : '', u.resumen?.fechaLibre || '', u.resumen?.faltante != null ? (u.resumen.faltante / 100).toFixed(2) : '']));
  const txt = filas.map((f) => f.map((x) => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  try { await navigator.clipboard.writeText(txt); await notify('Lista copiada. Pégala en Excel o Google Sheets.'); } catch { openSheet('Lista de usuarios', `<textarea readonly rows="10">${esc(txt)}</textarea>`); }
};

actions['admin-usuario'] = async (b) => {
  const u = (state.admin?.usuarios || []).find((x) => x.usuario === b.dataset.id);
  if (!u) return;
  openSheet(u.nombre || u.usuario, `<p class="muted">Cargando sus datos…</p>`);
  const j = await nube.api('admin.datos', { usuario: u.usuario });
  const d = j.ok && j.datos ? S.migrate(j.datos) : null;
  let cuerpo = '';
  if (d) {
    let p = null;
    try { p = d.perfil?.fechaInicial ? E.project(d, { escenario: d.perfil.escenario, hoy: state.hoy }) : null; } catch { p = null; }
    const r = resumenDe(d, state.hoy);
    const [et, tono] = ESTADO_CERO[r.estado] || ESTADO_CERO.sin_datos;
    const deudas = (d.deudas || []).filter((x) => !x.archivado);
    cuerpo = `
      <p>${pill(et, tono)} ${r.fechaLibre ? `Queda libre el <strong>${fdate(r.fechaLibre)}</strong>.` : ''}</p>
      <div class="stats">
        ${stat('Tiene hoy', p?.ok ? money(p.liquidoHoy) : '—')}
        ${stat('Le falta', r.faltante > 0 ? money(r.faltante) : '$0', r.faltante > 0 && p?.primerFaltante ? `desde ${fdate(p.primerFaltante.fecha)}` : '', r.faltante > 0 ? 'warn' : 'good')}
        ${stat('Deuda pendiente', money(r.totalDeuda), `${r.deudas} deudas`)}
      </div>
      <h3>Deudas</h3>
      ${deudas.length ? `<ul class="plain">${deudas.map((x) => `<li class="row-between"><span>${esc(x.alias)}<br><span class="tiny">${esc(x.acreedor || '')}</span></span><span class="num">${money(E.debtPendingTotal(x, state.hoy, E.paidKeys(d), E.abonosCuotas(d)) || 0)}</span></li>`).join('')}</ul>` : '<p class="muted">Sin deudas capturadas.</p>'}
      <h3>Ingresos</h3>
      ${(d.ingresos || []).filter((x) => !x.archivado).map((x) => `<p class="row-between"><span>${esc(x.nombre)} <span class="tiny">· ${esc(E.FRECUENCIAS?.[x.frecuencia] || x.frecuencia)}</span></span><span class="num">${money(x.monto)}</span></p>`).join('') || '<p class="muted">Sin ingresos.</p>'}
      <p class="tiny">Última vez que guardó: ${j.actualizado ? esc(fechaHora(j.actualizado)) : '—'}</p>`;
  } else {
    cuerpo = `<p class="muted">${j.ok ? 'Este usuario todavía no ha capturado datos.' : esc(j.error)}</p>`;
  }
  const esAdmin = u.rol === 'admin';
  openSheet(u.nombre || u.usuario, `
    <p class="small">${esc(u.usuario)} · ${esc(u.correo)} · registrado ${u.creado ? fdate(String(u.creado).slice(0, 10)) : '—'} · último acceso ${hace(u.ultimoAcceso)}</p>
    ${cuerpo}
    <div class="stack admin-acciones">
      ${d ? `<button class="btn" data-act="admin-copiar" data-id="${esc(u.usuario)}">Copiar sus datos (respaldo)</button>` : ''}
      ${esAdmin ? '' : `<button class="btn" data-act="admin-clave" data-id="${esc(u.usuario)}">Darle contraseña temporal</button>
      <button class="btn" data-act="admin-estado" data-id="${esc(u.usuario)}" data-v="${u.estado === 'activo' ? 'suspendido' : 'activo'}">${u.estado === 'activo' ? 'Suspender cuenta' : 'Reactivar cuenta'}</button>
      <button class="btn danger" data-act="admin-eliminar" data-id="${esc(u.usuario)}">Eliminar cuenta y datos</button>`}
    </div>`);
  state.adminDatos = d;
};

actions['admin-copiar'] = async () => {
  const txt = JSON.stringify(state.adminDatos, null, 2);
  try { await navigator.clipboard.writeText(txt); await notify('Datos copiados. Puedes guardarlos como respaldo.'); } catch { openSheet('Datos del usuario', `<textarea readonly rows="12">${esc(txt)}</textarea>`); }
};
actions['admin-clave'] = async (b) => {
  if (!await ask(`¿Crear una contraseña temporal para ${b.dataset.id}? La actual dejará de funcionar y se cerrarán sus sesiones.`, { ok: 'Crear contraseña' })) return;
  const j = await nube.api('admin.clave', { usuario: b.dataset.id });
  await notify(j.ok ? `Contraseña temporal de ${b.dataset.id}: ${j.temporal} — Mándasela por un medio privado y pídele que la cambie en Perfil.` : j.error);
};
actions['admin-estado'] = async (b) => {
  const susp = b.dataset.v === 'suspendido';
  if (susp && !await ask(`¿Suspender a ${b.dataset.id}? No podrá entrar hasta que lo reactives. Sus datos se conservan.`, { ok: 'Suspender', peligro: true })) return;
  const j = await nube.api('admin.estado', { usuario: b.dataset.id, estado: b.dataset.v });
  closeDialog();
  if (!j.ok) await notify(j.error);
  actions['admin-recargar']();
};
actions['admin-eliminar'] = async (b) => {
  if (!await ask(`¿Eliminar la cuenta de ${b.dataset.id} y TODOS sus datos? No se puede deshacer.`, { ok: 'Eliminar para siempre', peligro: true })) return;
  const j = await nube.api('admin.eliminar', { usuario: b.dataset.id });
  closeDialog();
  if (!j.ok) await notify(j.error);
  actions['admin-recargar']();
};
