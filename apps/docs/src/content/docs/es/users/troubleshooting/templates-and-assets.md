---
title: Solución de problemas de plantillas y recursos
description: Diagnostica problemas de descubrimiento y definición de plantillas y de recursos de imagen.
sidebar:
  order: 3
---

## No se encuentran plantillas

**Síntoma:** La generación indica que no se encontraron plantillas o Studio muestra un catálogo de plantillas vacío.

**Causa probable:** Falta `src/templates/`, está vacío o no contiene ningún directorio con un archivo `template.tsx`.

**Comprobación:** Confirma que `src/templates/` existe y contiene al menos un directorio de plantilla con un `template.tsx` cuya exportación predeterminada sea la definición de la plantilla.

**Solución:** Añade una plantilla válida en `src/templates/` y ejecuta:

```bash
pnpm framekit check
pnpm framekit generate
```

Consulta [Crea tu primera plantilla](/es/users/getting-started/first-template) y la [referencia de plantillas](/es/users/reference/template).

## La generación informa de un segmento de ruta no válido

**Síntoma:** La generación informa de un segmento de plantilla o de directorio de marca no válido.

**Causa probable:** El nombre de un directorio descubierto no está en kebab-case en minúsculas. Los segmentos válidos contienen letras minúsculas, números y guiones simples entre ellos. Los directorios que comienzan por `.` o `_` se ignoran.

**Comprobación:** Inspecciona todos los directorios que puedan descubrirse bajo `src/templates/` o `src/brand/`.

**Solución:** Cambia el nombre del directorio problemático, por ejemplo, de `Hero-Section` a `hero-section`, y vuelve a ejecutar `pnpm framekit generate`.

## La validación de la plantilla falla

**Síntoma:** `pnpm framekit check` o `pnpm framekit build` informa de un error de definición o de contenido de la plantilla.

**Causa probable:** La definición, los valores de los campos, las claves de variante o el contenido resuelto no cumplen el contrato de la plantilla.

**Comprobación:** Ejecuta `pnpm framekit check` y usa la ruta de la plantilla y la regla indicadas para identificar el valor no válido.

**Solución:** Corrige la definición de origen o la variante de contenido y ejecuta `pnpm framekit check`, seguido de `pnpm framekit generate` cuando hayan cambiado los archivos descubiertos. Usa [Campos de plantilla](/es/users/concepts/templates/fields) y [Contenido y variantes](/es/users/concepts/templates/content-and-variants).

## Falta un recurso de plantilla o no cambia

**Síntoma:** Un campo de imagen no puede mostrar un recurso, o Studio sigue mostrando un archivo anterior.

**Causa probable:** El archivo no está directamente en `assets/`, su nombre no coincide con una clave de campo de imagen o con una variante declarada, tiene un nombre de archivo o una extensión no compatibles, un valor en el código de `content` o `defaultValue` tiene prioridad sobre él o no se ha actualizado la salida generada.

**Comprobación:** Ejecuta `pnpm framekit check` y lee sus líneas `advertencia:` de la plantilla. Nombra el archivo `assets/<key>.<ext>` para todas las variantes o `assets/<key>.<variant>.<ext>` para una variante, o haz referencia a él desde el código con `./assets/<file>`. Los nombres de variante deben comenzar por una letra o un número y pueden contener letras, números, `_` o `-`. Los nombres de archivo de los recursos deben comenzar por una letra o un número y pueden contener letras, números, `.`, `_` o `-`; las extensiones de imagen descubiertas compatibles son `.avif`, `.gif`, `.jpeg`, `.jpg`, `.png`, `.svg` y `.webp`, sin distinguir mayúsculas y minúsculas. En Studio, el **Origen** del campo de imagen muestra qué valor se está usando.

**Solución:** Mueve o cambia el nombre del archivo de origen, o elimina el valor del código que lo reemplaza, y ejecuta:

```bash
pnpm framekit generate
```

No edites `src/generated/framekit/` ni `public/framekit/`. Consulta [Usar recursos de imagen](/es/users/guides/use-image-assets).

## Un directorio de recursos informa de duplicados o subdirectorios

**Síntoma:** La generación informa de recursos duplicados o indica que los recursos no pueden tener subdirectorios.

**Causa probable:** Dos archivos de imagen ocupan el mismo hueco, como `hero.png` y `hero.webp`, o `hero.en.png` y `assets/en/hero.webp` en la estructura obsoleta; o un recurso se colocó en un directorio anidado.

**Comprobación:** Compara los nombres de archivo después de quitar sus extensiones. La generación nombra los dos archivos en conflicto.

**Solución:** Conserva un archivo por hueco directamente dentro de `assets/`, elimina o cambia el nombre del duplicado y vuelve a ejecutar `pnpm framekit generate`.

## `framekit check` informa errores o advertencias de recursos de imagen

**Síntoma:** `pnpm framekit check` imprime líneas como `src/templates/social-card/template.tsx: fields.logo.defaultValue: './assets/logo.svg' no existe` o `... advertencia: assets/common/logo.svg usa la estructura obsoleta`.

**Causa probable:** Un valor de imagen hace referencia a un archivo que no existe o a una ruta fuera de `./assets/`, o la plantilla todavía usa la estructura de recursos obsoleta, el `scope` obsoleto, un archivo mal nombrado o un valor en el código y un archivo para la misma imagen.

**Comprobación:** Lee la ruta de la plantilla y el campo, archivo o ubicación en el código de cada línea. Los errores hacen fallar la comprobación; las líneas con `advertencia:` son advertencias.

**Solución:**

- Para una referencia inexistente, añade el archivo o corrige la ruta `./assets/<file>`.
- Para la estructura obsoleta, ejecuta `pnpm framekit migrate-assets`.
- Para `scope`, elimínalo y nombra el archivo `<key>.<ext>` o `<key>.<variant>.<ext>`.
- Para un archivo que no coincide con ningún campo de imagen, cámbiale el nombre según la clave de campo sugerida o haz referencia a él desde el código.
- Para un conflicto como `content.en.hero y assets/hero.en.webp definen la misma imagen`, elimina el valor del código para usar el archivo, o elimina el archivo.

Consulta [Recursos de plantilla](/es/users/concepts/templates/assets) y la [guía de migración de 1.1 a 2.0](/es/users/migrations/v11-to-v20).
