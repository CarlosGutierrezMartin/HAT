<p align="center">
  <img src="assets/brand/logo.svg" alt="Logo de HAT" width="96" height="96">
</p>

<h1 align="center">HAT</h1>
<p align="center"><strong>Harness Engineering &amp; Agentic Organization Tool</strong><br>
Un observador local y open source para Claude Code y Codex.<br>
<a href="README.md">English</a></p>

<p align="center">
  <a href="https://github.com/CarlosGutierrezMartin/HAT/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/CarlosGutierrezMartin/HAT/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Licencia: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue">
  <img alt="Estado: pre-release" src="https://img.shields.io/badge/status-pre--release-orange">
</p>

![Tablero de HAT](docs/images/board-dark-es.png)

HAT observa lo que hacen tus agentes de código y lo convierte en un tablero
kanban auditable, para responder a una pregunta: **¿mi harness está
mejorando?**

En harness engineering, cuando un agente falla, la pregunta útil es qué
capacidad le falta a su entorno: instrucciones, skills, hooks, herramientas,
configuración. Hay herramientas que orquestan agentes y otras que trazan cada
llamada al modelo. HAT está en medio: conecta la **unidad de trabajo** (tarea,
intento, objetivo) con el **harness** que la produjo.

## Estado

**Pre-release, v0.1.** Todo lo siguiente funciona y está probado en Linux,
macOS y Windows (Node 22, 24 y 26). Se está usando a diario antes de la
primera publicación en npm. Detalles, benchmarks y costes:
[docs/REPORT.es.md](docs/REPORT.es.md).

| Área | Estado |
|---|---|
| Captura de eventos de hooks de Claude Code y Codex | ✅ Hecho; payloads reales de Claude Code en Linux |
| Almacenamiento local: log SQLite append-only con cadena de hashes | ✅ Hecho (`hat verify`, `hat export`, verificador independiente) |
| Huella del harness en cada inicio de sesión | ✅ Hecho (solo datos; la vista de harness es v0.2) |
| Servidor local: API, actualizaciones en vivo, token y control de Host/Origin | ✅ Hecho |
| Dashboard: tablero, timeline de cada run, ajustes, inglés y español | ✅ Hecho; axe (WCAG 2.2 AA) sin errores |
| CLI con instalador guiado, servidor en segundo plano y servicio de inicio | ✅ Hecho |
| Publicación en npm (trusted publishing, SBOM) | ✅ Lista; pendiente de la primera versión |
| Capturas reales de Codex y de macOS/Windows | ⏳ En pruebas |
| Revisión con lector de pantalla y una semana de uso real | ⏳ En pruebas |

## Cómo funciona

```mermaid
flowchart LR
  A[Claude Code / Codex] -- evento de hook --> H[hat hook<br/>efímero, nunca bloquea]
  H -- POST 127.0.0.1 --> S[Servidor HAT]
  H -. servidor parado .-> Q[(spool)]
  Q -. al arrancar .-> S
  S --> D[(SQLite<br/>log con cadena de hashes)]
  S -- en vivo --> W[Dashboard]
```

1. `hat setup` registra los hooks de HAT en tus agentes. No cambia nada hasta
   que confirmas, y `hat uninstall` lo revierte exactamente.
2. Cada vez que el agente hace algo, un hook mínimo envía el evento al
   servidor local. El hook tarda unos 30–100 ms y nunca bloquea ni rompe al
   agente. Si el servidor está parado, los eventos esperan en un spool y no se
   pierde nada.
3. El servidor añade cada evento a un log a prueba de manipulaciones y
   actualiza el tablero. Solo escucha en `127.0.0.1`.

**Lo que v0.1 no hace:** no lanza ni orquesta agentes, no llama a ningún LLM,
no gasta tokens y no envía datos fuera de tu máquina. No hay telemetría.

## Primeros pasos

HAT aún no está en npm. Instálalo desde una copia del repositorio (Node.js
22.13+ y pnpm):

```sh
git clone https://github.com/CarlosGutierrezMartin/HAT ~/hat-src
cd ~/hat-src
pnpm install:local
```

Compila e instala el comando `hat` y arranca la instalación guiada. Esta
detecta tus agentes, muestra exactamente qué va a cambiar y pregunta antes de
tocar nada:

![Instalación guiada](docs/images/setup.png)

Después abre Claude Code o Codex en cualquier repositorio y dale una tarea:
aparece en directo en el dashboard. Más en la
[guía de usuario](docs/user-guide.es.md).

## Comandos

```
hat setup       Instalación guiada (recomendado)
hat start       Arranca el dashboard (--background para dejarlo en segundo plano)
hat stop        Detiene el servidor
hat service     Arranca el servidor al iniciar sesión (install | uninstall)
hat status      Estado del servidor, de la captura y de la instalación
hat doctor      Diagnostica la instalación (--report genera un fichero para compartir)
hat verify      Verifica la cadena de hashes del log
hat export      Exporta los eventos como JSONL verificable
hat init        Instalación scriptable (--agent, --scope, --mode, --dry-run)
hat uninstall   Elimina exactamente lo que añadieron setup/init
```

## Hoja de ruta

- **v0.1, ahora:** captura, log auditable, tablero y timeline. Falta:
  capturas reales en más plataformas, la revisión con lector de pantalla, una
  semana de uso real y publicar en npm. Ver [docs/ROADMAP.md](docs/ROADMAP.md).
- **v0.2, harness:** versiones del harness con diff, métricas antes/después
  por versión, fallos recurrentes y causas de fallo manuales.
- **v0.3, interpretación:** autoinforme opcional de los agentes vía MCP y
  detección de discrepancias entre lo que informa el agente y lo que
  registraron los hooks.

## Ayuda a probarlo

La [guía de pruebas manuales](docs/testing.es.md) tiene pruebas cortas y
concretas (instalación, captura, dashboard, integridad, desinstalación).
Reporta los resultados como `T5 ✅` / `T5 ❌` junto con la salida de
`hat doctor --report`, o abre un issue con la plantilla de informe de fallo.

## Desarrollo

```sh
pnpm install
pnpm check        # lint, typecheck, tests y build: lo mismo que el CI
pnpm e2e          # tests end-to-end y de accesibilidad del dashboard (tras el build)
```

Convenciones del repositorio para personas y agentes:
[CONTRIBUTING.md](CONTRIBUTING.md) y [AGENTS.md](AGENTS.md). Decisiones de
diseño: [docs/adr/](docs/adr/).

## Documentación

- [Guía de usuario](docs/user-guide.es.md) · [Pruebas manuales](docs/testing.es.md)
- [Informe: estado, arquitectura, benchmarks y costes](docs/REPORT.es.md)
- [Hoja de ruta](docs/ROADMAP.md) · [Arquitectura](docs/architecture.md)
- [Definición del proyecto](docs/PROJECT_BRIEF.md): visión y alcance completo
- [Política de seguridad](SECURITY.md)

## Licencia

[Apache License 2.0](LICENSE)
