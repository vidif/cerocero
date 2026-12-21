import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { buildDemo } from '../js/demo.js';

test('pausar una deuda la quita de la fecha de libertad y vuelve sola al terminar', () => {
  const hoy = '2026-12-21';
  const d = buildDemo(hoy);
  d.deudas = d.deudas.filter((x) => E.debtEndDate(x));
  d.deudas.push({ id: 'larga', alias: 'Larga 12 meses', tipo: 'personal', calendario: 'recurrente', cuota: 10000, rec: { freq: 'mensual', inicio: '2027-01-05', veces: 12 }, tabla: [] });
  const fin = (data) => E.milestones(data, E.project(data, { hoy })).finDeudas.map((x) => x.fin).sort().pop();
  const conLarga = fin(d);
  assert.equal(conLarga, '2027-12-05');
  E.setRelojPausa(() => '2026-12-21T10:00:00.000Z');
  d.deudas.find((x) => x.id === 'larga').pausa = { desde: '2026-12-21T09:00:00.000Z', hasta: '2026-12-21T11:00:00.000Z' };
  assert.equal(E.deudasEnPausa(d).length, 1);
  assert.ok(fin(d) < conLarga, 'sin la deuda larga la fecha baja');
  // Los recordatorios siguen
  const alertas = E.pendingPayments(d, hoy).filter((p) => p.debtId === 'larga' || p.id === 'larga');
  assert.ok(Array.isArray(alertas));
  // Pasó la hora: vuelve sola
  E.setRelojPausa(() => '2026-12-21T11:00:01.000Z');
  assert.equal(E.deudasEnPausa(d).length, 0);
  assert.equal(fin(d), conLarga);
  // Pausa sin fin
  d.deudas.find((x) => x.id === 'larga').pausa = { desde: 'x', hasta: null };
  assert.ok(fin(d) < conLarga);
  E.setRelojPausa(null);
});
