# Sistema de diseño «Tinta y cielo»

LAMULA Process usa el mismo sistema de diseño que `lamula-webviewer`
([PR #30](https://github.com/vladimir1284/lamula-webviewer/pull/30), decisión D62 de ese repo).
La referencia completa (principios, tabla de tokens, tipografía, logo) es su
`docs/sistema-diseno.md`. Aquí solo está lo propio de Process.

| Qué                             | Dónde                                                               |
| ------------------------------- | ------------------------------------------------------------------- |
| Valores de los tokens           | `src/lib/theme/tokens.css`, copia literal del fichero del webviewer |
| Utilidades Tailwind v4 (`lm-*`) | `src/routes/layout.css`, bloque `@theme inline`                     |
| Tema claro/oscuro/sistema       | `src/lib/theme/theme.svelte.ts` y el script de `src/app.html`       |
| Logo                            | `logo.svg`, `assets/brand/`, `src/lib/brand/AppLogo.svelte`         |
| Puerta de CI                    | `scripts/check-tokens.mjs` (`pnpm check:tokens`, parte de `lint`)   |

## Reglas

- **El radar es el único color.** El acento índigo (`lm-accent`) solo marca selección, enlaces,
  progreso y foco. La acción principal usa tinta (`lm-primary`).
- En los `.svelte`, solo utilidades `lm-*`: ni paletas crudas de Tailwind ni hex sueltos.
- Los colores cambian solos con `.dark` en `<html>`; no hacen falta variantes `dark:`.
- Si cambia un token en el webviewer, se copia `tokens.css` entero. No se edita a mano aquí.

## Diferencias con el webviewer

- **Disposición:** Process sigue siendo un escritorio de ventanas con barra de menú y catálogo
  lateral. No adopta los paneles flotantes ni las hojas móviles.
- **Tema:** se guarda en `themeMode`, dentro de los ajustes, y no en una clave propia. Por
  defecto sigue al sistema.
- **RHI y cortes:** el fondo es oscuro en los dos temas, para que la paleta del radar se lea
  igual y coincida con el PNG exportado. Perfil vertical y VAD sí siguen el tema: pintan con
  `tokenColor()` y se redibujan al cambiar `theme.dark`.
- **Iconos:** Material Symbols, cargados desde Google Fonts. Inter va autoalojada.
