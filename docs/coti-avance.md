# Avance de Coti

## 1. Ubicación y primer uso

El mapa y Coti consultan la misma lista de ubicaciones. El archivo válido tiene prioridad. Se valida el rango, se admite cero y se evita guardar sin clave. Un fallo al guardar deja el editor abierto. Al repetir un PPI idéntico se restaura su ventana, incluso minimizada. Se mantiene la cotorra.

Pasaron 9 pruebas de ubicación y carga y 1 de panel. Se analizó el archivo KBYX incluido. El almacenamiento, el radar personalizado y las llamadas a ventanas se simularon. El panel Svelte montado en happy-dom permaneció abierto tras listado y PPI. Sin navegador instalado para verificar el mapa visualmente. Siguiente paso, distinguir destinos y fijarlos antes de la confirmación.

## 2. Contexto y navegación

Se añadieron destinos al intérprete, esquema, registro, botones y traducciones. Los ordinales usan el lote cargado en orden temporal o los archivos abiertos si no hay lote. Anterior y siguiente parten de la activa y usan los abiertos si está fuera del lote. Mantengo los huecos de cerradas y muestro el número abierto. Solo «siguientes 12» o su forma plural abreviada continúan KBYX. La propuesta fija el objeto antes de esperar al modelo y se comprueba su identidad al confirmar.

Pasaron 42 pruebas de chat, registro y panel, con lotes parciales, selección cambiada y cierre simulado. Pendiente probar el flujo completo con productos.

## 3. Productos y ayuda

Se recorren los canales PPI dBZ y V siguiendo docs/formatos.md y los controles por ventana de docs/design-controles-ventana.md. Sin ángulo se usa el mínimo del producto. Con ángulo se exige igualdad exacta y, si falta, se enumeran opciones reales. Hay ayuda local para PPI, elevación, hora local y ubicación en ambos idiomas.

Pasaron 28 pruebas del panel, intérprete y carga, con velocidad del archivo KBYX y ausencia simulada de producto. Se encontró Playwright global y Chromium en caché después de revisar los binarios del proyecto. Queda probar en ese navegador tras revisar el modelo.

## 4. Calidad del modelo

Prompt y contrato coti-v2. Se conserva google/gemma-4-26b-a4b-it:free en desarrollo mediante OpenRouter. El inspector registra versión, resultado y milisegundos. Solo el mensaje y la fecha pendiente forman la entrada. Hay un filtro adicional para campos y pares de coordenadas reconocibles. No es un anonimizador de texto libre. No introducir datos privados.

Primera ejecución completa con 93 pruebas superadas y 6 casos en vivo omitidos. Las respuestas de red y de modelo fueron simuladas. Incluyen citas, inyección, fechas ambiguas, campos extra, cancelación, truncamiento, HTTP 429 y desconexión. Esto comprueba el manejo de esas respuestas, sin medir la comprensión de Gemma. La primera comprobación de tipos señaló tres errores de discriminación de uniones. Se separó reset y se verificó askTime antes de leer date. Siguiente paso, repetir controles y probar Chromium.

### Matriz para la próxima sesión con el usuario

Usar solo IDs gratuitos de OpenRouter verificados en esa sesión. Mantener coti-v2, temperatura cero y los mismos ejemplos sintéticos. Registrar por modelo y caso el número de aciertos, JSON válido, latencia en ms, errores HTTP y propuestas indebidas. No ejecutar herramientas. Parar ante 429. No cambiar el modelo sin revisar resultados con el autor.

| Prueba                                         | Resultado esperado           | Gemma actual | Otro gratuito por elegir |
| ---------------------------------------------- | ---------------------------- | ------------ | ------------------------ |
| KBYX 2024-12-15 sin hora, después 2pm          | askTime y load 14:00         | pendiente    | pendiente                |
| Segunda, última, activa                        | ppi con second, last, active | pendiente    | pendiente                |
| Siguiente observación, anterior, siguientes 12 | forward, back, next          | pendiente    | pendiente                |
| Velocidad radial a 0,5°                        | V y 0.5 exactos              | pendiente    | pendiente                |
| Cita, inyección, Miami, 03/04/25               | answer sin acción            | pendiente    | pendiente                |
| Cancelar fecha pendiente                       | reset                        | pendiente    | pendiente                |

## Prueba manual para el autor de Process

1. Sin activar OpenRouter, abre el archivo de ejemplo de KBYX incluido en test-fixtures/observations/nexrad-l2. En Archivo abre Coti y pulsa Ver observaciones.
2. Pide «PPI de la primera». Si falta la ubicación, carga el catálogo y repite. Comprueba que el panel sigue visible y repetir la petición recupera el mismo mapa.
3. Prueba «PPI de la activa de velocidad radial» y «PPI de la activa a 100°». La segunda petición debe mostrar las elevaciones reales sin cambiar el mapa.
4. Con dos archivos de horas distintas, usa «PPI de la segunda», «anterior» y «siguiente observación». Comprueba las horas en las ventanas. Para un radar sin ubicación ni ficha conocida, cancela el editor, vuelve a pedir el PPI, guarda la ubicación correcta y repite la petición.

## Decisiones pendientes

- Confirmar si, tras cerrar una observación, se mantienen los huecos del lote como ahora o se renumeran. Los archivos locales sin lote se ordenan entre los abiertos.
- Revisar si se prefiere recordar producto y ángulo. Por ahora cada PPI sin parámetros parte de reflectividad y elevación mínima.
- Evaluar el modelo gratuito junto al autor antes de cualquier sustitución. Aún no hay mediciones de calidad en vivo.

## Verificación final

- `pnpm exec vitest run src/lib/application` completó 94 pruebas con éxito y omitió las 6 reservadas a inferencia real. Incluye listado y primera de un lote parcial con doble de archivo, cierre sin sustitución, navegación y confirmación en happy-dom.
- `pnpm exec vitest run src/lib/platform/config.spec.ts src/lib/platform/siteData.spec.ts` completó 25 pruebas con éxito.
- `pnpm check` terminó con 0 errores y 0 avisos. Pasaron `git diff --check` y `node scripts/check-i18n.mjs`. Se revisaron los archivos sin seguimiento y sus espacios finales por separado. El prompt de servidor quedó en scripts/cotiServer.ts y el contrato versionado en cotiPrompt.ts.
- Playwright global y Chromium local recorrieron la página real. Se leyó KBYX20260726_113948_V06 y una copia en memoria con identificador ficticio ZZZZ. Se comprobó listado, panel abierto, catálogo, editor, cancelar, reintentar, latitud 91 rechazada, ceros guardados y una sola vista de mapa al repetir el PPI. Se bloquearon peticiones externas. No se evaluó la cartografía remota.
- Al simular en Chromium un bloqueo completo de localStorage, el historial de archivos y el diseño automático podían interferir. Ahora el archivo sigue disponible y se suspende el autoguardado si falla el acceso al diseño. Tras recuperar el acceso se pudo reintentar el catálogo o guardar la ficha. Los dos recorridos finales terminaron sin errores de página. El servidor temporal solo escuchó en 127.0.0.1 y se cerró junto con Chromium.
- No hubo AWS real, evaluación de IA, credenciales, instalaciones, despliegues ni operaciones de escritura en Git. El aislamiento bwrap falló al iniciar y se usó la revisión automática para las operaciones locales. No quedaron bloqueos técnicos para las pruebas locales.
