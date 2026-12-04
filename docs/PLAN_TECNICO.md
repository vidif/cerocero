# CERO · Plan técnico (v0.2)

Basado en el *Documento maestro de producto 1.0* (3 dic 2026). Este archivo cubre lo que pide la sección 14: plan breve, arquitectura, esquema de datos, decisiones pendientes y casos de prueba.

## 1. Alcance de la v0.1 (Diagnóstico)

| Función | Estado |
|---|---|
| Captura editable de deudas (pago fijo recurrente o tabla contractual manual) | ✅ Completa |
| Ingresos con certeza confirmado / estimado / potencial | ✅ Completa |
| Presupuesto de vida con habitual, optimizado y **mínimo digno** | ✅ Completa |
| Saldo inicial, reserva protegida, conciliación de saldo | ✅ Completa |
| Recurrencias: única, diaria, semanal, cada 14 días, quincenal (días fijos), mensual y bimestral con recorte a fin de mes | ✅ Completa |
| Flujo diario proyectado, orden intradía conservador | ✅ Completa |
| Primer faltante (fecha, monto, causa) y faltante máximo | ✅ Completa |
| "Libre para gastar hoy" sin afectar pagos futuros | ✅ Completa |
| Fecha CERO **contractual** (solo si la ruta está financiada; si no, no se inventa) | ✅ Completa |
| Escenarios conservador / probable | ✅ Completa |
| Primera misión de prevención: aceptar, avance real, reprogramar, completar, cancelar | ✅ Completa |
| Datos ficticios aislados (modo demostración) | ✅ Completa |
| Exportar / importar JSON validado, respaldo automático, borrar | ✅ Completa |
| PWA (instalable, funciona sin conexión) | ✅ Completa |
| Tableros de totales en Deudas, Ingresos y Vida (30 días / por mes / hasta el final) con desglose y balance | ✅ Completa (v0.1.3) |
| Agenda con corte por mes, hitos (saldo el día de tu última cuota, punto más bajo, salida de números rojos) y proyección 6+ meses después de la última cuota | ✅ Completa (v0.1.4) |
| Informe de ruta en Inicio: punto crítico, dinero puente, deuda en cero, saldo positivo desde y fecha de libertad (condicionada si hay faltantes) | ✅ Completa (v0.1.5) |
| Eliminar registros (deudas, ingresos, gastos, préstamos), categoría Negocio | ✅ Completa (v0.1.7) |
| Metas de compra: fecha en que puedes comprar algo de contado sin provocar faltantes, por prioridad, con fecha deseada y ahorro extra mensual necesario | ✅ Completa (v0.1.8) |
| Metas en la agenda: aviso "este mes puedes comprar…" en el corte mensual y en el día; opción de programar la compra para descontarla del saldo | ✅ Completa (v0.1.9) |
| **v0.2** Frecuencias trimestral, semestral y anual (aguinaldo, PTU, predial, seguros) | ✅ Completa |
| **v0.2** Tarjeta revolvente: saldo, tasa anual, IVA sobre intereses, pago elegido; fecha real y aviso si el pago no cubre intereses | ✅ Completa |
| **v0.2** Pago real por cuota (botón Pagado), pagos por confirmar, deshacer pago | ✅ Completa |
| **v0.2** Compra programada con fecha fija y aviso si deja de alcanzar | ✅ Completa |
| **v0.2** Gasto evitado ligado a un gasto y acotado a su monto | ✅ Completa |
| **v0.2** "Hoy" se actualiza solo; ejemplo con versión que se regenera; recordatorio de respaldo | ✅ Completa |
| **v0.2** Rediseño tipo plataforma: barra lateral, pestañas por sección, tablas con detalle, Inicio en 3 niveles, perfil | ✅ Completa |
| **v0.2** Tres estilos visuales: Confianza, Elegante y Vibrante | ✅ Completa |
| **v0.2** Interfaz dividida en módulos (js/ui/) y recorrido automático de pantallas | ✅ Completa |
| **v0.2.1** Alertas de pago: centro de alertas, campana con número de urgentes, aviso en todas las pantallas, anticipación de 1 a 7 días, recargo por pago tardío, aviso de "sin fondos" | ✅ Completa |
| **v0.2.1** Calendario .ics con aviso N días antes y el mismo día a las 9:00, enlace a Google Calendar por pago, resumen por WhatsApp, avisos del navegador (versión publicada) | ✅ Completa |
| **v0.2.2** Calendario de pagos tipo almanaque: mes navegable, estado por día (por pagar, hoy/vencido, pagado), ingresos opcionales, aviso de días sin fondos; al tocar un día, resumen con días que faltan, cuota N de M, recargo, saldo restante, siguiente pago y botón Pagado | ✅ Completa |
| **v0.3** Organización en 5 secciones que responden una pregunta cada una: Inicio (¿Cómo voy?), Pagos, Mi dinero, Mis planes, Perfil; mismo menú en teléfono y computadora | ✅ Completa |
| **v0.3** Vista sencilla (semáforo, frase, 3 números, máximo 3 acciones) y vista detallada (tablas, gráficas, desgloses) | ✅ Completa |
| **v0.3** Lenguaje sencillo, ayudas ⓘ en cada dato clave y recorrido de bienvenida | ✅ Completa |
| Préstamos posibles: fecha de recepción, monto recibido, cuotas, sustitución de deuda, simulación sin/con y costo | ✅ Completa (v0.1.3, adelanto de la v0.3) |
| Amortización e intereses | ⏳ v0.2 (tasa se guarda solo como texto informativo) |
| Fechas CERO optimizada / extraordinaria, laboratorio, refinanciamiento con UI | ⏳ v0.3 (función `compareSubstitution` ya existe y está probada) |
| Misiones de aceleración, logros completos | ⏳ v0.4 (hay reconocimientos básicos) |
| Cuentas, sincronización, cifrado, cobro | ⏳ v1.0 |

