/**
 * Datos FICTICIOS de demostración. Se guardan en un espacio separado
 * (clave distinta) y nunca se mezclan con los datos reales.
 * Las fechas se calculan a partir de "hoy" para que la demo siempre esté vigente.
 */
import { addDays } from './engine.js';
import { emptyDataset, uid } from './schema.js';

const $ = (p) => Math.round(p * 100);

/** Cambia este número cuando el ejemplo gane datos nuevos: el ejemplo guardado se regenera solo. */
export const DEMO_VERSION = 5;

export function buildDemo(hoy) {
  const d = emptyDataset();
  const now = new Date().toISOString();
  const stamp = (o) => ({ ...o, creado: now, actualizado: now, version: 1 });

  d.modo = 'demo';
  d.demoVersion = DEMO_VERSION;
  d.consentimiento = { aceptado: true, fecha: now, version: 'demo' };
  d.perfil = {
    ...d.perfil,
    nombre: 'Laura (ficticia)',
    fechaInicial: hoy,
    saldoInicial: $(3200),
    reservaProtegida: $(500),
    nivelPresupuesto: 'optimizado',
    escenario: 'conservador',
    habilidades: 'repostería, diseño en Canva',
    horasLibresSemana: 6,
    conciliadoEn: now,
  };

  d.deudas = [
    stamp({ id: uid('deu'), alias: 'Tarjeta Oro', acreedor: 'Banco Ejemplo', tipo: 'tarjeta', calendario: 'recurrente', cuota: $(1800), recargo: $(450), saldoCapital: $(15600), tasaTexto: '54% anual (dato ficticio)', rec: { freq: 'mensual', inicio: addDays(hoy, 9), veces: 10 }, notas: 'Plan de pagos fijos acordado.' }),
    stamp({ id: uid('deu'), alias: 'App PrestaYa', acreedor: 'App digital', tipo: 'app', calendario: 'recurrente', cuota: $(950), recargo: $(200), saldoCapital: null, rec: { freq: 'semanal', inicio: addDays(hoy, 2), veces: 4 }, notas: 'Saldo de capital desconocido: solo se conocen las cuotas.' }),
    stamp({ id: uid('deu'), alias: 'Crédito de nómina', acreedor: 'Financiera Ejemplo', tipo: 'nomina', calendario: 'recurrente', cuota: $(1300), saldoCapital: $(13900), rec: { freq: 'cada14', inicio: addDays(hoy, 11), veces: 12 } }),
    stamp({ id: uid('deu'), alias: 'Préstamo tía Mary', acreedor: 'Familiar', tipo: 'familiar', calendario: 'recurrente', cuota: $(1000), saldoCapital: $(6000), rec: { freq: 'mensual', inicio: addDays(hoy, 16), veces: 6 }, notas: 'Sin intereses.' }),
  ];

  d.ingresos = [
    stamp({ id: uid('ing'), fuente: 'Sueldo (cada 14 días)', monto: $(8500), certeza: 'confirmado', tipo: 'fijo', rec: { freq: 'cada14', inicio: addDays(hoy, 4) } }),
    stamp({ id: uid('ing'), fuente: 'Pasteles por encargo', monto: $(900), certeza: 'estimado', tipo: 'variable', rec: { freq: 'semanal', inicio: addDays(hoy, 5) } }),
    stamp({ id: uid('ing'), fuente: 'Aguinaldo', monto: $(9000), certeza: 'confirmado', tipo: 'extraordinario', rec: { freq: 'anual', inicio: addDays(hoy, 17) } }),
    stamp({ id: uid('ing'), fuente: 'Diseño de menú para cafetería', monto: $(2500), certeza: 'potencial', tipo: 'extraordinario', rec: { freq: 'unica', inicio: addDays(hoy, 20) } }),
  ];

  d.gastos = [
    stamp({ id: uid('gas'), categoria: 'vivienda', nombre: 'Renta', esencial: true, habitual: $(4500), optimizado: $(4500), minimo: $(4500), rec: { freq: 'mensual', inicio: addDays(hoy, 6) } }),
    stamp({ id: uid('gas'), categoria: 'alimentacion', nombre: 'Despensa semanal', esencial: true, habitual: $(1100), optimizado: $(950), minimo: $(850), rec: { freq: 'semanal', inicio: addDays(hoy, 1) } }),
    stamp({ id: uid('gas'), categoria: 'transporte', nombre: 'Transporte al trabajo', esencial: true, habitual: $(350), optimizado: $(320), minimo: $(300), rec: { freq: 'semanal', inicio: addDays(hoy, 1) } }),
    stamp({ id: uid('gas'), categoria: 'servicios', nombre: 'Luz, agua, internet', esencial: true, habitual: $(950), optimizado: $(900), minimo: $(850), rec: { freq: 'mensual', inicio: addDays(hoy, 12) } }),
    stamp({ id: uid('gas'), categoria: 'salud', nombre: 'Medicamentos y consultas', esencial: true, habitual: $(400), optimizado: $(400), minimo: $(400), rec: { freq: 'mensual', inicio: addDays(hoy, 14) } }),
    stamp({ id: uid('gas'), categoria: 'vivienda', nombre: 'Predial', esencial: true, habitual: $(1800), optimizado: $(1800), minimo: $(1800), rec: { freq: 'anual', inicio: addDays(hoy, 45) } }),
    stamp({ id: uid('gas'), categoria: 'discrecional', nombre: 'Salidas y antojos', esencial: false, habitual: $(450), optimizado: $(250), minimo: $(0), rec: { freq: 'semanal', inicio: addDays(hoy, 2) } }),
    stamp({ id: uid('gas'), categoria: 'discrecional', nombre: 'Suscripciones', esencial: false, habitual: $(299), optimizado: $(149), minimo: $(0), rec: { freq: 'mensual', inicio: addDays(hoy, 8) } }),
  ];
  d.metas = [
    stamp({ id: uid('met'), nombre: 'Auto usado', monto: $(85000), fechaDeseada: addDays(hoy, 365), notas: 'Meta ficticia de ejemplo.' }),
  ];
  d.creditos = [
    stamp({ id: uid('cre'), proveedor: 'Caja Popular Ejemplo', producto: 'Préstamo personal', estado: 'oferta', fechaRecepcion: addDays(hoy, 7), montoRecibido: $(8000), cuota: $(820), rec: { freq: 'quincenal', inicio: addDays(hoy, 21), dia1: 15, dia2: 'fin', veces: 12 }, tasaTexto: 'CAT 68% (dato ficticio)', sustituyeId: null, liquidacion: null, simular: false, notas: 'Oferta ficticia para probar la simulación.' }),
  ];
  return d;
}
