---
title: API del paquete MCP
description: Monta el servidor Model Context Protocol sin estado de FrameKit desde una ruta de Next.js.
sidebar:
  order: 9
---

**Importación:** `@mauriciodmo/framekit/mcp`  
**Entorno:** solo servidor Node.js.

El punto de entrada MCP exporta `createFrameKitMcpHandler`, que crea un
servidor Model Context Protocol sin estado para las plantillas del registro
generado.

## Firma

```ts
function createFrameKitMcpHandler (
  templates: readonly TemplateRegistryEntry[],
  env?: NodeJS.ProcessEnv
): (request: Request) => Promise<Response>
```

- `templates` es el registro generado, normalmente importado desde
  `@framekit/generated/templates`.
- `env` usa `process.env` por defecto y se lee en cada solicitud. Proporciona
  `FRAMEKIT_AUTH_ENABLED`, la configuración de la base de datos de tokens y la
  configuración de renderizado de imágenes, como `FRAMEKIT_ALLOWED_IMAGE_HOSTS`
  y `FRAMEKIT_RENDER_TIMEOUT_MS`.

La función devuelta acepta un `Request` web y devuelve un `Response`, por lo que
puede exportarse directamente como manejador de rutas del App Router.

## Ejemplo mínimo

```ts title="src/app/api/mcp/route.ts"
import { createFrameKitMcpHandler } from '@mauriciodmo/framekit/mcp'
import { templates } from '@framekit/generated/templates'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const handler = createFrameKitMcpHandler(templates)

export const GET = handler
export const POST = handler
export const DELETE = handler
```

El manejador usa Streamable HTTP, no mantiene sesiones y no tiene transporte
SSE. Cuando `FRAMEKIT_AUTH_ENABLED=true`, exige un token de API de FrameKit como
credencial Bearer en cada solicitud antes de que el servidor MCP la procese.
Registra las herramientas `list_templates`, `get_template`,
`validate_template_data` y `preview_template`.

## Restricciones del bundle y del runtime

Este punto de entrada es exclusivo del servidor y no debe incluirse en bundles
del navegador ni desplegarse en un runtime Edge. `preview_template` usa el mismo
shell headless de Chromium y la misma cola de renderizado que la API de
renderizado de imágenes, por lo que el manejador pertenece al mismo proceso
Node.js de larga duración.

Consulta la [referencia del servidor MCP](/es/users/reference/http-api/mcp),
[Conectar clientes MCP](/es/users/guides/connect-mcp-clients) y la
[API del servidor](/es/users/reference/package-api/server).
