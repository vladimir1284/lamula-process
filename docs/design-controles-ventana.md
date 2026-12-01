# Diseño: barra de título fija y controles centralizados (ronda 4)

Propuesta para aprobar antes de codificar. Estado: APROBADO 2026-11-30 con una corrección: lo "global" (menú Capas) actúa solo sobre la
ventana activa; el estado sigue guardado por ventana. Paso 1 (menú Capas en cabecera) y paso 2 (menú Paneles en la barra de título: herramientas, lectura, leyenda y cortes en mapa; herramientas en RHI, corte, perfil y estadísticas) hechos. Paso 2 también cubre AccumulateWindow (herramientas y lectura). Ronda 4 completa.

## Estado actual (medido en el código)

- `MapWindow` tiene un riel lateral derecho (`railGroup`) con: canal, elevación, parámetros de
  producto, capas (anillas, cuadrícula, radiales, rayos, satélite, celdas de tormenta, barbas VAD,
  marcador de sitio, guía de corte, paneles de corte), mapa base, opacidad, leyenda, exportar.
- Todo eso vive en `payload` de CADA ventana. Abrir 3 mapas = 3 copias de los mismos interruptores.
- Hay otras 3 barras fijas dentro de la ventana: riel, barra de lectura (lat/lon/valor) y la
  leyenda flotante. RHI, corte transversal y estadísticas repiten sus propias barras de
  escala/exportar/suavizado.
- La cabecera global (`+page.svelte`) tiene menú, sitio/fecha/VCP, tema y ajustes.

## Principio

1. Fija e inamovible por ventana: solo la barra de título (hora, fecha, sitio, producto, VCP,
   elevación + minimizar/maximizar/cerrar).
2. Todo lo demás se oculta y se abre desde un botón "Paneles" en esa barra de título.
3. Lo que es una preferencia visual del mapa (no del dato) es global y se cambia en un solo
   lugar; lo que depende del dato o del producto queda en la ventana.

## Tabla control × ámbito

| Control                                                        | Hoy                   | Propuesto                                 |
| -------------------------------------------------------------- | --------------------- | ----------------------------------------- |
| Tema, idioma, unidades                                         | global                | global (sin cambio)                       |
| Mapa base, opacidad del dato                                   | por ventana           | **global** (menú Capas de la cabecera)    |
| Anillas, radiales, cuadrícula, marcador de sitio, estilo línea | por ventana + Ajustes | **global** (menú Capas)                   |
| Rayos, satélite, celdas de tormenta                            | por ventana           | **global** (menú Capas)                   |
| Viento superficie / niveles (ronda 8)                          | no existe             | **global** (menú Capas)                   |
| Mostrar/ocultar riel, lectura, leyenda, notas                  | riel fijo             | **por ventana**, en "Paneles" de la barra |
| Canal, elevación                                               | por ventana           | por ventana (depende del dato)            |
| Escala/paleta (editar)                                         | por ventana           | por tipo de producto (se edita una vez)   |
| Parámetros CAPPI/VIL/Z-R                                       | por ventana           | por ventana (dependen del producto)       |
| Barbas VAD                                                     | por ventana           | por ventana (solo velocidad)              |
| Guía de corte, paneles de corte, posición NS/EW                | por ventana           | por ventana                               |
| RHI: azimut, altura máx., suavizado                            | por ventana           | por ventana                               |
| Corte transversal: línea, altura máx., suavizado               | por ventana           | por ventana                               |
| Estadísticas: región, umbral                                   | por ventana           | por ventana                               |
| Exportar imagen/CSV                                            | por ventana           | por ventana, en "Paneles"/barra de título |
| Recientes, abrir archivo                                       | menú Archivo          | menú Archivo (sin cambio)                 |

## Mockup

```
┌ LAMULA Process  Archivo Ver ...      SITIO KBYX · 2026-11-30 12:00Z · 215   [Capas ▾] ☾ ⚙ ┐ <- cabecera global
│                                                                                              │
│ ┌ ⠿ 12:00:00Z  30 NOV  KBYX  PPI  VCP 215  ELEV 0.5°        [Paneles ▾] ─ □ × ┐            │ <- barra fija
│ │                                                                                │            │
│ │                         mapa (todo el espacio)                                │            │
│ │                                                                                │            │
│ └────────────────────────────────────────────────────────────────────────────────┘            │
└──────────────────────────────────────────────────────────────────────────────────────────────┘

[Capas ▾] (global)               [Paneles ▾] (esta ventana)
 Mapa base        [Oscuro ▾]       ☑ Herramientas (canal, elevación, parámetros)
 Opacidad dato    ────●──          ☑ Lectura (lat/lon/valor)
 ☑ Anillas   [continua|discont.]   ☑ Leyenda
 ☑ Radiales                        ☐ Cortes (E-O / N-S)
 ☑ Cuadrícula                      ☐ Notas
 ☐ Rayos  ☐ Satélite  ☐ Tormentas  ── Exportar imagen
 ☑ Marcador de sitio
 [Guardar como predeterminado]  <- ronda 5
```

## Decisiones que necesito del usuario

1. Los overlays (anillas, cuadrícula, mapa base, rayos...) pasan a ser globales: cambiar uno
   afecta a todas las ventanas de mapa a la vez, sin excepción por ventana. Alternativa: global con
   posibilidad de anular en una ventana (más complejo; la recomiendo solo si lo necesitas).
2. El menú "Capas" vive en la cabecera global (derecha, junto al tema), no en cada ventana.
3. Paneles ocultables por ventana: herramientas, lectura, leyenda, cortes, notas. Valor por
   defecto: todos visibles salvo cortes y notas.
4. Editar la escala/paleta pasa a ser por tipo de producto (editar "dBZ" una vez vale para todas
   las ventanas dBZ); hoy ya se guarda por clave de paleta, solo cambia el punto de acceso.

## Plan de implementación (tras aprobar)

1. `windowTypes`: `panels: {tools, readout, legend, cuts, notes}` por ventana, persistido con el layout.
2. Mover overlays de `payload` a `settingsStore` (global) y leerlos en `MapWindow`/`AccumulateWindow`.
3. Menú "Capas" en la cabecera; botón "Paneles" en `Window.svelte` vía snippet de acciones.
4. Quitar el riel lateral; el contenido de "Herramientas" pasa a un panel ocultable.
5. Migración: layouts guardados con overlays por ventana se ignoran (primer valor de Ajustes gana).
6. Pruebas en navegador: 3 ventanas, cambiar anilla, ocultar paneles, recargar.
