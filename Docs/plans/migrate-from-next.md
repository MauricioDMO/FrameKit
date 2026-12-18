# Plan: migrar FrameKit de Next.js a Hono + Vite

Estado: propuesta, **en pausa** tras la Fase 0 (ver conclusiones). Objetivo principal: **reducir la RAM del servidor** y, como
efecto secundario, acelerar el render de imágenes y el ciclo de desarrollo, sin
perder fidelidad CSS (la captura sigue en Chromium).

## Situación actual

| Pieza | Hoy (Next 16) | Acoplamiento |
|---|---|---|
| API (`/api/framekit/*`) | Route handler que delega en `createFrameKitApiHandler` | Bajo: ya es `(Request) => Promise<Response>` |
| Studio / login | Server components (`createStudioPage`, `createLoginPage`, `FrameKitStudioRoot`) que leen `cookies()`/`headers()` | Medio: `next/headers`, `next/navigation` (9), `next/link` (7) en `packages/framekit/src/studio` y `editor/navigation` |
| Render de captura | Página `/framekit/render/[id]` + `RenderClient` (`'use client'`) que carga la plantilla en el navegador, hidrata y señala `ready` | Alto en coste: Chromium descarga el bundle de Next+React+editor por imagen |
| Config | `withFrameKit` (`./next`): `distDir`, `output: 'standalone'`, redirect `/` → `/editor` | Export público `./next` |
| Dev | `createDevServer` usa `next({ dev: true, turbopack: true })` + watcher de codegen | `tooling/dev/create-dev-server` |
| Build/Start | `next build` → `.framekit/next/standalone/server.js` | `tooling/cli/production.ts`, Dockerfile del template |
| Consumidor | `src/app/**` (layout, 3 páginas, 1 route), `next.config.ts`, `next-env.d.ts` | Template de `create-framekit` |

## Arquitectura objetivo

```
framekit start  →  node .framekit/build/server.js   (un solo proceso)
Hono (@hono/node-server)
 ├─ /api/framekit/*        createFrameKitApiHandler (sin cambios)
 ├─ /assets, /images, …    estáticos de public/ y del build de Vite (cache inmutable)
 ├─ /login, /:section/*    index.html de la SPA + bootstrap inyectado (locale, usuario)
 ├─ /                      307 → /editor
 └─ render engine          renderToStaticMarkup(TemplateCanvas) + CSS inlined
                           → page.setContent() en Chromium headless-shell
```

- **Studio**: SPA React construida con Vite. No necesita SSR (detrás de login,
  sin SEO). El servidor inyecta en el HTML un `<script type="application/json">`
  con locale y sesión para evitar parpadeo y un round-trip extra.
- **Router**: TanStack Router (tipado) o un router mínimo propio; las rutas son
  pocas (`/login`, `/:section/*slug`). Decidir en Fase 3.
- **Render**: HTML estático generado en el servidor, sin JS en Chromium. Se
  elimina la ruta `/framekit/render/[id]`, el token por ruta y el job store en
  memoria para navegación (se mantiene la validación del payload).
- **CSS**: Tailwind v4 vía `@tailwindcss/vite`. El build produce el CSS de
  Studio + plantillas; el servidor lo lee una vez al arrancar y lo inyecta en el
  `<style>` del render.

### Estimación de ahorro (a confirmar en Fase 0)

- Servidor Node: Next standalone ~150–250 MB → Hono ~50–80 MB.
- Renderer de Chromium por captura: sin bundle de Next/React/editor.
- Ya aplicado en 1.x: cierre de Chromium tras 60 s inactivo, `sharp.cache(false)`.

## Fases

Cada fase deja el repo verde (`pnpm lint`, `pnpm test`, `pnpm typecheck`,
`pnpm build`, e2e) y es mergeable por separado. Las fases 0–2 **no rompen** la
API pública y pueden salir en 1.x.

### Fase 0 — Línea base (1.x)

- Script en `tooling/` que levanta `framekit start` del Studio y registra RSS de
  Node y de los procesos Chromium: en reposo, durante 1 captura, tras 20
  capturas, y 60 s después (cierre por inactividad).
- Medir latencia p50/p95 de `POST` de render (1200×630 y una grande en tiles).
- Guardar resultados en este documento.

