---
title: Referencia de plantillas
description: Consulta la definición actual de plantillas de FrameKit, los campos, las variantes, los recursos, el renderizado y los contratos de validación.
sidebar:
  order: 1
---

Este es el contrato público actual de las plantillas. Importa los constructores y tipos de plantillas desde `@mauriciodmo/framekit`.

## Definición

```tsx
import { defineTemplate, field } from '@mauriciodmo/framekit'

export default defineTemplate({
  meta: { title: 'Square promotion' },
  width: 1200,
  height: 630,
  fields: {
    title: field.text({ label: 'Title' })
  },
  variants: {
    default: 'en',
    labels: { en: 'English' }
  },
  content: {
    en: { title: 'Hello' }
  },
  render ({ data, variant, width, height }) {
    return <article style={{ width, height }}>{data.title} ({variant})</article>
  }
})
```

Las claves de nivel superior aceptadas son `meta`, `width`, `height`, `fields`, `variants`, `content`, `renderMode` y `render`. Las propiedades no compatibles se rechazan. `meta` y `variants` son obligatorias. `content` debe tener al menos una entrada y `render` debe ser una función. `renderMode` es opcional; consulta [modo de render](#modo-de-render).

### Metadatos

`meta.title` es obligatorio y debe ser una cadena no vacía. Las únicas claves de metadatos opcionales son:

- `description`, una cadena que describe la plantilla;
- `marketingDescription`, una cadena que describe el objetivo de comunicación; y
- `tags`, un array de cadenas.

El nombre del directorio no es un valor alternativo para los metadatos. Un `meta.title` no válido o ausente hace que falle la validación.

### Dimensiones

`width` y `height` deben ser enteros positivos y finitos. Definen el tamaño fijo de salida y se pasan a `render` como valores tipados.

#### Evita medidas relativas al viewport

Dimensiona y posiciona el diseño a partir de `width` y `height`, de porcentajes del lienzo o de valores fijos en píxeles. No se recomiendan las medidas relativas al viewport: `vh`, `vw`, `dvh`, `svh`, `lvh`, `vmin`, `vmax`, las clases de Tailwind `h-screen`, `min-h-screen` y `w-screen`, `position: fixed`, `bg-fixed` ni `window.innerWidth`/`innerHeight`.

El viewport nunca está garantizado que coincida con el lienzo. La vista previa de Studio usa la ventana del editor, y las exportaciones de imagen de más de 4 megapíxeles (4.194.304 píxeles, por ejemplo 3840×2160) se capturan por franjas cuyo viewport cubre solo una parte del lienzo. En esos casos `100vh` mide la franja y no el lienzo, y los elementos fijos se repiten o se desplazan entre franjas.

```tsx
// No recomendado: depende del viewport
<article className="h-screen w-screen">…</article>

// Recomendado: depende solo del lienzo
<article style={{ width, height }}>…</article>
```

## Contenido y variantes

`content` es un registro no vacío de claves arbitrarias propias de la plantilla. Cada entrada es un registro parcial de valores de `fields`; las claves de campo desconocidas no son válidas. `variants.default` es una cadena no vacía obligatoria y debe nombrar una entrada de contenido. `variants.labels` es opcional y cada clave debe nombrar una entrada de contenido con una etiqueta de cadena no vacía.

Las claves no están restringidas a códigos de idioma. `language`, `en` y `es` no tienen semántica reservada en las plantillas. Una plantilla puede usarlas como claves normales de campo o variante, o elegir nombres como `moon`, `fjord`, `desktop` o `variant-a`.

En el momento del renderizado, los valores se aplican en este orden:

1. valores predeterminados de los campos;
2. valores de `content[variant]`; después
3. ediciones del usuario.

Los campos de imagen también usan los archivos de recursos de la plantilla. El orden para imágenes es edición, `content[variant][key]`, `assets/<key>.<variant>.<ext>`, `defaultValue`, `assets/<key>.<ext>` y, por último, `''`; consulta [Recursos](#recursos).

Los campos de cadena sin un valor predeterminado comienzan como `''`, los booleanos sin un valor predeterminado comienzan como `false` y los campos numéricos requieren un valor predeterminado numérico finito. Los valores proporcionados por el contenido o las ediciones ya deben coincidir con el tipo de tiempo de ejecución del campo.

Usa las funciones auxiliares públicas al resolver datos mediante programación:

```tsx
import { getDefaultValues, getVariants, resolveTemplateData } from '@mauriciodmo/framekit'
import type { TemplateDefinition } from '@mauriciodmo/framekit'

declare const definition: TemplateDefinition

const defaults = getDefaultValues(definition.fields)
const variants = getVariants(definition)
const data = resolveTemplateData(definition, variants[0], {})
```

`resolveTemplateData` rechaza una variante desconocida, una clave de campo desconocida, un objeto de ediciones que no sea plano o un valor con el tipo de tiempo de ejecución incorrecto.

## Campos

La propiedad de la definición se llama `fields`; el espacio de nombres público del constructor es singular, `field`. Los seis tipos son `text`, `number`, `boolean`, `choice`, `color` e `image`.

### Campos de cadena compartidos

Los campos de texto, color e imagen aceptan `label`, `defaultValue` de cadena opcional y `required` opcional. Los campos de texto y color también aceptan `placeholder` opcional; los de imagen no. Son obligatorios de forma predeterminada. `required: false` permite una cadena vacía. Un valor obligatorio vacío se comprueba después de recortarlo.

### `text`

`field.text` conserva los saltos de línea. `minLength` y `maxLength` opcionales deben ser enteros finitos no negativos, y `minLength` no puede superar `maxLength`. La validación de datos mide la longitud antes de recortar.

```tsx
field.text({
  label: 'Description',
  placeholder: 'Write something...',
  minLength: 1,
  maxLength: 240
})
```

### `number`

`field.number` requiere un `defaultValue` numérico finito y no acepta `required`. También acepta un `placeholder` de cadena opcional. `min` y `max` opcionales son límites finitos y deben estar ordenados cuando ambos están presentes. `step` es finito y positivo, y su valor predeterminado es `1`. `control` es `'input'` de forma predeterminada o `'slider'` para un control de rango nativo. Los campos slider requieren límites `min` y `max` finitos explícitos.

Los valores predeterminados numéricos, los valores del contenido, las ediciones, los datos resueltos y las props de renderizado deben ser números finitos. Las cadenas numéricas se rechazan. Los valores deben cumplir los límites y el step declarados. El `placeholder` se pasa a la entrada numérica nativa; el control slider no muestra un placeholder.

```tsx
field.number({
  label: 'Opacity',
  defaultValue: 100,
  min: 0,
  max: 100,
  step: 1,
  control: 'slider'
})
```

### `boolean`

`field.boolean` acepta `label` y un `defaultValue` booleano opcional. El valor predeterminado es `false`. Los valores booleanos no se convierten desde cadenas o números.

```tsx
field.boolean({ label: 'Show logo', defaultValue: true })
```

### `choice`

`field.choice` requiere un array `options` ordenado y no vacío. Cada opción tiene un `value` de cadena único y no vacío y un `label` de cadena no vacío; `defaultValue` debe coincidir con un valor de opción. Los campos choice no aceptan `required`, `control` ni `step`; los valores no se recortan ni se convierten.

```tsx
field.choice({
  label: 'Alignment',
  options: [
    { value: 'left', label: 'Left' },
    { value: 'center', label: 'Center' },
    { value: 'right', label: 'Right' }
  ],
  defaultValue: 'center'
})
```

### `color`

La validación de datos recorta la cadena enviada antes de comprobarla. Después de recortarlos, los valores de color no vacíos deben coincidir con el formato hexadecimal de seis dígitos `#RRGGBB`, sin distinguir mayúsculas y minúsculas.

```tsx
field.color({ label: 'Background color', defaultValue: '#173d31' })
```

### `image`

`field.image` acepta `label`, `defaultValue` y `required`. Pasar `placeholder` es un error de TypeScript. El valor es una cadena de URL del navegador después de la resolución. Los valores de `defaultValue` y de `content` pueden ser:

- un archivo relativo a la plantilla como `./assets/logo.svg`, que debe empezar por `./assets/` y existir;
- una ruta pública relativa a la raíz como `/assets/logos/brand.svg`; o
- una URL remota. La API de renderizado solo la descarga cuando su host figura en `FRAMEKIT_ALLOWED_IMAGE_HOSTS`.

```tsx
field.image({ label: 'Hero image' })
field.image({ label: 'Logo', defaultValue: './assets/logo.svg' })
```

`scope: 'common' | 'variant'` está obsoleto. Se sigue respetando, y `scope: 'common'` ignora los archivos de variante, pero `framekit check` muestra una advertencia. En su lugar, nombra el archivo.

## Recursos

Las imágenes locales de la plantilla son archivos directos en `assets/` junto a `template.tsx`. Las extensiones compatibles son `.avif`, `.gif`, `.jpeg`, `.jpg`, `.png`, `.svg` y `.webp`. Los nombres de recursos deben coincidir con `[A-Za-z0-9][A-Za-z0-9._-]*`. Para una clave de campo sin punto:

- `assets/<key>.<ext>` equivale al `defaultValue` del campo y se aplica a todas las variantes;
- `assets/<key>.<variant>.<ext>` equivale a `content.<variant>.<key>`. El nombre de la variante coincide con `[A-Za-z0-9][A-Za-z0-9_-]*`.

Un valor en el código gana sobre un archivo en la misma posición. Los archivos referenciados desde el código con `./assets/<file>` pueden usar cualquier nombre válido. Las URL públicas generadas tienen la forma `/framekit/templates/<slug>/<file>`. Los archivos públicos no se escanean y pueden referenciarse con valores relativos a la raíz como `/assets/logos/brand.svg`.

La estructura obsoleta `assets/common/<key>.<ext>` y `assets/<variant>/<key>.<ext>` se sigue leyendo. Muévela con `framekit migrate-assets`.

La forma pública de `TemplateAssetManifest` es:

```ts
interface TemplateAssetManifest {
  /** Archivos predeterminados por clave de campo. */
  common: Record<string, string>
  /** Archivos de variante por variante y clave de campo. */
  variants: Record<string, Record<string, string>>
  /** Cada archivo de recursos de la plantilla por ruta relativa, como `assets/hero.en.webp`. */
  files?: Record<string, string>
}
```

## Props de renderizado

`render` recibe `TemplateRenderProps`, que contiene únicamente:

- `data`, inferido a partir de los campos declarados;
- `assets`, el manifiesto generado. Está obsoleto: los campos de imagen de `data` ya contienen la URL resuelta para la variante seleccionada;
- `variant`, una de las claves de contenido;
- `width`, el ancho de la definición; y
- `height`, el alto de la definición.

```tsx
import type { TemplateRenderProps } from '@mauriciodmo/framekit'

type Props = TemplateRenderProps
```

El renderizador devuelve un nodo de React y debe usar las dimensiones fijas proporcionadas para su lienzo de salida. No recibe descriptores de campos, ediciones ni el estado de localización.

## Modo de render

`renderMode` controla cómo se captura la plantilla al exportar imágenes. Acepta `'static'` o `'dynamic'`. Si se omite, el modo es `'dynamic'`. La vista previa del editor de Studio siempre renderiza en el navegador, sea cual sea el modo.

```tsx
export default defineTemplate({
  meta: { title: 'Promoción cuadrada' },
  width: 1080,
  height: 1080,
  renderMode: 'static',
  fields: { title: field.text({ label: 'Título' }) },
  variants: { default: 'es' },
  content: { es: { title: 'Hola' } },
  render ({ data, width, height }) {
    return <article style={{ width, height }}>{data.title}</article>
  }
})
```

| Modo | Cómo se captura una exportación | Elígelo cuando |
| --- | --- | --- |
| `'dynamic'` (por defecto) | El navegador de captura carga la página de render con su JavaScript, monta la plantilla, ejecuta sus efectos y después la captura. | La plantilla mide, dibuja o carga algo en el navegador, o todavía no has comprobado que sea pura. |
| `'static'` | El servidor renderiza la plantilla una vez como React Server Component. El navegador de captura carga ese HTML sin JavaScript y solo aplica el CSS, carga fuentes e imágenes y la captura. Una exportación normal (1200×630 o 1440×1440) tarda unos 120 ms menos. | `render` es una función pura de sus props. |

FrameKit nunca elige ni cambia el modo por su cuenta. Como el valor por defecto es `'dynamic'`, actualizar FrameKit no cambia la imagen de ninguna plantilla existente.

### Contrato de `'static'`

`render` debe ser una función pura de `data`, `assets`, `variant`, `width` y `height`, con estilos de clases de Tailwind, `style` o el CSS global del proyecto. React la ejecuta una sola vez en el servidor, sin DOM. La página conserva el mismo documento, los mismos estilos de `<html>` y `<body>` y las mismas hojas de estilo que una captura dinámica, así que una plantilla pura produce píxeles idénticos en ambos modos.

Funciona en una plantilla estática:

- Clases de Tailwind, incluidos los tokens de `@theme`, `style` y variables CSS.
- `<img>`, `url()` en CSS, SVG en línea y fuentes declaradas con `@font-face`.
- `useMemo`, `useId`, `use(promise)`, `lazy`, componentes asíncronos y `<Suspense>`. La captura espera a que termine cada límite de Suspense.
- Componentes de cliente (`'use client'`), que se renderizan con su estado inicial. Sus efectos nunca se ejecutan.
- `QRCode` de `@mauriciodmo/framekit/qr`, que genera su SVG de forma síncrona.

La ruta de imágenes del servidor también carga los módulos de plantilla, y ahí se aplican las reglas de React Server Components. Importar `useState`, `useEffect` u otros hooks exclusivos del cliente directamente en un archivo de plantilla hace fallar el build de Next.js en cualquiera de los dos modos; mueve ese código a un componente `'use client'`.

Estas plantillas deben quedarse en `'dynamic'`:

| Falla con un error en el servidor | Sale distinta, sin error |
| --- | --- |
| Usar `window`, `document`, `navigator`, `localStorage`, `matchMedia` o `canvas` al renderizar o al importar | Ajustar texto midiéndolo en `useLayoutEffect` o `useEffect` (`react-textfit`, `use-fit-text`) |
| Librerías que tocan el DOM al importarse | Dibujar en un `<canvas>` en un efecto (Chart.js, ECharts, `QRCodeCanvas`) |
| `useSyncExternalStore` sin `getServerSnapshot` | Estado calculado, o datos cargados, en un efecto |
| | Posicionar elementos con `getBoundingClientRect` |
| | CSS-in-JS que inyecta estilos en el navegador (styled-components, Emotion sin SSR) |
| | Fuentes cargadas por JavaScript (`FontFace`, webfontloader) |

### Errores

No hay fallback automático. Si una plantilla estática lanza un error al renderizarse en el servidor, la exportación responde `500 render_failed` y la causa queda en el registro del servidor. Cambiar de modo en silencio ocultaría el error.

`framekit check`, y por tanto `framekit build`, renderiza en el servidor cada plantilla estática con cada variante de contenido, sin navegador, así que los errores al renderizar aparecen antes de desplegar. Las diferencias que no lanzan errores no se detectan; compara una exportación en ambos modos antes de declarar una plantilla `'static'`.

## Descubrimiento y registro generado

Las plantillas se descubren recursivamente debajo de `src/templates/`. Se omiten los directorios ocultos y los directorios cuyo nombre comienza por `_`. Los demás segmentos deben coincidir con `^[a-z0-9]+(?:-[a-z0-9]+)*$`. Un directorio que contiene `template.tsx` es un límite de plantilla. Su ruta separada por barras se convierte en `slug`, y las plantillas descubiertas se ordenan por `slug`.

La generación escribe `src/generated/framekit/templates.ts` y copia los archivos de imagen descubiertos en `public/framekit/templates/`. Cada `TemplateRegistryEntry` contiene:

```ts
import type { TemplateAssetManifest, TemplateDefinition, TemplateMeta, TemplateVariants } from '@mauriciodmo/framekit'

interface TemplateRegistryEntry {
  slug: string
  segments: string[]
  meta: TemplateMeta
  width: number
  height: number
  variants: TemplateVariants
  variantKeys: string[]
  assets: TemplateAssetManifest
  load: () => Promise<{ default: TemplateDefinition }>
}
```

La función `load` es diferida. Los archivos de registro generados son desechables y no deben editarse manualmente.

## Validación

`defineTemplate` ejecuta la validación de la definición. `validateTemplateDefinition` comprueba la forma de nivel superior, los metadatos, las dimensiones, los campos, las variantes, el contenido, los tipos de campo, los límites y pasos numéricos y la función de renderizado. `validateTemplateData` comprueba los valores resueltos.

La validación de datos informa de códigos de error estructurados en lugar de cadenas localizadas:

```ts
import { validateTemplateData } from '@mauriciodmo/framekit'
import type { TemplateDefinition } from '@mauriciodmo/framekit'

declare const definition: TemplateDefinition
declare const data: Record<string, string | number | boolean>

const errors = validateTemplateData(definition, data)
```

Los códigos incluyen `required`, `invalid_number`, `number_too_small`, `number_too_large`, `invalid_step`, `text_too_short`, `text_too_long`, `invalid_color`, `invalid_choice` e `invalid_boolean`.

La comprobación de la CLI valida cada plantilla descubierta y cada variante de contenido:

```bash
pnpm framekit check
```

Primero genera, resuelve cada variante sin ediciones y valida los datos resueltos. En las plantillas con `renderMode: 'static'`, además renderiza cada variante en el servidor e informa `static render failed` con el mensaje de error cuando el render falla. La comprobación también informa diagnósticos de los recursos de imagen. Falla cuando una referencia de imagen `./` no empieza por `./assets/` o nombra un archivo que no existe. Advierte sobre la estructura de recursos obsoleta, el `scope` obsoleto, los archivos que no coinciden con ningún campo de imagen, los archivos de un campo que no es de imagen o de una variante desconocida, los archivos de variante ignorados por `scope: 'common'`, los archivos no referenciados fuera de la convención de nombres y los valores del código que reemplazan un archivo. `pnpm framekit dev`, `pnpm framekit check` y `pnpm framekit build` generan automáticamente. `pnpm framekit start` lee los artefactos de compilación existentes y no genera.
