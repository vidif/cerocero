// Pruebas del motor financiero CERO v0.1 — ejecutar con:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toCents, expandRecurrence, lastOccurrence, addMonthsClamped, project, budgetAmount,
  proposePreventionMission, missionProgress, monthsToZeroNoInterest, compareSubstitution,
  debtPendingTotal, transactionApplies,
} from '../js/engine.js';
import { validateDataset, emptyDataset } from '../js/schema.js';

const $ = (pesos) => pesos * 100;
const base = (over = {}) => ({
  ...emptyDataset(),
  perfil: { ...emptyDataset().perfil, fechaInicial: '2027-01-01', saldoInicial: 0, reservaProtegida: 0, ...over },
});

test('Dinero: conversión a centavos sin flotantes', () => {
  assert.equal(toCents('1,234.5'), 123450);
  assert.equal(toCents('$ 90,000'), 9000000);
  assert.equal(toCents('0.1'), 10);
  assert.equal(toCents('abc'), null);
  assert.equal(toCents('1.234'), null);
  assert.equal(toCents(19.99), 1999);
});

test('Caso sin intereses: $90,000 → 18 meses con $5,000; 12 con $7,500; diferencia 6', () => {
  const a = monthsToZeroNoInterest($(90000), $(5000));
  const b = monthsToZeroNoInterest($(90000), $(7500));
  assert.equal(a, 18);
  assert.equal(b, 12);
  assert.equal(a - b, 6);
});

test('Caso de liquidez: alerta faltante de $1,000 el día 5 aunque el periodo cierre positivo', () => {
  const d = base();
  d.deudas.push({ id: 'd1', alias: 'Tarjeta', calendario: 'recurrente', cuota: $(1000), rec: { freq: 'unica', inicio: '2027-01-05' }, saldoCapital: $(1000) });
  d.ingresos.push({ id: 'i1', fuente: 'Pago cliente', monto: $(2000), certeza: 'confirmado', rec: { freq: 'unica', inicio: '2027-01-10' } });
  const p = project(d, { hoy: '2027-01-01' });
  assert.equal(p.primerFaltante.fecha, '2027-01-05');
  assert.equal(p.primerFaltante.monto, $(1000));
  assert.equal(p.dias.find((x) => x.fecha === '2027-01-10').cierre, $(1000)); // termina positivo
  assert.equal(p.cero.estado, 'no_financiada');
  assert.equal(p.cero.fecha, null); // no se inventa fecha
});

test('Mismo día: el ingreso NO se supone antes del pago (orden conservador)', () => {
  const d = base();
  d.deudas.push({ id: 'd1', alias: 'Préstamo', calendario: 'recurrente', cuota: $(500), rec: { freq: 'unica', inicio: '2027-01-03' } });
  d.ingresos.push({ id: 'i1', fuente: 'Sueldo', monto: $(800), certeza: 'confirmado', rec: { freq: 'unica', inicio: '2027-01-03' } });
  const p = project(d, { hoy: '2027-01-01' });
  const dia = p.dias.find((x) => x.fecha === '2027-01-03');
  assert.equal(dia.minIntradia, -$(500));
  assert.equal(dia.faltante, $(500));
  assert.equal(dia.cierre, $(300));
});

test('Fechas: mensual día 31 se recorta a fin de mes y respeta bisiesto', () => {
  const f = expandRecurrence({ freq: 'mensual', inicio: '2028-01-31', veces: 4 }, '2028-01-01', '2028-12-31');
  assert.deepEqual(f, ['2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30']);
  assert.equal(addMonthsClamped('2027-01-31', 1), '2027-02-28');
});

test('Fechas: bimestral cada 2 meses con recorte a fin de mes', () => {
  const f = expandRecurrence({ freq: 'bimestral', inicio: '2027-12-31', veces: 4 }, '2027-01-01', '2028-12-31');
  assert.deepEqual(f, ['2027-12-31', '2028-02-29', '2028-04-30', '2028-06-30']);
  assert.equal(lastOccurrence({ freq: 'bimestral', inicio: '2027-01-15', veces: 6 }), '2027-11-15');
});

test('Fechas: cada 14 días es distinto de quincena 15/fin de mes', () => {
  const c14 = expandRecurrence({ freq: 'cada14', inicio: '2027-01-15' }, '2027-01-01', '2027-02-28');
  const q = expandRecurrence({ freq: 'quincenal', inicio: '2027-01-15', dia1: 15, dia2: 'fin' }, '2027-01-01', '2027-02-28');
  assert.deepEqual(c14, ['2027-01-15', '2027-01-29', '2027-02-12', '2027-02-26']);
  assert.deepEqual(q, ['2027-01-15', '2027-01-31', '2027-02-15', '2027-02-28']);
});

test('Fechas: recurrencia finita y fecha final', () => {
  const f = expandRecurrence({ freq: 'semanal', inicio: '2027-01-04', veces: 3 }, '2027-01-01', '2027-12-31');
  assert.deepEqual(f, ['2027-01-04', '2027-01-11', '2027-01-18']);
  assert.equal(lastOccurrence({ freq: 'mensual', inicio: '2027-01-10', veces: 12 }), '2027-12-10');
  assert.equal(lastOccurrence({ freq: 'mensual', inicio: '2027-01-10' }), null);
  const g = expandRecurrence({ freq: 'semanal', inicio: '2027-01-04', fin: '2027-01-20' }, '2027-01-01', '2027-12-31');
  assert.equal(g.length, 3);
});

test('Fechas: el conteo de cuotas incluye las anteriores al rango visible', () => {
  const f = expandRecurrence({ freq: 'mensual', inicio: '2027-01-10', veces: 3 }, '2027-02-01', '2027-12-31');
  assert.deepEqual(f, ['2027-02-10', '2027-03-10']);
});

test('Presupuesto protegido: nunca debajo del mínimo', () => {
  const item = { habitual: $(3000), optimizado: $(1500), minimo: $(2000) };
  assert.equal(budgetAmount(item, 'habitual'), $(3000));
  assert.equal(budgetAmount(item, 'optimizado'), $(2000));
  assert.equal(budgetAmount(item, 'intensivo'), $(2000));
});

test('Presupuesto insuficiente: no recorta mínimos ni promete fecha', () => {
  const d = base({ saldoInicial: $(1000), nivelPresupuesto: 'intensivo' });
  d.ingresos.push({ id: 'i', fuente: 'Sueldo', monto: $(4000), certeza: 'confirmado', rec: { freq: 'mensual', inicio: '2027-01-15' } });
  d.gastos.push({ id: 'g', nombre: 'Comida', esencial: true, habitual: $(4000), minimo: $(3500), rec: { freq: 'mensual', inicio: '2027-01-01' } });
  d.deudas.push({ id: 'd', alias: 'Nómina', calendario: 'recurrente', cuota: $(1500), rec: { freq: 'mensual', inicio: '2027-01-20', veces: 6 } });
  const p = project(d, { hoy: '2027-01-01' });
  assert.ok(p.faltanteMaximo > 0);
  assert.equal(p.cero.estado, 'no_financiada');
  assert.equal(p.cero.fecha, null);
  assert.equal(p.dias.find((x) => x.fecha === '2027-01-01').salidas, -$(3500)); // usa el mínimo, no menos
});

test('Ingreso potencial: excluido en conservador y probable', () => {
  const d = base();
  d.ingresos.push({ id: 'a', fuente: 'Proyecto posible', monto: $(5000), certeza: 'potencial', rec: { freq: 'unica', inicio: '2027-01-05' } });
  d.ingresos.push({ id: 'b', fuente: 'Ventas estimadas', monto: $(1000), certeza: 'estimado', rec: { freq: 'unica', inicio: '2027-01-05' } });
  const c = project(d, { escenario: 'conservador', hoy: '2027-01-01' });
  const pr = project(d, { escenario: 'probable', hoy: '2027-01-01' });
  assert.equal(c.dias.at(-1).cierre, 0);
  assert.equal(pr.dias.at(-1).cierre, $(1000));
  assert.equal(c.excluidos.length, 2);
  assert.equal(pr.excluidos.length, 1);
});

