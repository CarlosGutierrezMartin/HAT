# HAT v0.1: estado, arquitectura, benchmarks y costes

[English](REPORT.md) · Redactado el 2026-09-23 · Rama
`claude/init-repo-from-doc-lznpw8`

Este informe reúne qué se ha construido, por qué, cómo rinde y cuánto cuesta.
Cada cifra procede de una medición descrita en la [§5](#5-benchmarks) o de una
fuente de la [§8](#8-fuentes). Las estimaciones se señalan como tales.

## Índice

1. [Resumen](#1-resumen)
2. [Hitos frente al documento del proyecto](#2-hitos-frente-al-documento-del-proyecto)
3. [Arquitectura](#3-arquitectura)
4. [Diseño](#4-diseño)
5. [Benchmarks](#5-benchmarks)
6. [Costes](#6-costes)
7. [Qué no está verificado todavía](#7-qué-no-está-verificado-todavía)
8. [Fuentes](#8-fuentes)
9. [Índice de documentos](#9-índice-de-documentos)

---

## 1. Resumen

- **Los hitos M0–M5 de v0.1 están implementados**, con 188 tests unitarios y de
  integración y 15 tests end-to-end. El CI está en verde en Ubuntu, macOS y
  Windows con Node 22, 24 y 26, más un job e2e del dashboard con axe.
- **Falta M6:** una semana de uso real y la publicación de 0.1.0. HAT ya ha
  observado parte de su propio desarrollo ([§5.6](#56-uso-propio-dogfooding)),
  lo que destapó y permitió corregir un bug.
- **HAT no gasta tokens de LLM.** En una sesión intensiva de un agente (~394
  eventos de hook por hora, medido) cuesta unos 13–27 s de procesos y 0,56 MB
  de disco por hora con el nivel de captura por defecto.
- **Desarrollarlo con un agente de IA costó 34,44 $ a precio de lista de la
  API** hasta el comienzo de este informe (medido con los registros de uso de
  la propia sesión, ver [§6.3](#63-desarrollo-con-un-agente-de-ia)).

## 2. Hitos frente al documento del proyecto

| Hito | Criterios de aceptación (§17) | Estado |
|---|---|---|
| M0 Scaffolding | CI verde en ubuntu, macos y windows con un test por paquete | ✅ Cumplido (run 35911781107, 9/9 jobs) |
| M1 Core y store | Tests de cadena con manipulación, redacción con fixtures, reconstrucción de proyecciones | ✅ Cumplido (`chain.test.ts`, `redact.test.ts`, `event-store.test.ts`, `projections.test.ts`) |
| M2 Captura | Fixtures de S1 normalizados; hook con código 0 ante cualquier error; p95 en presupuesto en CI | ✅ Cumplido para Claude Code (fixtures reales) y Codex (fixtures sintéticos conformes a su esquema). Puerta de latencia en CI en 3 SO |
| M3 Servidor | Tests de integración: ingesta, orden, rechazo sin token y con Origin ajeno | ✅ Cumplido (`server.test.ts`, 13 tests con HTTP real) |
| M4 Dashboard | axe sin violaciones; e2e de mover tarjeta con teclado; todas las cadenas en/es | ✅ Cumplido (5 vistas × 2 temas con etiquetas WCAG 2.2 AA; movimiento solo con teclado; tests de paridad y de texto hardcodeado) |
| M5 CLI completa | e2e de init/uninstall en 3 SO dejan la configuración como estaba | ✅ Cumplido (`cli.test.ts`: restauración byte a byte para ambos agentes, ambos ámbitos y modo plugin) |
| M6 Release | Una semana de uso real sin pérdida de eventos ni fallos en el agente | ⏳ Pendiente (requiere tiempo de calendario; ver [§7](#7-qué-no-está-verificado-todavía)) |

Spikes (§17): S1 hooks ✅, S2 driver SQLite ✅, S3 `/goal` de Codex parcial (los
hooks no lo exponen; los goals siguen siendo manuales), S4 uso de tokens ✅.
Detalles en [spikes/](spikes/README.md).

## 3. Arquitectura

```mermaid
flowchart LR
  subgraph Agentes
    CC[Claude Code]
    CX[Codex]
  end
  subgraph HAT["HAT (un paquete npm, solo local)"]
    HK["hook.cjs<br/>17 KB, asíncrono, siempre sale con 0"]
    SP[("~/.hat/spool/*.jsonl")]
    SV["Servidor Fastify<br/>127.0.0.1, token, Host/Origin"]
    DB[("SQLite (node:sqlite)<br/>cadena de hashes append-only + proyecciones")]
    WEB["Dashboard React<br/>tablero, timeline, ajustes"]
  end
  CC -- "hook de comando (JSON por stdin)" --> HK
  CX -- "hook de comando (JSON por stdin)" --> HK
  HK -- "POST /api/ingest (timeout 300 ms)" --> SV
  HK -. "servidor caído" .-> SP
  SP -. "se ingiere al arrancar" .-> SV
  CC -. "OpenTelemetry (opcional)" .-> SV
  CX -. "OpenTelemetry (opcional)" .-> SV
  SV --> DB
  SV -- "REST + SSE" --> WEB
```

**Flujo.** El agente dispara un hook de comando asíncrono. El hook lee el
payload, detecta el proyecto y el estado de Git leyendo `.git` directamente,
normaliza con el adaptador del agente, aplica el nivel de captura y la
redacción de secretos, y lo envía al servidor. Si el servidor no está, escribe
el lote en el spool y termina igualmente con código 0. El servidor es el único
escritor: valida cada evento, asigna un `seq` sin huecos, encadena su hash
(`sha256(prevHash + JSON RFC 8785)`), actualiza las proyecciones en la misma
transacción y envía un resumen por SSE. El dashboard vuelve a pedir lo que
muestra. Los tokens, cuando el agente exporta OpenTelemetry, llegan por
`/v1/logs` y `/v1/traces` como eventos `usage.reported`.

**Paquetes:** ver [architecture.md](architecture.md). Tamaño: 6.787 líneas de
TypeScript de código y 2.234 de tests.

### Decisiones (ADR)

Las 20 decisiones están en [adr/](adr/README.md). Las que van más allá del
documento del proyecto, y por qué:

| ADR | Decisión | Por qué importa |
|---|---|---|
| [0011](adr/0011-sqlite-driver.md) | `node:sqlite` en lugar de `better-sqlite3` | Sin compilación nativa ni scripts de instalación en ningún SO |
| [0014](adr/0014-canonical-json-hash-chain.md) | JSON canónico RFC 8785 + `seq` sin huecos | Exportaciones verificables desde cualquier lenguaje; se detectan borrados y reordenaciones |
| [0015](adr/0015-hook-invocation.md) | Hooks asíncronos, forma exec, bundle CommonJS autocontenido | Los agentes nunca esperan a HAT; las rutas de Windows con espacios no necesitan comillas |
| [0016](adr/0016-install-as-agent-plugin.md) | Claude Code: instalación como plugin local | HAT no reescribe los ajustes del usuario; se activa y desactiva desde `/plugin` |
| [0017](adr/0017-otlp-receiver-for-usage.md) | Tokens mediante la exportación OpenTelemetry de los agentes | Interfaz documentada en lugar de transcripts sin documentar |
| [0018](adr/0018-zod-single-contract.md) | Zod 4 como contrato único, JSON Schema generado | Una sola definición para validación, tipos, documentación y herramientas externas |
| [0019](adr/0019-supply-chain-policy.md) | Sin scripts de instalación, 3 días de espera para versiones nuevas | Cierra las dos vías de ataque más comunes en npm |
| [0020](adr/0020-frontend-baseline.md) | React Compiler, Tailwind v4, TanStack Router | Actualizaciones en vivo baratas; cada vista tiene URL |

## 4. Diseño

**Dirección:** un instrumento de ingeniería: señalética de seguridad sobre
papel milimetrado. Superficies en grafito neutro, ámbar de seguridad solo para
la marca y el foco, y el color reservado a los estados, siempre junto a un
icono y un texto. Una franja de peligro marca la única columna que necesita a
la persona.

**Tipografía**, alojada localmente (sin peticiones externas, OFL-1.1): Barlow
Condensed para la señalética, Atkinson Hyperlegible Next para el texto
(diseñada para la legibilidad) y JetBrains Mono para los datos.

**Accesibilidad:** objetivo WCAG 2.2 AA, verificado con axe en todas las vistas
y ambos temas; las tarjetas se mueven sin arrastrar mediante un menú de
teclado (2.5.7); anuncios `aria-live` corteses; foco visible; movimiento
reducido; enlace para saltar al contenido. La estructura para lectores de
pantalla (landmarks, un solo H1, orden de encabezados, nombre en cada control
y parada de foco) se comprueba en CI sobre el árbol de accesibilidad en ambos
idiomas, más una revisión manual con VoiceOver/NVDA antes de cada versión
(ADR 0030).

| Tablero (claro, menú "Mover a" abierto) | Tablero (oscuro, en español) |
|---|---|
| ![Tablero](images/board-light.png) | ![Tablero oscuro](images/board-dark-es.png) |

| Resumen del proyecto | Timeline de un run |
|---|---|
| ![Resumen](images/project-home.png) | ![Timeline](images/run-timeline.png) |

Las capturas usan los datos de demostración de `scripts/seed-demo.mjs`.

## 5. Benchmarks

**Fidelidad:** media. Payloads reales y procesos reales, pero en una sola
máquina de desarrollo más los runners de GitHub, no en máquinas de usuarios.
Máquina local: Linux x64, 4 vCPU Intel Xeon a 2,10 GHz, Node 22.22.2. Todos se
pueden repetir con los comandos indicados.

### 5.1 Volumen real de eventos

Medido capturando todos los hooks de la sesión de Claude Code 2.1.281 que
construyó HAT (43 minutos de trabajo autónomo): **284 eventos, 394 por hora**,
~99 % `PreToolUse`/`PostToolUse`. Tamaños: mediana 2,4 KB, p95 23 KB, máximo
166 KB. Solo se conservan la mezcla de eventos y los tamaños
(`bench/data/session-profile.json`, sin contenido). Una sesión interactiva con
una persona escribiendo debería ser más lenta, así que 394/h es una
estimación alta.

### 5.2 Latencia del hook (lo que ve el agente)

`node bench/hook-latency.mjs`: lanza el hook real con un payload real. Tiempo
de reloj por invocación, en ms. Presupuesto (§11): p95 < 150 ms. Los hooks son
asíncronos, así que este tiempo tampoco bloquea al agente.

| Máquina | `node` vacío p95 | spool p95 | servidor p95 | SessionStart p95 |
|---|---|---|---|---|
| Linux local, Node 22 | 36 | 57 | 74 | 72 |
| GitHub ubuntu-latest, Node 24 | 28 | 29 | 36 | 44 |
| GitHub macos-latest (arm64), Node 24 | 34 | 34 | 39 | 45 |
| GitHub windows-latest, Node 24 | 52 | 71 | 81 | 105 |

Tabla completa e historial: [bench/results/ci-hook-latency-2026-09-23.md](../bench/results/ci-hook-latency-2026-09-23.md).
Optimizaciones que salieron de las mediciones: bundle CommonJS en vez de ESM
(evita cargar undici, −47 %), `node:http` bajo demanda y SHA-256 en JS puro en
lugar de cargar `node:crypto` (SessionStart en Windows: de 162 a 62 ms de p95).

### 5.3 Almacenamiento (pipeline de producción, 20.000 eventos por nivel)

`node bench/store.ts 20000`: genera payloads con la mezcla y los tamaños
reales y los pasa por normalización, nivel de captura, redacción, cadena de
hashes y SQLite en disco.

| Nivel de captura | Bytes/evento | BD para 20k eventos | Escritura | Verificar 20k | Reconstruir 20k | Consulta del tablero | Exportar 20k |
|---|---|---|---|---|---|---|---|
| minimal | 918 | 17,5 MiB | 3.147/s | 0,32 s | 1,3 s | 1,1 ms | 0,17 s |
| metadata (por defecto) | 1.413 | 26,9 MiB | 2.972/s | 0,36 s | 1,3 s | 2,4 ms | 0,24 s |
| full | 8.721 | 166,3 MiB | 1.891/s | 1,2 s | 1,7 s | 1,0 ms | 0,84 s |

El payload bruto medio era de 7.202 bytes. La primera medición de `full`
guardaba 15.420 bytes/evento porque `raw` duplicaba el contenido ya
normalizado; se corrigió (−43 %).

### 5.4 Servidor y dashboard

`node bench/server.mjs 5000`, contra la CLI compilada:

| Métrica | Resultado |
|---|---|
| Ingesta de un evento por petición (como los hooks), p50 / p95 | 1,2 / 1,8 ms |
| Rendimiento de ingesta, secuencial / 8 clientes concurrentes | 755 / 2.084 eventos/s |
| Retraso de entrega por SSE, p50 / p95 | 1,0 / 1,6 ms |
| Memoria residente del servidor tras la carga | 102 MiB |
| Bundle del dashboard (JS / CSS / fuentes) | 672 / 21 / 142 KiB, servido desde 127.0.0.1 |
| Tablero con 400 tarjetas, carga hasta la primera tarjeta (Chromium) p50 / máx. | 0,60 / 0,68 s |

### 5.5 Puertas de calidad

| Puerta | Resultado |
|---|---|
| Tests unitarios y de integración | 188 superados (26 ficheros), en 3 SO × 3 versiones de Node |
| End-to-end (Playwright) | 15 superados: mover con teclado, i18n, gestión del token, 10 pasadas de axe |
| axe, etiquetas WCAG 2.2 AA | 0 violaciones en 5 vistas × claro/oscuro |
| Puerta de latencia del hook | Superada en 3 SO; relativa al p95 de `node` vacío en runners degradados |
| Restauración de la configuración al desinstalar | Idéntica byte a byte (tests con JSON a 4 espacios, CRLF y ficheros inexistentes) |

### 5.6 Uso propio (dogfooding)

HAT se instaló en esta misma sesión de Claude Code (`hat init --scope project
--mode settings` y después `hat start`). El primer evento fue al spool porque
el servidor aún no estaba arrancado y se ingirió al arrancar, como estaba
diseñado; `hat doctor` dio todas las comprobaciones en verde. Destapó un bug:
`hat status | head` fallaba con `EPIPE`; corregido. Falta la semana de uso real
que pide M6.

## 6. Costes

### 6.1 Ejecutar HAT (por usuario)

| Recurso | Coste | Base |
|---|---|---|
| Tokens de LLM | **0 $**: HAT nunca llama a un modelo | Diseño (ADR 0003); ningún SDK de Anthropic, OpenAI ni de otro modelo en `pnpm-lock.yaml` |
| Tiempo de proceso por hora de agente | ~13–22 s (Linux) a ~27 s (Windows) de procesos de hook de vida corta, tiempo de reloj | 394 eventos/h × p50 del hook por la ruta del servidor (§5.1, §5.2) |
| Tiempo del servidor por hora de agente | < 1 s | 394 eventos × ~1,2 ms (§5.4) |
| Disco por hora de agente | 0,36 MB minimal · **0,56 MB metadata** · 3,4 MB full | §5.3 × 394 eventos/h |
| Disco al mes, 4 h de agente al día, 22 días (ejemplo) | 31 MB · **48 MB** · 300 MB | Lo mismo × 88 h |
| Memoria | ~100 MiB mientras el servidor está en marcha | §5.4 |
| Red | Nada fuera de la interfaz local | ADR 0007 |

La exportación opcional de OpenTelemetry (para ver tokens) no añade coste de
LLM: el agente envía registros que ya produce.

### 6.2 Integración continua

Tiempo de reloj medido por push (run 35919090691 más el job e2e del run
35921232863):

| SO | Jobs | Tiempo por job | Total por push |
|---|---|---|---|
| Ubuntu | 3 + e2e | 33–52 s; e2e 74 s | ~3,2 min |
| macOS | 3 | 26–33 s | ~1,5 min |
| Windows | 3 | 87–94 s | ~4,5 min |

El repositorio es privado, así que estos minutos cuentan contra el plan de
GitHub de su propietario. La API de uso de GitHub devolvió 0 ms facturables
para el run 35919090691. Las tarifas por minuto y los multiplicadores por SO
vigentes deben consultarse en la documentación oficial de facturación de
GitHub; no se pudieron obtener desde el entorno de desarrollo, así que aquí no
se cita ningún precio.

### 6.3 Desarrollo con un agente de IA

Medido con los registros de uso de esta sesión de Claude Code (agente
principal, un subagente y dos sesiones anidadas de prueba), de 19:12 a 21:24
UTC del 2026-09-23, con los precios de lista de Anthropic de la referencia de
la API de Claude incluida en Claude Code 2.1.281 (Opus 5.5: 4 $ entrada, 20 $
salida y 0,20 $ lectura de caché por millón de tokens; escritura de caché al
doble de la entrada con el TTL de 1 hora que usa este entorno; Haiku 4.5:
1 $ / 5 $):

| Modelo | Peticiones | Tokens de salida | Lectura de caché | Escritura de caché | Coste |
|---|---|---|---|---|---|
| Claude Opus 5.5 | 274 | 396.483 | 102,2 M | 746.570 | 34,34 $ |
| Claude Haiku 4.5 | 8 | 316 | 185.429 | 40.191 | 0,10 $ |
| **Total** | | | | | **34,44 $** |

Cubre M0–M5, los spikes, los fixtures, los benchmarks y toda la documentación
excepto este informe, cuya redacción añade unos pocos dólares más. Son
equivalentes a precio de lista de la API: con un plan de suscripción el cargo
real es distinto.

### 6.4 Trabajo pendiente hasta 0.1.0 (estimación)

| Tarea | Esfuerzo (estimado) |
|---|---|
| Una semana de uso real y corregir lo que aparezca | 1 semana de calendario; 1–3 sesiones de agente como esta, unos 30–100 $ a precio de lista |
| Fixtures reales: Codex (todos los hooks), Claude Code en macOS/Windows y los eventos de Claude que faltan | 1–2 h con los agentes instalados |
| Reservar el scope `@hat-tool` en npm y configurar la publicación con provenance | 1–2 h |
| Confirmar que `conversation.id` de Codex = `session_id` del hook, y la carpeta de skills de proyecto de Codex | < 1 h con Codex |

## 7. Qué no está verificado todavía

Dicho claramente para que nada se tome por un hecho:

- **Codex no se ha ejecutado.** Sus fixtures cumplen los esquemas oficiales del
  código de Codex, pero no son capturas. El vínculo entre la telemetría de Codex
  (`conversation.id`) y el `session_id` del hook no está confirmado.
- **Los fixtures de Claude Code son solo de Linux.** `PermissionRequest`,
  `Notification`, `StopFailure` y `PostCompact` se mapean según la
  documentación oficial, no según capturas.
- **La instalación como plugin (ADR 0016) se verificó con la CLI real de
  `claude`** en un directorio de configuración aislado, pero el CI la prueba con
  una CLI simulada.
- **La semana de uso real (M6)** no ha ocurrido.
- Las webs oficiales de Codex, OpenTelemetry, W3C, IETF y GitHub no eran
  accesibles desde el entorno de desarrollo; donde hacían falta, el spike o el
  ADR correspondiente indica la fuente primaria usada en su lugar.

## 8. Fuentes

Fuentes oficiales o primarias, con la versión o fecha consultada:

- Anthropic, *Claude Code hooks reference*, *Plugins reference*, *Plugin
  marketplaces*, *Monitoring*: https://code.claude.com/docs/en/ (2026-09-23),
  más el comportamiento observado en Claude Code 2.1.281.
- Código fuente de OpenAI Codex, commit `ab021e9f`: https://github.com/openai/codex
  (esquemas de hooks, descubrimiento y confianza, OpenTelemetry).
- Node.js, *SQLite* (v22 y v24): https://nodejs.org/api/sqlite.html; índice de
  versiones https://nodejs.org/dist/index.json.
- RFC 8785 (JCS), a través del repositorio de referencia
  https://github.com/cyberphone/json-canonicalization.
- Especificación ULID https://github.com/ulid/spec e implementación de
  referencia https://github.com/ulid/javascript.
- Especificación OTLP de OpenTelemetry:
  https://github.com/open-telemetry/opentelemetry-proto/blob/main/docs/specification.md.
- Reglas por defecto de gitleaks (MIT), commit `b58d3f10`: https://github.com/gitleaks/gitleaks.
- Precios de los modelos de Anthropic: referencia de la API de Claude incluida
  en Claude Code 2.1.281 (en caché desde 2026-06-24).
- Tiempos y logs de GitHub Actions: runs 35911781107, 35919090691 y 35921232863
  de este repositorio.
- README de `@vitejs/plugin-react` 6 (configuración del React Compiler) y
  metadatos del registro de npm de cada dependencia (versiones y licencias).

## 9. Índice de documentos

| Área | Documentos |
|---|---|
| Alcance | [PROJECT_BRIEF.md](PROJECT_BRIEF.md) |
| Arquitectura | [architecture.md](architecture.md), [event-schema.md](event-schema.md), [event-schema.json](event-schema.json) |
| Decisiones | [adr/](adr/README.md) (0001–0020) |
| Investigación | [spikes/](spikes/README.md) (S1–S4) |
| Adaptadores | [adapters/claude-code.md](adapters/claude-code.md), [adapters/codex.md](adapters/codex.md) |
| Usuarios | [user-guide.md](user-guide.md), [user-guide.es.md](user-guide.es.md) |
| Diseño | §4, [images/](images/), [../assets/brand/](../assets/brand/README.md) |
| Benchmarks | [../bench/](../bench/), [../bench/results/](../bench/results/) |
| Contribuir | [../AGENTS.md](../AGENTS.md), [../CONTRIBUTING.md](../CONTRIBUTING.md), [../SECURITY.md](../SECURITY.md) |
