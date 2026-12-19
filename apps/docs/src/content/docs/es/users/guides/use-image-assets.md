---
title: Usar recursos de imagen
description: Añade imágenes predeterminadas, de variante, referenciadas y públicas a una plantilla de FrameKit.
sidebar:
  order: 3
---

Usa `field.image` para un valor de imagen. Las imágenes locales de la plantilla deben estar directamente en el directorio `assets` de la plantilla, junto a `template.tsx`.

```text
src/templates/social-card/
├── assets/
│   ├── logo.svg
│   ├── hero.webp
│   └── hero.moon.webp
└── template.tsx
```

## Nombra los archivos como el campo

El nombre del archivo le indica a FrameKit qué campo y qué variante completa:

- `assets/<key>.<ext>` es la imagen predeterminada de todas las variantes, como un `defaultValue`;
- `assets/<key>.<variant>.<ext>` se aplica solo a esa variante, como `content.<variant>.<key>`.

```tsx
fields: {
  hero: field.image({ label: 'Hero image' }),
  logo: field.image({ label: 'Logo' })
}
```

Para los campos anteriores, `assets/logo.svg` y `assets/hero.webp` se aplican a todas las variantes, y `assets/hero.moon.webp` reemplaza el hero solo en la variante `moon`. La parte de variante del nombre debe coincidir con una variante declarada en `content`.

## Hacer referencia a un archivo desde el código

Usa una ruta relativa a la plantilla `./assets/<file>` cuando un archivo no deba seguir la convención de nombres, o cuando prefieras ver el origen en la definición:

```tsx
fields: {
  logo: field.image({ label: 'Logo', defaultValue: './assets/brand-mark.svg' })
},
content: {
  moon: { hero: './assets/hero-moon-night.webp' }
}
```

`framekit check` falla si un archivo referenciado no existe o si la ruta no empieza por `./assets/`.

## Entender qué imagen gana

Los valores de imagen siguen la misma precedencia que los demás campos: una edición de Studio o de la API, luego `content[variant][key]`, luego el archivo de variante, luego `defaultValue` y luego el archivo predeterminado. Por tanto, un valor en el código gana sobre un archivo en la misma posición. Si existen ambos, `framekit check` muestra una advertencia, por ejemplo:

```text
src/templates/social-card/template.tsx: advertencia: content.moon.hero y assets/hero.moon.webp definen la misma imagen; se usa content.moon.hero
```

Elimina el valor de `content` para usar el archivo, o elimina el archivo.

## Usar una imagen pública

Los archivos dentro de `public` no forman parte del escaneo de assets de la plantilla. Haz referencia a ellos con una URL relativa a la raíz en `defaultValue` o en el contenido:

```tsx
logo: field.image({
  label: 'Brand logo',
  defaultValue: '/assets/logos/brand.svg'
})
```

## Leer la imagen al renderizar

Cada campo de imagen de `data` ya contiene la URL resuelta para la variante seleccionada:

```tsx
render({ data, width, height }) {
  return <img src={data.hero} alt='' style={{ width, height }} />
}
```

La prop de renderizado `assets` está obsoleta; no leas `assets.common` ni `assets.variants` para elegir una imagen.

## Validar y regenerar

Regenera después de añadir, renombrar o eliminar archivos y luego revisa el proyecto:

```bash
pnpm framekit generate
pnpm framekit check
```

`framekit check` también advierte sobre archivos que no coinciden con ningún campo de imagen (y sugiere la clave de campo más parecida), archivos para una variante que no existe, archivos nombrados como un campo que no es de imagen, archivos no referenciados que no siguen la convención y la estructura obsoleta `assets/common/` y `assets/<variant>/`. Ejecuta `pnpm framekit migrate-assets` para mover los archivos obsoletos a la estructura plana.

No edites el manifiesto generado ni los archivos copiados. Consulta [recursos de plantilla](/es/users/concepts/templates/assets) y la [referencia de plantillas](/es/users/reference/template) para conocer el contrato del manifiesto y de la URL generada.
