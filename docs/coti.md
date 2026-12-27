# Coti, una propuesta para el autor de Process

¿Qué parte de tu trabajo con el radar te gustaría poder pedirle a Process en una frase?

La idea es añadir un chat lateral llamado **Coti**. Podrías preguntarle cómo funciona una herramienta o pedirle que la use. Seguirías viendo y manejando las mismas ventanas de Process. Podrías cambiar la elevación con el ratón y continuar la conversación desde ahí.

## Una sesión de ejemplo

**Coti** — Hola, soy Coti. Puedo ayudarte a buscar observaciones de archivo y a analizarlas en LaMula Process. ¿Qué quieres estudiar hoy?

**Tú** — Carga todas las observaciones del radar de Cayo Hueso del 15 de diciembre de 2024.

**Coti** — Hay muchas observaciones. Podemos empezar con 12. ¿Desde qué hora?

**Tú** — Desde las dos de la tarde, hora local.

Coti mostraría el radar KBYX, la hora local y su equivalente en UTC. Buscaría las primeras 12 observaciones disponibles desde esa hora. Durante la descarga podrías ver el progreso, cancelarla y consultar el listado habitual de Process.

**Tú** — Muéstrame un PPI de la primera.

Se abriría la reflectividad en la elevación más baja disponible. La ventana mostraría la hora y el ángulo reales. Si faltara la primera observación, Coti te avisaría antes de sustituirla.

**Tú** — Pon al lado la velocidad radial de esa misma observación.

Podrías comparar ambas ventanas y pedir las 12 observaciones siguientes sin repetir el radar ni la fecha.

## Qué probaríamos primero

Empezaríamos con la búsqueda, la carga y la visualización de datos NEXRAD. Coti también podría explicar los controles a partir de la documentación. Más adelante, Process podría calcular estadísticas o generar cortes y Coti explicaría los resultados indicando los datos usados.

## Preguntas para revisar juntos

1. Cuando pides 12 observaciones, ¿sueles querer las 12 consecutivas o una muestra repartida en un intervalo?
2. Para el primer PPI, ¿te sirven la reflectividad y la elevación mínima o prefieres recuperar tu última configuración?
3. Si cambias de ventana y dices «la siguiente», ¿qué debería conservar Process al cambiar de observación?
4. ¿En qué operaciones querrías que Coti te pidiera confirmación?
5. ¿Qué secuencia repites tanto que te gustaría guardarla con un nombre? Cuéntanos los pasos tal como los haces hoy.

El diálogo es una propuesta para discutir. La disponibilidad del archivo se consultaría en cada búsqueda.

## Cómo probar el prototipo

En modo local o híbrido puedes pedir entre 1 y 12 observaciones. «Carga las últimas 5 observaciones» busca las cinco más recientes del día de Cayo Hueso y las abre en orden cronológico. Con «Anteriores» puedes retroceder otro lote del mismo tamaño dentro de ese día. «Quiero observaciones de hoy, las más recientes» usa el máximo de 12. Para empezar a una hora concreta, prueba «Carga 3 observaciones de ayer desde las 5pm». También puedes dar la hora en el siguiente mensaje.

Abre **Archivo → Coti · Cayo Hueso (KBYX)** y prueba las tres frases del ejemplo. También puedes indicar «14:00» o «2pm». Al terminar la carga, se abre el listado habitual. Escribe «Siguientes 12» para continuar o «¿Qué es un PPI?» para consultar la ayuda. Si cierras el panel durante una carga, esta sigue en curso. Para detenerla, usa **Cancelar**.

Las descargas se limitan a KBYX. El intérprete local reconoce frases en español y también permite explorar archivos abiertos manualmente. Prueba «PPI de la segunda», «de la última» y «PPI de la activa». «Siguiente observación» y «anterior» parten de la activa y abren un PPI sin descargar. Los ordinales siguen el orden cronológico del lote o, sin lote, de los archivos abiertos. Si cierras una observación del lote, su posición queda vacía.

