# Guía de uso de HAT

[English](user-guide.md)

HAT observa Claude Code y Codex a través de sus hooks y sus ficheros de sesión, y
muestra lo que hacen en un dashboard local. Nada sale de tu máquina y HAT nunca llama a un LLM.

## Requisitos

- Node.js 22.13 o posterior (se recomienda 24), en macOS, Linux o Windows.
- Claude Code y/o Codex instalados.

## 1. Instala los hooks

```sh
hat setup             # guiado: detecta agentes, enseña los cambios y pregunta antes
hat init              # lo mismo en un terminal; con opciones es scriptable
hat setup --yes       # desatendido, con los valores por defecto (también: --plain, --no-start)
hat init --dry-run    # muestra exactamente qué cambiaría, sin cambiar nada
```

- **Ámbito:** `user` (todos los proyectos) o `project` (solo el repositorio
  actual). En ámbito de proyecto HAT escribe `.claude/settings.local.json`
  (nunca el `.claude/settings.json` compartido) y `.codex/hooks.json`.
- **Claude Code:** si el comando `claude` está disponible, HAT se instala como
  plugin local (`hat@hat-local`); si no, añade sus hooks a tu fichero de
  ajustes (`--mode settings` lo fuerza). Las sesiones nuevas cargan los hooks.
- **Codex:** Codex solo ejecuta los hooks en los que confías. Revisa y confía en
  los hooks de HAT desde Codex después de `hat init`. Si mueves Node.js, vuelve
  a ejecutar `hat init` y a confiar en ellos.
- Todo fichero que HAT toca se copia antes a `~/.hat/backups/`.

## 2. Arranca el dashboard

```sh
hat start             # muestra una URL con un token de un solo uso y abre el navegador
```

`hat start` se ejecuta en primer plano. Para mantenerlo en marcha sin terminal:

```sh
hat start --background   # separado del terminal; logs en ~/.hat/logs/server.log
hat stop                 # lo detiene
hat service install      # arrancarlo cada vez que inicias sesión (hat service uninstall para deshacerlo)
```

`hat service install` usa launchd en macOS, una unidad de usuario de systemd en
Linux y la clave de registro Run del usuario en Windows. Añade `--dry-run` para
ver lo que haría.

Si el servidor no está en marcha, los hooks guardan los eventos en
`~/.hat/spool/` y HAT los ingiere al arrancar: no se pierde nada, pero el
tablero no se pone al día hasta entonces.

## 3. Importa tus sesiones pasadas

```sh
hat import                     # últimos 30 días, Claude Code y Codex
hat import --since 90          # o --since all
hat import --agent codex       # solo un agente
hat import --dry-run           # cuenta lo que se importaría, sin importar nada
```

HAT lee los ficheros de sesión que ya guardan los agentes
(`~/.claude/projects/`, o `CLAUDE_CONFIG_DIR`; `~/.codex/sessions/`, o
`CODEX_HOME`). Arranca el servidor si hace falta, aplica el mismo nivel de
captura y la misma redacción de secretos que la captura en vivo, y nunca
modifica esos ficheros.

- **Se puede repetir.** Cada evento importado recibe un ID derivado de su
  sesión, así que una segunda importación no añade nada. Las sesiones que HAT
  ya capturó con hooks se omiten, para no contar nada dos veces.
- **Con tokens.** Los runs importados muestran el uso de tokens de cada
  llamada al modelo, sin configurar OpenTelemetry.
- **Avisa de cambios de formato.** Estos ficheros no son una API pública. Si
  una actualización del agente escribe registros que HAT no conoce,
  `hat import` los enumera en lugar de fallar; abre una incidencia con esa
  línea.
- Los runs importados tienen menos detalle que los capturados con hooks (sin
  peticiones de permiso, tiempos de herramienta aproximados). Cada evento
  guarda su origen (`capture: "transcript"`), visible en el JSON crudo.

## 4. Úsalo

- **Resumen:** qué te necesita, qué está en curso, qué terminó hace poco y los
  **fallos recurrentes**: fallos de herramientas que se repiten entre runs en
  los últimos 30 días, agrupados por herramienta y mensaje (con rutas, IDs y
  números enmascarados). Cada uno indica si sigue ocurriendo con el harness
  actual o si no ha vuelto desde que cambió el harness.
- **Tablero:** una tarjeta por tarea. HAT crea una tarea por sesión del agente,
  titulada con su primer prompt. Con el botón de acciones de cada tarjeta puedes
  marcarla como hecha, descartarla o reabrirla (sin arrastrar). Crea tus propias
  tareas con "Nueva tarea".
- **Línea de tiempo del run:** todos los eventos de una sesión agrupados por
  turno, con el tiempo entre eventos, los fallos resaltados, detalles a demanda
  y el JSON en bruto.
- **Ajustes:** idioma, tema, densidad y nivel de captura.

## Niveles de captura

| Nivel | Qué se guarda |
|---|---|
| `minimal` | Solo tipos de evento y tiempos |
| `metadata` (por defecto) | Herramientas, rutas de fichero y códigos de salida; prompts y salidas truncados a 280 caracteres |
| `full` | Payloads completos, con los secretos redactados |

Configúralo en Ajustes, o por repositorio en un `hat.config.json` versionable:

```json
{ "name": "mi-app", "captureLevel": "metadata", "harnessFiles": ["AGENTS.md", ".claude/skills/**"] }
```

Los secretos (claves de API, tokens, claves privadas, cabeceras
`Authorization`, contraseñas en URLs y asignaciones `*_TOKEN=`) se redactan
antes de guardar nada.

## Uso de tokens (opcional)

Los agentes no incluyen los tokens en sus hooks. Para verlos, deja que el agente
exporte OpenTelemetry a HAT (en el puerto que muestra `hat start`, con el token
de `~/.hat/token`). Para Claude Code:

```sh
export CLAUDE_CODE_ENABLE_TELEMETRY=1
export OTEL_LOGS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_PROTOCOL=http/json
export OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4777
export OTEL_EXPORTER_OTLP_HEADERS="x-hat-token=$(cat ~/.hat/token)"
```

HAT solo guarda los tokens, el modelo, la duración y la estimación de coste del
propio agente (siempre etiquetada como tal); nunca guarda tu e-mail ni tus
identificadores de cuenta.

## Otros comandos

```sh
hat status      # estado del servidor, del spool y de la instalación
hat doctor      # comprueba Node, token, hooks, servidor, spool, integridad del log y señales de eventos perdidos
hat verify      # verifica la cadena de hashes del log de eventos
hat export --output events.jsonl   # exportación completa y verificable
```

Cualquiera puede comprobar una exportación sin HAT, solo con Node.js:
`node verify-export.mjs events.jsonl`. El script va dentro del paquete
(`dist/verify-export.mjs`) y se adjunta a cada release de GitHub.

```sh
hat uninstall   # elimina exactamente lo que añadió init; tus datos siguen en ~/.hat
```

Define `HAT_HOME` para guardar los datos de HAT en otro sitio que no sea `~/.hat`.
