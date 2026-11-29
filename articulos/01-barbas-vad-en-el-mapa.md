# Del perfil VAD al mapa: viento observado por el propio radar, sin red ni dependencias

_Borrador de artículo para LinkedIn · issue #2 de lamula-process_

Un radar Doppler no mide el viento: mide la componente del viento que va hacia él o se aleja de él. Con eso basta para reconstruirlo. Si tomas un anillo de rango a una elevación fija, la velocidad radial dibuja una sinusoide al girar el azimut. La amplitud de esa sinusoide es la velocidad del viento y su fase es la dirección. Esa técnica se llama VAD (Velocity Azimuth Display) y es de las más viejas de la meteorología de radar.

En La Mula Process ya calculábamos ese perfil de viento. Lo dibujábamos en un panel aparte, con barbas y hodógrafo. Lo que faltaba era lo más útil para un meteorólogo: verlo **sobre el mapa**, junto a los ecos.

## La decisión de diseño

El issue planteaba tres formas de colocarlo. Elegimos una columna de barbas al lado del marcador del radar, ordenadas por altura, como un VWP en miniatura anclado al terreno. Razones:

- Cada nivel VAD sale de un anillo con su propia geometría. Pintar la barba sobre su anillo mezcla dos ideas (dónde se midió y qué se midió) y las barbas se solapan.
- Una columna se lee de un vistazo: sube la altura, gira el viento, aumenta la velocidad.
- No depende de qué escaneos tenga el volumen.

## Lo que no hubo que escribir

- **Cero red.** El dato sale del mismo volumen abierto. Por eso es la capa de viento más barata posible.
- **Mismos números que la tabla.** El overlay llama a la misma función (`computeVadProfile`) y los mismos niveles agrupados que el panel. Un test compara ambos. Los niveles que no pasan el ajuste y el test de simetría nunca llegan a existir, así que nunca se dibujan.

## Lo que sí hubo que hacer bien

La convención WMO es estricta: banderín de 50 kt, barba de 10, media barba de 5, círculo para calma. El código de dibujo estaba dentro del componente del panel. Lo extrajimos a un módulo puro (`windBarbs.ts`) que separa la **geometría** (testeable sin navegador) del **dibujo en canvas**. Ahora hay un test con 0, 4, 5, 47, 50 y 65 kt, y el panel y el mapa usan la misma rutina.

Dos detalles pequeños que importan:

- Una media barba sola se desplaza un paso hacia dentro desde la punta. Pegada a la punta parece una barba entera.
- Cada barba se pre-dibuja una vez por clase de velocidad y color en un canvas y OpenLayers la rota. Así 20 niveles no son 20 dibujos por fotograma.

## Cómo se comporta

- Apagado por defecto; se activa en el menú de overlays de cada ventana de mapa. Si el volumen no trae velocidad radial, el control queda deshabilitado con una explicación.
- Color automático (blanco u oscuro según el mapa base) con un halo de contraste.
- Alturas en km o ft según el sistema de unidades; las barbas siempre en nudos, que es lo que manda la convención.
- Como es una capa más de OpenLayers, la exportación a PNG la incluye sin trabajo extra.

## Lo que los tests no vieron

Todo pasaba en verde y, aun así, la primera vez que lo abrimos en el navegador las barbas aparecían **dispersas en círculo** alrededor del radar en vez de apiladas en columna. La causa: OpenLayers rota el desplazamiento del icono junto con el icono. Al rotar cada barba para apuntar a su dirección, también rotaba su posición. La solución fue dibujar la dirección dentro del propio bitmap y no usar la rotación del icono. Ningún test unitario lo habría cazado: la geometría era correcta y el fallo estaba en cómo la librería compone el resultado.

Quedó una limitación honesta: en una ventana de mapa pequeña la columna se corta por arriba si el volumen tiene muchos niveles.

## Lo que aprendimos

La parte difícil de "pintar viento en un mapa" casi nunca es pintar. Es decidir qué significa cada posición y asegurar que el número del mapa sea el mismo que el de la tabla. Resolverlo con una sola fuente de verdad y un módulo puro ahorró bastante más tiempo que cualquier optimización de dibujo.

Siguiente en la cola: rayos GLM de GOES directo desde AWS, lo que nos obliga a leer netCDF-4/HDF5 en el navegador.

#Meteorología #Radar #OpenLayers #SvelteKit #OpenSource
