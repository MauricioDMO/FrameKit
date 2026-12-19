---
title: Servidor MCP
description: Consulta el endpoint Model Context Protocol de FrameKit, su autenticación y las entradas y salidas de sus herramientas.
sidebar:
  order: 10
---

## Endpoint

```text
GET | POST | DELETE /api/mcp
```

La ruta se monta desde `src/app/api/mcp/route.ts` con
[`createFrameKitMcpHandler`](/es/users/reference/package-api/mcp) y debe
permanecer en el runtime de Node.js. Es un servidor Model Context Protocol sin
estado sobre Streamable HTTP. Sirve el protocolo `2026-07-28` y recurre al
protocolo Streamable HTTP de la generación 2025. No emite identificadores de
sesión ni tiene transporte SSE. El manejador MCP responde con sus propias
respuestas a los problemas del protocolo, como un método no compatible o un
JSON-RPC mal formado.

El servidor se identifica como `framekit` con la versión del paquete instalado
y envía instrucciones que describen el orden recomendado de las herramientas.
Para una configuración paso a paso, consulta
[Conectar clientes MCP](/es/users/guides/connect-mcp-clients).

## Autenticación

La ruta sigue la misma política que la
[API de renderizado de imágenes](/es/users/reference/http-api/image-render),
pero solo acepta tokens Bearer:

| `FRAMEKIT_AUTH_ENABLED` | Requisito |
| --- | --- |
| Falta o `false` | Sin credenciales. |
| `true` | Cada solicitud necesita `Authorization: Bearer <token>` con un token de API de FrameKit válido, activo y no revocado. |
| Cualquier otro valor | Cada solicitud falla con `503 api_not_configured`. |

Esta ruta no acepta la cookie `framekit_session`. FrameKit no publica metadatos
de descubrimiento OAuth ni de recurso protegido; configura el token como una
cabecera estática en el cliente MCP.

La autenticación se ejecuta antes de que el manejador MCP vea la solicitud. Las
respuestas de rechazo usan la misma forma JSON y las mismas cabeceras que la API
de imágenes:

| Estado | Cuerpo | Notas |
| ---: | --- | --- |
| `401` | `{"error":"unauthorized","message":"Unauthorized"}` | Token Bearer ausente, mal formado o no válido. Incluye `WWW-Authenticate: Bearer`. |
| `503` | `{"error":"api_not_configured",...}` | `FRAMEKIT_AUTH_ENABLED` no tiene un valor válido. |

Ambas respuestas usan `Content-Type: application/json` y `Cache-Control: no-store`.

## Resultados y errores de las herramientas

Una llamada correcta devuelve un documento JSON en un bloque de contenido
`text`. `preview_template` también devuelve un bloque de contenido `image`.

Una llamada fallida devuelve un resultado MCP con `isError: true` y un bloque
`text` que contiene `{ "error", "message", "fields"? }`. Los códigos son los
[códigos de error de la API de imágenes](/es/users/reference/http-api/errors),
por ejemplo `template_not_found`, `invalid_template_data`,
`render_capacity_exhausted`, `render_timeout` y `api_not_configured`.
Las herramientas que aceptan `variant` devuelven `invalid_variant` para una variante que la
plantilla no declara. `fields` solo aparece con
`invalid_template_data`.

## `list_templates`

Lista las plantillas del registro generado. Solo lectura.

| Entrada | Tipo | Significado |
| --- | --- | --- |
| `query` | cadena, opcional | Texto, sin distinguir mayúsculas, que se busca en el slug, el título, la descripción y las etiquetas. |
| `tag` | cadena, opcional | Devuelve solo las plantillas con esta etiqueta, sin distinguir mayúsculas. |

Resultado:

```json
{
  "count": 1,
  "templates": [
    {
      "slug": "og/launch",
      "title": "Launch card",
      "description": "Open Graph card for launches",
      "tags": ["og"],
      "width": 1200,
      "height": 630,
      "defaultVariant": "en",
      "variants": [
        { "key": "en", "label": "English", "isDefault": true },
        { "key": "es", "label": "Español", "isDefault": false }
      ]
    }
  ]
}
```

## `get_template`

