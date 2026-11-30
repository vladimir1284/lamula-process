# Estadísticas por región

Cómo se calculan las estadísticas de la ventana "Estadísticas" y del reporte (CSV/TXT). El
código está en `src/lib/analysis/statistics.ts`; el oráculo es el motor del programa original
(`legacy/Units/Report.pas`, `TReport.ProcessArea`). Los tests con valores calculados a mano están
en `statistics.spec.ts`.

## Qué celdas entran

Se recorren las celdas del producto de superficie que se ve en pantalla (PPI, CAPPI, etc.) cuyo
centro cae dentro de la región. Cada celda cae en una de tres categorías:

| Categoría                    | Flag                         | Cuenta en `Celdas` | Aporta valor                   |
| ---------------------------- | ---------------------------- | ------------------ | ------------------------------ |
| Con valor                    | `ok`                         | sí                 | sí                             |
| Sin eco (dentro del escaneo) | `below-threshold`, `no-data` | sí                 | no (suma 0 al promedio lineal) |
| Plegada en rango             | `range-folded`               | no                 | no                             |

Las celdas fuera del alcance del escaneo no existen en la rejilla y tampoco cuentan.

**Por qué el sin eco cuenta.** El legado cuenta toda celda con código `<= MaxCode`, y "sin eco"
(código 0) es una de ellas; solo se excluye `NODATA`. Si el sin eco no contara, una región con 5 %
de eco, todo sobre el umbral, daría 100 % de cobertura. La versión anterior del port hacía eso;
se corrigió el 2026-11-30.

**Ambigüedad conocida.** Rainbow5, `.obs` e IDEAM decodifican su valor crudo 0 ("sin eco") al
flag `no-data`, y los productos derivados usan `no-data` también para "sin datos" (p. ej. fuera de
la banda de altura de un CAPPI). El código no puede distinguirlos, así que ambos cuentan como sin
eco. En un CAPPI con zonas sin cobertura vertical eso infla el denominador y baja la cobertura.

## Estadísticas

- **Celdas** (`count`): celdas con valor más celdas sin eco dentro de la región.
- **Área (km²)**: suma del área real de cada celda, sector anular `r · Δr · Δθ`. Es el área de
  la región cubierta por el escaneo, haya eco o no. (El legado usaba una celda cartesiana fija.)
- **Cobertura (%)**: `100 · celdas con valor > umbral / Celdas`. El umbral es el de la ventana
  (en unidades del producto, p. ej. dBZ). La comparación es estricta (`>`).
- **Máx / Mín**: solo sobre celdas con valor. Sin ninguna, no hay valor (`—`). El legado
  mostraba `< Senb` cuando el mínimo era el código de sin eco; aquí el sin eco no entra.
- **Media**: promedio sobre todas las `Celdas` en espacio lineal para reflectividad (dBZ → Z,
  promedio, de vuelta a dBZ). El sin eco aporta Z = 0, así que baja la media. Para otras
  magnitudes (velocidad, etc.) es el promedio directo, también con el sin eco aportando 0.
- **Media cubierta**: igual pero solo sobre celdas con valor `> umbral`. Es la media "del área con
  eco".
- **Mediana**: de los valores nativos de las celdas sobre el umbral (mediana estándar; el legado
  tenía invertida la rama par/impar).
- **Volumen (Mm³)**: `Σ(área · Z)` sobre celdas sobre el umbral, en millones de m³.
- **Desviación estándar**: muestral, sobre los valores nativos de celdas con valor.
  El legado la calculaba sobre el valor lineal envuelto en dB; se descartó esa rareza.

## Desviaciones del legado

| Tema                | Legado                   | Aquí                             |
| ------------------- | ------------------------ | -------------------------------- |
| Área                | `Count · celda fija`     | suma de sectores anulares reales |
| Mediana             | rama par/impar invertida | mediana estándar                 |
| Desv. estándar      | sobre lineal             | muestral sobre valores nativos   |
| Mín/Máx con sin eco | `< Senb`                 | solo celdas con valor            |

## Validación pendiente

Los tests unitarios usan escenarios chicos calculados a mano. Falta cotejar contra un reporte
real del programa original sobre el mismo archivo y región; hace falta un par (archivo, reporte
exportado) del usuario o de un colega. Hasta entonces la cobertura está validada contra el código
fuente del legado, no contra su salida.
