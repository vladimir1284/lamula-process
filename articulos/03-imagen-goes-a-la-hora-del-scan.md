# Imagen satelital GOES a la hora del escaneo, sin parsear un solo pixel

_Borrador de artículo para LinkedIn · issue #4 de lamula-process_

Un radar meteorológico enseña la precipitación. Para entender de dónde viene hay que ver las nubes: el yunque de un cumulonimbo en infrarrojo, el borde de un frente en visible. Poner la imagen GOES debajo del PPI es una ayuda de las más antiguas del oficio, pero con un requisito que casi nadie cumple en las herramientas web: la imagen tiene que ser la de la hora del escaneo, no la de ahora.

Process abre ficheros históricos de INSMET, IDEAM y NEXRAD. Un mapa base satelital "en vivo" detrás de un escaneo de hace tres meses no ayuda, confunde.

## Dos rutas, y la barata va primero

El issue planteaba dos caminos:

1. **El WMS de NOAA nowCOAST con el parámetro `time`.** Barato: una capa `TileWMS` de OpenLayers, sin parser ni reproyección.
2. **ABI nivel 2 directo de los buckets de AWS.** Sirve para cualquier fecha, pero son ficheros netCDF-4 de decenas de MB en proyección geoestacionaria que hay que reproyectar.

La pregunta que decide si la ruta 1 sirve para algo es cuánto histórico guarda. En el issue estaba marcado como "probablemente horas o días". Lo medimos con `GetCapabilities`:

- Cada capa (`goes_visible_imagery`, `goes_longwave_imagery`) guarda **72 fotogramas con cadencia de 5 minutos: unas 6 horas**.
- La cobertura es de 10,9° a 50,5° N y de 179,5° a 50,7° O. Cuba y Florida entran; Bogotá no.
- El servidor manda `Access-Control-Allow-Origin: *`, así que funciona directo desde el navegador.

Conclusión honesta: la ruta 1 sirve para escaneos de las últimas seis horas, es decir, para monitorización y para un uso casi en vivo. No sirve para el archivo histórico de INSMET o IDEAM. Eso queda para la ruta 2, que es otro trabajo (y de más de un día).

## Una trampa que no está en la documentación

Pedimos un fotograma de julio a nowCOAST. Esperábamos un error o el fotograma más cercano, porque la dimensión declara `nearestValue="1"`. Lo que devuelve es un **PNG transparente de 2,8 KB, con código 200**. Un fotograma real pesa unos 67 KB.

Es decir: para un escaneo antiguo, la capa "funcionaría" y mostraría un mapa sin nubes. El usuario leería cielo despejado donde simplemente no hay dato. Una capa meteorológica que miente por omisión es peor que una que falla.

Por eso la capa no se monta a ciegas. Primero se lee la dimensión `time` de `GetCapabilities` (40 KB, en caché 5 minutos), se busca el fotograma más cercano al inicio del volumen y **solo se muestra si está a ±10 minutos**. Si no, la capa queda vacía y un aviso discreto dice por qué: "sin imagen para esta hora (nowCOAST solo guarda ~6 h)".

## Reglas que se mantienen

Son las mismas de las demás capas externas de la app:

- Apagada por defecto. Sin red, la sesión funciona igual que antes.
- Directa a la fuente pública, sin pasar por ningún backend.
- Fallo silencioso: sin red, CORS bloqueado o servicio caído dan un aviso, nunca un error modal ni un PPI que no se pinta.
- Ligada a la hora del escaneo, con el desfase en el aviso ("imagen de las 11:45 UTC, 5 min de diferencia").
- Visible o infrarroja (banda 14) a elegir, con su propia opacidad, entre el mapa base y el radar.

## Cómo se probó

Hay tests unitarios del parser de la dimensión (lista y rangos `inicio/fin/PT5M`), de la elección del fotograma más cercano, de la cobertura y del fallo de red. Pero esos tests no dicen si la capa se ve bien.

El único fichero de prueba con licencia clara es de julio, fuera de la ventana de seis horas. Para ver la capa de verdad interceptamos las dos peticiones en el navegador: `GetCapabilities` con un fotograma falso a la hora del escaneo, y las teselas con el `time` cambiado a uno reciente. La imagen muestra la nubosidad infrarroja bajo los ecos, alineada con la costa y con los rayos GLM encima. La nubosidad que se ve **no es** la de la hora del escaneo: es la de ese momento. Sirve para comprobar la mecánica, no la meteorología. La comprobación real de hora queda pendiente hasta tener un escaneo reciente.

Una prueba más: el canvas del mapa no queda contaminado (`toDataURL` funciona), gracias a `crossOrigin: 'anonymous'` en la fuente. Sin eso, exportar el PPI a PNG fallaría en silencio.

![PPI de KBYX con imagen GOES infrarroja](img/ppi-goes-nowcoast.png)

## Lo que falta, dicho claro

- **Histórico.** La ruta 2 (ABI de AWS más reproyección `+proj=geos`) sigue pendiente y es la que de verdad necesitan INSMET e IDEAM.
- **Tamaño de descarga en el aviso.** El criterio del issue pedía documentarlo. Con teselas WMS no hay un único fichero que medir; cada tesela pesa decenas de KB y el total depende del zoom. No lo mostramos.
- **Cobertura.** Radares al sur de los 10,9° N, como parte de Colombia, reciben el aviso "fuera de cobertura".

La pregunta que queda para el equipo: ¿compensa la ruta 2 por el valor del histórico, o con seis horas de ventana ya cubrimos el uso operativo que importa?
