<p align="center">
  <img src="assets/brand/logo.svg" alt="" width="96" height="96">
</p>

# HAT: Harness Engineering & Agentic Organization Tool

[English](README.md)

> **Estado: previo a la primera versión.** Los hitos M0–M5 de v0.1 están
> implementados y probados en Linux, macOS y Windows; falta M6 (una semana de
> uso real y la publicación de 0.1.0). Aún no está publicado en npm. Estado
> completo, benchmarks y costes: [docs/REPORT.es.md](docs/REPORT.es.md).

![Tablero de HAT en modo oscuro](docs/images/board-dark-es.png)

HAT es un observador local y open source para agentes de código. Convierte su
actividad en un tablero kanban auditable y responde a una pregunta: **¿mi
harness está mejorando?**

Cuando un agente falla, la pregunta útil en harness engineering es qué
capacidad le falta a su entorno: instrucciones, skills, hooks, herramientas,
configuración. Hoy existen tableros que orquestan agentes y plataformas que
trazan llamadas individuales al modelo. HAT ocupa la capa intermedia: conecta
la **unidad de trabajo** (tarea, intento, objetivo) con el **harness** que la
produjo.

## Qué hace v0.1

- Captura eventos de [Claude Code](https://code.claude.com/docs/en/hooks) y
  [Codex](https://developers.openai.com/codex/hooks) mediante sus hooks, en
  macOS, Linux y Windows.
- Los guarda en local, en SQLite, como un log append-only con cadena de hashes
  que puedes verificar (`hat verify`) y exportar (`hat export`).
- Toma la huella de tu harness (`AGENTS.md`, `CLAUDE.md`, skills, configuración
  de hooks) al inicio de cada sesión.
- Muestra un tablero kanban en vivo y la timeline de cada run en `127.0.0.1`,
  en inglés y español, accesible (objetivo WCAG 2.2 AA).

## Qué no hace v0.1

No lanza ni orquesta agentes, no llama a ningún LLM, no gasta tokens y no envía
datos fuera de tu máquina. No hay telemetría.

## Instalación

HAT aún no está en npm. Desde una copia del repositorio (Node.js 22.13+ y pnpm):

```sh
git clone https://github.com/CarlosGutierrezMartin/HarnessAsana ~/hat-src
cd ~/hat-src
pnpm install:local
```

Compila e instala el comando `hat` y arranca una instalación guiada que detecta
tus agentes, muestra exactamente qué va a cambiar y pregunta antes de tocar
nada. Puedes repetirla cuando quieras con `hat setup`.

![Instalación guiada](docs/images/setup.png)

## CLI

```
hat setup       Instalación guiada (recomendado)
hat init        Instala los hooks de HAT para los agentes detectados
hat start       Arranca el servidor local y abre el dashboard (--background)
hat stop        Detiene el servidor local
hat service     Arranca el servidor al iniciar sesión (install|uninstall)
hat status      Muestra el estado del servidor y de la captura
hat doctor      Diagnostica la instalación
hat verify      Verifica la cadena de hashes del log de eventos
hat export      Exporta los eventos como JSONL verificable
hat uninstall   Elimina exactamente lo que añadió init
```

## Documentación

- [Guía de uso](docs/user-guide.es.md)
- [Informe: estado, arquitectura, benchmarks y costes](docs/REPORT.es.md)
- [Documento del proyecto](docs/PROJECT_BRIEF.md): visión, alcance y hoja de ruta
- [Arquitectura](docs/architecture.md) (en inglés)
- [Registros de decisiones de arquitectura](docs/adr/) (en inglés)
- [Contribuir](CONTRIBUTING.md) · [Seguridad](SECURITY.md) ·
  [Convenciones para agentes](AGENTS.md)

## Licencia

[Apache License 2.0](LICENSE)
