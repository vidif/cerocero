# Registro de decisiones

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-12-03 | PWA en HTML/JS sin framework ni build | Prototipo local primero (sección 10); despliegue directo a Netlify; motor reutilizable en backend. |
| 2026-12-03 | Centavos enteros y fechas ISO en UTC | Precisión y reproducibilidad (sección 6). |
| 2026-12-03 | Salidas antes que entradas el mismo día | "No suponer que el ingreso llegará antes del pago el mismo día". |
| 2026-12-03 | Faltante se mide contra la reserva protegida | La reserva no es dinero gastable; se avisa que el faltante la incluye. Pendiente de confirmar con el fundador. |
| 2026-12-03 | Fecha CERO solo si la ruta está financiada | "Si no existe ruta viable, mostrarlo con claridad y no inventar una fecha." |
| 2026-12-03 | Sin amortización en v0.1; la tasa es texto informativo | Evitar estimaciones falsas de capital; la amortización es alcance de v0.2. |
| 2026-12-03 | Pagos reales vía conciliación de saldo | Evita duplicar cuotas previstas y reales hasta tener conciliación por cuota (v0.2). |
| 2026-12-03 | Demo y datos reales en claves separadas | "Los ejemplos ficticios deben estar aislados de los datos reales." |
| 2026-12-03 | No se reutilizó el prototipo HTML experimental anterior | No estaba disponible en esta sesión ni probado; se creó un repositorio nuevo. |
| 2026-12-03 | Préstamos posibles fuera del plan base; solo entran con "Simular" | "Ningún escenario base depende de un crédito no aprobado o no recibido." El dinero prestado se muestra aparte, nunca como ingreso. |
| 2026-12-03 | Totales calculados desde el calendario real (no frecuencia × monto) | Respeta meses de 28–31 días, quincenas y cuotas que terminan. "Por mes" = próximos 12 meses ÷ 12. |
| 2026-12-03 | Mostrar fecha de libertad condicionada cuando hay faltantes | Pedido del fundador: suponer pagos en fecha cubriendo faltantes con dinero que se repone. Se etiqueta "condicionada" y se muestra el dinero puente, sin presentarla como garantizada. |
| 2026-12-03 | v0.2: interfaz tipo plataforma con barra lateral y tablas; tres estilos (Confianza, Elegante, Vibrante) | Pedido del fundador, alineado con Oficia; distingue pantallas y da perfil global. |
| 2026-12-03 | IVA de 16% sobre intereses de tarjeta por defecto | Así se cobra en México; se puede desactivar por tarjeta. |
| 2026-12-03 | Interfaz dividida en módulos por pantalla | Hallazgo 10 de la auditoría: un solo archivo de 1,377 líneas frenaba los cambios. |
| 2026-12-04 | v0.3: 5 secciones por pregunta, vista sencilla/detallada, glosario de palabras sencillas | El fundador se perdía entre 12 pantallas y 3 menús; meta: que una persona sin conocimientos financieros encuentre y entienda todo. |
