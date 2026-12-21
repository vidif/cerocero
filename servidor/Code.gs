/**
 * CERO · Servidor en Google Apps Script (cuentas, sesiones, datos por usuario y administración).
 *
 * Cómo se usa: se pega en Extensiones → Apps Script de una hoja de Google, se ejecuta una vez
 * «instalar» y se publica como «Aplicación web» (Ejecutar como: yo · Acceso: cualquier usuario).
 *
 * Seguridad (prueba piloto):
 * - Las contraseñas no se guardan: solo una huella (SHA-256 con sal y 1,000 vueltas).
 * - Las sesiones se guardan como huella del token y vencen a los 30 días.
 * - 5 intentos fallidos bloquean la cuenta 15 minutos.
 * - Nadie debe tener acceso de edición a la hoja salvo el administrador.
 */

const ADMIN = 'cesarsalazar';           // Usuario con rol de administrador.
const DIAS_SESION = 30;
const VUELTAS = 1000;
const TROZO = 45000;                    // Una celda admite 50,000 caracteres; los datos se parten.

const HOJAS = {
  Usuarios: ['usuario', 'correo', 'nombre', 'sal', 'huella', 'rol', 'estado', 'creado', 'ultimoAcceso', 'aceptoPrivacidad'],
  Sesiones: ['huellaToken', 'usuario', 'expira', 'creada'],
  Datos: ['usuario', 'actualizado', 'resumen', 'partes'],
  Bitacora: ['fecha', 'usuario', 'accion', 'detalle'],
};

/* ----------------------------- Instalación ----------------------------- */

function instalar() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(HOJAS).forEach((nombre) => {
    let h = ss.getSheetByName(nombre);
    if (!h) h = ss.insertSheet(nombre);
    if (h.getLastRow() === 0) {
      h.appendRow(HOJAS[nombre]);
      h.setFrozenRows(1);
      h.getRange(1, 1, 1, HOJAS[nombre].length).setFontWeight('bold');
    }
    // Todo como texto: evita que Sheets convierta fechas o números y altere los datos.
    h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).setNumberFormat('@');
  });
  const hoja1 = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (hoja1 && ss.getSheets().length > 1 && hoja1.getLastRow() === 0) ss.deleteSheet(hoja1);
  return 'Listo: hojas creadas.';
}

/* ------------------------------- Entrada ------------------------------- */

/* --------------------------- Avisos por correo ---------------------------
 * Cada mañana revisa los próximos pagos que cada usuario guardó (en su resumen) y, si tiene
 * algo que pagar hoy, vencido o dentro de sus días de anticipación, le manda un correo.
 * Los lunes manda además el resumen de la semana. Solo a quien activó «Avisarme por correo».
 * Para activarlo: en Apps Script elige «instalarAvisos» y toca ▶ Ejecutar (una sola vez).
 */
const ZONA = 'America/Mazatlan';
const SITIO = 'https://cerocero.netlify.app';

function instalarAvisos() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'enviarAvisos').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('enviarAvisos').timeBased().atHour(8).everyDays(1).inTimezone(ZONA).create();
  Logger.log('Listo: los avisos por correo salen todos los días a las 8:00 am (hora de Culiacán).');
}