test('Ruta viable: fecha CERO = última cuota contractual', () => {
  const d = base({ saldoInicial: $(10000) });
  d.ingresos.push({ id: 'i', fuente: 'Sueldo', monto: $(8000), certeza: 'confirmado', rec: { freq: 'quincenal', inicio: '2027-01-15', dia1: 15, dia2: 'fin' } });
  d.deudas.push({ id: 'd', alias: 'Tarjeta', calendario: 'recurrente', cuota: $(2000), rec: { freq: 'mensual', inicio: '2027-01-20', veces: 6 } });
  const p = project(d, { hoy: '2027-01-01' });
  assert.equal(p.cero.estado, 'viable');
  assert.equal(p.cero.fecha, '2027-06-20');
  assert.equal(debtPendingTotal(d.deudas[0], '2027-01-01'), $(12000));
});

test('Deuda sin fecha de término: proyección incompleta, sin fecha CERO', () => {
  const d = base({ saldoInicial: $(5000) });
  d.deudas.push({ id: 'd', alias: 'Tarjeta', calendario: 'recurrente', cuota: $(500), rec: { freq: 'mensual', inicio: '2027-01-20' } });
  const p = project(d, { hoy: '2027-01-01' });
  assert.equal(p.cero.estado, 'incompleta');
  assert.equal(p.cero.fecha, null);
  assert.ok(p.advertencias.some((a) => a.includes('sin')|| a.includes('no tiene')));
});

test('Sin deudas: estado sin_deudas; saldo libre descuenta la reserva', () => {
  const d = base({ saldoInicial: $(3000), reservaProtegida: $(1000) });
  const p = project(d, { hoy: '2027-01-01' });
  assert.equal(p.cero.estado, 'sin_deudas');
  assert.equal(p.libreHoy, $(2000));
});

test('Saldo libre hoy = mínimo futuro − reserva (no lo que hay en la cuenta)', () => {
  const d = base({ saldoInicial: $(5000), reservaProtegida: $(500) });
  d.deudas.push({ id: 'd', alias: 'Pago', calendario: 'recurrente', cuota: $(3000), rec: { freq: 'unica', inicio: '2027-01-10' } });
  const p = project(d, { hoy: '2027-01-01' });
  assert.equal(p.liquidoHoy, $(5000));
  assert.equal(p.libreHoy, $(1500));
});

test('Misión de prevención: monto y fecha vienen del motor', () => {
  const d = base();
  d.deudas.push({ id: 'd1', alias: 'Tarjeta', calendario: 'recurrente', cuota: $(750), rec: { freq: 'unica', inicio: '2027-01-07' } });
  d.gastos.push({ id: 'g', nombre: 'Salidas', esencial: false, habitual: $(200), minimo: 0, rec: { freq: 'semanal', inicio: '2027-01-02' } });
  d.ingresos.push({ id: 'i', fuente: 'Sueldo', monto: $(2000), certeza: 'confirmado', rec: { freq: 'unica', inicio: '2027-01-15' } });
  const p = project(d, { hoy: '2027-01-01' });
  const m = proposePreventionMission(d, p);
  assert.equal(m.fechaLimite, '2027-01-02'); // el gasto del día 2 ya genera faltante
  assert.equal(m.objetivo, p.primerFaltante.montoEpisodio);
  assert.ok(m.acciones.some((a) => a.tipo === 'optimizacion'));
});

test('Misión: los préstamos no cuentan como avance; no hay doble conteo entre misiones', () => {
  const tx = [
    { id: 't1', misionId: 'm1', tipo: 'utilidad_extra', monto: $(400), fecha: '2027-01-02' },
    { id: 't2', misionId: 'm1', tipo: 'venta_articulo', monto: $(250), fecha: '2027-01-03' },
    { id: 't3', misionId: 'm1', tipo: 'gasto_evitado', monto: $(100), fecha: '2027-01-04' },
    { id: 't4', misionId: 'm1', tipo: 'financiamiento', monto: $(5000), fecha: '2027-01-04' },
    { id: 't5', misionId: 'm2', tipo: 'utilidad_extra', monto: $(300), fecha: '2027-01-04' },
  ];
  assert.equal(missionProgress({ id: 'm1' }, tx), $(750));
  assert.equal(missionProgress({ id: 'm2' }, tx), $(300));
});

test('Registro real: transacciones anteriores a la conciliación no se duplican', () => {
  const perfil = { fechaInicial: '2027-01-10', conciliadoEn: '2027-01-10T12:00:00Z' };
  assert.equal(transactionApplies({ fecha: '2027-01-09' }, perfil), false);
  assert.equal(transactionApplies({ fecha: '2027-01-10', creado: '2027-01-10T08:00:00Z' }, perfil), false);
  assert.equal(transactionApplies({ fecha: '2027-01-10', creado: '2027-01-10T13:00:00Z' }, perfil), true);
  assert.equal(transactionApplies({ fecha: '2027-01-11' }, perfil), true);
});

test('Refinanciamiento (ejemplo del documento): +$3,200 de costo, libera $3,400, +8 cuotas, no es CERO', () => {
  const r = compareSubstitution({ actual: { cuota: $(5500), cuotas: 4 }, sustituto: { cuota: $(2100), cuotas: 12 } });
  assert.equal(r.costoIncremental, $(3200));
  assert.equal(r.liberacionPorPeriodo, $(3400));
  assert.equal(r.periodosConLiberacion, 4);
  assert.equal(r.prolongacionPeriodos, 8);
  assert.equal(r.declaraCeroInmediato, false);
});

test('Tabla contractual manual', () => {
  const d = base({ saldoInicial: $(5000) });
  d.deudas.push({ id: 'd', alias: 'Tanda', calendario: 'tabla', tabla: [{ fecha: '2027-01-15', monto: $(1000) }, { fecha: '2027-02-15', monto: $(1200) }] });
  const p = project(d, { hoy: '2027-01-01' });
  assert.equal(p.cero.fecha, '2027-02-15');
  assert.equal(p.deudaPendiente, $(2200));
});

test('Seguridad de importación: rechaza datos malformados', () => {
  assert.equal(validateDataset(null).ok, false);
  assert.equal(validateDataset({ app: 'otra' }).ok, false);
  const bad = emptyDataset();
  bad.deudas = [{ id: 'x', alias: '<b>', cuota: 1.5 }];
  assert.equal(validateDataset(bad).ok, false);
  const good = emptyDataset();
  assert.equal(validateDataset(good).ok, true);
});

import { sectionTotals } from '../js/engine.js';

test('Totales por sección: 30 días, promedio mensual y balance', () => {
  const d = base({ nivelPresupuesto: 'habitual' });
  d.ingresos.push({ id: 'i1', fuente: 'Sueldo', monto: $(5000), certeza: 'confirmado', rec: { freq: 'quincenal', inicio: '2027-01-15', dia1: 15, dia2: 'fin' } });
  d.ingresos.push({ id: 'i2', fuente: 'Extra', monto: $(1000), certeza: 'potencial', rec: { freq: 'mensual', inicio: '2027-01-20' } });
  d.gastos.push({ id: 'g1', nombre: 'Comida', categoria: 'alimentacion', esencial: true, habitual: $(1000), minimo: $(800), rec: { freq: 'semanal', inicio: '2027-01-04' } });
  d.deudas.push({ id: 'd1', alias: 'Tarjeta', calendario: 'recurrente', cuota: $(2000), rec: { freq: 'mensual', inicio: '2027-01-10', veces: 3 } });
  const t = sectionTotals(d, '2027-01-01', '30d'); // 1 al 30 de enero
  assert.equal(t.ingresos.porCerteza.confirmado, $(5000)); // solo el 15 (el 31 queda fuera)
  assert.equal(t.ingresos.total, $(6000));
  assert.equal(t.ingresos.base, $(5000)); // conservador: el potencial no entra al balance
  assert.equal(t.gastos.total, $(4000)); // 4, 11, 18, 25
  assert.equal(t.gastos.niveles.intensivo, $(3200));
  assert.equal(t.gastos.ahorroPosible, $(800));
  assert.equal(t.deudas.total, $(2000));
  assert.equal(t.deudas.pendienteTotal, $(6000));
  assert.equal(t.balance.queda, $(5000) - $(4000) - $(2000));
  const m = sectionTotals(d, '2027-01-01', 'mes'); // 12 meses ÷ 12
  assert.equal(m.deudas.total, $(500)); // 6,000 / 12
  assert.equal(m.ingresos.porCerteza.confirmado, $(10000));
  const todo = sectionTotals(d, '2027-01-01', 'todo');
  assert.equal(todo.rango.hasta, '2027-03-10');
  assert.equal(todo.deudas.total, $(6000));
});

import { withCredits, compareCredit } from '../js/engine.js';