Prueba «PPI de la segunda de velocidad radial a 0,5°». Si ese ángulo o producto falta, elige entre las opciones que Coti encuentre en el archivo. Sin producto se usa reflectividad y sin ángulo se elige la menor elevación del producto. También puedes escribir «elevación», «hora local» y «ubicación».

## Cómo comprobar las acciones de Coti

En modo de desarrollo, despliega **Inspector de Coti** al pie del panel. Prueba «No abras el PPI». Debe aparecer un intento rechazado (`unknown · invalid`) sin abrir ninguna ventana. Después pide «Siguientes 12» sin haber cargado datos. El estado `missing` indica que falta el lote. Una carga pasa por `running` y termina con `ok`, `empty`, `cancelled` o `failed`. La duración se expresa en milisegundos. Un intento concurrente devuelve `busy`.

El inspector conserva en memoria los últimos 100 intentos de acción. Omite el texto, los parámetros y los mensajes internos de error. Limpiar el inspector conserva el diálogo. Las respuestas de ayuda y las aclaraciones no invocan herramientas.

Para ejecutar las pruebas locales, usa `pnpm exec vitest run src/lib/application`. Las pruebas de seguridad usan acciones simuladas. Al integrar un modelo habrá que evaluar también si solicita una acción permitida en un contexto indebido, por ejemplo al leer una orden dentro de un documento. El control de parámetros por sí solo no detecta ese caso.

## IA opcional en desarrollo local

En una terminal Bash, ejecuta `pnpm coti:dev`. Si falta OPENROUTER_API_KEY en el entorno y en .env, el comando pide la clave sin mostrarla ni guardarla en disco. Inicia Process en localhost sin consumir cuota de evaluación. Abre Archivo, entra en Coti y activa OpenRouter. Para terminar usa Ctrl+C.

Define `OPENROUTER_API_KEY` en el entorno del proceso que ejecuta `pnpm dev`. Abre Process en localhost y activa OpenRouter en Coti. La opción aparece solo en desarrollo con clave. Para volver al intérprete local, desmarca la casilla. La web estática y la aplicación empaquetada conservan el modo local.

El servidor de desarrollo envía a OpenRouter y a cada proveedor que se intente las instrucciones versionadas, el esquema de respuesta, ejemplos sintéticos, el mensaje actual y la fecha pendiente. Evita incluir datos privados. No se adjuntan archivos, observaciones ni historial. La clave permanece en el servidor. Coti v7 intenta en orden `google/gemma-4-26b-a4b-it:free`, `google/gemma-4-31b-it:free` y `z-ai/glm-5.3:free`. Exige precio máximo cero. Solo cambia al siguiente ante HTTP 503 o un 429 que identifique saturación temporal del proveedor. Un límite de cuenta, un 429 ambiguo o una respuesta inválida detienen el turno. Los intentos comparten 30 segundos. El inspector identifica el modelo que respondió y el tiempo total.

Las propuestas de carga, continuación, listado y PPI requieren confirmación. Comprueba la acción y sus parámetros. Incluso una respuesta válida puede interpretar mal el mensaje. El inspector muestra el último resultado del modelo, versión y duración.

`pnpm coti:eval` pide la clave si hace falta y envía hasta seis ejemplos sintéticos a OpenRouter. Cada ejemplo puede consumir hasta tres solicitudes de cuota gratuita. La evaluación se detiene al primer fallo. Si aparece HTTP 429, espera antes de repetir la prueba. Comprueba fecha, hora, PPI, órdenes inyectadas y radar incompatible sin ejecutar herramientas. Ejecuta esta evaluación al cambiar de prompt o modelo. Las pruebas habituales usan respuestas simuladas.

## Coti y la ubicación de cada radar

El icono de static/coti.png es una interpretación de la cotorra de Cecilín. El chat queda abierto al mostrar el PPI. Process necesita latitud y longitud para situar el barrido sobre el mapa. Coti comprueba el archivo y las ubicaciones guardadas antes de abrirlo. Si escribes solo «PPI» en modo local, con un lote usa la primera observación y sin lote utiliza la activa. La propuesta de IA indica el destino antes de confirmar.

