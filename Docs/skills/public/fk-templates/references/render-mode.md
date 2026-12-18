# Render Mode

`renderMode` in `defineTemplate` decides how PNG exports capture a template. It does not affect Studio's editor preview, which always renders in the browser.

| Mode | What happens on export |
| --- | --- |
| `'dynamic'` (default when omitted) | The capture browser loads the render page with JavaScript, mounts the template, runs effects, then captures. Works for any template. |
| `'static'` | The server renders the template once as a React Server Component; the browser loads that HTML without JavaScript and only applies CSS, loads fonts and images, and captures. About 120 ms faster per normal export. |

FrameKit never picks or switches the mode. You decide it per template.

## Decide

Choose `'static'` when every one of these holds for the template **and every component it renders** (including `src/brand` components and third-party libraries):

- the output depends only on `data`, `assets`, `variant`, `width`, and `height`;
- styling comes from Tailwind classes, `style`, CSS variables, or the project's global CSS;
- images are `<img>`, CSS `url()`, or inline SVG, and fonts come from `@font-face`;
- it uses only render-time React: plain components, `useMemo`, `useId`, `use(promise)`, `lazy`, async components, `<Suspense>`, `Markdown`, and `QRCode` from `@mauriciodmo/framekit/qr`;
- any `'use client'` component looks right with its initial state alone, because its effects never run.

Choose `'dynamic'` (or omit `renderMode`) when anything:

- reads `window`, `document`, `navigator`, `localStorage`, `matchMedia`, or `canvas`, or imports a library that touches the DOM;
- measures layout (`useLayoutEffect`, `useEffect`, `getBoundingClientRect`, `react-textfit`, `use-fit-text`);
- draws on `<canvas>` (Chart.js, ECharts, `QRCodeCanvas`) or computes state or loads data in an effect;
- relies on browser-injected CSS-in-JS (styled-components, Emotion without SSR) or fonts loaded by JavaScript (`FontFace`, webfontloader);
- uses `useSyncExternalStore` without `getServerSnapshot`;
- comes from a library whose server behavior you have not checked.

When unsure, use `'dynamic'`: it is always correct, only slower.

## Apply

- New template that passes the checklist: declare `renderMode: 'static'` next to `width` and `height`.
- Existing template: keep its mode unless you are asked to optimize it. Before switching to `'static'`, run `framekit check` and export the same content in both modes; the PNGs must be identical.
- Adding an effect, measurement, canvas, or browser API to a static template: switch it to `'dynamic'` in the same change and say why.
- Never import `useState`, `useEffect`, or other client-only hooks directly in a template file: the server's image route loads templates under React Server Components rules, so the Next.js build fails in either mode. Put that code in a `'use client'` component and then decide the mode with the checklist above.

## Errors

- There is no fallback. A static template that throws on the server makes the export return `500 render_failed`; the cause is in the server log. Fix the cause; switch to `'dynamic'` only if the template genuinely needs the browser, and state that change.
- `framekit check` (and `framekit build`) renders every static template with each content variant and reports `<path>: content.<variant>: static render failed: <message>`.
- Visual differences that do not throw are not detected automatically. Compare exports in both modes when declaring `'static'`.
- `renderMode` accepts only `'static'` or `'dynamic'`; any other value fails validation with `renderMode must be "static" or "dynamic"`.
