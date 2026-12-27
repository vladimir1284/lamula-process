# Validación de VIL, acumulado y productos de columna

Diciembre de 2026. Qué se corrigió en los productos que combinan varias elevaciones, por qué, y cómo se contrastó el VIL con el producto oficial de NEXRAD.

## Resumen

| Problema                                                          | Causa                                                                            | Solución                                                  |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Topes, máximos, VIL, CAPPI y acumulado perdían elevaciones NEXRAD | Se descartaban los barridos con distinto número de rayos (720 abajo, 360 arriba) | Emparejar rayos por acimut                                |
| VIL inflado                                                       | Contaba varias veces los cortes repetidos y sumaba haces solapados               | Un corte por elevación e integración entre centros de haz |
| Ángulos NEXRAD incorrectos                                        | Se leía el primer rayo, con la antena aún en movimiento                          | Mediana de elevación del barrido                          |
| Acumulado subestimado                                             | Tope fijo de 5 minutos entre observaciones                                       | Intervalo automático según el tiempo entre volúmenes      |
| Acumulado lento, con la interfaz bloqueada                        | Cálculo en un solo bloque                                                        | Cálculo por observación, con progreso y cancelación       |

## Emparejamiento por acimut

`alignRays` (`src/lib/products/columnCommon.ts`) busca, para cada rayo de referencia, el rayo más cercano en acimut de cada barrido. Hace falta porque NEXRAD cambia el número de rayos entre elevaciones y empieza cada barrido en un acimut arbitrario. La referencia es el barrido con más rayos. Un sector no se extiende fuera de su cobertura.

En el volumen de prueba `KBYX20260726_113948_V06` se descartaban 6 de los 12 cortes. Ahora no se descarta ninguno, y la altura media de los topes pasa de 6,1 a 7,8 km.

## Ángulo de barrido

`angleDeg` es la mediana de elevación de los rayos. En KBYX, el corte más bajo aparecía como 0,82° y es de 0,48°. Cambian las etiquetas de elevación en los menús y las alturas calculadas.

## VIL

```text
VIL = C1 · Σ ( Z^C2 · espesor_km )      Z = 10^(dBZ/10)
```

- Cada capa va del centro de un haz al centro del siguiente y usa la media de sus Z lineales. Una celda sin eco cuenta como cero.
- El eco más bajo se extiende hasta el suelo. No se añade nada por encima del haz más alto.
- Las capas se recortan a los límites de altura de la ventana.
- Los cortes repetidos de una misma elevación cuentan una sola vez, con el barrido de mayor alcance.
- `C1 = 0.00524` y `C2 = 0.57143`, heredados de Process y editables.
- La reflectividad de cada capa se limita a 56 dBZ, como en el [algoritmo VIL del NWS](https://www.weather.gov/media/mdl/StumpfHAIL2004.pdf), para no contar el granizo como agua líquida. El campo «MÁX dBZ» cambia el tope; vacío, lo quita.

Las ventanas guardadas antes de este cambio reciben el tope de 56 dBZ.

### Diferencia con el Process clásico

`TVILScan` suma el espesor completo de cada haz. Lejos del radar los haces se solapan y el VIL sale alto; cerca quedan huecos y sale bajo. Por eso los valores ya no coinciden con los del Process clásico.

### Contraste con NEXRAD

Se comparó con el VIL digital oficial (DVL, producto 134 de nivel III) del mismo volumen. Los datos son públicos: `unidata-nexrad-level2` y `unidata-nexrad-level3` en AWS.

| Radar | Volumen (UTC)       |
| ----- | ------------------- |
| KOAX  | 2026-05-18 23:01:53 |
| KFWS  | 2026-06-02 23:03:02 |
| KMLB  | 2026-07-26 20:03:37 |
| KAMX  | 2026-08-05 20:04:46 |
| KJAX  | 2026-08-05 20:00:47 |

Método: promediar nuestro VIL en celdas de 1° × 1 km y compararlo con el DVL donde este vale entre 1 y 79 kg/m² (satura cerca de 80). Son 44 506 celdas. El cociente es la suma de nuestro VIL dividida por la del oficial. El error es la diferencia absoluta media.

| Distancia  | Cociente anterior | Cociente actual | Error anterior (kg/m²) | Error actual (kg/m²) |
| ---------- | ----------------- | --------------- | ---------------------- | -------------------- |
| 20–60 km   | 0,88              | 0,96            | 2,4                    | 1,9                  |
| 60–100 km  | 1,28              | 0,94            | 3,2                    | 1,8                  |
| 100–180 km | 1,35              | 0,95            | 4,2                    | 2,2                  |
| 180–230 km | 1,06              | 0,85            | 3,0                    | 2,4                  |
| **Total**  | **1,16**          | **0,94**        | **3,3**                | **2,1**              |

«Anterior» ya incluye el emparejamiento por acimut y un solo corte por elevación, así que mide solo el efecto del solape y del tope.

El coeficiente clásico de 0,00344 se probó en un prototipo y daba unos dos tercios del VIL oficial. Por eso se conserva 0,00524.

### Límites conocidos

- Con VIL oficial de 30 kg/m² o más, el error medio es de 9,9 kg/m² (antes 18,6).
- Los picos aislados pueden exceder al oficial. En KBYX, el DVL da un máximo de 44 kg/m² a 224 km. El nuestro da 66 en resolución nativa y 57 en celdas de 1° × 1 km.
- Entre 180 y 230 km el VIL sale un 15 % bajo.
- Solo se han contrastado radares NEXRAD. Falta validar con `.obs` y Rainbow5.
- La comparación se hizo con un script temporal y no forma parte de las pruebas automáticas.

## Acumulado

Con el intervalo en «auto», la última observación dura la mediana del tiempo entre volúmenes, y los huecos se limitan al doble de esa mediana. Ambos valores tienen un máximo de 15 minutos. Un intervalo escrito a mano conserva el comportamiento clásico.

El cálculo cede el control a la interfaz entre observaciones, muestra el progreso y se cancela al cambiar un parámetro. Tarda unos 0,1 s por volumen, frente a 0,29 s antes.

El diseño de ventanas pasa a la versión 2: los intervalos de 5 minutos guardados en la versión 1 se convierten en «auto», aunque se hubieran elegido a mano, porque no se distinguen del valor por defecto anterior.

Cargar muchos volúmenes a la vez sigue limitado por la memoria: cada uno ocupa unos 170 MB decodificado.
