---
title: Entorno de ejecución y configuración
description: Configura el entorno de ejecución de Node, la autenticación opcional, el renderizador de Chromium, la base de datos, los hosts de imágenes, la capacidad y el tiempo de espera del renderizado.
sidebar:
  order: 2
---

## Requisitos del entorno de ejecución

Los proyectos generados tienen como objetivo Node.js `>=22.13.0` y pnpm `>=11.14.0`. El renderizador del lado del servidor requiere el navegador Playwright Chromium:

```bash
pnpm framekit browser install
```

En máquinas Linux donde las dependencias del sistema del navegador aún no estén instaladas, usa:

```bash
pnpm framekit browser install --with-deps
```

Construye antes de iniciar la producción:

```bash
pnpm framekit build
pnpm framekit start
```

El navegador es un singleton para el proceso. Cada solicitud recibe un contexto y una página del navegador aislados, y la solicitud libera su capacidad, página, contexto y trabajo de renderizado temporal durante la limpieza. Tras `FRAMEKIT_BROWSER_IDLE_TIMEOUT_MS` (60 segundos por defecto) sin renderizados, el navegador se cierra y el servidor ejecuta una recolección de basura para devolver su memoria en reposo al sistema operativo; el siguiente renderizado vuelve a abrir el navegador automáticamente. La API pública del servidor no proporciona una operación de apagado para la gestión normal de solicitudes.

## Variables de FrameKit

Estas son las variables de la aplicación en la plantilla canónica. El bootstrap, la base de datos, el servidor de desarrollo o la configuración de renderizado de imágenes leen los valores en los puntos descritos a continuación.

| Variable | Predeterminado | Contrato y punto de lectura |
| --- | --- | --- |
| `FRAMEKIT_AUTH_ENABLED` | `false` | Único interruptor de autenticación. Ausente o `false` activa el modo abierto; exactamente `true` activa usuarios, sesiones, tokens de API y rutas protegidas de Studio y acceso. Otros valores son inválidos. |
| `FRAMEKIT_ADMIN_USERNAME` | `admin` | Solo se usa con la autenticación activada para el bootstrap del primer usuario en una base de datos vacía. Debe tener entre 3 y 64 letras ASCII, números, `.`, `_` o `-`. No es una configuración posterior de sincronización de usuarios. |
| `FRAMEKIT_ADMIN_PASSWORD` | Ninguno | Se usa únicamente con la autenticación activada durante el bootstrap del primer usuario en una base de datos vacía. Debe tener entre 12 y 256 bytes UTF-8. Mantenla en el entorno de ejecución. |
| `FRAMEKIT_DATABASE_PATH` | `.framekit-data/framekit.sqlite` | Ruta de SQLite de autenticación resuelta a partir del directorio de trabajo del proceso cuando se abre la base de datos. `:memory:` es explícitamente no persistente; el modo abierto no inicializa SQLite. |
| `PORT` | `3000` | Puerto decimal de `1` a `65535`. Configura el puerto del servidor y el origen privado de loopback del renderizador. |
| `FRAMEKIT_ALLOWED_IMAGE_HOSTS` | Vacío | Nombres de host exactos separados por comas para entradas de imágenes remotas HTTPS. Los nombres de host se convierten a minúsculas, se limitan a 253 caracteres y se rechazan los literales IP. Un valor vacío desactiva la obtención de imágenes remotas. |
| `FRAMEKIT_MAX_CONCURRENT_RENDERS` | `2` | Entero positivo de `1` a `32`. Limita los renderizados activos en el proceso. |
| `FRAMEKIT_MAX_QUEUED_RENDERS` | `8` | Entero de `0` a `128`. Los renderizados que superan el límite de concurrencia esperan en una cola FIFO de este tamaño; con la cola llena se devuelve `503 render_capacity_exhausted`. `0` rechaza de inmediato en lugar de encolar. El tiempo en cola cuenta para el tiempo de espera del renderizado. |
| `FRAMEKIT_BROWSER_IDLE_TIMEOUT_MS` | `60000` | Entero de `1000` a `86400000` milisegundos. El navegador se cierra tras este tiempo sin renderizados. Un valor mayor evita reaperturas con tráfico esporádico a cambio de mantener la memoria de Chromium. |
| `FRAMEKIT_RENDER_TIMEOUT_MS` | `60000` | Entero positivo de `1` a `120000` milisegundos. Aborta o cancela el trabajo de renderizado después de la duración configurada. La limpieza de la página y el contexto se intenta en `finally`; esa espera de limpieza no tiene un límite independiente documentado. |

