# Plan de ajustes UX (ronda post-QA, 2026-11-30)

Lista de arreglos acordada con el usuario, separada en rondas independientes. Cada ronda se puede
hacer, probar y subir sola. Orden: primero bugs y triviales, luego rediseño de controles, luego
features nuevas.

Reglas comunes: commit directo a main; probar en navegador real a `deviceScaleFactor: 2` si toca
Pixi/OpenLayers; textos nuevos en ES y EN (`check-i18n.mjs`); sin tests visuales en CI.

## Decisiones tomadas

- En cada ventana solo queda fija la barra de título (la que tiene hora, fecha, sitio, producto,
  VCP y ángulo). Todo lo demás de esa ventana es ocultable y se abre y cierra desde ella.
- Los controles pasan a ser globales (barra de título), no repetidos en cada ventana.
- Preferencias de mapa: globales, se aplican al arrancar (mapa base, cuadrícula, anillas, estilo
  de línea, capas por defecto). Hoy existe en Settings, pero se quiere un flujo más intuitivo
  (guardar "lo que tengo ahora" como predeterminado).
- Todo es UTC, así que no se muestra etiqueta de zona horaria.
- "Anillas" sustituye a "anillos de rango" en ES, en cualquier lugar donde aparezca. EN queda
  "range rings".
- Contraste: auditar contra WCAG AA (4.5:1 texto, 3:1 iconos y bordes).

## Ronda 1 — Triviales y textos (HECHA 2026-11-30)

| #   | Cambio                                                                | Notas                                        |
| --- | --------------------------------------------------------------------- | -------------------------------------------- |
| 1.1 | Tooltip "Líneas" → "Capas"                                            | clave i18n del botón de capas                |
| 1.2 | "anillos de rango" → "anillas"                                        | grep en `src/lib/i18n` y docs; solo ES       |
| 1.3 | Borde de 1px en el exterior de las ventanas                           | token de color en `layout.css`               |
| 1.4 | Reducir márgenes del navbar y de ventanas (p. ej. Configuración)      | revisar padding en `Window.svelte` y paneles |
| 1.5 | Subir un poco el font de la fecha en la barra de título de la ventana | 9px → 11px (fecha), 13px → 14px (hora)       |

## Ronda 2 — Bugs de datos y archivos

**2.1 Recientes no reabre (HECHO 2026-11-30: handles persistidos en IndexedDB, `platform/handleStore.ts`; verificado tras recarga con un handle OPFS simulado, el diálogo real de permiso de Chromium no se pudo probar en headless).** Causa probable (confirmar): `openFile.ts` guarda el
`FileSystemFileHandle` solo en un `Map` en memoria, y `config.ts` persiste solo etiqueta y fuente.
Tras recargar no hay handle. El usuario recuerda que antes funcionaba: revisar con `git log -S`
cuándo se perdió (candidatos: `d3899c5` menubar, `c5c051f` shell). Diseño: persistir el handle
en IndexedDB (clave = ruta/etiqueta) y al reabrir pedir permiso con `requestPermission()`. Para
AWS se reabre por clave S3 (ya funciona). Probar: abrir, recargar, reabrir desde Archivo →
Recientes.

**2.2 Click en sweep (HECHO 2026-11-30; verificado en navegador con KBYX).** Debe cargar ese PPI en la ventana activa. Buscar el
handler en la lista de sweeps (`+page.svelte` / panel de descriptor). Probar con 2 ventanas.

**2.3 VCP (HECHO 2026-11-30: KMLB=212, KBYX=215).** Confirmado: `nexrad-l2/parse.ts:144` asigna
`design: volumeHeader.tapeId`, que es el nombre de archivo de cinta, no el VCP. El VCP real viene
en el mensaje tipo 31 (campo `vcp` del bloque RVOL/volumen, o en mensaje 5) y debe mostrarse como
número (p. ej. `212`, `35`). Probar con fixtures KMLB en `test-fixtures/observations/nexrad-l2`
y comparar con el decoder de referencia `l2_probe_py3.py`. Revisar que L3 (`level3.ts:411`
descarta el VCP: `op mode, vcp, seq, vol num`) también lo exponga.