test('Préstamo posible: no entra al plan base; simulado sí entra (dinero + cuotas)', () => {
  const d = base({ saldoInicial: $(1000) });
  d.deudas.push({ id: 'd1', alias: 'Tarjeta', calendario: 'recurrente', cuota: $(3000), rec: { freq: 'unica', inicio: '2027-01-10' } });
  d.creditos = [{ id: 'c1', proveedor: 'Caja Popular', estado: 'oferta', fechaRecepcion: '2027-01-08', montoRecibido: $(5000), cuota: $(1000), rec: { freq: 'mensual', inicio: '2027-02-08', veces: 6 } }];
  const p0 = project(d, { hoy: '2027-01-01' });
  assert.equal(p0.primerFaltante.fecha, '2027-01-10'); // sin préstamo hay faltante
  const p1 = project(withCredits(d, ['c1']), { hoy: '2027-01-01' });
  assert.equal(p1.dias.find((x) => x.fecha === '2027-01-10').faltante, 0); // con préstamo se cubre ese día
  assert.equal(p1.cero.fechaContractual, '2027-07-08'); // pero termina de pagar en julio
  assert.equal(d.deudas.length, 1); // los datos originales no se tocan
  const c = compareCredit(d, 'c1', { hoy: '2027-01-01' });
  assert.equal(c.costoPrestamo, $(1000)); // 6,000 de cuotas − 5,000 recibidos
  assert.ok(c.avisos.some((a) => a.includes('No está aprobado')));
});

test('Préstamo que sustituye deuda: ejemplo del documento cuesta $3,200 más', () => {
  const d = base({ saldoInicial: $(30000) });
  d.deudas.push({ id: 'old', alias: 'Crédito actual', calendario: 'recurrente', cuota: $(5500), rec: { freq: 'mensual', inicio: '2027-01-15', veces: 4 } });
  d.creditos = [{ id: 'n', proveedor: 'Banco Nuevo', estado: 'aprobado', fechaRecepcion: '2027-01-10', montoRecibido: $(20000), cuota: $(2100), liquidacion: $(20000), sustituyeId: 'old', rec: { freq: 'mensual', inicio: '2027-02-10', veces: 12 } }];
  const c = compareCredit(d, 'n', { hoy: '2027-01-01' });
  assert.equal(c.evitadas, $(22000));
  assert.equal(c.costoIncremental, $(3200));
  assert.equal(c.sin.fechaTermino, '2027-04-15');
  assert.equal(c.con.fechaTermino, '2028-01-10'); // se alarga
  const p = project(withCredits(d, ['n']), { hoy: '2027-01-01' });
  assert.equal(p.dias.find((x) => x.fecha === '2027-01-15').eventos.length, 0); // ya no hay cuota vieja
});

test('Totales con préstamo simulado: el dinero prestado aparece aparte, no como ingreso', () => {
  const d = base();
  d.creditos = [{ id: 'c1', proveedor: 'Caja', estado: 'oferta', fechaRecepcion: '2027-01-08', montoRecibido: $(5000), cuota: $(1000), rec: { freq: 'mensual', inicio: '2027-01-20', veces: 2 } }];
  const t = sectionTotals(withCredits(d, ['c1']), '2027-01-01', '30d');
  assert.equal(t.ingresos.total, 0);
  assert.equal(t.balance.prestamos, $(5000));
  assert.equal(t.deudas.total, $(1000));
  assert.equal(t.balance.queda, $(4000));
});

import { monthlyCuts, milestones } from '../js/engine.js';

test('Proyección continúa después de la última cuota y cortes mensuales cuadran', () => {
  const d = base({ saldoInicial: $(1000) });
  d.ingresos.push({ id: 'i', fuente: 'Semanal', monto: $(1000), certeza: 'confirmado', rec: { freq: 'semanal', inicio: '2027-01-02' } });
  d.gastos.push({ id: 'g', nombre: 'Vida', esencial: true, habitual: $(2500), minimo: $(2500), rec: { freq: 'mensual', inicio: '2027-01-01' } });
  d.deudas.push({ id: 'r', alias: 'Reinas 1', calendario: 'recurrente', cuota: $(800), rec: { freq: 'semanal', inicio: '2027-01-04', veces: 15 } });
  const p = project(d, { hoy: '2027-01-01' });
  assert.ok(p.horizonte.hasta >= '2027-10-12'); // 6 meses después de la última cuota (12 abr)
  const ms = monthlyCuts(p);
  for (const m of ms) assert.equal(m.inicio + m.ingresos + m.prestamos + m.otrosMas - m.vida - m.deudas - m.otrosMenos, m.cierre);
  for (let i = 1; i < ms.length; i++) assert.equal(ms[i].inicio, ms[i - 1].cierre);
  const h = milestones(d, p);
  assert.equal(h.ultimaCuota, '2027-04-12'); // 15 semanas desde el 4 de enero
  assert.equal(h.saldoUltimaCuota, p.dias.find((x) => x.fecha === '2027-04-12').cierre);
  assert.ok(h.ritmoDespues > 0); // al terminar la deuda el saldo crece
});

import { freedomReport } from '../js/engine.js';

test('Informe de libertad: deuda cero, saldo positivo y puente necesario', () => {
  const d = base({ saldoInicial: 0 });
  d.ingresos.push({ id: 'i', fuente: 'Semanal', monto: $(1000), certeza: 'confirmado', rec: { freq: 'semanal', inicio: '2027-01-08' } });
  d.deudas.push({ id: 'a', alias: 'Grande', calendario: 'recurrente', cuota: $(3000), rec: { freq: 'unica', inicio: '2027-01-02' } });
  d.deudas.push({ id: 'b', alias: 'Chica', calendario: 'recurrente', cuota: $(500), rec: { freq: 'semanal', inicio: '2027-01-09', veces: 4 } });
  const p = project(d, { hoy: '2027-01-01' });
  const r = freedomReport(d, p);
  assert.equal(r.deudaCero, '2027-01-30');
  assert.equal(r.puenteDesde, '2027-01-02');
  assert.equal(r.puente, $(3000));
  assert.equal(r.condicionada, true);
  // saldo: −3000; +1000 (8) → −2000; −500 (9); +1000 (15) → −1500; −500 (16) → −2000; +1000 (22) → −1000; −500 (23) → −1500; +1000 (29) → −500; −500 (30) → −1000; +1000 (5 feb) → 0
  // El 5 feb el saldo llega a 0 al cierre, pero el ingreso se cuenta después de las salidas: positivo estable desde el 6.
  assert.equal(r.saldoPositivoDesde, '2027-02-06');
  assert.equal(r.libertad, '2027-02-06');
  assert.equal(p.cero.fecha, null); // la fecha "viable" estricta sigue sin inventarse
});

import { goalSchedule } from '../js/engine.js';

test('Metas de compra: fecha en que puedes comprar de contado, en orden de prioridad', () => {
  const d = base({ saldoInicial: 0 });
  d.ingresos.push({ id: 'i', fuente: 'Semanal', monto: $(1000), certeza: 'confirmado', rec: { freq: 'semanal', inicio: '2027-01-01' } });
  d.metas = [{ id: 'm1', nombre: 'Vehículo', monto: $(3000) }, { id: 'm2', nombre: 'Laptop', monto: $(1000), fechaDeseada: '2027-01-10' }];
  const g = goalSchedule(d, { hoy: '2027-01-01' });
  assert.equal(g.metas[0].fecha, '2027-01-16'); // tras el ingreso del 15 ya tienes 3,000 y nunca bajas de ahí
  assert.equal(g.metas[0].saldoDespues, 0);
  assert.equal(g.metas[1].fecha, '2027-01-23'); // la segunda se calcula después de comprar la primera
  assert.equal(g.metas[1].alcanzaParaDeseada, false);
  assert.equal(g.metas[1].faltaParaDeseada, $(1000));
});

test('Metas: respeta faltantes futuros (no te deja comprar si después te faltaría para un pago)', () => {
  const d = base({ saldoInicial: $(5000) });
  d.deudas.push({ id: 'x', alias: 'Pago grande', calendario: 'recurrente', cuota: $(4000), rec: { freq: 'unica', inicio: '2027-01-20' } });
  d.ingresos.push({ id: 'i', fuente: 'Mensual', monto: $(3000), certeza: 'confirmado', rec: { freq: 'mensual', inicio: '2027-02-01' } });
  d.metas = [{ id: 'm', nombre: 'Moto', monto: $(2000) }];
  const g = goalSchedule(d, { hoy: '2027-01-01' });
  assert.equal(g.metas[0].fecha, '2027-02-02'); // hoy tienes 5,000 pero el 20 pagas 4,000: hasta el ingreso de febrero
});

