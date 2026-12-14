import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from './gas_mock.mjs';

const nuevo = () => crearServidor().llamar;

test('registro, entrada y rol de administrador', () => {
  const api = nuevo();
  const r = api({ accion: 'registrar', usuario: 'cesarsalazar', correo: 'c@x.com', nombre: 'César', clave: 'secreta123', aceptoPrivacidad: true });
  assert.equal(r.ok, true);
  assert.equal(r.rol, 'admin');
  const r2 = api({ accion: 'registrar', usuario: 'laura', correo: 'l@x.com', nombre: 'Laura', clave: 'secreta123', aceptoPrivacidad: true });
  assert.equal(r2.rol, 'usuario');
  assert.equal(api({ accion: 'registrar', usuario: 'laura', correo: 'otra@x.com', clave: 'secreta123', aceptoPrivacidad: true }).ok, false);
  assert.equal(api({ accion: 'registrar', usuario: 'pepe', correo: 'p@x.com', clave: 'corta', aceptoPrivacidad: true }).ok, false);
  assert.equal(api({ accion: 'registrar', usuario: 'pepe', correo: 'p@x.com', clave: 'secreta123' }).ok, false, 'sin aviso de privacidad');
  assert.equal(api({ accion: 'entrar', usuario: 'laura', clave: 'mala' }).ok, false);
  const e = api({ accion: 'entrar', usuario: 'L@X.com', clave: 'secreta123' });
  assert.equal(e.ok, true, 'entra también con correo');
  assert.equal(api({ accion: 'yo', token: e.token }).usuario, 'laura');
});

test('la contraseña no se guarda en texto', () => {
  const { llamar, hojas } = crearServidor();
  llamar({ accion: 'registrar', usuario: 'laura', correo: 'l@x.com', clave: 'secreta123', aceptoPrivacidad: true });
  const plano = JSON.stringify(hojas.get('Usuarios').filas);
  assert.equal(plano.includes('secreta123'), false);
});

test('guardar y cargar datos grandes (se parten en trozos) y detectar conflicto', () => {
  const api = nuevo();
  const { token } = api({ accion: 'registrar', usuario: 'laura', correo: 'l@x.com', clave: 'secreta123', aceptoPrivacidad: true });
  assert.equal(api({ accion: 'cargar', token }).datos, null);
  const datos = { perfil: { nombre: 'Laura' }, notas: 'x'.repeat(120000) };
  const g = api({ accion: 'guardar', token, datos, resumen: { deudas: 2 } });
  assert.equal(g.ok, true);
  const c = api({ accion: 'cargar', token });
  assert.deepEqual(c.datos, datos);
  // Otro dispositivo guarda con una base vieja → conflicto
  const g2 = api({ accion: 'guardar', token, datos: { a: 1 }, base: '2000-01-01T00:00:00.000Z' });
  assert.equal(g2.conflicto, true);
  assert.equal(api({ accion: 'guardar', token, datos: { a: 1 }, base: '2000-01-01T00:00:00.000Z', forzar: true }).ok, true);
  assert.deepEqual(api({ accion: 'cargar', token }).datos, { a: 1 });
});