El controlador de imágenes analiza su configuración de renderizado cuando gestiona una solicitud de imagen. Un valor no válido de puerto, lista de permitidos, capacidad, cola, inactividad o tiempo de espera devuelve `api_not_configured` en lugar de usar silenciosamente un valor no válido.

## Variables del asignador de memoria

`framekit start`, `framekit dev` y el Dockerfile generado fijan tres variables del asignador de glibc para que los búferes grandes del renderizado (capturas, procesamiento de imágenes) vuelvan al sistema operativo en lugar de quedarse en el proceso tras renderizados extremos:

| Variable | Valor |
| --- | --- |
| `MALLOC_ARENA_MAX` | `2` |
| `MALLOC_MMAP_THRESHOLD_` | `131072` |
| `MALLOC_TRIM_THRESHOLD_` | `131072` |

Los valores que ya existen en el entorno tienen prioridad. glibc solo los lee al iniciar un proceso, por lo que en Linux con glibc `framekit dev` se relanza una vez con ellos si falta alguno: un proceso padre pequeño reenvía `Ctrl+C` y el código de salida al hijo que ejecuta el servidor de desarrollo. No se relanza en macOS, Windows ni en Linux con musl como Alpine, cuyos asignadores ignoran estas variables, ni con un depurador conectado (`--inspect`), para que los breakpoints sigan llegando al proceso que ejecuta la app.

## Modos de autenticación

En el modo abierto, `/editor` y `/brand` funcionan sin iniciar sesión, `/login`
redirige a `/editor`, `/settings` y la API de acceso responden como no
encontrados, y `POST /api/framekit/images/render` no necesita credenciales. El
renderizador conserva sus defensas de validación, imágenes, navegación del
navegador, capacidad, tiempo de espera y limpieza. La carga de desarrollo sigue
protegida por una comprobación del mismo origen.

Con `FRAMEKIT_AUTH_ENABLED=true` se activan usuarios, sesiones, tokens de API,
rutas protegidas de Studio y rutas de acceso. Las variables de bootstrap solo se
usan en este modo. El modo abierto no crea un administrador anónimo ni
inicializa SQLite; cambiar después a `false` no elimina los datos almacenados.

El valor de `FRAMEKIT_AUTH_ENABLED` debe ser exactamente `true` o `false` cuando
se establece. No hay fallback a `NODE_ENV`, las credenciales ni la existencia de
SQLite.

## Variables de host del servidor de desarrollo

`FRAMEKIT_HOST` y `HOST` se aplican a `framekit dev`, no a la configuración pública de renderizado de imágenes. El servidor de desarrollo elige primero `FRAMEKIT_HOST`, después `HOST` y luego `localhost`. `PORT` se comparte y tiene como valor predeterminado `3000`; los valores no válidos fuera de `1-65535` detienen el inicio.

El servidor de desarrollo también expone la ruta de carga protegida `POST /framekit/assets` para las cargas de imágenes de Studio. En modo abierto requiere una solicitud del mismo origen; con la autenticación activada requiere además una sesión válida del mismo origen. Esa ruta es una capacidad del servidor de desarrollo y no forma parte del enrutamiento de la API de producción `/api/framekit/**`.

## Ciclo de vida del renderizado

El proceso permite únicamente el número configurado de renderizados simultáneos; los demás esperan en la cola acotada. Un renderizado usa un identificador de trabajo temporal y un token en un `Map` local al proceso; el trabajo tiene un TTL de 120 segundos y se elimina después de que se completa la solicitud. El almacén de trabajos se pierde al reiniciar. El renderizador crea un contexto de Chromium sin interfaz, bloquea la navegación no relacionada, espera a que se carguen las fuentes y las imágenes, captura un PNG (por partes para lienzos grandes) y cierra el contexto y la página de la solicitud. Las imágenes subidas y remotas se quedan en la memoria del servidor como bytes y se entregan directamente a Chromium, sin pasar por la página como base64.