import { withGoals } from '../js/engine.js';

test('Meta programada: la compra se descuenta en su fecha y aparece en el corte del mes', () => {
  const d = base({ saldoInicial: 0 });
  d.ingresos.push({ id: 'i', fuente: 'Semanal', monto: $(1000), certeza: 'confirmado', rec: { freq: 'semanal', inicio: '2027-01-01' } });
  d.metas = [{ id: 'm1', nombre: 'Vehículo', monto: $(3000), programada: true }];
  const sch = goalSchedule(d, { hoy: '2027-01-01' });
  const p = project(withGoals(d, sch), { hoy: '2027-01-01' });
  assert.equal(p.faltanteMaximo, 0); // comprar en esa fecha no genera faltantes
  const ene = monthlyCuts(p)[0];
  assert.equal(ene.compras, $(3000));
  assert.equal(ene.cierre, ene.inicio + ene.ingresos - ene.compras);
});

import { revolvingSchedule, pendingPayments, debtEndDate } from '../js/engine.js';

test('Frecuencia anual (aguinaldo, predial), trimestral y semestral', () => {
  assert.deepEqual(expandRecurrence({ freq: 'anual', inicio: '2026-12-20' }, '2026-01-01', '2029-01-01'), ['2026-12-20', '2027-12-20', '2028-12-20']);
  assert.deepEqual(expandRecurrence({ freq: 'anual', inicio: '2028-02-29', veces: 2 }, '2028-01-01', '2030-12-31'), ['2028-02-29', '2029-02-28']);
  assert.deepEqual(expandRecurrence({ freq: 'trimestral', inicio: '2027-01-31', veces: 3 }, '2027-01-01', '2027-12-31'), ['2027-01-31', '2027-04-30', '2027-07-31']);
  assert.deepEqual(expandRecurrence({ freq: 'semestral', inicio: '2027-03-15' }, '2027-01-01', '2028-06-30'), ['2027-03-15', '2027-09-15', '2028-03-15']);
});

test('Tarjeta revolvente: intereses con IVA, fecha real de fin y pago que no alcanza', () => {
  const t = { id: 't', alias: 'Tarjeta', calendario: 'revolvente', saldoCapital: $(10000), tasaAnual: 60, cuota: $(1000), rec: { freq: 'mensual', inicio: '2027-01-10' } };
  const r = revolvingSchedule(t);
  assert.equal(r.pagos[0].interes, 58000); // 10,000 × 5% × 1.16 = 580
  assert.equal(r.termina, true);
  const total = r.pagos.reduce((a, p) => a + p.monto, 0);
  assert.equal(total, $(10000) + r.interesTotal); // pagas el saldo más los intereses
  assert.ok(r.pagos.length > 10); // más de 10 meses por los intereses
  assert.equal(debtEndDate(t), r.pagos.at(-1).fecha);
  const corta = { ...t, cuota: $(500) }; // interés 580 > pago 500
  assert.equal(revolvingSchedule(corta).termina, false);
  const d = base({ saldoInicial: $(50000) }); d.deudas.push(corta);
  const p = project(d, { hoy: '2027-01-01' });
  assert.equal(p.cero.estado, 'incompleta');
  assert.ok(p.advertencias.some((a) => a.includes('intereses')));
});

test('Pago real por cuota: reemplaza la cuota programada y deja de pedir confirmación', () => {
  const d = base({ saldoInicial: $(5000) });
  d.deudas.push({ id: 'x', alias: 'Préstamo', calendario: 'recurrente', cuota: $(1000), rec: { freq: 'semanal', inicio: '2027-01-03', veces: 3 } });
  assert.equal(pendingPayments(d, '2027-01-11').length, 2); // 3 y 10 de enero
  d.transacciones.push({ id: 't1', tipo: 'pago_deuda', debtId: 'x', fechaProgramada: '2027-01-03', fecha: '2027-01-04', monto: $(1200), creado: '2027-01-04T10:00:00Z', nota: 'Préstamo' });
  assert.equal(pendingPayments(d, '2027-01-11').length, 1);
  const p = project(d, { hoy: '2027-01-01' });
  assert.equal(p.dias.find((x) => x.fecha === '2027-01-03').salidas, 0); // la cuota programada ya no está
  assert.equal(p.dias.find((x) => x.fecha === '2027-01-04').salidas, -$(1200)); // está el pago real (pagaste más)
});

test('Meta programada conserva su fecha y avisa si deja de alcanzar', () => {
  const d = base({ saldoInicial: $(5000) });
  d.metas = [{ id: 'm', nombre: 'Laptop', monto: $(4000), programada: true, fechaProgramada: '2027-01-05' }];
  let g = goalSchedule(d, { hoy: '2027-01-01' });
  assert.equal(g.metas[0].fecha, '2027-01-05');
  assert.equal(g.metas[0].sigueAlcanzando, true);
  d.gastos.push({ id: 'g', nombre: 'Reparación', esencial: true, habitual: $(2000), minimo: $(2000), rec: { freq: 'unica', inicio: '2027-01-08' } });
  g = goalSchedule(d, { hoy: '2027-01-01' });
  assert.equal(g.metas[0].fecha, '2027-01-05'); // no se mueve sola
  assert.equal(g.metas[0].sigueAlcanzando, false); // pero avisa
});

import { paymentAlerts, alertSummary } from '../js/engine.js';
import { buildICS, googleCalendarLink, whatsappText } from '../js/ics.js';

test('Alertas de pago: vencido con recargo, hoy, pronto según anticipación y sin fondos', () => {
  const d = base({ saldoInicial: $(1000) });
  d.deudas.push({ id: 'a', alias: 'Tarjeta', calendario: 'recurrente', cuota: $(800), recargo: $(350), rec: { freq: 'semanal', inicio: '2027-01-03', veces: 6 } });
  const hoy = '2027-01-10';
  const p = project(d, { hoy });
  const al = paymentAlerts(d, p, { hoy, anticipacion: 7, horizonteDias: 20 });
  assert.equal(al[0].nivel, 'vencido'); assert.equal(al[0].fecha, '2027-01-03'); assert.equal(al[0].recargo, $(350));
  assert.equal(al[1].nivel, 'hoy');
  assert.equal(al[2].nivel, 'pronto'); assert.equal(al[2].fecha, '2027-01-17'); assert.equal(al[2].dias, 7);
  assert.equal(al[3].nivel, 'proximo');
  assert.equal(al[2].alcanza, false); // con $1,000 no alcanzan tantas cuotas de $800
  const s = alertSummary(al);
  assert.equal(s.vencidos, 1); assert.equal(s.hoy, 1); assert.equal(s.recargoEnRiesgo, $(350));
  d.transacciones.push({ id: 't', tipo: 'pago_deuda', debtId: 'a', fechaProgramada: '2027-01-03', fecha: '2027-01-03', monto: $(800), creado: 'x' });
  assert.equal(alertSummary(paymentAlerts(d, project(d, { hoy }), { hoy, anticipacion: 7 })).vencidos, 0); // confirmado: ya no avisa
});

test('Calendario .ics con aviso N días antes y enlaces', () => {
  const ics = buildICS([{ debtId: 'a', alias: 'Tarjeta, Oro', fecha: '2027-01-31', monto: $(1800), recargo: $(300) }], { anticipacion: 3 });
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270131'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20270201'));
  assert.ok(ics.includes('TRIGGER:-P3D'));
  assert.ok(ics.includes('Tarjeta\\, Oro'));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR') && ics.trim().endsWith('END:VCALENDAR'));
  assert.ok(googleCalendarLink({ alias: 'Tarjeta', fecha: '2027-12-31', monto: $(100) }).includes('dates=20271231%2F20280101'));
  assert.ok(whatsappText([{ alias: 'Tarjeta', fecha: '2027-01-31', monto: $(1800), nivel: 'pronto' }], (f) => f).includes('Total'));
});

import { monthCalendar, installmentInfo } from '../js/engine.js';