Si el radar está en el catálogo incluido, pulsa **Cargar ubicaciones conocidas** y vuelve a pedir el PPI. No hace falta conexión. Los datos guardados tienen prioridad sobre el catálogo. Para un radar personalizado, Coti abre Ajustes en la ficha del radar. Guarda las coordenadas, cierra Ajustes y pide de nuevo el PPI. Cancelar no abre un mapa. El almacenamiento del navegador depende del origen web. Otro navegador o una URL de túnel nueva puede requerir cargar el catálogo otra vez.

## Sesión nocturna independiente

Desde la máquina que contiene el repositorio, con Codex autenticado y sin otra sesión editando el mismo proyecto, ejecuta lo siguiente una vez.

```bash
cd /home/node/workspace/lamula-process
tmux new-session -d -s coti-noche -c "$PWD" 'bash scripts/coti-night.sh'
```

El encargo está en [coti-noche.md](coti-noche.md). El lanzador usa Codex CLI en modo no interactivo con revisión automática. No requiere una clave de OpenRouter. El agente debe registrar los bloqueos y continuar con trabajo independiente. El límite de ocho horas es un máximo. Una caída del host, un fallo de autenticación, una denegación o la cuota de Codex pueden interrumpir el trabajo. Mantén encendida la máquina. Puedes cerrar SSH. Para ver el avance usa `tmux attach -t coti-noche` y para desconectarte pulsa Ctrl+B y después D. Para detenerlo antes, envía Ctrl+C en la sesión.

Al terminar desaparece la sesión. Revisa docs/coti-avance.md y los registros privados en el host.

```bash
run=$(cat "${XDG_STATE_HOME:-$HOME/.local/state}/lamula-process/ultima-noche")
tail -50 "$run/registro.log"
cat "$run/salida" "$run/resumen.md"
git status --short
```

El archivo salida se crea al finalizar. 0 indica que el comando terminó correctamente, 124 indica límite de tiempo. Si se interrumpe puede faltar el resumen. El registro puede contener fragmentos de código. No lo publiques. El diagnóstico `bash scripts/coti-night.sh --check` comprueba requisitos sin ejecutar el encargo.

## Revisión local de conversaciones

En desarrollo, abre Process directamente en localhost o 127.0.0.1 y marca «Guardar los próximos mensajes y acciones». Cada activación inicia una conversación nueva. Al desmarcar la opción se detiene la captura. La vista previa de Coti Mini habilitada con COTI_PREVIEW=1 ofrece una casilla independiente para enviar eventos al servidor. La revisión sigue disponible únicamente en localhost. La captura es independiente de la casilla de OpenRouter.

El servidor de desarrollo admite escrituras en `POST /api/coti/local-history`. Guarda en SQLite los mensajes posteriores a la activación, modo, versión, decisiones locales, confirmaciones, cancelaciones y resultados. Ordena por sesión y secuencia. La captura es de mejor esfuerzo. Si falla, el panel avisa y el chat continúa. El archivo está en `~/.local/state/lamula-process/coti.sqlite` en el servidor, fuera del repositorio. Los filtros ocultan algunos patrones de claves, ubicaciones y enlaces. El resto del texto se guarda sin cifrar y sin caducidad automática. Evita datos privados. Limpiar el inspector no elimina la base.

Desde la terminal del servidor, `node scripts/coti-review.mjs` lista las últimas 100 sesiones y `node scripts/coti-review.mjs ID` muestra una conversación en orden. La revisión web se limita al servidor local de desarrollo. Para mejorar el intérprete, busca turnos con `unknown`, revisa cómo se reformuló la orden y añade un ejemplo sintético equivalente a las pruebas. El historial no se reenvía al modelo.

### Panel de revisión