#### Resultados (2026-12-17, 12 núcleos, 16 GB, `node tooling/bench/render-memory.mjs`)

PSS en MB del proceso `next-server` y de todos los procesos de Chromium.
`main` = v1.0.1; rama = cierre de Chromium inactivo + `sharp.cache(false)`.

| Escenario | p50 ms | Server main | Server rama | Chromium pico | Total final main | Total final rama |
|---|---|---|---|---|---|---|
| Reposo tras arrancar | — | 118 | 119 | 0 | 118 | 119 |
| OG 1200×630 ×20 | ~600 | 385 | 350 | ~465 | 710 | 667 |
| Instagram 1440×1440 ×20 | ~900 | 573 | 375 | ~540 | 890 | 694 |
| Instagram ×20, 2 en paralelo | ~1550 | 572 | 391 | ~640 | 899 | 712 |
| Efectos Full HD + foto 5 MB ×5 | ~3800 | 723 | 649 | ~1000 | 1047 | 937 |
| Banner 7874×2362 + foto ×3 | ~16700 | 1134 | 1091 | ~1550 | 1372 | 1256 |
| Infografía 1080×16000 ×3 | ~3600 | 1049 | 927 | ~1200 | 1105 | 1009 |
| Póster 8192×8192 ×2 | ~19000 | 1155 | 1026 | ~1460 | 1487 | 1357 |
| Banner + póster en paralelo | ~31500 | 1770 | 1672 | ~2430 | 1917 | 1829 |
| Reposo 70 s después | — | 1584 | 1495 | 333 → **0** | 1913 | **1495** |

Ráfaga de 6 con límite 2: 2 × 200 y 4 × 503 `render_capacity_exhausted` en ambas.
La latencia no cambia entre `main` y la rama.

Experimentos sobre la rama (reposo final del servidor):

| Variante | Server en reposo final | Efecto en latencia |
|---|---|---|
| Rama | 1495 | — |
| `MALLOC_ARENA_MAX=2` | 1245 | ninguno |
| jemalloc (`LD_PRELOAD`, también heredado por Chromium) | 925 | paralelo extremo ×2 más lento; arranque 211 MB |
| `--max-old-space-size=384` | 1366 | ×1.6–2 más lento |

#### Conclusiones

1. **Next en sí ocupa ~120 MB en reposo.** Migrar a Hono ahorraría del orden de
   50–80 MB: menos que el criterio de abandono (100 MB).
2. **La memoria está en la canalización de render dentro del proceso del
   servidor**: Playwright (cliente en proceso, capturas en base64), buffers de
   tiles y sharp/libvips. Es memoria nativa: limitar el heap de V8 no la baja, y
   glibc no la devuelve al sistema.
3. Chromium pesa ~330 MB en reposo y hasta ~2.4 GB en picos extremos; el cierre
   por inactividad ya lo devuelve a 0.
4. **Captura optimizada** (aplicada después): tiles de ≤ 4 MP, PNG rápido de
   Chromium vía CDP y unión con `sharp.join`. Misma corrida limpia, antes →
   después: banner 16.4 s → 6.5 s, póster 19.1 s → 8.0 s, banner + póster en
   paralelo 39.9 s → 8.8 s; pico de Chromium −35–45 %; casos normales sin
   cambio; píxeles idénticos. La memoria retenida por Node no cambia
   (~1.5 GB tras extremos).
5. **Allocator de glibc** (aplicado después, en el mismo proceso): fijar
   `MALLOC_MMAP_THRESHOLD_`/`MALLOC_TRIM_THRESHOLD_` en 128 KiB y
   `MALLOC_ARENA_MAX=2` evita que glibc suba su umbral de mmap tras liberar
   buffers grandes. Reposo del servidor tras extremos ~1500 → 650 MB; pico con
   póster 1459 → 905 MB; latencia sin cambio. Lo aplican `framekit start` y el
   Dockerfile del template.
6. **Alternativa descartada por ahora**: mover Playwright + sharp a un proceso
   hijo de render que se cierre junto con Chromium tras la inactividad. Eso
   devolvería el reposo a ~120 MB tras cualquier carga, sin tocar Next ni la API
   pública. La migración de Next queda en pausa hasta medir ese cambio.