test('Almanaque: semanas de domingo a sábado, estados de pago y resumen del mes', () => {
  const d = base({ saldoInicial: $(3000) });
  d.perfil.fechaInicial = '2027-02-01';
  d.deudas.push({ id: 'a', alias: 'Tarjeta', calendario: 'recurrente', cuota: $(1000), recargo: $(300), rec: { freq: 'semanal', inicio: '2027-02-03', veces: 4 } });
  d.ingresos.push({ id: 'i', fuente: 'Sueldo', monto: $(5000), certeza: 'confirmado', rec: { freq: 'quincenal', inicio: '2027-02-15', dia1: 15, dia2: 'fin' } });
  d.transacciones.push({ id: 't', tipo: 'pago_deuda', debtId: 'a', fechaProgramada: '2027-02-03', fecha: '2027-02-03', monto: $(1000), creado: 'z' });
  const hoy = '2027-02-17';
  const cal = monthCalendar(d, project(d, { hoy }), '2027-02', hoy);
  assert.equal(cal.semanas[0].findIndex((x) => x), 1); // 1 feb 2027 es lunes
  assert.equal(cal.semanas.flat().filter(Boolean).length, 28);
  const est = Object.fromEntries(cal.pagos.map((p) => [p.fecha, p.estado]));
  assert.deepEqual(est, { '2027-02-03': 'pagado', '2027-02-10': 'vencido', '2027-02-17': 'hoy', '2027-02-24': 'pendiente' });
  assert.equal(cal.resumen.total, $(4000));
  assert.equal(cal.resumen.pagado, $(1000));
  assert.equal(cal.resumen.vencido, $(1000));
  assert.equal(cal.resumen.pendiente, $(2000));
  assert.equal(cal.resumen.ingresos, $(10000)); // 15 y 28 de febrero
  const info = installmentInfo(d.deudas[0], '2027-02-17');
  assert.equal(info.numero, 3); assert.equal(info.total, 4);
  assert.equal(info.restanteDespues, $(1000)); assert.equal(info.siguiente.fecha, '2027-02-24');
  assert.equal(installmentInfo(d.deudas[0], '2027-02-24').esUltima, true);
});

test('consultaFecha: pagos hasta la fecha y saldo de ese día cuadran con la proyección', async () => {
  const { buildDemo } = await import('../js/demo.js');
  const E2 = await import('../js/engine.js');
  const d = buildDemo('2026-12-04');
  const hoy = '2026-12-04', fecha = '2026-12-15';
  const r = E2.consultaFecha(d, { hoy, fecha, escenario: d.perfil.escenario });
  assert.equal(r.ok, true);
  const p = E2.project(d, { hoy, escenario: d.perfil.escenario, hastaMin: fecha });
  assert.equal(r.saldoFinal, p.dias.find((x) => x.fecha === fecha).cierre);
  assert.equal(r.saldoInicio + r.totalIngresos - r.totalSalidas, r.saldoFinal);
  assert.equal(r.totalPagosDeuda, r.pagos.reduce((a, e) => a - e.monto, 0));
  assert.equal(r.disponibleFinal, r.saldoFinal - r.reserva);
  assert.equal(E2.consultaFecha(d, { hoy, fecha: '2026-12-01' }).ok, false);
  const lejos = E2.consultaFecha(d, { hoy, fecha: '2029-06-30', escenario: d.perfil.escenario });
  assert.equal(lejos.ok, true);
});

test('frecuencia "fechas": el mismo monto en fechas que elige el usuario', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const rec = { freq: 'fechas', inicio: '2026-12-10', fechas: ['2027-02-03', '2026-12-10', '2027-01-21', '2027-01-21', 'mala'] };
  assert.deepEqual(E2.expandRecurrence(rec, '2026-01-01', '2030-01-01'), ['2026-12-10', '2027-01-21', '2027-02-03']);
  assert.deepEqual(E2.expandRecurrence(rec, '2027-01-01', '2027-01-31'), ['2027-01-21']);
  assert.equal(E2.lastOccurrence(rec), '2027-02-03');
  const deuda = { id: 'x', alias: 'Tanda', calendario: 'recurrente', cuota: 150000, rec };
  assert.equal(E2.debtEndDate(deuda), '2027-02-03');
  assert.equal(E2.debtPendingTotal(deuda, '2026-12-11'), 300000);
  const d = S2.emptyDataset();
  d.deudas.push({ ...deuda, rec: { ...rec, fechas: ['2026-12-10', '2027-01-21'] } });
  assert.equal(S2.validateDataset(d).ok, true);
  d.deudas[0].rec.fechas = [];
  assert.equal(S2.validateDataset(d).ok, false);
});

test('"fechas" con un monto distinto en una fecha (primer pago diferente)', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const rec = { freq: 'fechas', inicio: '2026-12-10', fechas: ['2026-12-10', '2027-01-07', '2027-02-04', '2027-03-04'], montos: { '2026-12-10': 15600 } };
  const deuda = { id: 'p', alias: 'Préstamo', calendario: 'recurrente', cuota: 15400, rec };
  assert.deepEqual(E2.debtInstallments(deuda, '2026-01-01', '2028-01-01').map((x) => x.monto), [15600, 15400, 15400, 15400]);
  assert.equal(E2.debtPendingTotal(deuda, '2026-12-01'), 15600 + 15400 * 3);
  const d = S2.emptyDataset(); d.deudas.push(deuda);
  assert.equal(S2.validateDataset(d).ok, true);
  d.deudas[0].rec.montos = { '2026-12-10': -5 };
  assert.equal(S2.validateDataset(d).ok, false);
});

test('lo que falta por pagar no cuenta las cuotas ya marcadas como pagadas', async () => {
  const E2 = await import('../js/engine.js');
  const deuda = { id: 'd1', alias: 'Didi', calendario: 'recurrente', cuota: 15400, rec: { freq: 'fechas', inicio: '2026-12-01', fechas: ['2026-12-01', '2026-12-10', '2026-12-28', '2027-01-11', '2027-01-25'], montos: { '2026-12-01': 10000, '2026-12-10': 15600 } } };
  const data = { transacciones: [{ tipo: 'pago_deuda', debtId: 'd1', fechaProgramada: '2026-12-10', fecha: '2026-12-04', monto: 15600 }] };
  assert.equal(E2.debtPendingTotal(deuda, '2026-12-04'), 15600 + 15400 * 3);
  assert.equal(E2.debtPendingTotal(deuda, '2026-12-04', E2.paidKeys(data)), 15400 * 3);
});

test('recargo en una cuota específica: suma solo a esa cuota', async () => {
  const E2 = await import('../js/engine.js');
  const deuda = { id: 'r1', alias: 'X', calendario: 'recurrente', cuota: 15400, recargos: { '2026-12-02': 5000 }, rec: { freq: 'fechas', inicio: '2026-12-02', fechas: ['2026-12-02', '2026-12-20'] } };
  const cs = E2.debtInstallments(deuda, '2026-01-01', '2027-12-31');
  assert.deepEqual(cs.map((c) => c.monto), [20400, 15400]);
  assert.equal(cs[0].recargo, 5000); assert.equal(cs[0].base, 15400);
  assert.equal(cs[1].recargo, undefined);
});

test('gastos del día: fuera de plan restan completo; dentro de un sobre solo restan si te pasas', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.perfil.fechaInicial = '2026-12-01'; d.perfil.saldoInicial = 1000000; d.perfil.nivelPresupuesto = 'habitual';
  d.gastos.push({ id: 'g1', nombre: 'Súper', categoria: 'alimentacion', esencial: true, habitual: 150000, minimo: 150000, rec: { freq: 'semanal', inicio: '2026-12-05' } });
  const tx = (id, fecha, monto, gastoId = null) => ({ id, tipo: 'gasto_dia', fecha, monto, categoria: 'super', gastoId, creado: `2026-12-05T0${id.length}:00:00Z` });
  d.transacciones.push(tx('a', '2026-12-06', 100000, 'g1'), tx('bb', '2026-12-08', 80000, 'g1'), tx('ccc', '2026-12-07', 30000));
  // Sobre semanal: lo del 6 al 12 dic cuenta contra el súper del sábado 12: 1,000 + 800 = 1,800 → se pasó 300
  const ex = E2.excesosSobres(d);
  assert.equal(ex.length, 1); assert.equal(ex[0].monto, -30000); assert.equal(ex[0].fecha, '2026-12-08');
  const st = E2.estadoSobre(d, d.gastos[0], '2026-12-09');
  assert.deepEqual([st.planeado, st.usado, st.queda], [150000, 180000, -30000]);
  const r = E2.resumenGastosDia(d, '2026-12-01', '2026-12-31');
  assert.equal(r.total, 210000); assert.equal(r.fueraDePlan, 30000 + 30000); assert.equal(r.dentroDePlan, 150000);
  // En la proyección: los 1,000 y 800 del sobre no se restan doble (solo el exceso de 300 y el gasto libre de 300)
  const ev = E2.buildEvents(d, '2026-12-01', '2026-12-11', 'conservador').filter((e) => e.real);
  assert.equal(ev.reduce((a, e) => a + e.monto, 0), -60000);
  assert.equal(S2.validateDataset(d).ok, true);
});