## 2. Arquitectura

```
index.html ── js/app.js        Arranque, rutas y eventos
                 ├── js/ui/core.js      Estado, formato, formularios, diálogos
                 ├── js/ui/shell.js     Marco de plataforma y estilos visuales
                 ├── js/ui/v-*.js       Pantallas: inicio, dinero, deudas, plan, perfil
                 │
                 ├── js/engine.js  Motor financiero PURO (sin DOM, sin red, sin IA)
                 ├── js/schema.js  Esquema, validación, migraciones
                 ├── js/store.js   Persistencia local (localStorage, claves separadas real/demo)
                 └── js/demo.js    Datos ficticios con fechas relativas a "hoy"
tests/engine.test.mjs           Pruebas unitarias e integración del motor (node --test)
sw.js + manifest.webmanifest    PWA
```

Decisiones:
- **Sin framework ni build.** HTML + JS de módulos. Se despliega arrastrando la carpeta a Netlify. Justificación: cero dependencias que mantener en el prototipo; el motor queda listo para moverse a un backend (Node) sin cambios.
- **Motor separado de la interfaz.** `engine.js` corre igual en el navegador y en Node, por eso se puede probar.
- **Centavos enteros + fechas ISO calculadas en UTC.** Evita errores de flotantes y de zona horaria.
- **localStorage no es seguridad.** Se dice en la app. La v1.0 necesita backend con autenticación y cifrado.

## 3. Esquema de datos (v1)

Todas las entidades: `id`, `creado`, `actualizado`, `version`. Importes en centavos. Fechas `AAAA-MM-DD`.

- **perfil**: nombre, moneda, zonaHoraria, fechaInicial, saldoInicial, reservaProtegida, horizonteMeses, nivelPresupuesto (`habitual|optimizado|intensivo`), escenario (`conservador|probable`), habilidades, horasLibresSemana, conciliadoEn.
- **deuda**: alias, acreedor, tipo, saldoCapital (null = desconocido), tasaTexto, calendario (`recurrente|tabla`), cuota, rec, tabla[{fecha, monto}], notas, archivado, liquidada.
- **ingreso**: fuente, monto (neto), certeza (`confirmado|estimado|potencial`), tipo, rec.
- **gasto**: nombre, categoria, esencial, habitual, optimizado, minimo, rec.
- **rec (recurrencia)**: freq, inicio, fin?, veces?, dia1?, dia2? (`'fin'` = último día del mes).
- **transacción real**: fecha, monto, tipo (`utilidad_extra|venta_articulo|gasto_evitado|gasto_imprevisto|financiamiento`), misionId?, nota.
- **misión**: tipo, titulo, proposito, objetivo, fechaInicio, fechaLimite, acciones[], impacto, escenario, estado (`propuesta|aceptada|en_progreso|completada|reprogramada|cancelada`).
- **auditoria**: últimos 500 eventos {fecha, accion, detalle}.

Equivalencia con las entidades del documento: User/Account → perfil; Debt+DebtTerms+Installment → deuda; Income; ExpenseBudget → gasto; Transaction; Mission; AuditEvent; Consent → consentimiento. Scenario, PlanVersion, ProjectionDay (se calcula, no se guarda), CreditOffer y Alert llegan en 0.3–0.5.

## 4. Reglas de cálculo

Ver `REGLAS_DE_CALCULO.md`.

## 5. Decisiones pendientes (del fundador)

1. Stack definitivo para v1.0 (propuesta: este mismo motor en Node + base de datos gestionada con autenticación).
2. Horizonte predeterminado (hoy 60 meses, configurable hasta 120).
3. Si la reserva protegida debe contar como "faltante" cuando se toca (hoy **sí**, y se avisa).
4. Convención cuando se conoce la hora de un ingreso (hoy siempre: salidas antes que entradas).
5. Definición operativa de progreso con deuda nueva (v0.2).
6. Precio y modelo de cobro (se valida en el piloto).

## 6. Casos de prueba (todos automatizados)

`node --test tests/*.test.mjs` → 38 pruebas, 38 aprobadas. Cubren: centavos, $90,000 → 18/12 meses, faltante del día 5, orden intradía, día 31 y febrero bisiesto, cada 14 días vs quincena, recurrencias finitas, mínimos protegidos, presupuesto insuficiente sin fecha inventada, ingreso potencial, ruta viable, deuda sin fin, saldo libre, misión calculada por el motor, préstamos fuera de misiones, conciliación sin doble conteo, refinanciamiento del ejemplo ($3,200 / $3,400 / +8), tabla manual, importación malformada.
