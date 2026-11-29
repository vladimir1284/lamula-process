# Celdas de tormenta y mesociclones NEXRAD Level III sobre el PPI, sin backend

_Borrador de artículo para LinkedIn · issue #5 de lamula-process_

Un PPI de reflectividad muestra dónde hay eco. No dice qué celda es cuál, hacia dónde va ni si alguna rota. Para eso NEXRAD publica productos de Level III: el seguimiento de tormentas (NST) y la detección de mesociclones (NMD). Un pronosticador los conoce bien. Lo difícil es tenerlos sobre el mismo mapa que el volumen de Level II que está analizando.

Process abre ficheros locales de INSMET, IDEAM y NEXRAD. Para NEXRAD, los productos de la misma hora están en un bucket público de AWS. La idea del issue era ir a buscarlos directo, sin servidor intermedio.

## Qué dice el bucket de verdad

El issue pedía verificar el formato de las claves y la retención "antes de implementar", porque no estaba claro que guardara años. Lo medimos:

- Claves `{SITIO}_{PRODUCTO}_{AAAA}_{MM}_{DD}_{HH}_{MM}_{SS}`, con el sitio sin la `K` inicial: `BYX_NST_2026_07_26_11_39_48`.
- El tiempo de la clave es el inicio del volumen. Para el volumen de Level II `KBYX20260726_113948` existe exactamente `BYX_NST_2026_07_26_11_39_48`. No hace falta aproximar nada.
- Hay objetos desde, al menos, el 31 de marzo de 2020. Con prefijos de 2012 el listado sale vacío. La retención es de años, no de horas, al contrario que el WMS de satélite del artículo anterior.
- Responde `Access-Control-Allow-Origin: *`.
- Los productos NHI (granizo) y NTV (TVS) devuelven 404 para esa hora en ese radar. La señal de tornado queda en la columna TVS del NMD.

## El parser

No existía nada en TypeScript. El decodificador de referencia que usa el pipeline hermano es MetPy, en Python. Escribimos el nuestro leyendo el ICD y usando MetPy como oráculo:

- Cabecera WMO opcional, Message Header (18 bytes) y Product Description Block (102 bytes).
- Todo lo que sigue a esos 120 bytes viene comprimido con bzip2. Reutilizamos `bzip2-wasm`, que ya estaba por el Level II.
- Los offsets de los bloques de simbología, gráfico y tabular están en medias palabras. Fue el primer error que cometí: los leí en la posición equivocada de la PDB (byte 54 en vez de 90) antes de revisar el diseño campo a campo.
- Paquetes de simbología: 23 y 24 (SCIT, con trayectorias pasada y pronosticada), 15 (identificador de celda), 20 (círculo MDA) y los de texto. Un paquete desconocido dentro de una capa se salta hasta el final de la capa; no tumba el producto.

Los datos que importan no están todos en la simbología. La velocidad de la celda sale de la página tabular, y el dBZ máximo con su altura sale del bloque gráfico alfanumérico (GAB). Eso son cadenas de texto en columnas, y se extraen con expresiones regulares portadas del pipeline.

## No inventar valores

El GAB de NST viene paginado de 6 en 6 celdas. En el fichero de Wichita (38 celdas), dos celdas no tienen dBZ máximo: su página no permite emparejar la fila de IDs con la fila de valores. El parser deja esos campos sin definir y el cursor no muestra una línea `dBZ max` para esas celdas. Hay un test para eso. Un valor por defecto "razonable" habría sido peor que un hueco, porque el usuario lo leería como dato.

## Cómo se prueba un parser binario sin fiarse de uno mismo

Tests con fixtures reales pequeños:

- `ICT_NST` (38 celdas, trayectorias pasadas y pronosticadas) y `ICT_NMD` (5 mesociclones con atributos completos), de la tormenta del 10 de julio.
- `BYX_NST` (9 celdas) y `BYX_NMD` (150 bytes, sin mesociclones: el caso vacío), de nuestro volumen de Level II.
- Un JSON de referencia generado con el decodificador de MetPy, que el test compara campo a campo: IDs, acimut y rango, movimiento, dBZ máx, ambas trayectorias, y todos los atributos del mesociclón.

Si el parser y MetPy coinciden en 43 celdas y 5 mesociclones reales, el parser lee lo mismo que la referencia. Eso no prueba que el ICD esté bien interpretado en todos los casos: son dos sitios y dos días.

## Posición en el mapa

Las posiciones vienen en km respecto al radar. Las colocamos con la misma convención de plano local que usa la imagen del radar (centro del sitio más desplazamiento por la escala de Mercator). Así una celda cae sobre el eco que se siguió, aunque la geodesia exacta difiera unos cientos de metros a 250 km. Reproyectar con AEQD exacto para dibujar encima de una imagen que no está así proyectada habría dado un desfase visible, no más precisión.

## La capa

Marcador con ID por celda, trayectoria pasada en blanco, pronóstico en amarillo discontinuo, mesociclones como círculo de su radio y TVS en magenta. El cursor sobre una celda muestra ID, acimut y rango, movimiento y dBZ máx; sobre un mesociclón, rango de fuerza, RV/DV, base y profundidad.

Las reglas son las de las demás capas externas: apagada por defecto, directa a la fuente, aviso discreto si no hay productos para ese volumen o no hay red, y caché en memoria por clave de fichero. Solo se habilita con ficheros NEXRAD Level II. Con otro formato el interruptor queda desactivado, con una explicación al pasar el cursor.

![PPI de KBYX con celdas NEXRAD L3](img/ppi-celdas-nexrad-l3.png)

## Lo que los tests no vieron

Probar en un navegador real encontró algo que ningún test unitario habría visto: el interruptor salía siempre deshabilitado. La capa decide si el fichero es NEXRAD Level II por el identificador de formato que guarda la máquina de estados al abrirlo. Una de las rutas de apertura, la de "Abrir archivo", **descartaba ese identificador** al guardar la entrada. Llevaba ahí desde que se añadió el campo para el contexto de feedback, donde solo se usa para diagnóstico y nadie lo habría notado. Ahora hay un test de regresión.

## Lo que falta

- **Dónde coinciden las celdas con los núcleos.** En la captura, las celdas de KBYX caen sobre el grupo de ecos fuertes cerca de Naples y Fort Myers. No contrasté la posición contra otra fuente más allá del PPI. La comprobación seria sería con el caso de supercélula conocida que pide el issue, y para eso hace falta el Level II de Wichita de esa hora, que no tenemos en los fixtures.
- **Granizo y TVS.** NHI y NTV no están en el bucket para los casos que miramos. Si aparecen, el parser ya lee el contenedor; falta el extractor.
- **Pasado y pronóstico.** La semántica de ordenación de los puntos pasados sigue siendo una duda abierta del pipeline hermano con el experto. Dibujamos lo que viene tal cual y no afirmamos nada sobre su orden temporal.

La pregunta para el equipo: ¿queremos pedir también NHI/NTV cuando existan, o con la columna TVS del NMD basta para el uso operativo?