test('préstamo que deposita y cobra el primer pago el mismo día: el depósito va primero', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.perfil.fechaInicial = '2027-01-01'; d.perfil.saldoInicial = 0; d.perfil.reservaProtegida = 0;
  d.creditos = [{ id: 'c1', proveedor: 'Luis', estado: 'hipotetico', fechaRecepcion: '2027-01-04', montoRecibido: 2200000, cuota: 200000, rec: { freq: 'semanal', inicio: '2027-01-04', veces: 12 } }];
  const sim = E2.withCredits(d, ['c1']);
  const p = E2.project(sim, { hoy: '2027-01-01', escenario: 'conservador' });
  const dia = p.dias.find((x) => x.fecha === '2027-01-04');
  assert.equal(dia.faltante, 0);
  assert.equal(dia.cierre, 2000000);
});

test('porQueVida: explica meses con 5 semanas y gastos que solo tocan ese mes', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.gastos.push({ id: 'g1', nombre: 'Comida', categoria: 'alimentacion', habitual: 150000, minimo: 150000, rec: { freq: 'semanal', inicio: '2027-01-02' } });
  d.gastos.push({ id: 'g2', nombre: 'Predial', categoria: 'vivienda', habitual: 300000, minimo: 300000, rec: { freq: 'anual', inicio: '2027-01-20' } });
  // Enero 2027 tiene 5 sábados (2, 9, 16, 23, 30)
  const r = E2.porQueVida(d, { desde: '2027-01-01', hasta: '2027-01-31', hoy: '2026-12-06' });
  assert.equal(r.razones[0].nombre, 'Predial'); assert.equal(r.razones[0].extra, 300000);
  assert.equal(r.razones[1].nombre, 'Comida'); assert.equal(r.razones[1].extra, 150000);
  const feb = E2.porQueVida(d, { desde: '2027-02-01', hasta: '2027-02-28', hoy: '2026-12-06' });
  assert.equal(feb.razones.length, 0);
});

test('gastos planeados: confirmar otra cantidad, no se hizo, pospuesto y pendientes por confirmar', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.perfil.fechaInicial = '2026-12-01'; d.perfil.saldoInicial = 1000000; d.perfil.nivelPresupuesto = 'habitual';
  d.gastos.push({ id: 'luz', nombre: 'Luz', categoria: 'servicios', habitual: 75000, minimo: 75000, rec: { freq: 'mensual', inicio: '2026-12-03' } });
  d.gastos.push({ id: 'renta', nombre: 'Renta', categoria: 'vivienda', habitual: 340000, minimo: 340000, rec: { freq: 'mensual', inicio: '2026-12-05' } });
  d.gastos.push({ id: 'net', nombre: 'Internet', categoria: 'servicios', habitual: 50000, minimo: 50000, rec: { freq: 'mensual', inicio: '2026-12-07' } });
  d.gastos.push({ id: 'super', nombre: 'Súper', categoria: 'alimentacion', habitual: 150000, minimo: 150000, rec: { freq: 'semanal', inicio: '2026-12-05' } });
  assert.equal(E2.controlDe(d, d.gastos[3]), 'sobre');
  assert.deepEqual(E2.gastosPorConfirmar(d, '2026-12-08').map((x) => x.nombre), ['Luz', 'Renta', 'Internet']);
  d.transacciones.push(
    { id: 't1', tipo: 'gasto_real', gastoId: 'luz', fechaProgramada: '2026-12-03', fecha: '2026-12-04', monto: 89000 },
    { id: 't2', tipo: 'gasto_omitido', gastoId: 'net', fechaProgramada: '2026-12-07', fecha: '2026-12-08', monto: 0, motivo: 'no_se_hizo' },
    { id: 't3', tipo: 'gasto_omitido', gastoId: 'renta', fechaProgramada: '2026-12-05', fecha: '2026-12-08', monto: 0, motivo: 'despues', fechaNueva: '2026-12-12', recargo: 20000 },
  );
  assert.equal(S2.validateDataset(d).ok, true);
  assert.deepEqual(E2.gastosPorConfirmar(d, '2026-12-08').map((x) => x.nombre), []);
  const pc = E2.gastosPorConfirmar(d, '2026-12-13');
  assert.equal(pc.length, 1); assert.equal(pc[0].nombre, 'Renta'); assert.equal(pc[0].monto, 360000); assert.equal(pc[0].pospuesto, true);
  const ev = E2.buildEvents(d, '2026-12-01', '2026-12-31', 'conservador').filter((e) => e.tipo === 'gasto' && ['luz', 'renta', 'net'].includes(e.refId));
  const suma = (id) => ev.filter((e) => e.refId === id).reduce((a, e) => a + e.monto, 0);
  assert.equal(suma('luz'), -89000);
  assert.equal(suma('net'), 0);
  assert.equal(suma('renta'), -360000);
  assert.equal(ev.find((e) => e.refId === 'renta').fecha, '2026-12-12');
  const pr = E2.planContraReal(d, { desde: '2026-12-01', hasta: '2026-12-31', hoy: '2026-12-13' });
  const luz = pr.find((x) => x.gastoId === 'luz');
  assert.equal(luz.real, 89000); assert.equal(luz.diferencia, 14000); assert.equal(luz.confirmadas, 1);
  assert.equal(pr.find((x) => x.gastoId === 'net').omitidas, 1);
});

test('estadoMesGastos: ya gastado, falta por gastar y por confirmar del mes', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.perfil.fechaInicial = '2026-12-01'; d.perfil.saldoInicial = 1000000; d.perfil.nivelPresupuesto = 'habitual';
  d.gastos.push({ id: 'luz', nombre: 'Luz', categoria: 'servicios', habitual: 75000, minimo: 75000, rec: { freq: 'mensual', inicio: '2026-12-03' } });
  d.gastos.push({ id: 'renta', nombre: 'Renta', categoria: 'vivienda', habitual: 340000, minimo: 340000, rec: { freq: 'mensual', inicio: '2026-12-05' } });
  d.gastos.push({ id: 'agua', nombre: 'Agua', categoria: 'servicios', habitual: 30000, minimo: 30000, rec: { freq: 'mensual', inicio: '2026-12-20' } });
  d.gastos.push({ id: 'predial', nombre: 'Predial', categoria: 'vivienda', habitual: 300000, minimo: 300000, rec: { freq: 'anual', inicio: '2027-02-01' } });
  d.gastos.push({ id: 'super', nombre: 'Súper', categoria: 'alimentacion', habitual: 100000, minimo: 100000, rec: { freq: 'mensual', inicio: '2026-12-15' } });
  d.transacciones.push(
    { id: 't1', tipo: 'gasto_real', gastoId: 'luz', fechaProgramada: '2026-12-03', fecha: '2026-12-04', monto: 89000 },
    { id: 't2', tipo: 'gasto_dia', gastoId: 'super', fecha: '2026-12-06', monto: 40000, categoria: 'super' },
  );
  const m = E2.estadoMesGastos(d, '2026-12-10');
  assert.equal(m.filas.get('luz').estado, 'hecho');
  assert.equal(m.filas.get('renta').estado, 'porconfirmar');
  assert.equal(m.filas.get('agua').estado, 'pendiente');
  assert.equal(m.filas.get('predial').estado, 'nomes');
  assert.equal(m.filas.get('super').estado, 'sobre');
  assert.equal(m.confirmado, 89000 + 40000);
  assert.equal(m.porConfirmar, 340000);
  assert.equal(m.pendiente, 30000 + 60000);
  assert.equal(m.planeado, 75000 + 340000 + 30000 + 100000);
  assert.equal(m.diferencia, 14000);
  assert.equal(m.total, 4); assert.equal(m.hechos, 1);
});