test('panel de administración: lista, ver datos, suspender, clave temporal y eliminar', () => {
  const api = nuevo();
  const admin = api({ accion: 'registrar', usuario: 'cesarsalazar', correo: 'c@x.com', clave: 'secreta123', aceptoPrivacidad: true }).token;
  const laura = api({ accion: 'registrar', usuario: 'laura', correo: 'l@x.com', clave: 'secreta123', aceptoPrivacidad: true }).token;
  api({ accion: 'guardar', token: laura, datos: { perfil: { nombre: 'Laura' } }, resumen: { totalDeuda: 500000 } });
  assert.equal(api({ accion: 'admin.usuarios', token: laura }).ok, false, 'un usuario normal no entra al panel');
  const lista = api({ accion: 'admin.usuarios', token: admin });
  assert.equal(lista.usuarios.length, 2);
  assert.equal(lista.usuarios.find((u) => u.usuario === 'laura').resumen.totalDeuda, 500000);
  assert.equal(JSON.stringify(lista).includes('huella'), false, 'no expone huellas');
  assert.deepEqual(api({ accion: 'admin.datos', token: admin, usuario: 'laura' }).datos, { perfil: { nombre: 'Laura' } });
  assert.equal(api({ accion: 'admin.estado', token: admin, usuario: 'laura', estado: 'suspendido' }).ok, true);
  const s = api({ accion: 'cargar', token: laura });
  assert.equal(s.ok, false); assert.equal(s.codigo, 'sesion');
  assert.equal(api({ accion: 'entrar', usuario: 'laura', clave: 'secreta123' }).ok, false);
  api({ accion: 'admin.estado', token: admin, usuario: 'laura', estado: 'activo' });
  const t = api({ accion: 'admin.clave', token: admin, usuario: 'laura' }).temporal;
  assert.equal(api({ accion: 'entrar', usuario: 'laura', clave: t }).ok, true);
  assert.equal(api({ accion: 'admin.estado', token: admin, usuario: 'cesarsalazar', estado: 'suspendido' }).ok, false);
  assert.equal(api({ accion: 'admin.eliminar', token: admin, usuario: 'laura' }).ok, true);
  assert.equal(api({ accion: 'admin.usuarios', token: admin }).usuarios.length, 1);
  assert.ok(api({ accion: 'admin.bitacora', token: admin }).eventos.length > 3);
});

test('bloqueo tras 5 intentos fallidos y cambio de contraseña', () => {
  const api = nuevo();
  const { token } = api({ accion: 'registrar', usuario: 'laura', correo: 'l@x.com', clave: 'secreta123', aceptoPrivacidad: true });
  for (let i = 0; i < 5; i++) api({ accion: 'entrar', usuario: 'laura', clave: 'mala' });
  const r = api({ accion: 'entrar', usuario: 'laura', clave: 'secreta123' });
  assert.equal(r.ok, false); assert.match(r.error, /15 minutos/);
  assert.equal(api({ accion: 'cambiarClave', token, actual: 'mala', nueva: 'nuevaclave1' }).ok, false);
  assert.equal(api({ accion: 'cambiarClave', token, actual: 'secreta123', nueva: 'nuevaclave1' }).ok, true);
  assert.equal(api({ accion: 'salir', token }).ok, true);
  assert.equal(api({ accion: 'yo', token }).ok, false);
});

test('recuperarAdmin da una contraseña temporal al administrador (solo desde Apps Script)', () => {
  const { llamar, ctx } = crearServidor();
  ctx.Logger = { log() {} };
  llamar({ accion: 'registrar', usuario: 'cesarsalazar', correo: 'c@x.com', clave: 'olvidada123', aceptoPrivacidad: true });
  const temporal = ctx.recuperarAdmin();
  assert.equal(llamar({ accion: 'entrar', usuario: 'cesarsalazar', clave: 'olvidada123' }).ok, false);
  assert.equal(llamar({ accion: 'entrar', usuario: 'cesarsalazar', clave: temporal }).ok, true);
  assert.equal(llamar({ accion: 'recuperarAdmin' }).ok, false, 'no se puede llamar desde internet');
});

test('enviarAvisos manda correo solo a quien lo activó y con pagos cercanos', () => {
  const { llamar, ctx } = crearServidor();
  const correos = [];
  ctx.Logger = { log() {} };
  ctx.MailApp = { sendEmail: (o) => correos.push(o) };
  const a = llamar({ accion: 'registrar', usuario: 'laura', correo: 'l@x.com', nombre: 'Laura Solís', clave: 'secreta123', aceptoPrivacidad: true });
  const b = llamar({ accion: 'registrar', usuario: 'pepe', correo: 'p@x.com', clave: 'secreta123', aceptoPrivacidad: true });
  llamar({ accion: 'guardar', token: a.token, datos: { x: 1 }, resumen: { aviso: { correo: true, anticipacion: 3, proximos: [['2026-12-14', 'Coppel', 95000], ['2026-12-16', 'Tarjeta Oro', 180000], ['2027-01-20', 'Lejos', 1000]] } } });
  llamar({ accion: 'guardar', token: b.token, datos: { x: 1 }, resumen: { aviso: { correo: false, proximos: [['2026-12-14', 'X', 100]] } } });
  const env = ctx.enviarAvisos('2026-12-14'); // lunes
  assert.deepEqual([...env], ['laura']);
  assert.equal(correos.length, 1);
  assert.equal(correos[0].to, 'l@x.com');
  assert.match(correos[0].subject, /Hoy te toca Coppel \$950/);
  assert.match(correos[0].htmlBody, /Tarjeta Oro/, 'el lunes trae la semana');
  assert.doesNotMatch(correos[0].htmlBody, /Lejos/);
  assert.equal(ctx.enviarAvisos('2026-12-25').length, 0, 'sin pagos cercanos no manda nada');
});