#### Corrección de mediciones y nuevos resultados (2026-12-17, tarde)

**Las cifras absolutas de las tablas y conclusiones anteriores están duplicadas.**
`sampleTree` en `tooling/bench/render-memory.mjs` apilaba los hijos de la raíz y
otra vez la raíz, así que cada proceso (servidor y Chromium) se sumaba dos
veces. Las proporciones entre variantes siguen siendo válidas; los MB absolutos
hay que dividirlos entre dos. Ya está corregido.

Benchmark corregido, PSS real en MB (v1.0.1 → HEAD con franjas + glibc → rama
actual con imágenes en memoria, cola y GC en reposo):

| Escenario | v1.0.1 | HEAD | Rama |
|---|---|---|---|
| Reposo tras arrancar (servidor) | 62 | 61 | 60 |
| Pico servidor, efectos + foto 5 MB | 327 | 329 | **196** |
| Pico Chromium, efectos + foto 5 MB | 495 | 495 | **434** |
| Pico Chromium, banner + póster en paralelo | 1219 | 656 | 615 |
| Póster 8192×8192, p50 | ~22 000 ms | ~12 700 ms | ~9 300 ms |
| Ráfaga de 6 (límite 2) | 2×200, 4×503 | 2×200, 4×503 | **6×200** (cola) |
| Reposo 70 s tras extremos: servidor | ~600 | 230 | **133** |
| Reposo 70 s tras extremos: Chromium | 163 | 0 | 0 |

Desglose del servidor en reposo (preload con `process.memoryUsage()`): ~90 MB de
heap de V8 (old 42, new 16, large objects 20), ~50 MB del binario de Node
compartido y casi nada en ArrayBuffers tras una GC mayor. Sin esa GC, V8 podía
retener ~50 MB de buffers de render y el reposo variaba entre ~130 y ~225 MB;
por eso la rama fuerza una GC al cerrar Chromium. `--max-semi-space-size` no
aporta: V8 ya reduce el *new space* a 16 MB en reposo.

**Conclusión sobre Next:** el servidor en reposo ocupa ~130 MB en total y Next es
solo una parte. La migración a Hono no se justifica por memoria.

**Fase 1, con datos de `Server-Timing`** (mediana por fase, rama actual):

| Escenario | browser | load | ready | settle | capture | encode |
|---|---|---|---|---|---|---|
| OG 1200×630 | 38 | 173 | 132 | 68 | 250 | — |
| Instagram 1440×1440 | 38 | 206 | 111 | 69 | 649 | — |
| Efectos + foto | 42 | 202 | 101 | 3484 | 1238 | — |
| Póster 8192×8192 | 25 | 118 | 68 | 53 | 5682 | 3174 |

`load` + `ready` (descarga de la página, JS, hidratación y carga de la
plantilla) suman ~300 ms: ~45 % de un OG y ~30 % de un Instagram, pero menos
del 5 % de los casos extremos, dominados por el layout de efectos (`settle`) y
la captura. La fase 1 vale la pena para el rendimiento de los formatos normales,
no para la memoria. Requiere comprobar antes que ninguna plantilla dependa de
efectos del cliente (`useEffect`, medición de layout), porque
`renderToStaticMarkup` no los ejecuta.

### Fase 1 — Modo de render por plantilla (1.x, no breaking)