**2.4 Ángulo del PPI (HECHO 2026-11-30: chip `ELEV 0.5°` en la barra de título).** Mostrar elevación del sweep (ej. `0.5°`)
junto al producto. Dato ya existe en el sweep; solo falta pintarlo.

**2.5 Estadísticas (HECHO 2026-11-30 salvo validación contra salida real del legado; ver `estadisticas.md`).** `analysis/statistics.ts` define cobertura como
celdas con valor `> threshold`. Falta: (a) documentar en `docs/` qué es cada estadística, con
fórmulas, unidades y qué significa el umbral; (b) definir el denominador de cobertura (celdas
válidas dentro de la región vs. todas las celdas, y si los gates sin dato cuentan); (c) validar
contra un oráculo independiente (cálculo en Python sobre un fixture, y legacy Delphi si hay
rutina equivalente en `legacy/`); (d) tests con valores esperados calculados aparte. Entregable:
doc + tests + corrección si hay discrepancia.

## Ronda 3 — Mapa (cuadrículas y líneas) (HECHA 2026-11-30)

- 3.1 (hecho; paso adaptativo 1-2-5 con 3 a 14 líneas por eje, etiquetas en el borde visible, se reconstruye en `moveend`) Cuadrícula lat/lon sobre el viewport visible del mapa (no sobre la cobertura del radar),
  con paso adaptativo al zoom y recálculo al pan/zoom.
- 3.2 (hecho para anillas, radiales y cuadrícula, en Ajustes → Vista; los ejes de RHI y corte transversal quedan fuera, son otro render Pixi y no se pidieron expresamente) Estilo de línea continua/discontinua (dash) configurable para cuadrícula, ejes y anillas.
  Mismo ajuste en RHI y corte transversal (ejes). Persistir como preferencia.
- 3.3 Documentar el modelo: dónde vive el estilo (config global, no por ventana).

Dependencia: 3.2 se apoya en la ronda 5 (preferencias globales) para persistir, pero puede
entregarse antes con valor por defecto.

## Ronda 4 — Barra superior y controles centralizados (rediseño) (HECHA 2026-12-01)

- 4.1 Dejar la barra de título de la ventana como única fija. Barras de escala, sidebar, capas,
  columna VAD, etc. ocultables, con interruptores en la barra de título.
- 4.2 Sacar de cada ventana los controles duplicados y moverlos a la barra superior.
- 4.3 Actualizar la persistencia del layout si ya existe.

Antes de codificar: investigación para proponer la división. Hipótesis de trabajo (el usuario
no tiene lista; se propone y se aprueba): **globales** (menú/barra de la app) = tema, idioma, mapa base predeterminado,
cuadrícula, anillas, estilo de línea, mostrar/ocultar barras, recientes, ajustes.
**Por tipo de producto** = escala y paleta (todos los de reflectividad/velocidad), VAD (solo
velocidad), eje y rango (RHI/corte), región y umbral (estadísticas), niveles de viento (capas).
Entregable: tabla control × ámbito (global / ventana / tipo de producto) y mockup, para aprobar.
Borrador entregado en `docs/design-controles-ventana.md` (2026-11-30), pendiente de aprobación.

## Ronda 5 — Preferencias de mapa globales (HECHA 2026-12-01)

Botón "Usar como predeterminado" en el menú Capas (guarda mapa base, opacidad, anillas, radiales, cuadrícula, marcador, guía, VAD en `settingsStore`; las ventanas nuevas y las sesiones futuras arrancan así). Rayos, satélite y tormentas quedan fuera (consultan red, siguen opt-in). Ajustes → Vista gana el interruptor de cuadrícula.

- 5.1 Guardar como predeterminado: mapa base, cuadrícula, anillas, estilo de línea, capas
  activas. Se aplican al abrir el programa.
- 5.2 UI: acción "Usar como predeterminado" en el menú de capas o en la barra superior, además
  del panel de Settings actual (ambos escriben a la misma config).
- 5.3 Zoom y centro quedan fuera salvo que se pida lo contrario.

## Ronda 6 — Controles sobre el mapa (Process y webviewer)

Hoy los controles de dibujo (p. ej. rectángulo) son contraintuitivos: para terminar hay que
hacer click en el círculo de la esquina del control. Pasos:

1. Investigación: revisar convenciones de OpenLayers (`ol/control`, `ol-ext`), Leaflet.draw y
   Mapbox GL Draw. Resumen de patrones: posición de zoom, capas, escala; dibujo con "click-arrastrar"
   o "click-click", doble click o Enter para terminar, Esc para cancelar, y un botón de acción visible
   (Terminar / Cancelar) en vez de un punto escondido.
2. Diseño: documentar el estándar propuesto en `docs/design-controles-mapa.md`.
3. Implementar en Process.
4. Tarea espejo en `lamula-webviewer` (repo aparte) con el mismo estándar.

## Ronda 7 — Contraste

Caso concreto reportado: en modo claro los textos azules son difíciles de leer (el usuario
lo reporta de un tercero). Tokens implicados en `html.light` de `layout.css`:
`--color-primary: #0842a0`, `--color-primary-container: #0b57d0`, `--color-primary-fixed-dim`.
Los textos que usan `text-primary-container` sobre superficies claras o grises (p. ej. chips de
VCP y nombre de radar) son los sospechosos. Auditar la UI con una herramienta (axe/Lighthouse y
contraste manual de los tokens). Corregir tokens, no parches sueltos. Esperar a que la ronda 1 y 4 cierren
para no auditar dos veces.

## Ronda 8 — Features nuevas

**8.1 Viento en superficie y por niveles de presión**, controlable desde el menú de capas de
cada ventana. Fuente confirmada: `nexrad-l3-pipeline` (`ingest/wind.py`, servicio `wind`). GFS
0.25° vía NOMADS, niveles `10m`, `850hPa`, `700hPa`, `500hPa`, horas de pronóstico 0 a 12. Salida:
JSON u/v en m/s (row-major desde el noroeste) en R2 con ruta
`{site}/WIND/{YYYY}/{MM}/{DD}/{site}_WIND_{ts}_c{ciclo}f{FFF}.json`, indexado en la tabla
`wind_grids` de Postgres (PK incluye `level`). El viewer la consume por API propia. Pasos:
(a) leer el contrato en `nexrad-l3-pipeline/db/README.md` y la query de `lamula-webviewer`;
(b) acceso: la API del viewer queda descartada (esos datos se borran por retención), así que
Process debe ir directo a la fuente meteorológica. Candidatos a evaluar: NOMADS filter GRIB
(requiere CORS, que probablemente no da, y decode GRIB2 en el navegador, pesado) o un servicio
con JSON y CORS sobre el mismo GFS (p. ej. Open-Meteo, que sirve GFS 0.25° con viento a 10 m y
niveles de presión). Verificar CORS y límites de uso antes de decidir; si ninguno sirve, se
necesita un proxy mínimo (Worker de Cloudflare); (c) portar
`utils/wind/{grid,particles,uv,barb}.ts` del viewer; (d) selector de nivel en el menú de capas;
(e) elegir la hora de pronóstico más cercana al tiempo de la ventana. Cobertura limitada a
sitios que estén en `radars` del pipeline: los sitios de archivos locales sin ese catálogo no
tendrán viento. Hay que decidir qué mostrar en ese caso (capa deshabilitada con explicación).

**8.2 Rayos (GLM de GOES).** Paleta que no choque con la de reflectividad. Decisión: grises
hacia blanco, con rampa por edad (reciente = blanco, antiguo = gris oscuro) y contorno fino. El
amarillo queda fuera porque es común en zonas de tormenta. Funciona en ambos temas porque el
contraste relevante es contra la paleta de reflectividad, no contra el mapa base. Referencia:
`lamula-webviewer/utils/lightning/anim.ts`. Validar visualmente sobre reflectividad real.

## Dependencias entre rondas

- 1, 2 y 3 son independientes entre sí.
- 4 antes de 7 (el contraste se audita sobre la UI nueva).
- 5 después de 4 (el control vive en la barra superior).
- 6 independiente; la parte de webviewer es otra tarea en otro repo.
- 8 al final; 8.1 requiere investigación previa.

## Riesgos y supuestos a confirmar

- 2.1: el permiso de `FileSystemFileHandle` solo existe en Chromium. En Firefox/Safari se
  degrada a "elige el archivo otra vez".
- 2.5: sin oráculo independiente, validar solo contra el código propio no prueba nada.
- 8.1: es feature, no arreglo. Estimar tras la investigación.