function enviarAvisos(hoyForzado) {
  const hoy = hoyForzado || Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd');
  const dia = new Date(hoy + 'T12:00:00Z');
  const lunes = dia.getUTCDay() === 1;
  const primero = hoy.slice(8) === '01';
  const ayer = sumarDias(hoy, -1), manana = sumarDias(hoy, 1), semana = sumarDias(hoy, 6);
  const usuarios = leer('Usuarios');
  const enviados = [];
  leer('Datos').forEach((d) => {
    const r = parse(d.resumen, {});
    const av = r.aviso;
    if (!av || !av.correo || !Array.isArray(av.proximos)) return;
    const u = usuarios.find((x) => x.usuario === d.usuario);
    if (!u || u.estado !== 'activo' || !u.correo) return;
    // Nivel de avisos que eligió el usuario: tranquilo · normal · pendiente (muy pendiente).
    const nivel = ['tranquilo', 'normal', 'pendiente'].indexOf(av.nivel) >= 0 ? av.nivel : 'normal';
    const ant = Math.min(Math.max(Number(av.anticipacion) || 3, 1), 14);
    const pagos = av.proximos.map((x) => ({ fecha: String(x[0]), concepto: String(x[1] || ''), monto: Number(x[2]) || 0 }));
    const nombre = u.nombre ? ' ' + esc(String(u.nombre).split(' ')[0]) : '';

    // Cierre de mes: el día 1, un resumen positivo para todos los niveles.
    if (primero) {
      const mesPasado = MESES_L[Number(ayer.slice(5, 7)) - 1], mesNuevo = MESES_L[Number(hoy.slice(5, 7)) - 1];
      const delMes = pagos.filter((x) => x.fecha.slice(0, 7) === hoy.slice(0, 7));
      const html = marco(`<p>Hola${nombre}, cerraste <strong>${mesPasado}</strong>. 🎉</p>
        <p>Entra a CERO para ver tu cierre del mes: tus pagos a tiempo, tus reconocimientos y cómo vas.</p>
        ${delMes.length ? `<p>En <strong>${mesNuevo}</strong> tienes ${delMes.length} ${delMes.length === 1 ? 'pago' : 'pagos'} por <strong>${pesos(suma(delMes))}</strong>. Te avisaremos con tiempo.</p>` : `<p>En <strong>${mesNuevo}</strong> no tienes pagos de deudas registrados.</p>`}`, 'Ver mi cierre del mes', SITIO + '/#cierre');
      MailApp.sendEmail({ to: u.correo, subject: `CERO · Cerraste ${mesPasado}: mira cómo te fue`, htmlBody: html, name: 'CERO' });
      bitacora(u.usuario, 'aviso_correo', 'cierre de mes');
    }

    const olvidados = pagos.filter((x) => x.fecha === ayer); // un pago que se pasó se avisa una sola vez
    const deHoy = pagos.filter((x) => x.fecha === hoy);
    const pronto = nivel === 'tranquilo' ? [] : nivel === 'normal' ? pagos.filter((x) => x.fecha === manana) : pagos.filter((x) => x.fecha > hoy && x.fecha <= sumarDias(hoy, ant));
    const deSemana = lunes ? pagos.filter((x) => x.fecha >= hoy && x.fecha <= semana) : [];
    if (!olvidados.length && !deHoy.length && !pronto.length && !deSemana.length) return;
    const asunto = deHoy.length
      ? `CERO · Hoy te toca ${deHoy.length === 1 ? deHoy[0].concepto + ' ' + pesos(deHoy[0].monto) : deHoy.length + ' pagos: ' + pesos(suma(deHoy))}`
      : olvidados.length ? `CERO · ¿Ya quedó tu pago de ${olvidados[0].concepto}?`
      : lunes && deSemana.length ? `CERO · Tu semana: ${deSemana.length} ${deSemana.length === 1 ? 'pago' : 'pagos'} por ${pesos(suma(deSemana))}`
      : `CERO · ${pronto[0].fecha === manana ? 'Mañana' : 'El ' + fechaCorta(pronto[0].fecha)} te toca ${pronto[0].concepto}`;
    const bloque = (titulo, xs) => xs.length ? `<h3 style="margin:18px 0 6px;font-size:15px;color:#123a6b">${titulo}</h3><table style="width:100%;border-collapse:collapse;font-size:14px">${xs.map((x) => `<tr><td style="padding:6px 0;border-bottom:1px solid #e5e9f0;color:#5b6475;width:70px">${fechaCorta(x.fecha)}</td><td style="padding:6px 0;border-bottom:1px solid #e5e9f0">${esc(x.concepto)}</td><td style="padding:6px 0;border-bottom:1px solid #e5e9f0;text-align:right;font-weight:700">${pesos(x.monto)}</td></tr>`).join('')}${xs.length > 1 ? `<tr><td></td><td style="padding:6px 0;color:#5b6475">Total</td><td style="padding:6px 0;text-align:right;font-weight:800">${pesos(suma(xs))}</td></tr>` : ''}</table>` : '';
    const html = marco(`<p>Hola${nombre}, esto es lo que viene:</p>
      ${bloque('Hoy te toca', deHoy)}
      ${bloque(nivel === 'normal' ? 'Mañana' : `En los próximos ${ant} días`, pronto)}
      ${lunes ? bloque('Tu semana', deSemana) : ''}
      ${olvidados.length ? `${bloque('¿Ya quedó?', olvidados)}<p style="font-size:13px;color:#5b6475">Si ya lo pagaste, solo márcalo en CERO. Si no, págalo en cuanto puedas para evitar recargos.</p>` : ''}`, 'Abrir CERO y marcar pagos', SITIO);
    MailApp.sendEmail({ to: u.correo, subject: asunto, htmlBody: html, name: 'CERO' });
    bitacora(u.usuario, 'aviso_correo', asunto);
    enviados.push(u.usuario);
  });
  Logger.log('Avisos enviados: ' + enviados.length);
  return enviados;
}