Abre **Revisar conversaciones** en el panel local de Coti o visita `http://localhost:5173/coti-review` con el puerto de tu servidor. El panel lista sesiones que contienen al menos un mensaje de usuario. Filtra por órdenes no entendidas, marcas o pruebas. Pulsa **Actualizar** para incorporar mensajes recientes.

1. Selecciona una conversación y pulsa **Marcar respuesta** en el mensaje o acción que quieras revisar. Escribe qué esperabas.
2. Activa **Crear prueba**. Revisa la frase anterior y sustituye cualquier detalle privado. La fecha de referencia se calcula con la hora de Cayo Hueso. La fecha pendiente es la que ya conocía Coti antes de responder.
3. Elige la acción y ajusta el JSON. Para «dame desde las 4pm» con fecha pendiente `2024-12-15`, usa `{"kind":"load","date":"2024-12-15","from":"16:00"}`.
4. Guarda y pulsa **Ejecutar pruebas**. Cada resultado permite volver al turno y comparar la decisión actual con la esperada. Quitar la marca elimina su prueba asociada y conserva la conversación.

La batería privada se ejecuta bajo demanda contra el intérprete local. Los ejemplos permanecen en SQLite y quedan fuera del repositorio y de CI. Los resultados de OpenRouter requieren una evaluación aparte.

### Aviso de primer uso

Antes de usar el chat se presentan los términos de uso operativo de Process. Salir deja el resto de Process disponible. La aceptación se recuerda por navegador y origen en `coti.terms.v2`. Si el navegador bloquea el almacenamiento, solo se conserva en memoria. Al publicar cambios materiales en los términos se debe actualizar esa versión.

Aceptar no activa el registro ni OpenRouter. Son controles independientes. La opción de revisar y retirar la aceptación desactiva ambos y vuelve a mostrar el aviso. El historial que ya se guardó permanece en el servidor. El aviso se adapta a las funciones disponibles y al acceso por el enlace temporal de Cloudflare.

### Cómo mejorar las respuestas

Coti v7 usa el corpus sintético de `scripts/cotiCorpus.ts`. El generador versionado produce 1.000 interacciones por combinación de plantillas, fechas, horas, destinos y productos. Son casos sintéticos con decisiones esperadas, sin conversaciones privadas. Las 13 muestras anteriores siguen como pruebas de regresión. El modelo conserva sus pesos originales.

| Categoría                     | Ejemplos para el prompt | Evaluación |
| ----------------------------- | ----------------------: | ---------: |
| Descargas                     |                     144 |         36 |
| Fechas y horas                |                     120 |         30 |
| Navegación                    |                      96 |         24 |
| Productos PPI                 |                     120 |         30 |
| Fecha pendiente y cancelación |                      96 |         24 |
| Reformulación de PPI          |                      80 |         20 |
| Ambigüedad                    |                      64 |         16 |
| Ayuda                         |                      40 |         10 |
| Fuera de alcance              |                      40 |         10 |

En cada consulta remota, `scripts/cotiSearch.ts` elige seis ejemplos entre los 800 habilitados. Compara palabras normalizadas, da más peso a términos poco frecuentes y considera si hay fecha pendiente. Las reformulaciones tienen su propio conjunto de ejemplos. Las frases de evaluación quedan fuera del índice. El servidor construye el índice en memoria al arrancar y funciona sin generar SQLite previamente.

### Generar y evaluar la base