Estado: **implementada (2026-12-18)** con un cambio en el mecanismo de render
en servidor; ver [Implementación realizada](#implementación-realizada). La
decisión, el contrato y los errores de abajo se mantienen. Sustituye a la
versión anterior de esta fase (render global con `renderToStaticMarkup` y
`page.setContent`), que quedó desactualizada: las imágenes ya no viajan como
`data:` y FrameKit no decidirá por su cuenta qué plantillas se renderizan en el
servidor.

#### Decisión

Cada plantilla declara cómo se renderiza su captura con un campo nuevo en
`defineTemplate`:

```tsx
export default defineTemplate({
  meta: { title: 'Post de Instagram' },
  width: 1080,
  height: 1080,
  renderMode: 'static', // 'static' | 'dynamic'; si se omite, 'dynamic'
  fields: { … },
  content: { … },
  variants: { … },
  render ({ data }) { … }
})
```

- **`'dynamic'` (por defecto):** el camino actual. Chromium navega a
  `/framekit/render/[id]`, carga Next y React, monta la plantilla, ejecuta sus
  efectos y captura. Sirve para cualquier plantilla.
- **`'static'`:** el servidor genera el HTML de la plantilla y Chromium solo
  aplica CSS, carga fuentes e imágenes y captura. Sin JS en la página ni
  hidratación: ~200–250 ms menos por captura normal (`load` + `ready` miden
  ~300 ms en un OG de ~700 ms).

El autor de la plantilla es quien decide, porque es quien sabe si su plantilla
mide, dibuja o carga algo en el cliente. Que el valor por defecto sea
`'dynamic'` garantiza que actualizar FrameKit no cambie la imagen de ninguna
plantilla existente. No hay heurísticas ni cambio automático de modo.

#### Contrato de una plantilla `'static'`

`render` debe ser una función pura de `data`, `assets`, `variant`, `width` y
`height`, con estilos de Tailwind, `style` en línea o el CSS global del
proyecto. React la ejecuta **una sola vez en Node, sin DOM**.

Compatible:

- Clases de Tailwind (incluidas las del `@theme`), `style`, variables CSS.
- Hooks que solo usan su valor inicial: `useState`, `useMemo`, `useRef`,
  `useId`, `useContext`.
- `<img>`, `url()` en CSS, SVG en línea, fuentes con `@font-face`.
- Suspense, `lazy` y `use(promise)`: el render usa `prerender` de
  `react-dom/static`, que espera a que se resuelva todo Suspense.
- **El `QRCode` de `@mauriciodmo/framekit/qr`.** Envuelve `QRCodeSVG` de
  `qrcode.react` y genera el SVG completo de forma síncrona. Verificado con
  `prerenderToNodeStream`: sale un `<svg>` con el `<path>` del código y ningún
  `<canvas>`. Restricción a futuro: el componente debe seguir siendo SVG
  síncrono (no migrar a `QRCodeCanvas` ni a efectos) y la implementación
  incluirá un test que lo renderice en servidor.

Incompatible (estas plantillas deben quedarse en `'dynamic'`):

| Falla con error en el servidor | Sale distinta sin error |
|---|---|
| Usar `window`, `document`, `navigator`, `localStorage`, `matchMedia` o `canvas` al renderizar o al importar | Ajustar texto midiendo con `useLayoutEffect`/`useEffect` (`react-textfit`, `use-fit-text`) |
| Librerías que tocan el DOM al importarse | Dibujar en `<canvas>` en un efecto (Chart.js, ECharts, `QRCodeCanvas`) |
| `useSyncExternalStore` sin `getServerSnapshot` | Estado calculado o datos cargados en un efecto |
| | Posicionar elementos con `getBoundingClientRect` |
| | CSS-in-JS que inyecta estilos en el navegador (styled-components, Emotion sin SSR) |
| | CSS importado por la propia plantilla (`import './x.css'`, `*.module.css`): no está en el CSS del layout |
| | Fuentes cargadas por JS (`FontFace`, webfontloader) |

#### Errores y validación

- **Sin fallback automático.** Si una plantilla `'static'` falla al
  renderizarse en el servidor, la captura responde `500 render_failed` (con la
  causa en el registro del servidor). La plantilla declaró su modo; cambiarlo en
  silencio ocultaría el error.
- **`framekit check`** renderiza en el servidor cada plantilla `'static'` con el
  contenido de cada variante (sin Chromium). Así los fallos con error aparecen
  antes de desplegar, también en `framekit build`.
- Los fallos sin error no se detectan solos; son responsabilidad de quien
  declara `'static'`. Para facilitarlo, se puede añadir más adelante un comando
  opcional que capture la plantilla en ambos modos y compare los píxeles.
- `validateTemplateDefinition` acepta solo `'static'` o `'dynamic'`.
- La vista previa del editor de Studio no cambia: siempre renderiza en el
  navegador.

#### Implementación prevista

1. `renderMode` en el tipo de plantilla y en la validación de la definición.
2. Render en servidor con `prerenderToNodeStream` de `<TemplateCanvas …/>`
   (que ya es puro), envuelto en un documento que reproduce **exactamente** los
   atributos actuales de `<html>` y `<body>` (`lang`, `scheme-light`, y en el
   `<body>` `bg-fk-ivory-200 font-[Arial,Helvetica,sans-serif]
   text-fk-forest-400`). Las plantillas heredan esa fuente y ese color; si no
   se reproducen, cambian píxeles.
3. **CSS de Tailwind:** el mismo archivo compilado que usa hoy la página de
   captura. El servidor pide una página mínima de Next que comparte el layout y
   extrae sus `<link rel="stylesheet">`. En producción se guarda en caché; en
   desarrollo se vuelve a pedir en cada captura para respetar HMR. Así no se
   leen manifests internos de Next.
4. El HTML se sirve **desde memoria con `route.fulfill`** en una URL del origen
   interno (`/framekit/render-html/<n>`), igual que las imágenes de entrada. La
   página queda en el mismo origen que hoy: rutas relativas (`/assets/…`,
   `/framekit/render-input/…`) y reglas de mismo origen sin cambios. Se
   descarta `page.setContent()`, que deja la página en `about:blank`.
5. Se conservan la espera de `document.fonts.ready` y la decodificación de
   `<img>`, el bloqueo de red, la captura por franjas y `Server-Timing`.
6. `createRenderPage` y `/framekit/render/[id]` siguen existiendo: son el
   camino `'dynamic'`.

#### Verificación

- Para cada plantilla de Studio, del template y del benchmark que sea pura:
  hash de píxeles idéntico en `'static'` y `'dynamic'`.
- Benchmark con `Server-Timing`: `load` + `ready` debe bajar de ~300 ms a menos
  de ~80 ms en OG e Instagram.
- e2e, smoke de tarballs y build de Docker.

#### Documentación al implementar

- Referencia de `defineTemplate` en `apps/docs` (EN y ES): campo `renderMode`,
  valor por defecto, contrato de `'static'` y tabla de casos incompatibles.
- Skill `fk-templates` en `Docs/skills/`.
- `CHANGELOG.md`: nueva opción, no breaking.

#### Implementación realizada

Los puntos 2–4 de la implementación prevista no eran viables y se cambiaron
(decisión del 2026-12-18). La ruta `/api/framekit/*` de Next se compila en la
capa de React Server Components: allí `react` es la versión de servidor que
incluye Next, sin `useState` y con `useMemo` disponible solo durante un render
RSC. Probado con una ruta temporal: `prerenderToNodeStream` funcionaba con
componentes sin hooks, pero fallaba con `useMemo`, con `useState` y con el
`QRCode` (`QRCodeSVG` usa `useMemo`). Cargar `react-dom` fuera del bundle no
ayudaba, porque la plantilla sigue usando el React de Next.

Lo implementado:

1. `renderMode?: 'static' | 'dynamic'` en `TemplateDefinition` y en
   `defineTemplate`; `validateTemplateDefinition` rechaza otros valores.
2. **Render en servidor con Next.** `render-client.tsx` generado pasa a ser un
   módulo de servidor que usa el nuevo `createServerRenderClient(templates,
   BrowserRenderClient)` de `./server`; el cliente del navegador se genera en
   `browser-render-client.tsx` (`'use client'`). En `/framekit/render/[id]`, una
   plantilla `'static'` se renderiza ahí como Server Component dentro de
   `<main data-framekit-render-state="ready" data-framekit-render-mode="static">`
   y las demás pasan al cliente del navegador. El layout es el mismo, así que
   `<html>`, `<body>` y las hojas de estilo coinciden sin copiarlos ni leer
   manifests. `TemplateCanvas` se movió a `src/shared/` para que el servidor lo
   use (el editor lo reexporta).
3. **Sin JavaScript en la captura.** Con `renderMode: 'static'`,
   `renderTemplateImage` bloquea los scripts dentro de Chromium
   (`Network.setBlockedURLs` vía CDP) y en el manejador de rutas (por
   `resourceType`). Los scripts en línea de React siguen ejecutándose, así que
   Suspense en streaming se completa. Tras `load`, una única lectura exige el
   marcador estático y rechaza los límites de Suspense fallidos (`<!--$!-->`) o
   pendientes (`<!--$?-->`).
4. **Errores sin fallback.** Si la plantilla lanza un error, la página responde
   HTTP 500 y la API devuelve `500 render_failed`; Next deja el error con su
   stack en el registro. `framekit check` renderiza cada plantilla `'static'`
   con cada variante usando `prerenderToNodeStream` en Node e informa
   `static render failed`.
5. Se conservan `document.fonts.ready`, la decodificación de `<img>`, el
   bloqueo de red, las franjas y `Server-Timing`. `createRenderPage` y la ruta
   no cambian.

Contrato real comprobado: `useState`/`useEffect` importados directamente en una
plantilla ya rompían el build de Next en ambos modos (la ruta de imágenes carga
las plantillas como RSC). Los componentes `'use client'` salen con su estado
inicial y sin efectos; Suspense con `use(promise)` y los componentes `async`
funcionan. El CSS importado por la propia plantilla no es un caso de este modo:
el registro ya no puede importarlo en Node (`tsx`) en ningún modo.

#### Resultados medidos (2026-12-18)

**Píxeles.** Hash SHA-256 de los píxeles RAW, `'static'` frente a `'dynamic'`:
idéntico en las 9 plantillas puras (4 de Studio, incluida `qr-framekit`;
`example` del template de create-framekit en un consumidor generado desde los
tarballs; las 4 del benchmark: efectos con y sin foto de entrada, banner
7874×2362 con foto, póster 8192×8192 e infografía 1080×16000). Todas quedan en
`'static'`.

**Latencia, A/B en las mismas condiciones** (mismo build salvo `renderMode`,
20 capturas secuenciales, mediana en ms; `capture` igual en ambos: 183 y 439):

| Plantilla | Modo | load | ready | load + ready |
|---|---|---|---|---|
| OG 1200×630 | `'dynamic'` | 125 | 108 | 231 |
| OG 1200×630 | `'static'` | 98 | 10 | 105 |
| Instagram 1440×1440 | `'dynamic'` | 137 | 93 | 225 |
| Instagram 1440×1440 | `'static'` | 80 | 22 | 95 |

`load + ready` baja ~125–130 ms (−55 %), pero no llega al objetivo de <80 ms.
En estático, `load` tiene dos grupos: ~45 ms o ~100 ms. En el lento, Chromium
detiene el análisis del documento ~55 ms entre la llegada del CSS y
`DOMContentLoaded`; el servidor responde el HTML en ~10 ms y los recursos en
<1 ms (medido con curl). Queda por investigar; no depende de Node ni de la
red. Bloquear los scripts dentro de Chromium eliminó otra espera de hasta
~100 ms: el planificador de red retenía las peticiones de scripts async antes
de abortarlas.

`node tooling/bench/render-memory.mjs --skip-build` (todas las plantillas en
`'static'`, sin cerrar Brave y con la máquina recién arrancada, que hacía
`capture` un 25–30 % más lento que en la línea base): OG `load` 168 / `ready`
21, Instagram 181 / 26; en los extremos `load` + `ready` fue 190 (efectos +
foto), 280 (banner + foto), 137 (infografía), 70 (póster) y 94 (banner + póster
en paralelo), siempre menos del 5 % de su captura. La memoria no cambia de forma apreciable: el servidor queda en
~120 MB en reposo 70 s después y Chromium en 0.

### Fase 2 — Desacoplar Studio de Next (1.x, no breaking)

- Introducir un adaptador interno de navegación (`Link`, `useNavigate`,
  `usePathname`, `redirect`) en `packages/framekit/src/studio/navigation/`.
  En 1.x la implementación usa `next/link` / `next/navigation`.
- Mover la lógica de `createStudioPage`/`FrameKitStudioRoot` que lee cookies a
  funciones puras `(Request) => StudioBootstrap` en `server/access`, ya
  testeables sin Next. Las páginas de Next pasan a ser envoltorios finos.
- Resultado: ningún archivo de `studio/` ni `editor/` importa `next/*`
  directamente salvo el adaptador.

### Fase 3 — Servidor Hono + Vite (2.0, breaking)

1. **Servidor** (`packages/framekit/src/server/app.ts`): `createFrameKitServer({ templates, brands, clientDir, extend? })`
   devuelve una app Hono con las rutas de la arquitectura objetivo. `extend(app)`
   reemplaza la posibilidad de añadir rutas propias que hoy da `src/app`.
2. **Studio SPA**: entry cliente generado por codegen
   (`src/generated/framekit/studio-client.tsx` ya existe) + implementación del
   adaptador de navegación con el router elegido. Eliminar `'use client'`.
3. **Dev** (`createDevServer`): Hono + Vite en `middlewareMode` (HMR), templates
   cargadas con `vite.ssrLoadModule` para el render, mismo watcher de codegen.
4. **Build** (`framekit build`): `framekit check` → `vite build` (cliente) →
   `vite build --ssr` (entry del servidor con el registro de plantillas) →
   `.framekit/build/{client,server.js}`. Dependencias nativas
   (`sharp`, `playwright-core`, SQLite) como externas.
5. **Start**: `node .framekit/build/server.js`. Respetar `PORT`, `HOSTNAME` y
   las variables `FRAMEKIT_*` actuales sin cambios.
6. **Eliminar**: `./next` export, `next/config.ts`, `render-page.tsx`,
   `render-client.tsx`, `createRenderPage`, `createStudioPage`,
   `createLoginPage`, la protección de `/_next/hmr` en `render-image.ts`, la
   lógica de standalone en `tooling/cli/production.ts`, y la dependencia `next`.
7. **Exports nuevos**: `./server` añade `createFrameKitServer`; `./vite` exporta
   el plugin `frameKit()` para `vite.config.ts` del consumidor.

### Fase 4 — Template y Studio first-party (2.0)

- Template de `create-framekit`: borrar `src/app/`, `next.config.ts`,
  `next-env.d.ts`, `eslint-config-next`; añadir `vite.config.ts` y, opcional,
  `src/server.ts` con `extend`. Sustituir `@tailwindcss/postcss` por
  `@tailwindcss/vite`. `src/templates/**` y `src/profile.ts` **no cambian**.
- Dockerfile: copiar `.framekit/build` + `node_modules` de producción;
  `CMD ["node", ".framekit/build/server.js"]`; mantener `tini` como PID 1 y la
  instalación de `chromium --only-shell`.
- `apps/studio`: misma conversión.
- e2e (`e2e/studio.spec.ts`, `e2e/image-api.spec.ts`) sin cambios de
  expectativas; deben pasar tal cual. Si cambia una expectativa, es una
  regresión a justificar.

### Fase 5 — Documentación y release

- `CHANGELOG.md`: entradas **BREAKING** para ambos paquetes.
- Guía `apps/docs/src/content/docs/{en,es}/users/migrations/v1-to-v2.md`:
  versiones origen/destino, pasos (borrar `src/app` y config de Next, añadir
  `vite.config.ts`, mover rutas propias a `extend`, actualizar Dockerfile),
  verificación (`framekit check`, `framekit build`, captura de prueba) y
  rollback (volver a `@mauriciodmo/framekit@1`; la base SQLite no cambia de
  esquema).
- Actualizar `Docs/skills/` (no las copias sincronizadas) y `AGENTS.md`.
- Validar tarballs con `fk-release` y la prueba de consumidor generado.
- Versiones: `@mauriciodmo/framekit` 2.0.0 y `@mauriciodmo/create-framekit`
  siguiente major.

## Riesgos y decisiones abiertas

- **Rutas propias del consumidor**: hoy pueden añadir páginas Next en
  `src/app`. `extend(app)` cubre API/rutas de servidor; páginas React propias
  requieren decidir si la SPA las admite (p. ej. `src/routes/`). Decidir antes
  de Fase 3.
- **CSS de plantillas en el render**: clases de Tailwind usadas en plantillas
  deben estar en el CSS compilado. Hoy ocurre igual; añadir prueba que lo cubra.
- **Viewport-relative CSS** en capturas por tiles: sin cambios respecto a hoy.
- **Seguridad**: mantener bloqueo de navegación y de red en Chromium, cookies
  `HttpOnly`/`SameSite` y CSRF que ya resuelve `server/access/http`. El render
  sin URL elimina la superficie del token de ruta.
- **Router**: TanStack Router (más features, más peso) vs router propio
  (~100 líneas, suficiente para 2 rutas). Recomendación: router propio.
- **Criterio de abandono**: si la Fase 0 + Fase 1 muestran que Next aporta
  < 100 MB del total en reposo, reevaluar si la Fase 3 compensa el breaking
  change.