test('cambiarCorreo pide la contraseña, valida y evita correos repetidos', () => {
  const api = nuevo();
  const a = api({ accion: 'registrar', usuario: 'laura', correo: 'l@x.com', clave: 'secreta123', aceptoPrivacidad: true });
  api({ accion: 'registrar', usuario: 'pepe', correo: 'p@x.com', clave: 'secreta123', aceptoPrivacidad: true });
  assert.equal(api({ accion: 'cambiarCorreo', token: a.token, correo: 'nuevo@x.com', clave: 'mala' }).ok, false);
  assert.equal(api({ accion: 'cambiarCorreo', token: a.token, correo: 'no-es-correo', clave: 'secreta123' }).ok, false);
  assert.equal(api({ accion: 'cambiarCorreo', token: a.token, correo: 'P@x.com', clave: 'secreta123' }).ok, false, 'correo de otra cuenta');
  const r = api({ accion: 'cambiarCorreo', token: a.token, correo: ' Nuevo@X.com ', clave: 'secreta123' });
  assert.equal(r.ok, true); assert.equal(r.correo, 'nuevo@x.com');
  assert.equal(api({ accion: 'yo', token: a.token }).correo, 'nuevo@x.com');
  assert.equal(api({ accion: 'entrar', usuario: 'nuevo@x.com', clave: 'secreta123' }).ok, true, 'entra con el correo nuevo');
});

test('niveles de avisos: tranquilo, normal y muy pendiente; olvidado una sola vez; cierre el día 1', () => {
  const { llamar, ctx } = crearServidor();
  let correos = [];
  ctx.Logger = { log() {} };
  ctx.MailApp = { sendEmail: (o) => correos.push(o) };
  const reg = (u) => llamar({ accion: 'registrar', usuario: u, correo: u + '@x.com', clave: 'secreta123', aceptoPrivacidad: true }).token;
  const prox = [['2026-12-16', 'Coppel', 95000], ['2027-01-05', 'Tarjeta', 180000]];
  for (const [u, nivel] of [['tranq', 'tranquilo'], ['norm', 'normal'], ['pend', 'pendiente']]) {
    llamar({ accion: 'guardar', token: reg(u), datos: { x: 1 }, resumen: { aviso: { correo: true, nivel, anticipacion: 3, proximos: prox } } });
  }
  const quien = (hoy) => { correos = []; ctx.enviarAvisos(hoy); return correos.map((c) => c.to.split('@')[0]).sort(); };
  assert.deepEqual(quien('2026-12-13'), ['pend'], '3 días antes: solo muy pendiente');
  assert.deepEqual(quien('2026-12-15'), ['norm', 'pend'], 'un día antes: normal y muy pendiente');
  assert.deepEqual(quien('2026-12-16'), ['norm', 'pend', 'tranq'], 'el día: todos');
  assert.deepEqual(quien('2026-12-17'), ['norm', 'pend', 'tranq'], 'al día siguiente: ¿ya quedó? (una vez)');
  assert.match(correos[0].subject, /¿Ya quedó tu pago de Coppel\?/);
  assert.deepEqual(quien('2026-12-18'), [], 'no insiste más');
  correos = []; ctx.enviarAvisos('2027-01-01');
  assert.ok(correos.length >= 3 && correos.every((c) => /Cerraste diciembre/.test(c.subject) || /semana/i.test(c.subject) || /toca/.test(c.subject)));
  assert.equal(correos.filter((c) => /Cerraste diciembre/.test(c.subject)).length, 3, 'cierre de mes para todos');
});