test('estadoMesGastos cuadra: plan + ajustes = gastado + por confirmar + falta', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.perfil.fechaInicial = '2026-11-01'; d.perfil.saldoInicial = 1000000; d.perfil.nivelPresupuesto = 'habitual';
  d.gastos.push({ id: 'luz', nombre: 'Luz', categoria: 'servicios', habitual: 75000, minimo: 75000, rec: { freq: 'mensual', inicio: '2026-11-03' } });
  d.gastos.push({ id: 'net', nombre: 'Internet', categoria: 'servicios', habitual: 50000, minimo: 50000, rec: { freq: 'mensual', inicio: '2026-11-07' } });
  d.gastos.push({ id: 'renta', nombre: 'Renta', categoria: 'vivienda', habitual: 340000, minimo: 340000, rec: { freq: 'mensual', inicio: '2026-11-28' } });
  d.gastos.push({ id: 'super', nombre: 'Súper', categoria: 'alimentacion', habitual: 100000, minimo: 100000, rec: { freq: 'semanal', inicio: '2026-12-05' } });
  d.transacciones.push(
    { id: 't1', tipo: 'gasto_real', gastoId: 'luz', fechaProgramada: '2026-12-03', fecha: '2026-12-04', monto: 89000 },
    { id: 't2', tipo: 'gasto_omitido', gastoId: 'net', fechaProgramada: '2026-12-07', fecha: '2026-12-08', monto: 0, motivo: 'no_se_hizo' },
    { id: 't3', tipo: 'gasto_omitido', gastoId: 'renta', fechaProgramada: '2026-11-28', fecha: '2026-11-29', monto: 0, motivo: 'despues', fechaNueva: '2026-12-02', recargo: 20000 },
    { id: 't4', tipo: 'gasto_omitido', gastoId: 'renta', fechaProgramada: '2026-12-28', fecha: '2026-12-08', monto: 0, motivo: 'despues', fechaNueva: '2027-01-02' },
    { id: 't5', tipo: 'gasto_dia', gastoId: 'super', fecha: '2026-12-06', monto: 130000, categoria: 'super' },
  );
  const m = E2.estadoMesGastos(d, '2026-12-10');
  const suma = (xs) => xs.reduce((a, x) => a + x.monto, 0);
  assert.equal(m.planeado + suma(m.ajustes), m.proyectado);
  assert.equal(suma(m.faltan), m.pendiente);
  assert.equal(suma(m.porConfirmarLista), m.porConfirmar);
  assert.equal(m.porConfirmar, 360000); // renta pospuesta de noviembre con recargo
  const ene = E2.estadoMesGastos(d, '2026-12-10', '2027-01');
  assert.equal(ene.mes, '2027-01'); assert.equal(ene.planeado + suma(ene.ajustes), ene.proyectado);
});

test('estadoMesDeudas: pagos del mes cuadran y cuánto queda por deuda', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.perfil.fechaInicial = '2026-12-01'; d.perfil.saldoInicial = 1000000;
  d.deudas.push({ id: 'd1', alias: 'Coppel', tipo: 'tienda', calendario: 'recurrente', cuota: 50000, rec: { freq: 'quincenal', inicio: '2026-12-15', veces: 4 } });
  d.transacciones.push({ id: 'p1', tipo: 'pago_deuda', debtId: 'd1', fechaProgramada: '2026-12-15', fecha: '2026-12-15', monto: 50000 });
  const m = E2.estadoMesDeudas(d, '2026-12-25', '2026-12');
  assert.equal(m.cuotas.length, 2);
  assert.equal(m.pagado, 50000); assert.equal(m.vencido, 0); assert.equal(m.pendiente, 50000);
  assert.equal(m.pagado + m.vencido + m.pendiente, m.programado);
  const ene = E2.estadoMesDeudas(d, '2026-12-25', '2027-01');
  assert.equal(ene.cuotas.length, 2); assert.equal(ene.pendiente, 100000); assert.equal(ene.quedaFinal, 0); assert.equal(ene.quedaInicio, 100000);
  assert.equal(m.quedaInicio, 200000); assert.equal(m.quedaFinal, 100000);
  assert.equal(ene.terminan[0], 'Coppel');
});

test('simularIngresoExtra: compara sin y con extra sin tocar los datos', async () => {
  const E2 = await import('../js/engine.js');
  const D = await import('../js/demo.js');
  const d = D.buildDemo('2026-12-13');
  const copia = JSON.stringify(d);
  const r = E2.simularIngresoExtra(d, { monto: 200000, freq: 'mensual', inicio: '2026-12-20' }, { hoy: '2026-12-13', escenario: d.perfil.escenario });
  assert.equal(r.ok, true);
  assert.equal(JSON.stringify(d), copia, 'no modifica los datos');
  assert.ok(r.despues.faltanteMaximo <= r.antes.faltanteMaximo);
  assert.ok(r.despues.cierre > r.antes.cierre);
  assert.equal(r.meses.length, 12);
  assert.equal(r.despues.cero.fechaContractual ?? r.despues.cero.fecha, r.antes.cero.fechaContractual ?? r.antes.cero.fecha, 'la fecha de libertad no se adelanta');
  const una = E2.simularIngresoExtra(d, { monto: 700000, freq: 'unica', inicio: '2026-12-14' }, { hoy: '2026-12-13', escenario: d.perfil.escenario });
  assert.equal(una.despues.faltanteMaximo, 0, 'un extra suficiente antes del faltante lo cubre');
  assert.equal(una.despues.cero.estado, 'viable');
  assert.equal(E2.simularIngresoExtra(d, { monto: 0, freq: 'mensual', inicio: '2026-12-20' }, { hoy: '2026-12-13' }).ok, false);
});

test('reconocimientos: puntual, meses sin recargos, racha, liquidada, consciente y CERO', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.perfil.fechaInicial = '2026-10-01'; d.perfil.saldoInicial = 1000000;
  d.deudas.push({ id: 'd1', alias: 'Coppel', calendario: 'recurrente', cuota: 50000, rec: { freq: 'mensual', inicio: '2026-10-10', veces: 3 } });
  const pago = (f, pagado, extra = {}) => ({ id: 'p' + f, tipo: 'pago_deuda', debtId: 'd1', fechaProgramada: f, fecha: pagado, monto: 50000, ...extra });
  d.transacciones.push(pago('2026-10-10', '2026-10-08'), pago('2026-11-10', '2026-11-10'), pago('2026-12-10', '2026-12-10'));
  for (let i = 1; i <= 7; i++) d.transacciones.push({ id: 'g' + i, tipo: 'gasto_dia', fecha: `2026-12-0${i}`, monto: 5000, categoria: 'comida' });
  const r = E2.reconocimientos(d, '2026-12-15');
  const de = (id) => r.find((x) => x.id === id);
  assert.equal(de('primer_pago').ganado, true);
  assert.equal(de('puntual').ganado, false); assert.equal(de('puntual').valor, 3);
  assert.equal(de('antes').ganado, true);
  assert.equal(de('sin_recargos').valor, 2, 'octubre y noviembre cerrados sin recargos');
  assert.equal(de('racha').valor, 2); assert.equal(de('racha').ganado, true);
  assert.equal(de('liquidada').titulo, '¡Adiós Coppel!');
  assert.equal(de('consciente').ganado, true);
  assert.equal(de('cero').ganado, true);
  // Un pago tarde rompe el mes y la racha
  d.transacciones[1].fecha = '2026-11-12';
  const r2 = E2.reconocimientos(d, '2026-12-15');
  assert.equal(r2.find((x) => x.id === 'sin_recargos').valor, 1);
  assert.equal(r2.find((x) => x.id === 'racha').valor, 0);
});

test('abonos parciales: la cuota sigue pendiente por el resto hasta cubrirse', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.perfil.fechaInicial = '2026-12-01'; d.perfil.saldoInicial = 1000000;
  d.deudas.push({ id: 'd1', alias: 'Coppel', calendario: 'recurrente', cuota: 100000, rec: { freq: 'mensual', inicio: '2026-12-20', veces: 2 } });
  d.transacciones.push({ id: 'a1', tipo: 'pago_deuda', debtId: 'd1', fechaProgramada: '2026-12-20', fecha: '2026-12-10', monto: 40000, parcial: true });
  assert.equal(E2.paidKeys(d).has('d1|2026-12-20'), false, 'un abono no la da por pagada');
  assert.equal(E2.abonosCuotas(d).get('d1|2026-12-20'), 40000);
  const al = E2.paymentAlerts(d, null, { hoy: '2026-12-15' }).find((x) => x.fecha === '2026-12-20');
  assert.equal(al.monto, 60000); assert.equal(al.abonado, 40000);
  const p = E2.project(d, { hoy: '2026-12-15', escenario: 'conservador' });
  const ev = p.dias.find((x) => x.fecha === '2026-12-20').eventos.find((e) => e.tipo === 'deuda');
  assert.equal(ev.monto, -60000, 'en la proyección solo resta lo que falta');
  assert.equal(E2.debtPendingTotal(d.deudas[0], '2026-12-15', E2.paidKeys(d), E2.abonosCuotas(d)), 160000);
  const m = E2.estadoMesDeudas(d, '2026-12-15', '2026-12');
  assert.equal(m.pagado + m.vencido + m.pendiente, m.programado, 'el mes cuadra con abonos');
  assert.equal(m.cuotas[0].parcial, true); assert.equal(m.cuotas[0].resta, 60000);
  d.transacciones.push({ id: 'a2', tipo: 'pago_deuda', debtId: 'd1', fechaProgramada: '2026-12-20', fecha: '2026-12-19', monto: 60000, parcial: true });
  assert.equal(E2.paidKeys(d).has('d1|2026-12-20'), true, 'con el resto queda pagada');
  // Un pago menor sin marcar como abono (pago normal) la da por pagada, como antes.
  d.transacciones.push({ id: 'b1', tipo: 'pago_deuda', debtId: 'd1', fechaProgramada: '2027-01-20', fecha: '2026-12-19', monto: 90000 });
  assert.equal(E2.paidKeys(d).has('d1|2027-01-20'), true);
});

