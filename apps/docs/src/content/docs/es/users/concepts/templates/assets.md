---
title: Recursos de plantilla
description: Añade imágenes de plantilla que FrameKit pueda descubrir, nómbralas para todas las variantes o para una sola y comprende las URL de recursos generadas.
sidebar:
  order: 5
---

Las imágenes locales de una plantilla viven directamente en un directorio `assets` junto a `template.tsx`. Un archivo equivale a un valor de imagen escrito en el código:

| Archivo | Valor equivalente en el código | Se aplica a |
| --- | --- | --- |
| `assets/<key>.<ext>` | el `defaultValue` del campo | todas las variantes |
| `assets/<key>.<variant>.<ext>` | `content.<variant>.<key>` | solo esa variante |

```text
src/templates/social-card/
├── assets/
│   ├── logo.svg
│   ├── hero.webp
│   └── hero.moon.webp
└── template.tsx
```

Para un campo de imagen llamado `hero`, `assets/hero.webp` es el valor predeterminado de todas las variantes y `assets/hero.moon.webp` se aplica solo a la variante `moon`. `logo.svg` proporciona el campo `logo` para todas las variantes.

## Reglas de descubrimiento de recursos

FrameKit analiza los archivos ubicados directamente en `assets`. Se omiten las entradas ocultas. Las extensiones de imagen compatibles son `.avif`, `.gif`, `.jpeg`, `.jpg`, `.png`, `.svg` y `.webp`. Los nombres de los recursos deben coincidir con `[A-Za-z0-9][A-Za-z0-9._-]*`, y dos archivos no pueden ocupar el mismo hueco: `hero.png` y `hero.webp`, o `hero.moon.png` y `hero.moon.webp`, se rechazan como duplicados.

La convención de nombres es `<fieldKey>.<ext>` o `<fieldKey>.<variant>.<ext>`, donde el nombre de la variante coincide con `[A-Za-z0-9][A-Za-z0-9_-]*`. Un archivo de variante no crea una variante de plantilla; solo se aplica cuando `content` declara esa variante. La convención solo funciona con claves de campo sin punto; para cualquier otra clave, haz referencia al archivo de forma explícita.

## Hacer referencia a un archivo de forma explícita

Los valores de `defaultValue` y de `content` pueden apuntar a un archivo de la plantilla con una ruta relativa a la plantilla `./assets/<file>`. Un archivo referenciado así puede tener cualquier nombre de recurso válido:

```tsx
fields: {
  logo: field.image({ label: 'Logo', defaultValue: './assets/logo.svg' }),
  hero: field.image({ label: 'Hero image' })
},
content: {
  moon: { hero: './assets/hero-moon-night.webp' },
  fjord: {}
}
```

`framekit check` falla cuando una referencia `./` no empieza por `./assets/` o el archivo no existe.

Un valor de imagen se interpreta según su prefijo:

| Valor | Significado |
| --- | --- |
| `./assets/logo.svg` | Un archivo de la plantilla. Se copia a la salida pública y `framekit check` lo valida. |
| `/assets/logos/brand.svg` | Una ruta pública relativa a la raíz, como un archivo del directorio `public/` del proyecto. |
| `https://cdn.example.com/hero.png` | Una URL remota. La API de renderizado solo la acepta cuando su host figura en `FRAMEKIT_ALLOWED_IMAGE_HOSTS`. |

## Imágenes públicas

Los archivos de `public` no se analizan en el manifiesto de recursos de la plantilla. Haz referencia a ellos con una URL relativa a la raíz desde un valor predeterminado del campo o un valor de contenido:

```tsx
logo: field.image({
  label: 'Brand logo',
  defaultValue: '/assets/logos/brand.svg'
})
```

## Orden de resolución

Los valores de imagen se resuelven con la misma precedencia que los demás campos. Gana la primera fuente que proporciona un valor:

1. una edición de la sesión actual de Studio o de los `data` de la solicitud de renderizado;
2. `content[variant][key]`;
3. el archivo de variante `assets/<key>.<variant>.<ext>`;
4. el `defaultValue` del campo;
5. el archivo predeterminado `assets/<key>.<ext>`;
6. si no, una cadena vacía.

Cuando un valor en el código y un archivo ocupan el mismo hueco, gana el valor del código y `framekit check` advierte del conflicto. Elimina el valor del código para usar el archivo, o elimina el archivo. Consulta [contenido y variantes](/es/users/concepts/templates/content-and-variants) y [usar recursos de imagen](/es/users/guides/use-image-assets).

## Manifiesto generado

El generador copia los archivos de plantilla descubiertos en `public/framekit/templates/<slug>/` y crea un `TemplateAssetManifest` con esta forma:

```ts
{
  common: {
    logo: '/framekit/templates/social-card/logo.svg',
    hero: '/framekit/templates/social-card/hero.webp'
  },
  variants: {
    moon: {
      hero: '/framekit/templates/social-card/hero.moon.webp'
    }
  },
  files: {
    'assets/logo.svg': '/framekit/templates/social-card/logo.svg',
    'assets/hero.webp': '/framekit/templates/social-card/hero.webp',
    'assets/hero.moon.webp': '/framekit/templates/social-card/hero.moon.webp'
  }
}
```

`common` asigna los archivos predeterminados por clave de campo, `variants` asigna los archivos de variante por variante y clave de campo, y `files` asigna cada ruta de recurso de la plantilla a su URL pública. La URL generada es `/framekit/templates/<slug>/<file>`. El código de renderizado no necesita el manifiesto: cada campo de imagen de `data` ya contiene la URL resuelta para la variante seleccionada. La prop de renderizado `assets` está obsoleta.

## Estructura obsoleta

La estructura de 1.x, `assets/common/<key>.<ext>` para todas las variantes y `assets/<variant>/<key>.<ext>` para una variante, sigue funcionando, pero `framekit check` muestra una advertencia por cada archivo. Ejecuta `framekit migrate-assets` para renombrar `common/hero.png` como `hero.png` y `moon/hero.webp` como `hero.moon.webp`. El comando elimina las carpetas que quedan vacías y no mueve nada si algún destino ya existe.

La opción `scope` de `field.image` también está obsoleta. Se sigue respetando: `scope: 'common'` ignora los archivos de variante. En su lugar, nombra el archivo `<key>.<ext>` para todas las variantes o `<key>.<variant>.<ext>` para una variante. Consulta la [guía de migración de 1.1 a 2.0](/es/users/migrations/v11-to-v20).
