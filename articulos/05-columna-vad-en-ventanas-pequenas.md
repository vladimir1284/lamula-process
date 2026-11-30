# Cuando el dato no cabe: una columna de viento que se adapta a la ventana

_Borrador de artículo para LinkedIn · issue #2 de lamula-process_

En un artículo anterior dejé una limitación a la vista: la columna de barbas de viento VAD que dibujamos junto al radar se cortaba por arriba si la ventana del mapa era pequeña. Un volumen típico produce unos 13 niveles de altura, y cada barba necesita su espacio. Aquí cuento cómo lo cerramos, y qué no pudimos cerrar con una sola idea.

## El problema

Las barbas se apilan en vertical desde el marcador del radar, 24 px entre una y otra. Con 13 niveles, la columna mide unos 300 px. Si el sitio está en medio de una ventana de 400 px, sobra espacio. Si el usuario arrastra el mapa, o la ventana es baja, la parte alta se sale del lienzo y esos niveles, los de mayor altitud, simplemente desaparecen sin aviso.

Ese es el tipo de fallo peor que un error: el mapa parece correcto y está incompleto.

## Primera capa: comprimir

El espacio libre cambia con cada gesto: pan, zoom, redimensionar. Así que el espaciado se recalcula con esos eventos de OpenLayers (`moveend` y `change:size`) a partir de dónde cae el sitio en pantalla. La función es pequeña y pura:

- Si caben todos los niveles a 24 px, se usa 24 px.
- Si no, se reparte el espacio disponible entre los niveles, pero nunca por debajo de 12 px, que es lo mínimo para que dos barbas contiguas se lean por separado.

Con 206 px libres sobre el sitio, la columna entera entró hasta los 12 005 m. Funciona, pero tiene un suelo, y lo comprobamos en el navegador.

## El límite que predijimos y medimos

Con solo ~64 px libres, el espaciado cae al mínimo de 12 px y aun así solo se veían 4 niveles (de 930 a 3130 m). Los altos seguían recortados. Comprimir no basta cuando el espacio es menor que `niveles × mínimo`. Era la limitación que habíamos anticipado, y verla confirmada fue la razón para no declarar el problema resuelto.

## Segunda capa: omitir niveles, pero decirlo

Cuando ni 12 px alcanzan, la columna dibuja un nivel de cada N en lugar de cortar los altos. N sale del espacio libre. Dos reglas fijas:

- El nivel más bajo siempre se dibuja, porque es el más cercano a la superficie.
- La barba más alta dibujada lleva un indicador con cuántos niveles se omitieron, por ejemplo `7990 m (+11)`.

Probado con ~50 px libres: aparecen `930 m` y `7990 m (+11)`, a 12 px entre sí. La columna cubre todo el rango vertical aunque sea con pocas barbas, y quien mira sabe que hay más datos.

## Una decisión que dejamos tal cual

El `(+N)` cuenta todos los niveles omitidos, también los que quedan entre barbas visibles, no solo los que están por encima. Puede leerse como "hay N más arriba". Lo valoramos y lo dejamos así: la alternativa pedía una segunda marca por hueco, más ruido para un caso ya extremo.

## Lo que no se probó

Siendo honestos con el alcance:

- El recálculo por `moveend` se ejercitó arrastrando el mapa. El evento `change:size` (redimensionar de verdad la ventana) tiene el mismo manejador, pero no lo disparamos en el navegador.
- Los pasos pequeños (omitir uno de cada 2 o 3) los cubren los tests unitarios, no una captura.

## Lo que aprendimos

Un límite conocido, anotado como "limitación honesta", suele ser una deuda barata que conviene pagar cuando el contexto aún está fresco. Y la verificación en el navegador importó otra vez: la compresión sola parecía suficiente en el papel y fallaba en cuanto el espacio bajó de cierto umbral. La solución completa fueron dos capas simples con una regla clara de cuándo pasa cada una, no una función más inteligente.

#Meteorología #Radar #OpenLayers #SvelteKit #OpenSource