Describe los campos de una variante de la plantilla. Solo lectura.

| Entrada | Tipo | Significado |
| --- | --- | --- |
| `template` | cadena | Slug de la plantilla. |
| `variant` | cadena, opcional | Clave de la variante. Por defecto, la variante predeterminada de la plantilla. |

El resultado contiene el resumen de `list_templates` más `marketingDescription`
cuando está declarado, la `variant` seleccionada, `fields`, `dataSchema` y
`example`. Cada entrada de `fields` tiene:

| Clave | Significado |
| --- | --- |
| `key`, `kind`, `label`, `placeholder` | La clave del campo, su tipo (`text`, `color`, `number`, `choice`, `boolean` o `image`) y sus etiquetas. |
| `required` | Si el valor resuelto no puede quedar vacío. Los campos de texto, color e imagen son obligatorios salvo que declaren `required: false`. Los campos numéricos y de elección siempre tienen un valor predeterminado y los booleanos usan `false` por defecto, por lo que nunca son obligatorios. |
| `inputRequired` | Si quien llama debe enviar el campo: es obligatorio y sigue vacío tras el contenido de la variante, el valor predeterminado del campo y cualquier archivo de recursos de la plantilla. |
| `hasDefault`, `defaultValue` | Si el campo declara un valor predeterminado y cuál es. Un valor predeterminado de imagen que apunta a un archivo de la plantilla, como `./assets/logo.svg`, se devuelve como su URL pública. |
| `value` | El valor efectivo que se usa en esta variante cuando se omite el campo. |
| `minLength`, `maxLength` | Límites de longitud del texto. |
| `min`, `max`, `step` | Límites numéricos. `step` es `1` por defecto. |
| `options` | Opciones de elección como `{ value, label }`. |
| `source` | En los campos de imagen, de dónde procede `value` cuando se omite el campo: `content`, `variant-asset`, `default`, `default-asset` o `none`. |
| `scope` | Ámbito obsoleto del campo de imagen, `common` o `variant`. Solo aparece cuando la plantilla lo declara. |

`dataSchema` es un objeto JSON Schema para `data` con
`additionalProperties: false`; su lista `required` contiene los campos con
`inputRequired: true`. `example` es una solicitud lista para usar
`{ template, variant, data }` que rellena solo los campos que quien llama debe
enviar.

Un slug desconocido devuelve `template_not_found`; una variante desconocida
devuelve `invalid_variant`.

## `validate_template_data`

Comprueba unos datos como lo haría el pipeline de renderizado, sin renderizar y
sin descargar imágenes remotas. Solo lectura.

| Entrada | Tipo | Significado |
| --- | --- | --- |
| `template` | cadena | Slug de la plantilla. |
| `variant` | cadena, opcional | Clave de la variante. Por defecto, la variante predeterminada de la plantilla. |
| `data` | objeto, opcional | Valores de campos por clave. Los valores son cadenas, números o booleanos. |

Unos datos válidos devuelven los datos completamente resueltos y, en
`imageSources`, de dónde procede el valor de cada campo de imagen: `edit` (los
`data` de la solicitud), `content`, `variant-asset`, `default`, `default-asset`
o `none`. Las data URLs se abrevian para que el resultado no repita los bytes de
la imagen:

```json
{
  "valid": true,
  "variant": "en",
  "data": {
    "title": "Launch day",
    "photo": "data:image/png;base64,… (18320 base64 characters)",
    "logo": "/framekit/templates/social-card/logo.svg"
  },
  "imageSources": {
    "photo": "edit",
    "logo": "default-asset"
  }
}
```

Una cadena vacía `""` en un campo de imagen quita la imagen de forma explícita;
en ese caso, un campo de imagen obligatorio falla la validación.

Unos datos no válidos devuelven un código por campo:

```json
{
  "valid": false,
  "variant": "en",
  "fields": {
    "subtitle": { "code": "unknown_field" },
    "count": { "code": "invalid_type", "expected": "number" },
    "title": { "code": "text_too_long", "maxLength": 60 }
  }
}
```

