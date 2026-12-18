---
title: Conectar clientes MCP
description: Permite que un agente de IA descubra plantillas, compruebe datos y previsualice renderizados mediante el servidor Model Context Protocol de FrameKit.
sidebar:
  order: 8
---

Usa esta guía cuando un agente de IA o un editor compatible con MCP deba
trabajar directamente con tus plantillas. El agente puede listar plantillas,
leer sus campos y valores predeterminados, validar unos datos y ver una
previsualización pequeña antes de que generes el PNG final. Para los contratos
exactos de las herramientas, consulta la
[referencia del servidor MCP](/es/users/reference/http-api/mcp).

El servidor MCP está pensado para explorar e iterar. El PNG a resolución
completa que conserva un usuario procede de la
[API de renderizado de imágenes](/es/users/guides/render-images-with-the-api) o
del script `fk-render` incluido, no de la previsualización MCP.

## 1. Confirmar la ruta

Los proyectos generados y Studio montan el servidor en `/api/mcp`. En un
proyecto existente, añade la ruta tú mismo:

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

El servidor no tiene estado y usa Streamable HTTP. Sirve el protocolo
`2026-07-28` y recurre al protocolo Streamable HTTP de la generación 2025 para
los clientes más antiguos. No mantiene sesiones ni tiene transporte SSE. Al
igual que la API de imágenes, necesita el runtime de Node.js y un Chromium
instalado para las previsualizaciones; consulta
[Renderizar imágenes con la API](/es/users/guides/render-images-with-the-api#2-confirmar-el-despliegue).

## 2. Preparar un token cuando la autenticación está activada

La ruta MCP sigue la misma política que la API de renderizado de imágenes:

- Si `FRAMEKIT_AUTH_ENABLED` falta o es `false`, la ruta no necesita credenciales.
- Con `FRAMEKIT_AUTH_ENABLED=true`, cada solicitud necesita
  `Authorization: Bearer <token>` con un token de API de FrameKit. Créalo en
  **Ajustes** de Studio; el secreto completo `fk_` se muestra una sola vez.
  Consulta [Gestionar cuenta y tokens](/es/users/guides/manage-account-and-tokens).

`/api/mcp` no acepta cookies de sesión y FrameKit no publica metadatos de
descubrimiento OAuth. Configura el token como una cabecera estática en el
cliente.

Guarda el token en una variable de entorno que el cliente MCP expanda. No
escribas el secreto en un archivo de configuración versionado.

## 3. Configurar el cliente

### Configuración de clientes generada

Cuando creas un proyecto con `create-framekit`, su última pregunta te permite
seleccionar OpenCode, Codex y Claude Code, o puedes indicar `--mcp` para
elegirlos sin interacción. El creador escribe un archivo a nivel de proyecto por
cada cliente seleccionado. Para añadir la misma configuración a un proyecto
existente, crea el archivo de tu cliente en la raíz del proyecto:

```json title="opencode.json"
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "framekit": {
        "type": "remote",
        "url": "http://localhost:3000/api/mcp",
        "oauth": false,
        "headers": {
          "Authorization": "Bearer {env:FRAMEKIT_TOKEN}"
        }
      }
    }
  }
}
```

```toml title=".codex/config.toml"
[mcp_servers.framekit]
url = "http://localhost:3000/api/mcp"
bearer_token_env_var = "FRAMEKIT_TOKEN"
```

```json title=".mcp.json"
{
  "mcpServers": {
    "framekit": {
      "type": "http",
      "url": "http://localhost:3000/api/mcp",
      "headers": {
        "Authorization": "Bearer ${FRAMEKIT_TOKEN:-}"
      }
    }
  }
}
```

Cada archivo lee el token de `FRAMEKIT_TOKEN`. En modo abierto la variable
puede quedar sin definir, porque el servidor ignora la cabecera; con
`FRAMEKIT_AUTH_ENABLED=true`, expórtala con un token de API antes de iniciar el
cliente. `oauth: false` evita que OpenCode intente un inicio de sesión OAuth que
FrameKit no ofrece. Codex carga `.codex/config.toml` solo después de que
confíes en el proyecto, y Claude Code pide aprobar la primera vez un servidor de
`.mcp.json`. Si el proyecto se ejecuta en otro origen o puerto, cambia `url`.

### Otros clientes

En un cliente compatible con Streamable HTTP, añade una entrada de servidor que
apunte a `<origin>/api/mcp`:

```json title="Configuración del cliente MCP"
{
  "mcpServers": {
    "framekit": {
      "type": "http",
      "url": "http://localhost:3000/api/mcp",
      "headers": {
        "Authorization": "Bearer ${FRAMEKIT_TOKEN}"
      }
    }
  }
}
```

Omite `headers` cuando la autenticación esté desactivada. El nombre exacto del
archivo y la sintaxis de expansión de variables dependen del cliente.

En un cliente que solo admite stdio, conecta el servidor HTTP mediante
`mcp-remote`:

```bash
npx -y mcp-remote http://localhost:3000/api/mcp \
  --header "Authorization: Bearer $FRAMEKIT_TOKEN"
```

Para inspeccionar el servidor manualmente, ejecuta MCP Inspector y conéctalo a
la misma URL con el transporte Streamable HTTP:

```bash
npx @modelcontextprotocol/inspector
```

## 4. Usar las herramientas en orden

El servidor expone cuatro herramientas:

| Herramienta | Propósito |
| --- | --- |
| `list_templates` | Lista slugs, títulos, descripciones, etiquetas, tamaños y variantes. Acepta los filtros opcionales `query` y `tag`. |
| `get_template` | Describe los campos de una variante: tipo, si el campo es obligatorio, si quien llama debe enviarlo, valores predeterminados, el valor efectivo, restricciones, un JSON Schema y una solicitud de ejemplo. |
| `validate_template_data` | Comprueba unos datos sin renderizar y sin descargar imágenes. |
| `preview_template` | Renderiza la plantilla directamente a resolución reducida y devuelve una previsualización JPEG del lienzo completo o de una `region`. |

El flujo recomendado es:

1. Llama a `list_templates` para encontrar el slug.
2. Llama a `get_template` con el slug y la variante. Los campos con
   `inputRequired: true` deben enviarse; el resto ya tiene un valor.
3. Llama a `validate_template_data` con el `data` que piensas enviar y corrige
   cada campo indicado.
4. Llama a `preview_template` para revisar la composición. Cambia los datos y
   vuelve a previsualizar cuando haga falta. En pósters y banners anchos,
   previsualiza una `region` para leer texto pequeño; una previsualización cuesta
   casi lo mismo para cualquier tamaño de lienzo.
5. Genera el PNG final enviando el mismo JSON `{ template, variant, data }` a
   `POST /api/framekit/images/render`.

`data` contiene solo los campos que quieres cambiar. Los campos omitidos usan el
valor predeterminado del campo, después el contenido de la variante y después
cualquier recurso incluido.

## 5. Guardar la imagen final

Desde una terminal, envía los datos a la API de renderizado con curl como se
muestra en [Renderizar imágenes con la API](/es/users/guides/render-images-with-the-api)
o usa el script `fk-render` que los proyectos generados incluyen en
`.agents/skills/fk-render/`:

```bash
node .agents/skills/fk-render/scripts/render.mjs og/launch \
  --variant en \
  --data '{"title":"Launch day"}' \
  --image photo=./photo.jpg \
  --out launch-en.png
```

El script lee el origen de `--origin` o `FRAMEKIT_ORIGIN` (por defecto
`http://localhost:3000`) y el token de `FRAMEKIT_TOKEN`. `--data-file ruta`
carga los datos desde un archivo JSON y `--image campo=ruta` incrusta una imagen
rasterizada local como data URL. El script imprime la ruta absoluta del PNG
guardado.

## Notas de seguridad

- Trata `/api/mcp` con la misma exposición que la API de renderizado de
  imágenes. Quien llama puede renderizar cualquier plantilla y consumir
  capacidad de renderizado, por lo que se aplican la misma cola de renderizado,
  el mismo tiempo de espera, la misma lista de hosts de imagen permitidos y los
  mismos límites de entrada de imágenes.
- Antes de exponer la aplicación a una red no confiable, establece
  `FRAMEKIT_AUTH_ENABLED=true`. La ruta MCP rechaza entonces toda solicitud sin
  un token de API válido, activo y no revocado.
- Mantén los tokens de API en el servidor o en la configuración local del
  cliente MCP. No los pongas en URL, bundles del navegador, plantillas,
  registros ni archivos versionados.
- Aplica HTTPS y limitación de solicitudes en el proxy inverso, como se
  describe en [Seguridad y proxies inversos](/es/users/deployment/security-and-reverse-proxies).
