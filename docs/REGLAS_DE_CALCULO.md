# Reglas de cálculo · motor 0.1.0

1. **Importes**: centavos enteros. `toCents` acepta "1,500.50"; rechaza más de 2 decimales.
2. **Fechas**: cadenas locales `AAAA-MM-DD`; aritmética en UTC para que la zona horaria no mueva días.
3. **Mensual**: conserva el día ancla y lo recorta a fin de mes (31 ene → 28/29 feb → 31 mar).
4. **Cada 14 días ≠ quincenal**. Quincenal usa dos días fijos por mes (por defecto 15 y último día).
5. **Recurrencia finita**: `veces` cuenta desde la primera fecha, aunque esté antes del rango visible.
6. **Orden intradía conservador**: en un mismo día primero se aplican salidas, luego entradas. No se supone que el ingreso llega antes del pago.
7. **Saldo líquido de cierre** = apertura + entradas − salidas.
8. **Faltante del día** = máx(0, reserva protegida − punto más bajo del día). Una proyección con faltante es una trayectoria no financiada, no un saldo negativo real.
9. **Libre para gastar hoy** = máx(0, mínimo saldo intradía desde hoy hasta el fin del horizonte − reserva). Es lo que puedes gastar hoy sin provocar un faltante futuro.
10. **Presupuesto**: monto según nivel, nunca menor al mínimo digno. Intensivo = mínimo.
11. **Escenarios**: conservador = solo confirmados; probable = confirmados + estimados. Los potenciales nunca entran a la base.
12. **Fecha CERO contractual**: última cuota registrada de todas las deudas activas, **solo si** no hay faltantes en el horizonte. Si hay faltantes, deudas sin fin o se sale del horizonte, no se muestra fecha.
13. **Cuotas pendientes ≠ capital**. La suma de cuotas incluye intereses pactados; el capital solo se muestra si el usuario lo captura.
14. **Misión de prevención**: objetivo = pico de faltante del primer episodio; fecha límite = primer día con faltante.
15. **Avance de misión**: solo transacciones reales ligadas (utilidad adicional, venta de artículo, gasto evitado). El financiamiento nunca cuenta. Cada movimiento pertenece a una sola misión.
16. **Conciliación**: fija nuevo saldo y fecha inicial. Movimientos anteriores (o del mismo día registrados antes de conciliar) quedan como historial y no se suman otra vez.
17. **Horizonte**: la proyección dura al menos 12 meses y sigue 6 meses después de tu última cuota (máximo el horizonte configurado). La fecha CERO solo considera faltantes hasta la última cuota; los posteriores se avisan aparte.
18. **Corte mensual**: saldo al cierre = saldo al inicio + ingresos + préstamos simulados − vida − pagos de deuda ± movimientos reales. El cierre de un mes es el inicio del siguiente. Un saldo negativo es dinero que faltaría para pagar en fecha.
19. **Fecha de libertad** = la más tardía entre *deuda en cero* (última cuota) y *saldo positivo desde* (día siguiente al último día con faltante). Si hubo faltantes se marca **condicionada**: supone que se cubren temporalmente con hasta el *dinero puente* (faltante máximo, incluye reserva) y se reponen con los ingresos. La fecha CERO estricta (ruta sin faltantes) se sigue mostrando solo cuando existe.
20. **Metas de compra**: la fecha es el primer día D en que, pagando el monto ese día, el saldo de D y de todas las fechas posteriores queda en o por encima de la reserva protegida (horizonte completo, hasta 60 meses). Varias metas se calculan en orden de prioridad, cada una después de comprar la anterior. Con fecha deseada: ahorro extra mensual = faltante ÷ meses hasta esa fecha.
21. **Frecuencias largas**: trimestral, semestral y anual conservan el día ancla y se recortan a fin de mes (29 feb → 28 feb en años no bisiestos).
22. **Tarjeta revolvente**: cada mes interés = saldo × tasa anual ÷ 12 × 1.16 (IVA sobre intereses, desactivable). Pago = mínimo entre tu pago elegido y lo que debes. Si el pago no cubre el interés, la deuda no termina y se avisa cuánto pagar. Supone que no haces compras nuevas.
23. **Pago real**: al registrar una cuota como pagada se quita la cuota programada y entra el pago real con su fecha y monto. Si fue antes de tu última conciliación, ya está en tu saldo y no se suma otra vez.
24. **Compra programada**: queda fija en la fecha en que la programaste; si después ya no alcanza, se avisa y se ofrece la nueva fecha posible.
25. **Gasto evitado**: debe ligarse a un gasto del presupuesto y no puede superar el monto previsto de una vez de ese gasto.
26. **Alertas de pago**: vencido = cuota con fecha anterior a hoy (y posterior a tu última conciliación) que no marcaste como pagada; hoy; pronto = dentro de tus días de anticipación; próximo = hasta 30 días. "Sin fondos" = tu proyección muestra faltante ese día. Se calculan sobre tus deudas reales, sin préstamos simulados.