| Código | Significado |
| --- | --- |
| `unknown_field` | La clave no es un campo declarado. |
| `invalid_type` | El valor tiene un tipo JSON incorrecto. `expected` es `string`, `number` o `boolean`. |
| `unsupported_image` | La fuente de imagen no es una data URL, una ruta relativa a la raíz ni una URL HTTPS compatibles. |
| `image_host_not_allowed` | El hostname de la URL de imagen no está en `FRAMEKIT_ALLOWED_IMAGE_HOSTS` o la política de hosts no permite la URL. |
| `request_too_large` | Una imagen incrustada supera el límite de tamaño. |
| `required`, `text_too_short`, `text_too_long`, `invalid_number`, `number_too_small`, `number_too_large`, `invalid_step`, `invalid_color`, `invalid_choice`, `invalid_boolean` | Los códigos estándar de validación de datos de plantilla, con sus detalles `minLength`, `maxLength`, `min`, `max` o `step`. |

Una imagen remota que supera esta comprobación aún puede fallar durante el
renderizado, por ejemplo con `image_fetch_failed`.

## `preview_template`

Renderiza la plantilla mediante el mismo pipeline que la API de renderizado de
imágenes, incluidos la cola de renderizado, `FRAMEKIT_RENDER_TIMEOUT_MS`, la
lista de hosts de imagen permitidos y los límites de entrada de imágenes. Solo
accede a la red para obtener imágenes remotas permitidas.

| Entrada | Tipo | Significado |
| --- | --- | --- |
| `template` | cadena | Slug de la plantilla. |
| `variant` | cadena, opcional | Clave de la variante. Por defecto, la variante predeterminada de la plantilla. |
| `data` | objeto, opcional | Valores de campos, como en `validate_template_data`. |
| `size` | entero, opcional | Presupuesto de píxeles expresado como el lado de un cuadrado equivalente, de `128` a `1024`. La previsualización tiene como máximo `size`×`size` píxeles. Por defecto, `512`. |
| `region` | objeto, opcional | `{ x, y, width, height }` en píxeles de la plantilla. Previsualiza solo esa zona, que debe estar dentro del lienzo; si no lo está, el resultado es `invalid_region`. |

La previsualización conserva la proporción. Tiene como máximo `size`×`size`
píxeles y 1568 px por lado, y nunca se amplía por encima del tamaño propio de la
plantilla. Un presupuesto de píxeles mantiene legibles los banners anchos: con
el presupuesto por defecto, un banner de 3000×250 se previsualiza a 1568×131, un
póster de 8192×8192 a 512×512 y una tarjeta de 1200×630 a 707×371.

Chromium rasteriza la captura una sola vez al tamaño de salida, así que el costo
de la previsualización no crece con el lienzo. Usa el mismo viewport de layout
que el render completo, así que la composición coincide con la exportación. En
una medición en el servidor de desarrollo, un póster de 8192×8192 tardó 0,9 s en
previsualizarse y 6,3 s en exportarse como PNG completo.

El resultado tiene dos bloques de contenido:

1. Un bloque `image` con una previsualización `image/jpeg` de calidad 70.
2. Un bloque `text` con JSON. `region` solo aparece si pediste una, y `timings`
   contiene la duración de cada fase del render en milisegundos:

```json
{
  "template": "og/launch",
  "variant": "en",
  "renderedSize": { "width": 1200, "height": 630 },
  "preview": { "mimeType": "image/jpeg", "width": 707, "height": 371, "scale": 0.5893, "bytes": 22444 },
  "timings": { "queue": 0, "browser": 46, "load": 535, "ready": 182, "settle": 134, "capture": 38 },
  "fullImage": "POST the same template, variant, and data as JSON to /api/framekit/images/render to get the 1200x630 PNG."
}
```

La previsualización es contexto para el agente, no un entregable. El PNG a
resolución completa procede de `POST /api/framekit/images/render` con el mismo
JSON `{ template, variant, data }`.

## Seguridad

Trata `/api/mcp` con la misma exposición que la API de renderizado de imágenes:
cualquiera que supere la autenticación puede renderizar plantillas y consumir
capacidad de renderizado. Lee
[Seguridad y proxies inversos](/es/users/deployment/security-and-reverse-proxies)
antes de exponerlo públicamente.