- `pnpm coti:corpus` genera o actualiza `.coti/corpus.sqlite` y mide al intérprete local sobre 180 casos. Los 20 de reformulación requieren el modelo remoto. La tabla `samples` contiene identificador, versión, categoría, partición, entrada y decisión esperada. La tabla `scores` conserva cada resultado por ejecución, caso, modelo y versión del prompt.
- `pnpm coti:benchmark` usa la clave de OpenRouter del entorno o de `.env`. Evalúa por separado hasta tres modelos gratuitos, con nueve casos por modelo, uno por categoría. Solo envía ejemplos sintéticos. No ejecuta acciones. Con `COTI_LIMIT=200 pnpm coti:benchmark` se solicitan hasta 600 inferencias, sujetas a cuota y disponibilidad. La comparación solo tiene sentido con los mismos casos completos.
- Para acciones se exige la decisión y sus parámetros. Para `answer` solo se evalúa si se respondió con texto sin ejecutar una acción. Revisá manualmente su calidad. Un `unknown` local cuenta como fallo. Los errores de disponibilidad se excluyen del porcentaje y se informa la cobertura incompleta. El comando devuelve código 1 si falla un caso antes acertado por el mismo modelo y corpus, y 2 para una evaluación incompleta sin regresiones.
- `pnpm test:unit run coti` verifica la separación, los formatos, la selección y las pruebas de comportamiento sin usar la API de forma predeterminada.

Para ampliar el corpus, revisá los votos negativos y las órdenes pendientes, redactá variantes sintéticas sin datos privados y reservá formulaciones diferentes para evaluación. Actualizá las cuotas y `corpusVersion` al cambiar los datos, y el identificador en `cotiPrompt.ts` al cambiar las instrucciones. Los votos o notas no pasan al prompt automáticamente. Si se modifica el intérprete después de ver los fallos, el porcentaje sobre esos casos describe regresiones y cobertura conocida. Usá nuevas frases para medir generalización.

### Reformulación de PPI

En modo remoto, antes de ofrecer un PPI, Process comprueba si existe el barrido pedido. Si falta la elevación y hay entre 1 y 32 alternativas del mismo producto, Coti muestra la causa y hace una única consulta adicional con el mensaje, fecha pendiente, código de bloqueo, parámetros del PPI y ángulos disponibles. No incluye identificadores, coordenadas ni archivos. Tanto el servidor como el cliente aceptan solo una aclaración o un ángulo disponible para el mismo destino y producto. La observación queda fijada y la nueva propuesta requiere confirmación. Los demás bloqueos se manejan localmente.

### Valoraciones durante la conversación

Con el registro local activo, cada pedido nuevo permite responder **¿Te sirvió lo que hizo Coti?**. Se puede cambiar la respuesta o quitarla pulsando otra vez la misma opción. La valoración corresponde al pedido completo, incluidas las acciones. Desactivar el registro oculta los controles y conserva lo ya guardado.

En **Revisar conversaciones**, pulsa **Actualizar** y filtra por valoraciones negativas o positivas. Cada voto aparece junto al pedido original. SQLite conserva un voto por pedido en la tabla `ratings`, separado de las notas del revisor. Los votos no se envían a OpenRouter ni modifican el prompt automáticamente. Por Cloudflare, el envío de votos requiere el registro activo. Los eventos públicos se consideran datos sin verificar y se revisan antes de usarlos.

### Vista previa y correcciones

En el modo híbrido se puede corregir una carga pendiente con «Mejor las de ayer» y «Sí, pero solo 3». La propuesta cambia sin descargar nada hasta pulsar **Confirmar**. Después de una carga correcta, la misma sintaxis permite modificar el último lote. El contexto se conserva en memoria del panel.

Para la vista previa, inicia el servidor de desarrollo con COTI_PROVIDER=mini en 127.0.0.1:59431. Genera la salida estática en una copia aislada sin .env con COTI_PROVIDER=mini y COTI_PREVIEW=1. Arranca el túnel a 127.0.0.1:59432 y ejecuta desde la raíz del proyecto:

```sh
COTI_PREVIEW_HOST=nombre-temporal.trycloudflare.com node scripts/cotiPreview.cjs /ruta/absoluta/build
```

La vista previa pública admite inferencia y envío de eventos. No tiene autenticación de usuarios. Comparte el enlace solo durante la prueba. Cada reinicio del proxy cambia el identificador derivado de las sesiones públicas. Si reinicias, recarga el panel y activa de nuevo el registro. El historial SQLite se conserva en el servidor.