test('historialGastos: junta gastos fijos y del día del mes, por día y categoría', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.gastos.push({ id: 'g1', nombre: 'Renta', categoria: 'vivienda', habitual: 340000, minimo: 340000, rec: { freq: 'mensual', inicio: '2026-12-05' } });
  d.deudas.push({ id: 'd1', alias: 'Coppel', calendario: 'recurrente', cuota: 95000, rec: { freq: 'mensual', inicio: '2026-12-10', veces: 3 } });
  d.transacciones.push(
    { id: 'r1', tipo: 'gasto_real', gastoId: 'g1', fechaProgramada: '2026-12-05', fecha: '2026-12-05', monto: 340000 },
    { id: 'a', tipo: 'gasto_dia', fecha: '2026-12-05', monto: 8500, categoria: 'servicios', nota: 'Luz' },
    { id: 'b', tipo: 'gasto_dia', fecha: '2026-12-07', monto: 12000, categoria: 'transporte' },
    { id: 'c', tipo: 'gasto_dia', fecha: '2026-11-30', monto: 5000, categoria: 'transporte' },
    { id: 'p', tipo: 'pago_deuda', debtId: 'd1', fechaProgramada: '2026-12-10', fecha: '2026-12-10', monto: 95000 },
  );
  const h = E2.historialGastos(d, '2026-12');
  assert.equal(h.total, 360500); assert.equal(h.fijos, 340000); assert.equal(h.delDia, 20500);
  assert.equal(h.dias.length, 2); assert.equal(h.dias[0].fecha, '2026-12-07', 'del más reciente al más antiguo');
  assert.equal(h.dias[1].total, 348500);
  assert.equal(h.categorias.find((c) => c.categoria === 'Servicios').total, 8500);
  const con = E2.historialGastos(d, '2026-12', { deudas: true });
  assert.equal(con.total, 455500); assert.equal(con.deudas, 95000);
});

test('Renta tiene su propio rubro: se migra una sola vez desde Servicios o Vivienda', async () => {
  const S2 = await import('../js/schema.js');
  const E2 = await import('../js/engine.js');
  const d = S2.emptyDataset();
  d.perfil.migRenta = undefined;
  d.gastos.push({ id: 'r', nombre: 'Renta', categoria: 'servicios', habitual: 340000, minimo: 340000, rec: { freq: 'mensual', inicio: '2026-12-05' } });
  d.gastos.push({ id: 'l', nombre: 'Luz', categoria: 'servicios', habitual: 50000, minimo: 50000, rec: { freq: 'mensual', inicio: '2026-12-05' } });
  const m = S2.migrate(d);
  assert.equal(m.gastos.find((g) => g.id === 'r').categoria, 'renta');
  assert.equal(m.gastos.find((g) => g.id === 'l').categoria, 'servicios');
  assert.equal(S2.CATEGORIAS_GASTO.renta, 'Renta');
  m.gastos.find((g) => g.id === 'r').categoria = 'vivienda'; // si el usuario lo cambia después, se respeta
  assert.equal(S2.migrate(m).gastos.find((g) => g.id === 'r').categoria, 'vivienda');
  m.transacciones.push({ id: 't', tipo: 'gasto_real', gastoId: 'r', fechaProgramada: '2026-12-05', fecha: '2026-12-05', monto: 340000 });
  m.gastos.find((g) => g.id === 'r').categoria = 'renta';
  assert.equal(E2.historialGastos(m, '2026-12').categorias[0].categoria, 'Renta');
});

test('historial marca como posible duplicado un gasto del día igual a un gasto fijo confirmado', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.gastos.push({ id: 'r', nombre: 'Renta', categoria: 'renta', habitual: 340000, minimo: 340000, rec: { freq: 'mensual', inicio: '2026-12-15' } });
  d.transacciones.push(
    { id: 'gd', tipo: 'gasto_dia', fecha: '2026-12-16', monto: 340000, categoria: 'servicios', gastoId: 'r' },
    { id: 'gr', tipo: 'gasto_real', gastoId: 'r', fechaProgramada: '2026-12-15', fecha: '2026-12-17', monto: 340000 },
  );
  const h = E2.historialGastos(d, '2026-12');
  assert.equal(h.items.find((x) => x.id === 'gd').duplicado.id, 'gr');
  assert.equal(h.items.find((x) => x.id === 'gr').duplicado, undefined);
  assert.equal(E2.controlDe(d, d.gastos[0]), 'confirmar', 'la renta siempre se confirma');
});

test('pagoFijoDeNota: una nota con «renta» se relaciona con la Renta del mes', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.gastos.push({ id: 'r', nombre: 'Renta', categoria: 'renta', habitual: 340000, minimo: 340000, rec: { freq: 'mensual', inicio: '2026-12-15' } });
  d.gastos.push({ id: 'i', nombre: 'Internet Totalplay', categoria: 'servicios', habitual: 65000, minimo: 65000, rec: { freq: 'mensual', inicio: '2026-12-24' } });
  d.gastos.push({ id: 's', nombre: 'Súper', categoria: 'alimentacion', habitual: 100000, minimo: 100000, rec: { freq: 'semanal', inicio: '2026-12-14' } });
  assert.equal(E2.pagoFijoDeNota(d, 'Pagué la renta', '2026-12-16').fechaProgramada, '2026-12-15');
  assert.equal(E2.pagoFijoDeNota(d, 'totalplay', '2026-12-20').gasto.id, 'i');
  assert.equal(E2.pagoFijoDeNota(d, 'súper de la semana', '2026-12-20'), null, 'los presupuestos que se van gastando no aplican');
  assert.equal(E2.pagoFijoDeNota(d, 'tacos', '2026-12-20'), null);
  d.transacciones.push({ id: 'x', tipo: 'gasto_real', gastoId: 'r', fechaProgramada: '2026-12-15', fecha: '2026-12-17', monto: 340000 });
  const otra = E2.pagoFijoDeNota(d, 'renta', '2026-12-18');
  assert.equal(otra.confirmado.fecha, '2026-12-17'); assert.equal(otra.fechaProgramada, '2027-01-15');
});

test('gasto fijo pagado a crédito: queda confirmado pero no resta dinero hoy', async () => {
  const E2 = await import('../js/engine.js');
  const S2 = await import('../js/schema.js');
  const d = S2.emptyDataset();
  d.perfil.fechaInicial = '2026-12-01'; d.perfil.saldoInicial = 500000;
  d.gastos.push({ id: 'i', nombre: 'Internet', categoria: 'servicios', habitual: 65000, minimo: 65000, rec: { freq: 'mensual', inicio: '2026-12-10' } });
  d.deudas.push({ id: 'j', alias: 'Janet paga después', calendario: 'recurrente', cuota: 65000, rec: { freq: 'mensual', inicio: '2027-01-05', veces: 1 } });
  d.transacciones.push({ id: 'c', tipo: 'gasto_real', gastoId: 'i', fechaProgramada: '2026-12-10', fecha: '2026-12-08', monto: 65000, credito: 'j' });
  const p = E2.project(d, { hoy: '2026-12-15', escenario: 'conservador' });
  assert.equal(p.dias.find((x) => x.fecha === '2026-12-15').cierre, 500000, 'el internet a crédito no resta hoy');
  assert.equal(E2.gastosPorConfirmar(d, '2026-12-15').filter((x) => x.gastoId === 'i').length, 0, 'ya está confirmado');
  const h = E2.historialGastos(d, '2026-12');
  assert.equal(h.total, 65000); assert.equal(h.aCredito, 65000);
  assert.match(h.items[0].detalle, /a crédito \(Janet paga después\)/);
});
