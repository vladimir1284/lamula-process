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

Abre **Archivo → Coti · Cayo Hueso (KBYX)** y prueba las tres frases del ejemplo. También puedes indicar «14:00» o «2pm». Al terminar la carga, se abre el listado habitual. Escribe «Siguientes 12» para continuar o «¿Qué es un PPI?» para consultar la ayuda. Si cierras el panel durante una carga, esta sigue en curso. Para detenerla, usa **Cancelar**.

Las descargas se limitan a KBYX. El intérprete local reconoce frases en español y también permite explorar archivos abiertos manualmente. Prueba «PPI de la segunda», «de la última» y «PPI de la activa». «Siguiente observación» y «anterior» parten de la activa y abren un PPI sin descargar. Los ordinales siguen el orden cronológico del lote o, sin lote, de los archivos abiertos. Si cierras una observación del lote, su posición queda vacía.

Prueba «PPI de la segunda de velocidad radial a 0,5°». Si ese ángulo o producto falta, elige entre las opciones que Coti encuentre en el archivo. Sin producto se usa reflectividad y sin ángulo se elige la menor elevación del producto. También puedes escribir «elevación», «hora local» y «ubicación».

## Cómo comprobar las acciones de Coti

En modo de desarrollo, despliega **Inspector de Coti** al pie del panel. Prueba «No abras el PPI». Debe aparecer un intento rechazado (`unknown · invalid`) sin abrir ninguna ventana. Después pide «Siguientes 12» sin haber cargado datos. El estado `missing` indica que falta el lote. Una carga pasa por `running` y termina con `ok`, `empty`, `cancelled` o `failed`. La duración se expresa en milisegundos. Un intento concurrente devuelve `busy`.

El inspector conserva en memoria los últimos 100 intentos de acción. Omite el texto, los parámetros y los mensajes internos de error. Limpiar el inspector conserva el diálogo. Las respuestas de ayuda y las aclaraciones no invocan herramientas.

Para ejecutar las pruebas locales, usa `pnpm exec vitest run src/lib/application`. Las pruebas de seguridad usan acciones simuladas. Al integrar un modelo habrá que evaluar también si solicita una acción permitida en un contexto indebido, por ejemplo al leer una orden dentro de un documento. El control de parámetros por sí solo no detecta ese caso.

## IA opcional en desarrollo local

En una terminal Bash, ejecuta `pnpm coti:dev`. Si falta la variable de entorno, el comando pide la clave sin mostrarla ni guardarla en disco. Inicia Process en localhost sin consumir cuota de evaluación. Abre Archivo, entra en Coti y activa OpenRouter. Para terminar usa Ctrl+C.

Define `OPENROUTER_API_KEY` en el entorno del proceso que ejecuta `pnpm dev`. Abre Process en localhost y activa OpenRouter en Coti. La opción aparece solo en desarrollo con clave. Para volver al intérprete local, desmarca la casilla. La web estática y la aplicación empaquetada conservan el modo local.

El servidor de desarrollo envía a OpenRouter y al proveedor de Gemma las instrucciones versionadas, el esquema de respuesta, el mensaje actual y la fecha pendiente. Evita incluir datos privados. No se adjuntan archivos, observaciones ni historial. La clave permanece en el servidor. El modelo fijo es `google/gemma-4-26b-a4b-it:free`. Si no está disponible o se agota la cuota, el turno falla sin cambiar a un modelo de pago.

Las propuestas de carga, continuación, listado y PPI requieren confirmación. Comprueba la acción y sus parámetros. Incluso una respuesta válida puede interpretar mal el mensaje. El inspector muestra el último resultado del modelo, versión y duración.

`pnpm coti:eval` pide la clave si hace falta y envía hasta seis ejemplos sintéticos a OpenRouter. Consume cuota y se detiene al primer fallo. Si aparece HTTP 429, espera antes de repetir la prueba. Comprueba fecha, hora, PPI, órdenes inyectadas y radar incompatible sin ejecutar herramientas. Ejecuta esta evaluación al cambiar de prompt o modelo. Las pruebas habituales usan respuestas simuladas.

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
