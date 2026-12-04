# CERO · Tu libertad tiene una fecha — v0.3 (Plataforma fácil de usar)

App web móvil (PWA) para capturar deudas, ingresos y presupuesto de vida, proyectar el flujo de dinero día por día, detectar el primer faltante y convertirlo en una misión concreta.

> Prototipo. Los datos se guardan solo en el navegador del dispositivo, sin cifrado. No es asesoría financiera.

## Probar en tu computadora
```bash
cd cero
python3 -m http.server 8080      # o: npx serve .
# abre http://localhost:8080
```
(Debe servirse por http; abrir `index.html` con doble clic no carga los módulos.)

## Publicar en Netlify
Arrastra la carpeta `cero` completa a https://app.netlify.com/drop. `netlify.toml` ya trae encabezados de seguridad. En el teléfono: abrir el enlace → "Agregar a pantalla de inicio".

## Pruebas del motor
```bash
node --test tests/*.test.mjs     # Node 18+
python3 tests/ui_smoke.py http://localhost:8080   # recorrido de pantallas (requiere Playwright)
```
Resultado de esta entrega: **38/38 aprobadas**.

## Cómo usarla
1. Acepta el aviso y elige **ejemplo ficticio** (para conocerla) o **mis datos**.
2. Captura saldo de hoy y reserva → deudas → ingresos → presupuesto de vida (pestaña "Vida").
3. En Inicio verás tu fecha CERO (o por qué todavía no la hay), dinero libre para gastar, primer faltante y la gráfica.
4. Cambia escenario (conservador/probable) y nivel de presupuesto para ver el efecto.
5. En Misiones acepta la misión de prevención y registra avances **reales**; la proyección se recalcula.
6. En Ajustes: conciliar saldo, exportar/importar respaldo, cambiar entre ejemplo y datos reales.

## Estructura
```
index.html  css/styles.css  manifest.webmanifest  sw.js  netlify.toml
js/engine.js   motor financiero puro (centavos, recurrencias, flujo, faltantes, misiones)
js/schema.js   esquema, validación de importación, migraciones
js/store.js    almacenamiento local (real y demo separados)
js/demo.js     datos ficticios
js/app.js      arranque, rutas y eventos
js/ui/         pantallas (inicio, dinero, deudas, plan, perfil) y marco de plataforma
js/tema.js     aplica el estilo visual antes de pintar
js/ics.js      calendario .ics, enlaces a Google Calendar y WhatsApp
tests/         pruebas
docs/          plan técnico, reglas de cálculo, registro de decisiones
```

## Qué está completo, parcial o simulado
- **Completo**: todo lo de la tabla en `docs/PLAN_TECNICO.md` marcado ✅.
- **Parcial**: la tasa/CAT se guarda como texto pero no se usa para calcular (llega en v0.2); reconocimientos básicos.
- **Simulado**: nada del cálculo es simulado. Las acciones sugeridas de misión son plantillas personalizadas con tus habilidades y tus gastos no esenciales, no un catálogo de oportunidades reales.

## Limitaciones conocidas
- Sin amortización ni intereses: se proyectan **cuotas**, no capital.
- Pagos reales de deuda no se marcan uno por uno todavía: se usa **conciliación de saldo**.
- "Gasto evitado" suma al saldo porque el presupuesto seguía previendo ese gasto; si además bajas el presupuesto sería doble conteo (la app lo advierte).
- localStorage puede borrarse si el navegador limpia datos: exporta respaldos.

## Alertas de pago
- La campana muestra los pagos urgentes; en Alertas eliges con cuántos días de anticipación quieres el aviso.
- **Descargar calendario (.ics)** agrega tus pagos de 12 meses a Google Calendar o al Calendario del iPhone, con aviso antes y el mismo día. Funciona en la versión de Netlify (dentro de Claude las descargas están bloqueadas).
- Los avisos del navegador funcionan con la app publicada e instalada; muestran un aviso al día cuando abres CERO. Para avisos sin abrir la app, usa el calendario.

## Calendario de pagos
En Planeación → Calendario ves cada mes como almanaque. Toca un día para ver cuántos días faltan, qué se paga, qué número de cuota es, el recargo, cuánto te quedará por pagar y el siguiente pago.

## Cómo está organizada (v0.3)
| Sección | Pregunta | Pantallas |
|---|---|---|
| Inicio | ¿Cómo voy? | Resumen · Mes a mes · Cómo se calcula |
| Pagos | ¿Qué tengo que pagar y cuándo? | Próximos pagos · Calendario |
| Mi dinero | ¿Cuánto gano, gasto y debo? | Lo que debo · Lo que gano · Lo que gasto |
| Mis planes | ¿Qué quiero lograr? | Metas de compra · ¿Me conviene un préstamo? · Retos para juntar dinero |
| Perfil | Tus datos y ajustes | Vista, estilo, actualizar saldo, respaldos |

Arriba eliges **vista sencilla** (frases y semáforo) o **detallada** (tablas y cálculos). Cada ⓘ explica qué significa un dato.
