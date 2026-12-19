# Encargo autónomo de Coti para LaMula Process

Trabaja en este repositorio en una única ejecución sin interlocutor. Implementa y verifica los bloques siguientes en orden. Avanza al siguiente al acabar cada uno o al encontrar un bloqueo independiente. Termina al agotar los bloques viables, sin esperar para llenar la noche. El límite externo es de ocho horas. Escribe en español.

## Antes de editar

Lee las instrucciones del repositorio, docs/coti.md, git status y los diffs locales. Hay trabajo previo SIN commit y archivos nuevos, incluidos los de Coti. Respétalos. Revisa src/lib/application, src/routes/+page.svelte, src/lib/platform/siteData.ts, scripts/cotiServer.ts y las traducciones. Actualiza docs/coti-avance.md al terminar cada bloque con cambios, pruebas, limitaciones y siguiente paso. Si ya existe, retoma lo pendiente y evita repetir lo completado.

Usa solo recursos locales y dobles de prueba. No uses credenciales, archivos .env, datos privados, servicios de IA externos, AWS real, túneles ni despliegues. No instales dependencias ni cambies permisos. No hagas commits, push, reset, stash, limpieza de archivos ajenos ni operaciones destructivas. Si necesitas un servidor para pruebas, limítalo a loopback en un puerto libre y ciérralo al terminar. No dejes otros procesos en ejecución. Ante un fallo del sandbox usa la revisión automática normal para comandos locales acotados. Si se deniega, registra el bloqueo y sigue con tareas independientes sin eludir controles. No pidas decisiones al usuario. Evita toda operación interactiva.

## 1. Validar ubicación y experiencia de primer uso

Coti es la cotorra de Cecilín. Conserva su icono y tono cercano. Verifica que el panel siga abierto al mostrar el listado y el PPI. Prueba la primera observación de un lote y archivos locales de radar personalizado. Comprueba que un PPI use el radar de la observación solicitada aunque cambie la selección. Distingue explícitamente primera y activa. Si desaparece el objetivo, cancela la propuesta sin abrir otra observación. Antes de abrir, usa coordenadas válidas del archivo o las guardadas. Si faltan y la clave existe en known-sites.json, explica el motivo y ofrece cargar el catálogo local sin sobrescribir ajustes. Si es desconocida abre el editor existente para esa clave. Prueba guardar, cancelar, reintentar, almacenamiento bloqueado, clave vacía, coordenadas fuera de rango y cero válido. Evita ventanas vacías o duplicadas. No envíes ubicaciones al modelo.

## 2. Contexto y navegación

Amplía el intérprete local, el contrato validado, el registro de herramientas y la interfaz para «PPI de la segunda», «de la última», «siguiente observación» y «anterior». Usa orden cronológico y diferencia navegar del comando para descargar otras 12. Mantén el alcance de descargas KBYX. Fuera de rango, explica cuántas hay. Conserva la confirmación de propuestas de IA y valida de nuevo el objetivo al confirmar. Prueba con lotes incompletos y observaciones cerradas. Añade comandos de ayuda y traducciones es/en.

## 3. Productos y ayuda

Si la API actual lo soporta, permite elegir elevación disponible y reflectividad o velocidad radial. Lista las opciones reales si falta el producto. No inventes valores ni ejecutes la opción más cercana sin consentimiento. Explica PPI, elevación, hora local y ubicación usando la documentación local. Mantén una ruta determinista sin IA.

## 4. Calidad del modelo

Conserva exclusivamente OpenRouter gratuito en desarrollo, sin proveedores de pago ni cambios de modelo sin evaluación. Versiona el prompt si cambia el contrato. Amplía los casos simulados de órdenes citadas, inyección, campos extra, fechas ambiguas, cancelación, respuestas truncadas, HTTP 429 y fallos de red. Comprueba que un fallo no ejecuta herramientas y que el inspector registra estado, duración y versión sin mensajes, claves, archivos ni coordenadas. No lances coti:eval ni coti:dev. Prepara una matriz para evaluar modelos gratuitos en otra sesión con el usuario.

## Entrega

Ejecuta pnpm exec vitest run src/lib/application, pnpm check y git diff --check. Revisa también los archivos sin seguimiento. Usa las pruebas de navegador ya instaladas si están disponibles, sin descargar navegadores. Corrige regresiones y repite las pruebas afectadas. Deja en docs/coti-avance.md los resultados reales, una prueba manual breve para el autor de Process y las decisiones pendientes. Distingue simulaciones de pruebas reales. Resume al final lo que funciona, lo bloqueado y los archivos modificados.
