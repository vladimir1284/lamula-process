# Rayos GOES-GLM sobre el PPI, leyendo HDF5 directamente en el navegador

_Borrador de artículo para LinkedIn · issue #3 de lamula-process_

Un PPI de reflectividad dice dónde llueve fuerte. Los rayos dicen dónde la convección está activa de verdad. Poner ambos en el mismo mapa es de las ayudas más baratas para un pronosticador, siempre que el dato de rayos corresponda a la hora del escaneo y no a "ahora".

Ese último punto era el problema. Nuestro visor hermano ya tiene capa de rayos, pero depende de un pipeline propio, solo para 4 sitios NEXRAD y con retención corta. Process abre ficheros históricos de INSMET, IDEAM y Rainbow. Para ellos había que ir directo a la fuente.

## La fuente

GOES-East publica el Geostationary Lightning Mapper (GLM) en los buckets públicos de AWS Open Data, sin credenciales. Un fichero cada 20 segundos, de 100 a 500 KB. El disco completo de GOES-East cubre Cuba y Colombia, así que el mismo código sirve para todos los formatos que abre la app.

Tres detalles que conviene comprobar en vez de suponer:

- **Qué satélite.** GOES-19 relevó a GOES-16 como GOES-East operativo el 7 de abril de 2025. Elegimos el bucket por la fecha del escaneo. Si el listado sale vacío, probamos el otro satélite.
- **CORS.** Lo verificamos contra los buckets: responden `Access-Control-Allow-Origin: *`. En web no hace falta proxy ni backend.
- **Direccionamiento.** Las claves son `GLM-L2-LCFA/{año}/{día del año}/{hora}/…`. Un día del año mal calculado en un año bisiesto da una capa vacía sin error, así que tiene su test (el 31 de diciembre de 2024 es el día 366).

## El problema técnico: netCDF-4 es HDF5

Los ficheros GLM son netCDF-4, que por debajo es HDF5. Process solo tenía un lector netCDF-3. Comparamos dos opciones:

|                | `h5wasm`             | `jsfive`           |
| -------------- | -------------------- | ------------------ |
| Implementación | HDF5 oficial en WASM | JavaScript puro    |
| Alcance        | Lectura y escritura  | Solo lectura       |
| Peso           | Mayor                | Menor              |
| Riesgo         | Pocos                | Soporte incompleto |

Elegimos `jsfive`, con una condición: probarlo antes con un fichero real. Descargamos un GLM de GOES-19 y lo abrimos. Deflate, chunking y los atributos de empaquetado funcionaron a la primera.

Lo que sí exige cuidado es la decodificación al estilo netCDF. Las variables vienen empaquetadas como enteros de 16 bits con `_Unsigned`, `scale_factor` y `add_offset`. El orden importa: reinterpretar el signo, descartar el valor de relleno y solo entonces escalar. Si se escala antes de reinterpretar, los tiempos salen negativos. Lo cubrimos con un test unitario.

Otro detalle verificado contra el fichero real: el instante de cada rayo es `product_time` más `flash_time_offset_of_first_event`, y los offsets caen entre 0 y 20 s, lo que coincide con la duración del fichero. La calidad 0 es "buena".

## Que no pese

El lector se carga con `import()` dinámico solo al activar la capa. En el build quedó como un chunk aparte de unos 80 KB (25 KB comprimido), y el bundle inicial no lo referencia. Una sesión sin red, o sin la capa activada, no paga nada.

## Reglas de una capa externa

Acordamos unas reglas comunes para todas las capas que dependen de internet:

- **Apagada por defecto.** Una sesión sin red funciona igual que antes.
- **Falla en silencio.** Sin red, sin datos para esa hora o con un fichero corrupto, la capa queda vacía y aparece un aviso discreto. Nunca un error modal ni un render bloqueado. Los tests cubren los tres casos.
- **Ligada a la hora del escaneo.** Ventana desde un minuto antes del volumen hasta unos 7 minutos después.
- **Caché por fichero.** Cambiar de elevación no vuelve a descargar nada.
- **Descarga acotada.** Concurrencia limitada a 6 ficheros, y el aviso indica cuántos rayos, qué satélite y cuántos MB se bajaron.

## Qué queda por verificar

El criterio de aceptación más importante, que los rayos coincidan con los núcleos de reflectividad en una tormenta conocida, requiere abrir un caso real en el navegador. Todo lo que se puede comprobar sin navegador (lectura, tiempos, filtros, caché, degradación) está cubierto por tests contra un fichero GLM real. Lo visual lo contrastará el experto.

Siguiente: imagen satelital GOES a la hora del escaneo.

#Meteorología #Radar #GOES #Rayos #OpenData #SvelteKit