const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function marco(cuerpo, boton, liga) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:auto;color:#14213d">
    <p style="font-size:20px;font-weight:800;letter-spacing:3px;color:#123a6b;margin:0">CERO</p>
    <p style="color:#0f8a6c;margin:2px 0 16px">Tu libertad tiene una fecha.</p>
    ${cuerpo}
    <p style="margin:22px 0"><a href="${liga}" style="background:#123a6b;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:700">${boton}</a></p>
    <p style="font-size:12px;color:#7a8394">Recibes este correo porque activaste «Avisarme por correo» en CERO (Pagos → Próximos pagos). Ahí mismo eliges qué tanto quieres que te avisemos, o lo apagas.</p></div>`;
}
function sumarDias(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function suma(xs) { return xs.reduce((a, x) => a + x.monto, 0); }
function pesos(c) { return '$' + Math.round(c / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function fechaCorta(iso) { const m = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']; return Number(iso.slice(8)) + ' ' + m[Number(iso.slice(5, 7)) - 1]; }
function esc(t) { return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

/* ------------------- Recuperación de la cuenta de administrador -------------------
 * Si el administrador olvida su contraseña: abre Apps Script, elige «recuperarAdmin» arriba,
 * toca «Ejecutar» y copia la contraseña temporal que aparece en el «Registro de ejecución».
 * Solo puede hacerlo quien es dueño de la hoja; no se puede llamar desde internet.
 */
function recuperarAdmin() {
  const temporal = 'cero-' + Utilities.getUuid().slice(0, 8);
  const sal = Utilities.getUuid();
  if (!actualizarCampo('Usuarios', 'usuario', ADMIN, { sal, huella: huella(sal, temporal), estado: 'activo' })) {
    throw new Error('No existe la cuenta ' + ADMIN + '. Créala desde la plataforma con «Crear cuenta».');
  }
  borrarFilas('Sesiones', (s) => s.usuario === ADMIN);
  CacheService.getScriptCache().remove('fallos:' + ADMIN);
  bitacora(ADMIN, 'recuperacion_admin', 'desde Apps Script');
  Logger.log('Tu usuario: ' + ADMIN + '  ·  Contraseña temporal: ' + temporal + '  ·  Entra y cámbiala en Perfil.');
  return temporal;
}

function doGet() {
  return json({ ok: true, servicio: 'CERO', version: 1 });
}

function doPost(e) {
  let p = {};
  try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json({ ok: false, error: 'Solicitud no válida.' }); }
  const acciones = {
    registrar, entrar, salir, yo, cargar, guardar, cambiarClave, cambiarCorreo,
    'admin.usuarios': adminUsuarios, 'admin.datos': adminDatos, 'admin.estado': adminEstado,
    'admin.clave': adminClave, 'admin.eliminar': adminEliminar, 'admin.bitacora': adminBitacora,
  };
  const f = acciones[p.accion];
  if (!f) return json({ ok: false, error: 'Acción desconocida.' });
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    return json(f(p));
  } catch (err) {
    return json({ ok: false, codigo: err && err.codigo || null, error: err && err.publico ? err.message : 'Error del servidor. Intenta de nuevo.', detalle: err && err.publico ? undefined : String(err && err.message || err).slice(0, 200) });
  } finally {
    try { lock.releaseLock(); } catch (e2) { /* nada */ }
  }
}

/* ------------------------------- Cuentas ------------------------------- */

function registrar(p) {
  const usuario = limpiarUsuario(p.usuario);
  const correo = String(p.correo || '').trim().toLowerCase();
  const nombre = String(p.nombre || '').trim().slice(0, 80);
  const clave = String(p.clave || '');
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) falla('El usuario debe tener de 3 a 30 letras minúsculas, números, punto, guion o guion bajo.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) falla('Escribe un correo válido.');
  if (clave.length < 8) falla('La contraseña debe tener al menos 8 caracteres.');
  if (!p.aceptoPrivacidad) falla('Debes aceptar el aviso de privacidad.');
  const filas = leer('Usuarios');
  if (filas.some((u) => u.usuario === usuario)) falla('Ese usuario ya existe. Elige otro.');
  if (filas.some((u) => u.correo === correo)) falla('Ya hay una cuenta con ese correo.');
  const sal = Utilities.getUuid();
  const ahora = new Date().toISOString();
  hoja('Usuarios').appendRow([usuario, correo, nombre, sal, huella(sal, clave), usuario === ADMIN ? 'admin' : 'usuario', 'activo', ahora, ahora, ahora]);
  bitacora(usuario, 'registro', '');
  return Object.assign({ ok: true }, nuevaSesion(usuario));
}

function entrar(p) {
  const id = String(p.usuario || '').trim().toLowerCase();
  const clave = String(p.clave || '');
  const cache = CacheService.getScriptCache();
  const kFallos = 'fallos:' + id;
  const fallos = Number(cache.get(kFallos) || 0);
  if (fallos >= 5) falla('Demasiados intentos. Espera 15 minutos e intenta de nuevo.');
  const u = leer('Usuarios').find((x) => x.usuario === id || x.correo === id);
  if (!u || huella(u.sal, clave) !== u.huella) {
    cache.put(kFallos, String(fallos + 1), 900);
    falla('Usuario o contraseña incorrectos.');
  }
  if (u.estado !== 'activo') falla('Tu cuenta está suspendida. Contacta al administrador.');
  cache.remove(kFallos);
  actualizarCampo('Usuarios', 'usuario', u.usuario, { ultimoAcceso: new Date().toISOString() });
  bitacora(u.usuario, 'entrada', '');
  return Object.assign({ ok: true }, nuevaSesion(u.usuario));
}

function salir(p) {
  const h = huellaToken(p.token);
  borrarFilas('Sesiones', (s) => s.huellaToken === h);
  return { ok: true };
}

function yo(p) {
  const u = sesion(p.token);
  return { ok: true, usuario: u.usuario, nombre: u.nombre, correo: u.correo, rol: u.rol };
}

function cambiarClave(p) {
  const u = sesion(p.token);
  if (huella(u.sal, String(p.actual || '')) !== u.huella) falla('Tu contraseña actual no coincide.');
  if (String(p.nueva || '').length < 8) falla('La nueva contraseña debe tener al menos 8 caracteres.');
  const sal = Utilities.getUuid();
  actualizarCampo('Usuarios', 'usuario', u.usuario, { sal, huella: huella(sal, String(p.nueva)) });
  // Al cambiar la contraseña se cierran todas las demás sesiones (otros teléfonos o computadoras). Esta sigue abierta.
  const mia = huellaToken(p.token);
  borrarFilas('Sesiones', (s) => s.usuario === u.usuario && s.huellaToken !== mia);
  bitacora(u.usuario, 'cambio_clave', 'otras sesiones cerradas');
  return { ok: true };
}

function cambiarCorreo(p) {
  const u = sesion(p.token);
  if (huella(u.sal, String(p.clave || '')) !== u.huella) falla('Tu contraseña no coincide.');
  const correo = String(p.correo || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) falla('Escribe un correo válido.');
  if (correo === u.correo) return { ok: true, correo };
  if (leer('Usuarios').some((x) => x.correo === correo && x.usuario !== u.usuario)) falla('Ya hay otra cuenta con ese correo.');
  actualizarCampo('Usuarios', 'usuario', u.usuario, { correo });
  bitacora(u.usuario, 'cambio_correo', '');
  return { ok: true, correo };
}

/* -------------------------------- Datos -------------------------------- */

function cargar(p) {
  const u = sesion(p.token);
  const d = datosDe(u.usuario);
  return { ok: true, datos: d ? d.datos : null, actualizado: d ? d.actualizado : null };
}

function guardar(p) {
  const u = sesion(p.token);
  const texto = typeof p.datos === 'string' ? p.datos : JSON.stringify(p.datos || null);
  if (!texto || texto === 'null') falla('No hay datos para guardar.');
  if (texto.length > 2000000) falla('Tus datos son demasiado grandes.');
  const previo = datosDe(u.usuario);
  // Sin base (un teléfono que nunca bajó la copia de la nube) tampoco puede sobrescribir: se avisa como conflicto.
  if (previo && !p.forzar && (!p.base || new Date(previo.actualizado).getTime() !== new Date(p.base).getTime())) {
    return { ok: false, conflicto: true, actualizado: previo.actualizado, error: 'Hay cambios más nuevos guardados desde otro dispositivo.' };
  }
  const actualizado = new Date().toISOString();
  const partes = [];
  for (let i = 0; i < texto.length; i += TROZO) partes.push(texto.slice(i, i + TROZO));
  const resumen = JSON.stringify(p.resumen || {}).slice(0, 4000);
  const fila = [u.usuario, actualizado, resumen, partes.length].concat(partes);
  const h = hoja('Datos');
  const n = filaDe('Datos', 'usuario', u.usuario);
  if (n) {
    h.getRange(n, 1, 1, Math.max(h.getLastColumn(), fila.length)).clearContent();
    h.getRange(n, 1, 1, fila.length).setValues([fila]);
  } else {
    h.appendRow(fila);
  }
  return { ok: true, actualizado };
}

/* ---------------------------- Administración ---------------------------- */

function adminUsuarios(p) {
  soloAdmin(p.token);
  const datos = {};
  leerCrudo('Datos').forEach((r) => { datos[r[0]] = { actualizado: r[1], resumen: parse(r[2], {}) }; });
  const usuarios = leer('Usuarios').map((u) => ({
    usuario: u.usuario, correo: u.correo, nombre: u.nombre, rol: u.rol, estado: u.estado,
    creado: u.creado, ultimoAcceso: u.ultimoAcceso,
    actualizado: datos[u.usuario] ? datos[u.usuario].actualizado : null,
    resumen: datos[u.usuario] ? datos[u.usuario].resumen : null,
  }));
  return { ok: true, usuarios };
}

function adminDatos(p) {
  const a = soloAdmin(p.token);
  const usuario = limpiarUsuario(p.usuario);
  const d = datosDe(usuario);
  bitacora(a.usuario, 'admin_ver_datos', usuario);
  return { ok: true, datos: d ? d.datos : null, actualizado: d ? d.actualizado : null };
}

function adminEstado(p) {
  const a = soloAdmin(p.token);
  const usuario = limpiarUsuario(p.usuario);
  if (usuario === ADMIN) falla('No puedes suspender la cuenta de administrador.');
  const estado = p.estado === 'suspendido' ? 'suspendido' : 'activo';
  if (!actualizarCampo('Usuarios', 'usuario', usuario, { estado })) falla('No existe ese usuario.');
  if (estado === 'suspendido') borrarFilas('Sesiones', (s) => s.usuario === usuario);
  bitacora(a.usuario, 'admin_estado', usuario + ' → ' + estado);
  return { ok: true };
}

function adminClave(p) {
  const a = soloAdmin(p.token);
  const usuario = limpiarUsuario(p.usuario);
  const temporal = 'cero-' + Utilities.getUuid().slice(0, 8);
  const sal = Utilities.getUuid();
  if (!actualizarCampo('Usuarios', 'usuario', usuario, { sal, huella: huella(sal, temporal) })) falla('No existe ese usuario.');
  borrarFilas('Sesiones', (s) => s.usuario === usuario);
  bitacora(a.usuario, 'admin_clave_temporal', usuario);
  return { ok: true, temporal };
}

function adminEliminar(p) {
  const a = soloAdmin(p.token);
  const usuario = limpiarUsuario(p.usuario);
  if (usuario === ADMIN) falla('No puedes eliminar la cuenta de administrador.');
  borrarFilas('Usuarios', (u) => u.usuario === usuario);
  borrarFilas('Sesiones', (s) => s.usuario === usuario);
  const n = filaDe('Datos', 'usuario', usuario);
  if (n) hoja('Datos').deleteRow(n);
  bitacora(a.usuario, 'admin_eliminar', usuario);
  return { ok: true };
}

function adminBitacora(p) {
  soloAdmin(p.token);
  const filas = leer('Bitacora');
  return { ok: true, eventos: filas.slice(-300).reverse() };
}

/* ------------------------------- Apoyos -------------------------------- */

function nuevaSesion(usuario) {
  const token = Utilities.getUuid() + Utilities.getUuid();
  const expira = new Date(Date.now() + DIAS_SESION * 86400000).toISOString();
  // Limpia sesiones vencidas de paso.
  const ahora = new Date().toISOString();
  borrarFilas('Sesiones', (s) => s.expira < ahora);
  hoja('Sesiones').appendRow([huellaToken(token), usuario, expira, ahora]);
  const u = leer('Usuarios').find((x) => x.usuario === usuario);
  return { token, usuario, nombre: u.nombre, correo: u.correo, rol: u.rol, expira };
}

function sesion(token) {
  if (!token) falla('Tu sesión terminó. Vuelve a entrar.', 'sesion');
  const h = huellaToken(token);
  const s = leer('Sesiones').find((x) => x.huellaToken === h);
  if (!s || s.expira < new Date().toISOString()) falla('Tu sesión terminó. Vuelve a entrar.', 'sesion');
  const u = leer('Usuarios').find((x) => x.usuario === s.usuario);
  if (!u || u.estado !== 'activo') falla('Tu cuenta no está activa.', 'sesion');
  return u;
}

function soloAdmin(token) {
  const u = sesion(token);
  if (u.rol !== 'admin') falla('Solo el administrador puede hacer esto.');
  return u;
}

function datosDe(usuario) {
  const n = filaDe('Datos', 'usuario', usuario);
  if (!n) return null;
  const h = hoja('Datos');
  const fila = h.getRange(n, 1, 1, h.getLastColumn()).getValues()[0];
  const partes = Number(fila[3] || 0);
  const texto = fila.slice(4, 4 + partes).join('');
  return { actualizado: fila[1] instanceof Date ? fila[1].toISOString() : String(fila[1]), datos: parse(texto, null) };
}

function huella(sal, clave) {
  let v = sal + '|' + clave;
  for (let i = 0; i < VUELTAS; i++) v = hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, v, Utilities.Charset.UTF_8));
  return v;
}
function huellaToken(t) {
  return hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(t || ''), Utilities.Charset.UTF_8));
}
function hex(bytes) {
  return bytes.map((b) => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function hoja(nombre) {
  const h = SpreadsheetApp.getActive().getSheetByName(nombre);
  if (!h) falla('Falta la hoja «' + nombre + '». Ejecuta «instalar».');
  return h;
}
function leerCrudo(nombre) {
  const h = hoja(nombre);
  if (h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, h.getLastColumn()).getValues();
}
function leer(nombre) {
  const cols = HOJAS[nombre];
  return leerCrudo(nombre).map((r) => {
    const o = {};
    cols.forEach((c, i) => { o[c] = r[i] instanceof Date ? r[i].toISOString() : String(r[i]); });
    return o;
  });
}
function filaDe(nombre, col, valor) {
  const i = HOJAS[nombre].indexOf(col);
  const filas = leerCrudo(nombre);
  for (let k = 0; k < filas.length; k++) if (String(filas[k][i]) === valor) return k + 2;
  return 0;
}
function actualizarCampo(nombre, col, valor, cambios) {
  const n = filaDe(nombre, col, valor);
  if (!n) return false;
  const h = hoja(nombre);
  Object.keys(cambios).forEach((c) => {
    const j = HOJAS[nombre].indexOf(c);
    if (j >= 0) h.getRange(n, j + 1).setValue(cambios[c]);
  });
  return true;
}
function borrarFilas(nombre, cond) {
  const h = hoja(nombre);
  const filas = leer(nombre);
  for (let k = filas.length - 1; k >= 0; k--) if (cond(filas[k])) h.deleteRow(k + 2);
}
function bitacora(usuario, accion, detalle) {
  try { hoja('Bitacora').appendRow([new Date().toISOString(), usuario, accion, String(detalle || '').slice(0, 300)]); } catch (e) { /* nada */ }
}
function limpiarUsuario(u) {
  return String(u || '').trim().toLowerCase();
}
function parse(t, defecto) {
  try { return JSON.parse(t); } catch (e) { return defecto; }
}
function falla(mensaje, codigo) {
  const e = new Error(mensaje);
  e.publico = true;
  e.codigo = codigo;
  throw e;
}
function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
