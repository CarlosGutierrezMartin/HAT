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
  <img alt="Estado: pre-release" src="https://img.shields.io/badge/status-preview-orange">
</p>

![Tablero de HAT](docs/images/board-dark-es.png)

HAT es el **sistema de registro de tu bucle de harness**. Observa lo que hacen
Claude Code y Codex, vincula cada run con el harness que lo produjo (las
instrucciones, skills, hooks y ajustes que se cargaron de verdad) y responde
con pruebas a una pregunta: **¿mi harness está mejorando?**

En harness engineering, cuando un agente falla, la pregunta útil no es "¿qué
hizo el modelo?", sino "¿qué capacidad le falta a mi entorno?". HAT lo
convierte en un bucle visible: qué se cargó, qué falló, qué cambiaste y si el
fallo volvió. Todo es determinista, local, sin gasto de tokens y verificable.

## Qué te da

- **Tu historial desde el primer día.** `hat import` lee las sesiones que
  Claude Code y Codex ya guardan en disco, así que el tablero se llena en
  minutos, con el uso de tokens de cada llamada al modelo.
- **Un kanban en vivo del trabajo de los agentes.** Cada sesión es una tarea
  que avanza sola (Trabajando, Te necesita, Revisión); tú la aceptas o la
  descartas. Cada run tiene su timeline hasta el evento crudo.
- **El harness efectivo.** Una huella de `AGENTS.md`, `CLAUDE.md`, skills y
  ajustes en cada sesión, más los ficheros de instrucciones que el agente
  cargó de verdad y los cambios de configuración que vio.
- **Fallos recurrentes ligados al harness.** Los fallos que se repiten entre
  runs se agrupan con una firma determinista y una respuesta clara: *sigue
  ocurriendo con el harness actual* o *no ha vuelto desde que cambió el
  harness*.
- **Un log auditable.** SQLite append-only con cadena de hashes, anclajes
  externos y una exportación que cualquiera puede verificar sin HAT.

**Lo que no hace:** no lanza ni orquesta agentes, no llama a ningún modelo, no
gasta tokens y no envía datos fuera de tu máquina. No hay telemetría.

## Convive con tus otras herramientas

HAT hace una cosa y está pensado para convivir. Úsalo junto a:

| Si quieres… | Usa | HAT añade |
|---|---|---|
| Búsqueda y analítica de coste en decenas de agentes | [agentsview](https://github.com/kenn-io/agentsview) | El bucle de harness y un registro auditable del trabajo |
| Un backend OpenTelemetry local para métricas de agentes | [AI Observer](https://github.com/tobilg/ai-observer), stacks de Grafana | Tareas, runs y versiones de harness sobre los números |
| Trazas de cada llamada al modelo, evals, gestión de prompts | [Langfuse](https://langfuse.com/integrations/developer-tools/claude-code) | La unidad de trabajo y el harness que la produjo |
| Lanzar y supervisar agentes | La vista de agentes de Claude Code, Codex | Un registro pasivo de lo que pasó, en ambos agentes |

HAT lee los mismos ficheros de sesión y eventos de hooks que estas
herramientas sin modificarlos, y sus hooks nunca bloquean ni ralentizan a tu
agente.

## Cómo funciona

```mermaid
flowchart LR
  A[Claude Code / Codex] -- evento de hook --> H[hat hook<br/>efímero, nunca bloquea]
  A -. ficheros de sesión .-> I[hat import]
  H -- POST 127.0.0.1 --> S[Servidor HAT]
  I -- mismos eventos, IDs deterministas --> S
  H -. servidor caído .-> Q[(spool)]
  Q -. al arrancar .-> S
  S --> D[(SQLite<br/>log con cadena de hashes)]
  S -- actualizaciones en vivo --> W[Dashboard]
```

- **Dos canales de captura, un solo log.** Los hooks capturan el trabajo en
  vivo; el importador reconstruye sesiones pasadas. Los eventos importados
  tienen IDs derivados de la sesión, así que importar dos veces no cambia
  nada, y los runs que vieron los hooks nunca se cuentan dos veces
  ([ADR 0028](docs/adr/0028-session-import.md)).
- **Nunca estorba.** Un hook añade entre 30 y 100 ms, siempre termina con
  código 0 y usa un spool si el servidor no responde. No se pierde nada.
- **Resistente a las actualizaciones de los agentes.** Los formatos de sesión
  no son una API pública, así que cada parser está versionado, probado con
  sesiones reales anonimizadas por versión del agente, e informa de los tipos
  de registro que no conoce en lugar de fallar.
- **Privado por diseño.** El servidor solo escucha en `127.0.0.1`, con token
  local y validación de Host/Origin. Los niveles de captura y la redacción de
  secretos se aplican a todos los canales.

## Primeros pasos

HAT necesita Node.js 22.13 o posterior (se recomienda 24). Hasta la primera
publicación en npm, instálalo desde una copia del repositorio con pnpm:

```sh
git clone https://github.com/CarlosGutierrezMartin/HAT ~/hat-src
cd ~/hat-src
pnpm install:local
```

Esto compila e instala el comando `hat` y arranca la instalación guiada, que
detecta tus agentes, muestra exactamente qué va a cambiar y pregunta antes de
tocar nada:

![Instalación guiada](docs/images/setup.png)

Después:

```sh
hat import             # carga los últimos 30 días de sesiones (--since 90, --since all)
hat start              # abre el dashboard
hat doctor             # comprueba que la captura funciona
```

Abre Claude Code o Codex en cualquier repositorio y dale una tarea: aparece en
vivo en el tablero. Más en la [guía de usuario](docs/user-guide.es.md).

## Comandos

```
hat setup       Instalación guiada (recomendada)
hat import      Importa sesiones pasadas de Claude Code y Codex (--since, --agent, --dry-run)
hat start       Arranca el dashboard (--background para dejarlo en segundo plano)
hat stop        Detiene el servidor del dashboard
hat service     Arranca el servidor al iniciar sesión (install | uninstall)
hat status      Estado del servidor, la captura y la instalación
hat doctor      Diagnostica la instalación (--report genera un fichero para compartir)
hat verify      Verifica la cadena de hashes del log de eventos
hat export      Exporta los eventos como JSONL verificable
hat init        Instalación por script (--agent, --scope, --mode, --dry-run)
hat uninstall   Elimina exactamente lo que añadieron setup/init
```

## Estado

**v0.1.0, versión preliminar.** Probado en Linux, macOS y Windows con Node 22,
24 y 26; importadores verificados con sesiones reales de Claude Code (2.1.317
a 2.1.340) y Codex (0.107 a 0.167). Los formatos y la API pueden cambiar antes
de la 1.0. Alcance de esta versión:
[ADR 0027](docs/adr/0027-v01-scope-rebaseline.md). Detalles, mediciones y
costes: [docs/REPORT.es.md](docs/REPORT.es.md).

## Hoja de ruta

- **v0.2, harness y coste:** versiones del harness con diff, métricas antes y
  después de cada versión con tamaño de muestra, binario único por plataforma
  y checkpoints firmados.
- **v0.3, asesor heurístico:** recomendaciones deterministas de cambios en el
  harness, cada una enlazada a los eventos que la justifican, y comprobación
  de si el cambio funcionó.
- **Más adelante:** autoinformes opcionales del agente vía MCP, discrepancias
  entre lo que el agente informa y lo registrado, instancias de equipo.

Plan completo: [docs/ROADMAP.md](docs/ROADMAP.md).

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
