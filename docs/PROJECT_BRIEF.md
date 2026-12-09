# HAT: Harness Engineering & Agentic Organization Tool

> Documento de definición del proyecto. Es la fuente de verdad inicial para construir HAT desde cero con un agente de código (Claude Code). Describe la visión completa, pero el alcance a implementar ahora es **v0.1**.
>
> Versión del documento: 2 (9 de diciembre de 2026). Revisada contra la documentación vigente de Claude Code, Codex, MCP, OpenTelemetry y Node.js.

---

## 0. Instrucciones para el agente que construye HAT

1. Lee este documento completo antes de escribir código.
2. **Alcance actual: v0.1.** Las secciones de versiones posteriores existen para que el diseño de hoy no bloquee el de mañana. No las implementes salvo petición explícita.
3. Empieza por el hito M0 y los spikes de investigación (§19). No pases de hito sin cumplir sus criterios de aceptación.
4. Registra cada decisión relevante como ADR en `docs/adr/` (formato MADR). Si necesitas contradecir una decisión de este documento, redacta un ADR con la propuesta y **pregunta antes de aplicarlo**.
5. Claude Code y Codex publican versiones casi cada semana y cambian hooks, telemetría y formatos de sesión. Verifica siempre contra la documentación oficial (§25) y trabaja con payloads reales capturados como fixtures. No inventes campos. Si un dato de este documento no coincide con la documentación vigente, manda la documentación y anótalo en un ADR.
6. Idioma: código, comentarios, commits, README, ADRs y documentación del repo en **inglés** (proyecto open source). La interfaz de usuario en **inglés y español**.
7. Crea en la raíz un `CLAUDE.md` y un `AGENTS.md` con las convenciones del repo. HAT se construirá con agentes y debe ser legible para ellos.
8. Ante ambigüedad, pregunta. Ante dos opciones válidas, elige la más simple y reversible.
9. Usa HAT para construir HAT en cuanto la importación funcione (M2). Tus propias sesiones son el primer conjunto de datos real.

---

## 1. Visión

**En una frase:** HAT es un observador local y open source para agentes de código que convierte su actividad en un tablero kanban auditable y responde a una pregunta: *¿mi harness está mejorando?*

**Problema.** Cuando un agente falla, la pregunta útil en harness engineering es qué capacidad le falta al entorno y cómo hacerla legible y aplicable para el agente. Hoy nadie conecta de forma sistemática tres cosas:

1. La **unidad de trabajo** (objetivo, tarea, intento) con su árbol de agentes: sesión principal, subagentes y workflows.
2. El **harness** vigente en cada intento: instrucciones, skills, hooks, workflows guardados, configuración, modelo y nivel de esfuerzo.
3. El **resultado verificable**: qué falló, por qué, cuánto costó y si un cambio de harness lo corrigió.

**Qué es HAT en v0.1:** un observador pasivo. Importa el historial de sesiones de Claude Code y Codex, captura eventos en vivo mediante hooks, los guarda en un log local auditable y los muestra en un dashboard en localhost.

**Qué NO es HAT en v0.1:** no lanza agentes, no orquesta, no llama a ningún LLM y no envía datos fuera de la máquina.

**Hacia dónde va:** de observar a **aconsejar**. En versiones posteriores HAT recomendará el mecanismo mínimo suficiente para cada tarea (sesión única, subagentes, workflow de un tamaño concreto) con datos del historial del propio usuario, y medirá si los cambios de harness mejoran los resultados.

---

## 2. Panorama y diferenciación

El terreno se ha movido rápido. HAT debe posicionarse frente a lo que ya existe:

| Herramienta | Qué hace bien | Qué le falta respecto a HAT |
|---|---|---|
| Agent view de Claude Code (`claude agents`) | Despachar y supervisar sesiones en segundo plano, integrado | Solo Claude Code; sin historial analítico, harness ni auditoría |
| `/workflows` de Claude Code | Progreso de un workflow en curso, tokens por agente | Vista de una ejecución; no compara entre ejecuciones ni versiones de harness |
| `/insights` de Claude Code | Informe de fricciones y sugerencias generado por LLM a partir de sesiones locales | Puntual, gasta tokens, solo Claude Code, no verifica si las sugerencias funcionaron |
| agentsview (open source) | Analítica local de sesiones de más de 20 agentes leyendo sus ficheros, coste, búsqueda | Sin tablero de trabajo, sin harness, sin auditoría, sin recomendaciones |
| Vibe Kanban | Tablero para orquestar agentes con worktrees | En proceso de cierre como producto; pasa a mantenimiento comunitario |

**Diferenciación de HAT** (todo lo demás es secundario):

1. **Bucle de harness completo:** capturar, atribuir a una versión de harness, detectar fallos y discrepancias, recomendar un cambio y verificar si mejoró.
2. **Multiagente real:** Claude Code y Codex en el mismo modelo de datos, con `/goal` de ambos como objetivos de primera clase.
3. **Auditable:** log append-only verificable, apto para equipos y empresas.
4. **Determinista y barato:** los hechos y métricas no gastan tokens; la interpretación con IA es opcional, medida y etiquetada.

HAT no compite en número de agentes soportados ni en orquestación.

---

## 3. Principios de producto

1. **Observador primero.** Los agentes se ejecutan donde ya lo hacen. HAT escucha, mide y, más adelante, aconseja. Nunca lanza trabajo por su cuenta.
2. **Tres capas de información:**
   - **Hechos:** eventos capturados. Inmutables. Cero tokens.
   - **Métricas:** cálculos deterministas sobre los hechos. Cero tokens.
   - **Interpretación:** autoinformes del agente, recomendaciones o análisis con IA. Siempre etiquetada como tal y enlazada a los hechos en que se apoya.
3. **Captura multicanal con reconciliación.** Cada agente expone varias fuentes (hooks, ficheros de sesión, telemetría OTel). HAT las combina y deduplica; ninguna fuente única es imprescindible.
4. **Local-first y privado.** Todo vive en la máquina del usuario. Nada sale sin acción explícita.
5. **Nunca estorbar al agente.** Los hooks de HAT son asíncronos, no bloquean ni deciden, y nunca muestran errores al usuario dentro del agente.
6. **Gasto de tokens mínimo y visible.** v0.1 no gasta tokens. Cuando haya interpretación, su coste se mide y se muestra como *overhead del observador*.
7. **Dimensionar a la baja.** Cuando HAT recomiende, prefiere el mecanismo más pequeño que resuelve la tarea. Recomendar "esto no necesita un workflow" es tan valioso como recomendar uno.
8. **Auditable por diseño.** Log append-only con cadena de hashes y checkpoints firmados. El tablero es una proyección del log.
9. **Enums antes que texto libre.** Estados, causas y categorías son valores cerrados: se traducen gratis, se comparan y abaratan cualquier uso futuro de LLM.
10. **Rigor antes que gráficos bonitos.** Ninguna comparativa se muestra sin tamaño de muestra suficiente ni sin indicar sus factores de confusión. Ninguna estimación se muestra como dato medido.
11. **Accesible, claro y profesional.** Potente sin ser lioso. Divulgación progresiva: el novato ve resúmenes; el profesional baja hasta el evento crudo.
12. **Evolución sin roturas.** Esquema versionado, proyecciones reconstruibles desde el log y adaptadores desacoplados por agente.

---

## 4. Usuarios

| Perfil | Necesidad | Cómo le sirve HAT |
|---|---|---|
| **Primerizo** | Entender qué hace su agente y por qué se atasca | Historial importado desde el primer minuto, tablero claro, estados vacíos que enseñan, recomendaciones explicadas (modo aprendizaje) |
| **Profesional** | Mejorar su harness con datos | Árbol de agentes, timeline, métricas, comparativa entre versiones de harness, biblioteca de workflows medida |
| **Equipo / empresa** (futuro) | Trazabilidad, auditoría y control de coste | Log verificable con checkpoints firmados, exportación, retención, despliegue gestionado, instancia compartida |

---

## 5. Alcance por versiones

### v0.1: Base determinista (ALCANCE ACTUAL)

- **Importación** del historial de sesiones de Claude Code y Codex desde sus ficheros locales (primer valor en minutos).
- **Captura en vivo** con hooks asíncronos de Claude Code y Codex en **macOS, Linux y Windows**.
- Esquema de eventos normalizado, versionado, con árbol de agentes (sesión, subagentes, workflows).
- Almacenamiento local SQLite con log append-only, cadena de hashes y contenido separado de los metadatos.
- Captura de la **huella del harness** en cada sesión y en cada cambio (solo datos, sin vista todavía; ver §20).
- Servidor local con API y actualizaciones en vivo, con arranque automático.
- Dashboard con **tablero kanban**, **timeline en árbol** de cada run y estado de los `/goal`.
- Interfaz en inglés y español.
- CLI: `init`, `import`, `start`, `status`, `doctor`, `verify`, `export`, `uninstall`.
- Distribución como binario único por plataforma y como plugin de Claude Code.

**Fuera de alcance en v0.1:** receptor OpenTelemetry, coste en dinero, skill, autoinformes, recomendaciones, mod de Claude Code, vista de harness, multiusuario, sincronización remota, orquestación.

### v0.2: Harness y coste

- Receptor OTLP local para la telemetría de Claude Code y Codex: coste, tokens por tipo, atribución a workflows, skills y plugins.
- Vista de versiones del harness con diff.
- Comparativa de métricas entre versiones de harness con rigor estadístico (§18).
- Importación de resultados de `claude plugin eval` como experimentos controlados.
- Etiquetado manual de causas de fallo.
- Checkpoints firmados y anclaje externo opcional del log.

### v0.3: Asesor heurístico e interpretación

- Skill `hat-plan` (formato Agent Skills, común a ambos agentes) que consulta `hat recommend`.
- Recomendaciones deterministas del mecanismo adecuado por tarea.
- Autoinformes del agente mediante `hat report` y detección de discrepancias con los hechos.
- Mod opcional para Claude Code: panel o banda con el estado de la tarea y comandos `/hat` sin turno de modelo.
- Tablero de mejoras de harness generado a partir de fallos etiquetados.
- Medición del overhead de tokens del observador.

### v0.4: Asesor con historial

- Recomendaciones basadas en el historial del propio usuario: rangos de coste y tasa de éxito por mecanismo, tamaño y modelo.
- Biblioteca de workflows guardados como parte del harness: versionado, métricas por workflow y propuesta de guardar patrones repetidos.

### Futuro (sin compromiso)

- Instancia de equipo autoalojada con RBAC, que además puede actuar como colector OTLP del equipo.
- Exportación a OpenTelemetry (convenciones GenAI) y a Agent Trace para atribución de código.
- Vista del tablero como MCP App dentro de clientes compatibles.
- Agrupación de agent teams de Claude Code.
- Adaptadores para otros agentes.

---

## 6. Arquitectura

```mermaid
flowchart LR
  subgraph Agentes
    CC[Claude Code]
    CX[Codex]
    TR[("Ficheros de sesión\n~/.claude/projects\n~/.codex/sessions")]
  end
  subgraph HAT
    HK["hat hook (async, efímero)"]
    SP[("spool/ un fichero por evento")]
    IM["Importadores"]
    OT["Receptor OTLP (v0.2)"]
    SV["Servidor local 127.0.0.1"]
    DB[("SQLite: log + contenido + proyecciones")]
    WEB["Dashboard web"]
    CLI["hat CLI: recommend, report (v0.3)"]
  end
  CC -- "hooks" --> HK
  CX -- "hooks" --> HK
  HK --> SP
  SP -- "vigilancia del directorio" --> SV
  CC --> TR
  CX --> TR
  TR --> IM --> SV
  CC -. "OTLP (v0.2)" .-> OT
  CX -. "OTLP (v0.2)" .-> OT
  OT -.-> SV
  SV --> DB
  SV -- "REST + SSE" --> WEB
  CLI -.-> SV
```

**Flujo de captura en vivo (spool-first):**

1. El agente dispara un hook asíncrono que ejecuta `hat hook <agent>` con el JSON del evento por stdin.
2. `hat hook` añade metadatos baratos (instante, rama y SHA de Git si procede), escribe el evento en `spool/` como **un fichero por evento** (escritura en temporal y renombrado atómico) y termina con código 0. No usa la red ni toca la base de datos.
3. Si el servidor no está en ejecución y el evento es de inicio de sesión, `hat hook` lo arranca en segundo plano (desacoplado).
4. El servidor vigila `spool/`, normaliza con el adaptador, deduplica, aplica redacción, añade al log con su hash encadenado, actualiza proyecciones, notifica por SSE y borra el fichero del spool.
5. El servidor se apaga solo tras un periodo configurable sin eventos ni clientes conectados.

**Flujo de importación:** los importadores leen los ficheros de sesión de cada agente, generan los mismos eventos normalizados con `capture: "transcript"` y pasan por la misma deduplicación. Sirven para el historial inicial y para reconciliar lo que los hooks no ven (por ejemplo, uso de tokens).

**Componentes:**

| Componente | Responsabilidad |
|---|---|
| `core` | Esquema de eventos (Zod), tipos de dominio, enums, versionado, upcasters, hash, redacción |
| `store` | SQLite, migraciones, log append-only, almacén de contenido, proyecciones reconstruibles |
| `capture` | Entrada `hat hook`, escritor de spool, arranque del servidor |
| `adapters/claude-code` | Normalización de hooks, importador de sesiones, instalador, capacidades (más tarde, mapeo OTel) |
| `adapters/codex` | Lo mismo para Codex |
| `server` | API HTTP, vigilancia del spool, ingesta, SSE, servir el dashboard, autenticación local |
| `cli` | Punto de entrada `hat` y todos sus comandos |
| `web` | Dashboard React |
| `i18n` | Catálogos de traducción compartidos (en, es) |
| `otlp` | Receptor OTLP/HTTP (paquete vacío con README hasta v0.2) |
| `advisor` | Reglas de recomendación (paquete vacío con README hasta v0.3) |
| `integrations/` | Plugin de Claude Code, plantilla de hooks de Codex, skill compartida |

---

## 7. Stack técnico

Verifica las versiones estables actuales al iniciar. Cada decisión marcada con ADR se documenta en M0 o al cerrar el spike correspondiente.

| Área | Decisión | Motivo |
|---|---|---|
| Lenguaje | **TypeScript** estricto en todas las capas | Un único esquema compartido entre captura, servidor y web |
| Runtime y distribución | **A decidir en spike S2.** Hipótesis por defecto: **Bun** con `bun build --compile` para un binario único por plataforma. Alternativa: **Node.js 26 LTS** (`node:sqlite`, en estado *release candidate*) distribuido por npm | Ni Claude Code ni Codex exigen Node instalado; un binario evita esa dependencia, arranca rápido para los hooks y funciona en Windows con hooks en forma exec. Bun pertenece a Anthropic y lo usa Claude Code. El SEA de Node sigue en desarrollo activo y no soporta macOS x64 (ADR) |
| SQLite | `bun:sqlite` o `node:sqlite` según S2, **detrás de una interfaz propia** | Sin compilación nativa; permite cambiar de runtime sin tocar el dominio |
| Servidor HTTP | **Hono** | Basado en estándares web, funciona igual en Bun y en Node |
| Validación | **Zod** | Esquemas en runtime y tipos derivados |
| Tiempo real | **Server-Sent Events** | Unidireccional, simple, suficiente |
| Frontend | **React + Vite** | Ecosistema amplio, fácil de contribuir |
| Componentes accesibles | **React Aria Components** | Accesibilidad sólida, incluido arrastrar y soltar con teclado (ADR) |
| Estilos | **Tailwind CSS** con tokens de diseño en variables CSS | Temas claro/oscuro y densidad configurables |
| Datos en cliente | **TanStack Query** | Caché y sincronización con SSE |
| i18n | **i18next / react-i18next** | Pluralización e interpolación |
| Iconos | **Lucide** | Licencia permisiva, consistente |
| IDs | **ULID** | Ordenables por tiempo |
| Tests | **Vitest** (lógica pura), tests de integración en el runtime elegido, **Playwright** + **axe-core** (e2e y accesibilidad) | |
| Lint y formato | **Biome** | Una sola herramienta rápida (ADR) |
| Monorepo | **pnpm workspaces** o **Bun workspaces** según S2 | |
| CI | **GitHub Actions**, matriz ubuntu, macos y windows | Soporte real de las tres plataformas desde el día uno |
| Versionado | **Changesets** + SemVer | |
| Publicación | Binarios en GitHub Releases con sumas de verificación, atestaciones de procedencia y SBOM; script de instalación; Homebrew; paquete npm opcional | Confianza y auditoría de la cadena de suministro |
| Licencia | **Apache 2.0** | Permisiva y con concesión de patentes |

**Nombre del paquete:** verifica disponibilidad en npm y Homebrew antes de publicar. Usa un nombre provisional con scope (por ejemplo `@hat-tool/cli`) y registra la decisión en un ADR. El binario se llama `hat`.

---

## 8. Distribución e integración con cada agente

### Instalación de HAT

- Script de instalación (`curl … | sh` y `irm … | iex`) que deja el binario en `~/.hat/bin/hat` (ruta estable) y lo añade al PATH.
- `hat init` configura los agentes detectados. Ofrece `--dry-run` con el diff exacto.

### Claude Code: plugin

HAT se distribuye como **plugin de Claude Code**, con el propio repositorio actuando como marketplace (`.claude-plugin/marketplace.json`). El plugin contiene:

- `hooks/hooks.json` con hooks de tipo `command` en **forma exec** (`command` + `args`), `async: true`, apuntando a `~/.hat/bin/hat hook claude-code`.
- En v0.3: la skill `hat-plan` y, opcionalmente, un mod (§13).

Alternativa sin plugin: `hat init` escribe los mismos hooks en `~/.claude/settings.json` con marcadores identificables.

### Codex: hooks de usuario

Los plugins de Codex con hooks solo se cargan si se instalan a mano en la app de escritorio y no son elegibles para el directorio público. Por eso HAT integra Codex escribiendo en `~/.codex/hooks.json`:

- Hooks con `async = true` salvo `SessionEnd`, que Codex ejecuta siempre de forma síncrona (su manejador debe tardar milisegundos).
- **Definición estable:** el comando apunta siempre a `~/.hat/bin/hat`. Codex exige revisar y confiar en cada hook no gestionado y vincula la confianza a su hash; una definición que no cambia entre versiones de HAT evita pedir una nueva revisión en cada actualización (verificar en S1).
- El onboarding explica cómo revisar y confiar en los hooks con `/hooks` o desde Ajustes en la app.

### Reglas comunes

- `hat init` hace copia de seguridad, fusiona sin pisar hooks existentes, es idempotente y `hat uninstall` revierte exactamente lo añadido.
- Nunca usar hooks de tipo `prompt` o `agent`: gastan tokens.
- Nunca devolver decisiones ni contexto al agente desde un hook de HAT.

---

## 9. Estructura del repositorio

```
hat/
├── AGENTS.md
├── CLAUDE.md
├── LICENSE                         # Apache 2.0
├── README.md                       # en inglés; enlace a README.es.md
├── README.es.md
├── CONTRIBUTING.md
├── SECURITY.md
├── .claude-plugin/
│   └── marketplace.json            # el repo como marketplace del plugin
├── docs/
│   ├── PROJECT_BRIEF.md            # este documento
│   ├── adr/
│   ├── spikes/
│   ├── architecture.md
│   ├── event-schema.md             # generado o sincronizado desde core
│   └── adapters/
│       ├── claude-code.md
│       └── codex.md
├── packages/
│   ├── core/
│   ├── store/
│   ├── capture/
│   ├── adapters/
│   │   ├── claude-code/
│   │   └── codex/
│   ├── server/
│   ├── cli/
│   ├── web/
│   ├── i18n/
│   ├── otlp/                       # placeholder hasta v0.2
│   └── advisor/                    # placeholder hasta v0.3
├── integrations/
│   ├── claude-code-plugin/         # .claude-plugin/plugin.json, hooks/hooks.json
│   ├── codex/                      # plantilla de hooks.json
│   └── skills/hat-plan/            # SKILL.md compartido (v0.3)
├── fixtures/
│   ├── claude-code/                # hooks y sesiones reales anonimizadas, por versión del agente
│   └── codex/
├── assets/brand/                   # logo SVG, favicon
└── .github/workflows/
```

---

## 10. Modelo de dominio

| Entidad | Definición | Origen |
|---|---|---|
| **Project** | Un repositorio observado | Remoto Git normalizado; sin remoto, ruta absoluta |
| **Goal** | Objetivo con condición de cumplimiento | `/goal` de Claude Code y de Codex (spike S3), o creado a mano |
| **Task** | Unidad de trabajo que el humano quiere conseguir | Una por run por defecto (título = primer prompt truncado). El usuario puede renombrarla y **vincular varios runs como intentos** |
| **Run** | Una sesión o hilo de un agente | `session_id` / identificador de hilo |
| **AgentNode** | Nodo del árbol de agentes dentro de un run: agente principal, subagente, agente de workflow o compañero de equipo | `agent_id`, `agent_type`, `parent_agent_id` cuando el agente los expone |
| **WorkflowRun** | Ejecución de un workflow dinámico, con sus fases y agentes | Llamada a la herramienta `Workflow` y subagentes asociados; `workflow.run_id` vía OTel en v0.2 |
| **NativeTask** | Tarea de la lista interna del agente | `TaskCreated` / `TaskCompleted` de Claude Code |
| **Event** | Hecho atómico capturado | Hooks, importación, OTel, usuario |
| **HarnessSnapshot** | Huella del harness vigente | Inicio de sesión y eventos de cambio (§20) |
| **FailureCause** | Causa de un fallo (enum) | Determinista cuando el agente la expone; manual en v0.2; sugerida en v0.3 |
| **Report** | Autoinforme del agente | v0.3 vía `hat report` |

Relaciones: `Project 1..n Goal`, `Goal 0..n Task`, `Task 1..n Run`, `Run 1..n AgentNode` (árbol), `Run 0..n WorkflowRun`, `Run 0..n NativeTask`, `Run 1..n Event`, `Run 1..n HarnessSnapshot` (el harness puede cambiar a mitad de sesión).

### Columnas del tablero

El estado de una tarea se **deriva** de los eventos de su último run, salvo las transiciones humanas.

| Columna | Regla |
|---|---|
| **Backlog** | Tarea creada a mano sin runs |
| **Working** | Run activo con actividad reciente |
| **Needs you** | Última señal = petición de permiso o espera de entrada (en Claude Code, notificaciones `permission_prompt`, `idle_prompt` o `agent_needs_input`; en ambos, `PermissionRequest`) |
| **Review** | El run terminó y la tarea no ha sido aceptada |
| **Done** | El humano la marca como aceptada (acción explícita, queda en el log) |
| **Dropped** | El humano la descarta, o el run terminó en error no recuperable |

Los umbrales son configurables. Las transiciones humanas se registran como eventos con `capture: "user"`. Las tareas nativas del agente aparecen como lista de comprobación dentro de la tarjeta, nunca como tarjetas propias.

---

## 11. Esquema de eventos

### Sobre (envelope)

```ts
// packages/core: definido con Zod; este es el tipo resultante
interface HatEvent {
  id: string;                 // ULID
  schemaVersion: number;      // empieza en 1
  occurredAt: string;         // ISO 8601; instante según el agente si existe
  receivedAt: string;         // ISO 8601; instante de ingesta
  agent: "claude-code" | "codex" | string;
  agentVersion?: string;
  capture: "hook" | "transcript" | "otel" | "user" | "hat";
  type: HatEventType;         // enum normalizado
  projectId: string;
  runId?: string;
  agentNodeId?: string;       // nodo del árbol de agentes
  parentAgentNodeId?: string;
  workflowRunId?: string;
  taskId?: string;
  goalId?: string;
  correlation?: {             // identificadores nativos para unir fuentes
    promptId?: string; turnId?: string; toolUseId?: string; requestId?: string;
  };
  dedupKey: string;           // clave idempotente derivada de identificadores nativos
  context?: { model?: string; effort?: string; permissionMode?: string };
  git?: { branch?: string; headSha?: string };
  payload: Record<string, unknown>;   // tipado por `type` mediante unión discriminada
  contentRef?: string;        // hash del contenido redactado, guardado aparte (§12)
  prevHash: string;
  hash: string;               // sha256(prevHash + JSON canónico del evento sin `hash`)
}
```

El hash cubre `contentRef`, nunca el contenido. Así el contenido puede purgarse por retención o privacidad sin romper la cadena.

### Tipos normalizados en v0.1

Sesión y turno: `session.started`, `session.ended`, `prompt.submitted`, `turn.stopped`, `turn.failed`, `turn.interrupted`.
Herramientas: `tool.started`, `tool.completed`, `tool.failed`, `permission.requested`.
Agentes: `agent.started`, `agent.stopped`, `workflow.started`, `workflow.completed`.
Contexto y modelo: `context.compacted`, `model.switched`, `instructions.loaded`, `config.changed`, `usage.recorded`.
Trabajo: `native_task.created`, `native_task.completed`, `goal.set`, `goal.verdict`, `goal.cleared`.
HAT y usuario: `harness.snapshot`, `task.created`, `task.updated`, `task.accepted`, `task.dropped`, `run.linked`, `import.completed`.

### Correspondencia orientativa con las fuentes

| HAT | Claude Code | Codex |
|---|---|---|
| `session.started` / `ended` | `SessionStart` / `SessionEnd` | `SessionStart` / `SessionEnd` (solo hilo principal) |
| `prompt.submitted` | `UserPromptSubmit` | `UserPromptSubmit` |
| `tool.started` / `completed` | `PreToolUse` / `PostToolUse` | `PreToolUse` / `PostToolUse` |
| `tool.failed` | `PostToolUseFailure` | Derivar del payload de `PostToolUse` (verificar) |
| `permission.requested` | `PermissionRequest`, `Notification` | `PermissionRequest` |
| `turn.stopped` | `Stop` | `Stop` |
| `turn.failed` | `StopFailure` (con tipo de error) | Verificar en S1 |
| `turn.interrupted` | Verificar en S1 | `Interrupt` |
| `agent.started` / `stopped` | `SubagentStart` / `SubagentStop` | `SubagentStart` / `SubagentStop` |
| `workflow.*` | `PreToolUse`/`PostToolUse` de la herramienta `Workflow` | No aplica |
| `context.compacted` | `PreCompact` / `PostCompact` | `PreCompact` / `PostCompact` |
| `model.switched` | `PostModelSwitch` | `PreModelRequest` / `PostModelRequest` (verificar contenido) |
| `instructions.loaded` | `InstructionsLoaded` | Importación |
| `config.changed` | `ConfigChange` | No aplica |
| `native_task.*` | `TaskCreated` / `TaskCompleted` | No aplica |
| `goal.*` | Entradas del transcript (spike S3) | App Server `thread/goal/*` o ficheros de sesión (spike S3) |
| `usage.recorded` | Importación del transcript; OTel en v0.2 | Registros `token_count` de la sesión; OTel en v0.2 |

**Esta tabla es orientativa.** Confírmala en S1 y S5 contra la documentación vigente y payloads reales. Registra solo los hooks necesarios para v0.1.

### Causas de fallo deterministas

Cuando el agente expone el tipo de error, la causa se asigna sin LLM. Por ejemplo, `StopFailure` de Claude Code distingue `rate_limit`, `authentication_failed`, `billing_error`, `max_output_tokens`, `server_error` y otros. El enum de HAT separa causas de **entorno** (límites, autenticación, red) de causas de **harness** (contexto ausente, herramienta ausente, especificación ambigua, test inestable), porque solo las segundas se arreglan cambiando el harness.

### Deduplicación y versionado

- La misma acción puede llegar por hook, transcript y OTel. `dedupKey` se deriva de identificadores nativos (`tool_use_id`, `prompt_id`, UUID de mensaje, `turn_id`). La primera llegada entra en el log; las siguientes enriquecen campos ausentes mediante un evento de corroboración, nunca reescribiendo.
- Cualquier cambio incompatible incrementa `schemaVersion`. Los eventos antiguos se leen mediante *upcasters* en `core`.
- Las proyecciones se borran y reconstruyen desde el log con `hat rebuild`.

---

## 12. Almacenamiento y auditoría

### Rutas

```
~/.hat/                  # sobrescribible con la variable HAT_HOME
├── bin/hat              # binario con ruta estable
├── hat.db               # SQLite (modo WAL)
├── config.json          # configuración global
├── token                # token local aleatorio, permisos 0600 (o equivalente en Windows)
├── server.json          # puerto y PID del servidor en ejecución
├── spool/               # eventos pendientes, un fichero por evento, permisos 0700
└── logs/                # logs internos de HAT, con rotación
```

En cada repositorio, un fichero opcional y versionable `hat.config.json`: nombre del proyecto, ficheros adicionales del harness y nivel de captura.

### Tablas (orientativo)

- `events`: log append-only. Sin `UPDATE` ni `DELETE`.
- `content`: contenido redactado direccionado por hash, purgable según retención.
- `harness_blobs`: ficheros del harness direccionados por hash.
- `projects`, `goals`, `tasks`, `runs`, `agent_nodes`, `workflow_runs`, `harness_snapshots`: proyecciones.
- `checkpoints`: hash de cabeza de la cadena cada N eventos o cada día.
- `meta`: versiones de esquema de base de datos y de eventos.

### Auditoría

- **Cadena de hashes** global: cada evento incluye el hash del anterior. El orden de la cadena es el orden de ingesta; los eventos importados conservan su `occurredAt` histórico.
- `hat verify` recorre la cadena, señala la primera ruptura y valida los checkpoints.
- `hat export` produce JSONL con eventos, hashes y checkpoints, verificable fuera de HAT.
- **Retención:** purgar contenido elimina filas de `content` y añade un evento de retención; la cadena sigue verificando porque solo cubre el hash del contenido.
- Las acciones humanas en el dashboard son eventos del log.
- v0.2: **checkpoints firmados** con una clave Ed25519 guardada en el llavero del sistema, y **anclaje externo opcional** del hash de checkpoint (commit en un repositorio Git o sello de tiempo RFC 3161). Una cadena de hashes local por sí sola detecta cambios accidentales, pero no impide que alguien con acceso reescriba toda la cadena; la firma y el anclaje cierran ese hueco.

---

## 13. Captura en detalle

### Hooks (v0.1)

- Tipo `command`, **forma exec** (ejecutable más `args`, sin shell), **asíncronos** cuando el agente lo permite. En Windows, la forma exec exige un `.exe` real: otro motivo para el binario único.
- Un único comando para todos los eventos: el nombre del evento viene en `hook_event_name` dentro del JSON.
- `hat hook` siempre termina con código 0 y sin salida. Los fallos internos van a `~/.hat/logs/`.
- Presupuesto: arranque y escritura en spool por debajo de 50 ms p95 (relevante sobre todo para `SessionEnd` en Codex, que es síncrono).
- Nada costoso en el hook: parseo de transcripts, diffs y estadísticas los hace el servidor.

### Importación de sesiones (v0.1)

- Claude Code guarda sus sesiones como JSONL bajo `~/.claude/projects/`; Codex, como ficheros `rollout-*.jsonl` bajo `~/.codex/sessions/AAAA/MM/DD/`.
- Ninguno de los dos formatos es una API documentada y estable. Parsers versionados por versión del agente, defensivos ante campos desconocidos, con fixtures reales y tests de regresión.
- `hat init` ofrece importar los últimos 30 días (configurable) tras una pantalla de consentimiento que explica qué se lee. Se respeta el nivel de captura: por defecto solo metadatos.
- `hat import --watch` (o el servidor) reconcilia sesiones activas para completar uso de tokens y datos que los hooks no aportan.

### Telemetría OpenTelemetry (v0.2)

- Claude Code exporta métricas y eventos con coste en USD, tokens por tipo (incluida caché), modelo, esfuerzo, atribución a agente, skill, plugin y servidor MCP, líneas de código, commits y PR. Los eventos de workflows incluyen `workflow.run_id` y `workflow.name`, y los de subagentes `agent_id` y `parent_agent_id`. El contenido va redactado por defecto.
- Codex exporta eventos como `codex.api_request`, `codex.tool_result`, `codex.tool_decision` y `codex.sse_event` (con recuento de tokens al completar la respuesta), con el prompt redactado por defecto.
- HAT expone un receptor OTLP/HTTP local (`/v1/logs`, `/v1/metrics`) con JSON y protobuf. `hat init --telemetry` configura el entorno a nivel de usuario: los `.claude/settings.json` de repositorio no pueden activar la telemetría ni elegir su destino.
- Si la organización fija el destino OTLP mediante configuración gestionada, HAT lo detecta y sigue funcionando con hooks e importación.
- HAT nunca activa variables que registran contenido (`OTEL_LOG_USER_PROMPTS`, `OTEL_LOG_TOOL_DETAILS`, `log_user_prompt` y similares) salvo petición explícita.

### Mod de Claude Code (v0.3, opcional)

Un mod es un plugin con funciones JavaScript que Claude Code ejecuta en su propio proceso y que puede dibujar en la interfaz. HAT puede ofrecer:

- Una banda o panel con la tarea actual, el estado del `/goal`, alertas y overhead del observador.
- Comandos `/hat` que responden **sin turno de modelo**, es decir, sin gastar tokens.
- Una alerta propia de tamaño de workflow cuando ultracode está activo, porque ultracode desactiva el aviso nativo de *Large workflow*.

Requisitos: solo observar (nunca aprobar ni reescribir llamadas), declarar el mínimo de llamadas a la API de mods y publicar la salida de `claude plugin validate` en la documentación para que cualquiera compruebe qué hace. Los mods no están aislados y se ejecutan con los permisos del usuario.

---

## 14. Servidor y API

- Escucha **solo en 127.0.0.1**, en un puerto configurable (reintento en el siguiente libre y registro en `server.json`).
- Sirve el dashboard compilado en `/` y la API en `/api`.

Endpoints v0.1 (orientativos):

| Método | Ruta | Uso |
|---|---|---|
| GET | `/api/projects` | Lista de proyectos |
| GET | `/api/projects/:id/board` | Tareas agrupadas por columna |
| GET | `/api/runs/:id` | Detalle de un run con su árbol de agentes |
| GET | `/api/runs/:id/events` | Timeline paginada, filtrable por nodo de agente |
| POST | `/api/tasks` / PATCH `/api/tasks/:id` | Crear, renombrar, aceptar, descartar |
| POST | `/api/tasks/:id/link-run` | Vincular un run como intento |
| POST | `/api/import` | Lanzar una importación |
| GET | `/api/stream` | SSE con cambios |
| GET | `/api/health` | Estado |

v0.2 añade `/v1/logs` y `/v1/metrics` (OTLP). Todas las mutaciones generan eventos en el log. Los esquemas se definen en `core` y se reutilizan en el cliente.

---

## 15. Seguridad y privacidad

- **Token local obligatorio** en cada petición HTTP. El dashboard lo recibe al abrirse desde `hat start` (fragmento de URL que se guarda en memoria y se elimina de la barra). Los hooks no lo necesitan porque escriben en el spool.
- **Validación de `Host` y `Origin`** contra DNS rebinding y peticiones desde otras webs. CORS cerrado.
- **Niveles de captura** configurables, aplicados igual a hooks, importación y OTel:
  - `metadata` (por defecto): tipos, tiempos, nombres de herramientas, códigos de salida, rutas de fichero, tokens. Sin texto de prompts ni salidas.
  - `full`: contenido completo redactado.
  - `minimal`: solo tipos y tiempos.
- **Redacción de secretos** antes de persistir con un conjunto de reglas mantenido (estilo gitleaks) más patrones propios, probado con fixtures.
- Sin telemetría de HAT. Si en el futuro la hubiera, será opt-in explícito.
- **Entornos gestionados:** en organizaciones con `allowManagedHooksOnly`, los hooks de usuario y de plugins no gestionados no se ejecutan. HAT documenta el despliegue mediante configuración gestionada o plugins habilitados por la organización, y `hat doctor` detecta el bloqueo.
- **Cadena de suministro:** binarios firmados (notarización en macOS, firma en Windows cuando sea viable), sumas de verificación, atestaciones de procedencia y SBOM.
- `SECURITY.md` con el proceso de reporte de vulnerabilidades.

---

## 16. Dashboard: UX, accesibilidad e i18n

### Vistas v0.1

1. **Inicio del proyecto:** responde en cinco segundos a "¿cómo va?". Tareas activas, tareas que necesitan al humano, goals en curso con su último veredicto, últimos runs terminados.
2. **Tablero:** columnas del §10. Tarjetas con título, agente, estado, duración, nº de herramientas y fallos, resumen del árbol ("3 subagentes, 1 workflow con 12 agentes") y lista de tareas nativas. Filtros por agente, goal y modelo.
3. **Detalle de run:** timeline en **árbol** (agente principal, subagentes, workflows con sus fases), plegable, con iconos por tipo, duraciones, fallos resaltados y payload expandible. Divulgación progresiva: resumen, detalle y JSON crudo.
4. **Ajustes:** idioma, tema, densidad, nivel de captura, proyectos, importación.
5. **Onboarding:** asistente de primer uso con importación del historial. Si no hay datos, estados vacíos que explican qué hacer.

### Requisitos de UX

- Primer valor en menos de cinco minutos desde la instalación gracias a la importación.
- Aspecto sobrio y profesional. Paleta contenida; el color se reserva para estados.
- Navegación completa con teclado, atajos documentados y paleta de comandos prevista en el diseño (puede llegar en v0.2).
- Actualizaciones en vivo sin saltos de layout. Densidad cómoda y compacta. Tema claro, oscuro y automático.
- Todo contenido generado por IA (v0.3+) lleva etiqueta visible y enlaza a los eventos que lo respaldan.
- Las estimaciones se muestran siempre marcadas como tales, con su método. Si una métrica no existe, se indica "no disponible".

### Accesibilidad (requisito, no mejora)

- Objetivo **WCAG 2.2 nivel AA**.
- El tablero permite mover tarjetas **sin arrastrar** (menú "Mover a…" y teclado), en línea con el criterio 2.5.7 *Dragging Movements*.
- El árbol de agentes usa el patrón de árbol accesible (navegación con flechas, estados expandido y plegado anunciados).
- Estados comunicados con **color, icono y texto** a la vez. Contraste suficiente en ambos temas. Foco siempre visible.
- Anuncios `aria-live` para cambios relevantes, sin saturar. Respeto a `prefers-reduced-motion`.
- axe-core en CI sin violaciones; revisión manual con lector de pantalla antes de cada release.

### i18n

- Inglés y español desde el primer componente. **Ningún texto visible en código.**
- Test que detecte cadenas sin traducir y claves que falten en algún idioma.
- Los enums se traducen en la interfaz y se guardan en forma canónica en inglés.
- Fechas, números, duraciones y monedas con `Intl`.

---

## 17. Identidad visual

- **Nombre:** HAT (Harness Engineering & Agentic Organization Tool).
- **Logo:** un **casco de ingeniería** (hard hat), en SVG simple, legible a 16 px y en monocromo. Encaja con "engineering" y con el doble sentido de *harness* como arnés de seguridad.
- **Restricción:** evitar cualquier parecido con logotipos existentes de la industria del software basados en sombreros (en particular, un fedora rojo). Formas y colores propios.
- Entregables en `assets/brand/`: logo, isotipo, favicon y variantes clara y oscura. En v0.1 basta una versión provisional limpia.

---

## 18. Métricas

### v0.1 (deterministas, desde el log)

- Duración de cada run, tarea y goal; nº de turnos evaluados por goal.
- Nº de llamadas a herramientas y tasa de fallo **por herramienta**.
- Tiempo esperando al humano e **intervenciones humanas** (permisos, interrupciones, prompts a mitad de un goal).
- Nº de compactaciones de contexto, distinguiendo automáticas de manuales (señal de harness o contexto sobredimensionado).
- Tamaño del árbol: subagentes y agentes de workflow por run.
- Intentos por tarea; tareas aceptadas frente a descartadas.
- Tokens por tipo (entrada, salida, lectura y escritura de caché) cuando el transcript los aporta, y **ratio de acierto de caché**.

### v0.2

- Coste en USD desde la telemetría de Claude Code. Para otras fuentes, coste estimado con una tabla de precios versionada, siempre marcado como estimación. En planes de suscripción se muestra como "coste equivalente de API".
- Coste por tarea **aceptada**, líneas añadidas y eliminadas, commits y PR.
- Métricas por workflow (`workflow.run_id`) y por nivel de esfuerzo.

### Rigor en la comparativa de harness

- Comparar cohortes por versión de harness **estratificadas** por agente, modelo, nivel de esfuerzo, mecanismo y tipo de tarea.
- Mostrar mediana e intervalo intercuartílico, con intervalo de confianza por bootstrap.
- Tamaño mínimo por cohorte configurable (por defecto 10); por debajo, el estado es "datos insuficientes".
- Avisar de factores de confusión: cambio simultáneo de modelo, de versión del agente o de tipo de tarea.
- Distinguir datos observacionales de **experimentos controlados**: los resultados de `claude plugin eval`, que comparan con y sin plugin, se importan como evidencia de mayor calidad.

---

## 19. Plan de trabajo v0.1

### Spikes de investigación (antes de M1, resultados en `docs/spikes/`)

| ID | Pregunta | Resultado esperado |
|---|---|---|
| **S1** | ¿Qué hooks exponen hoy Claude Code y Codex, con qué payload, cómo se comportan en modo asíncrono y en forma exec en Windows? ¿Reaparece la revisión de confianza de Codex al actualizar el binario? ¿Qué ve el usuario si el binario no existe? | Tabla confirmada del §11 y fixtures reales de ambos agentes en las tres plataformas |
| **S2** | ¿Bun compilado o Node 26 LTS? | ADR con mediciones: arranque en frío del hook por SO, tamaño del binario, soporte de SQLite, firma y notarización, falsos positivos de antivirus en Windows |
| **S3** | ¿Cómo leer el estado de los goals? En Claude Code, entradas de cumplido o fallido y veredictos del evaluador en el transcript; en Codex, `thread/goal/get` y `thread/goal/updated` del App Server o los ficheros de sesión | Método viable por agente, o conclusión de que requiere autoinforme |
| **S4** | ¿Qué datos de tokens y coste aporta cada fuente (transcript, hooks, OTel) en cada agente? | Matriz de cobertura y decisión sobre qué mostrar en v0.1 y v0.2 |
| **S5** | ¿Qué estructura tienen hoy los ficheros de sesión de ambos agentes, incluidos subagentes y resultados de workflows, y cuánto cambian entre versiones? | Parsers iniciales, fixtures por versión y estrategia de compatibilidad |

### Hitos

| Hito | Contenido | Criterios de aceptación |
|---|---|---|
| **M0** Scaffolding | Monorepo, TypeScript estricto, Biome, tests, CI en 3 SO, licencia, README, CONTRIBUTING, SECURITY, CLAUDE.md, AGENTS.md, ADRs iniciales (§22), spikes | CI verde en ubuntu, macos y windows con un test trivial por paquete |
| **M1** Core y store | Esquema Zod, enums, upcasters, `dedupKey`, hash encadenado, separación de contenido, redacción, SQLite tras interfaz, proyecciones y `rebuild` | Tests de cadena (incluida manipulación), de retención sin romper la cadena, de redacción y de reconstrucción |
| **M2** Importación y esqueleto | Importadores de Claude Code y Codex, `hat import`, dashboard mínimo de solo lectura (tablero y timeline) | El historial real del desarrollador aparece en el tablero; fixtures de S5 normalizados |
| **M3** Captura en vivo | `hat hook`, spool-first, arranque y apagado automático del servidor, plugin de Claude Code, hooks de Codex, instalador seguro | Hook con código 0 ante cualquier error; presupuesto de latencia en CI; sin duplicados entre hook e importación |
| **M4** Servidor completo | API, SSE, token, validación de Host/Origin, vigilancia del spool | Tests de integración de ingesta, orden, deduplicación y rechazo sin token o con Origin ajeno |
| **M5** Dashboard completo | Inicio, tablero, árbol de agentes, goals, ajustes, onboarding, i18n, temas, densidad | axe sin violaciones; e2e de mover tarjeta y navegar el árbol con teclado; todas las cadenas en en/es |
| **M6** CLI y distribución | `init`, `start`, `status`, `doctor`, `verify`, `export`, `uninstall`; binarios, script de instalación, firma | e2e de init y uninstall en los 3 SO dejan la configuración del agente como estaba |
| **M7** Release 0.1.0 | Dogfooding, documentación de usuario en/es, changelog | Una semana de uso real sin pérdida de eventos ni fallos que afecten al agente |

---

## 20. Preparación para versiones siguientes

Estas decisiones se toman **ahora** para no tener que migrar después.

### Huella del harness (se captura desde v0.1)

- Se toma en `session.started` y se actualiza ante `instructions.loaded`, `config.changed` y `model.switched`. Un run puede tener varios segmentos de harness.
- Registra lo **declarado** (ficheros presentes) y lo **efectivamente cargado** (en Claude Code, el hook `InstructionsLoaded` indica qué `CLAUDE.md` y reglas entraron en contexto).
- Ficheros por defecto (configurables en `hat.config.json`): `AGENTS.md` y `CLAUDE.md` en toda la jerarquía, `.claude/rules/**`, `.claude/settings.json`, `.claude/skills/**`, `.claude/agents/**`, `.claude/workflows/**`, `.codex/config.toml`, `.codex/hooks.json`, directorios de skills de Codex, y ficheros de plan o goal habituales.
- Contexto: versión del agente, modelo, nivel de esfuerzo, modo de permisos, ultracode activo o no, plugins y servidores MCP configurados.
- Contenido direccionado por hash en `harness_blobs`, con límite por fichero y respetando el nivel de captura. `HarnessSnapshot.id` = hash del conjunto.

### Asesor (v0.3 y v0.4, solo diseño)

- **Entrega:** skill `hat-plan` en formato Agent Skills (el mismo `SKILL.md` sirve para Claude Code y Codex), que ejecuta `hat recommend --json`. En Claude Code, el plugin puede añadir `hat` al PATH mediante `bin/`. Preferir skill más CLI frente a un servidor MCP: las herramientas MCP ocupan contexto en cada sesión y la skill solo carga su descripción hasta que se usa. Un servidor MCP queda como opción para agentes sin shell.
- **Salida:** mecanismo recomendado (enum: `single_session`, `subagents`, `workflow_small`, `workflow_medium`, `workflow_large`, `parallel_sessions`, `agent_team`), modelo sugerido por fase, rango de coste esperado (p25 a p75) y de tasa de éxito cuando haya historial, códigos de motivo (enum) y bandera de "historial insuficiente".
- **Reglas:** solo recomienda mecanismos que el adaptador declara como disponibles y activados (los agent teams son experimentales y vienen desactivados). Nunca lanza nada. Incluye reglas de eficiencia, por ejemplo avisar de bajo acierto de caché en workflows con muchos agentes paralelos.
- **Modo aprendizaje** para primerizos: cada recomendación explica el porqué en lenguaje llano.
- **Calidad:** la skill se evalúa con `claude plugin eval` comparando contra una línea base sin plugin.

### Autoinformes y discrepancias (v0.3, solo diseño)

- `hat report` por CLI con campos enum: `outcome` (`succeeded` | `partial` | `failed` | `blocked`), `cause` (enum del §11), `evidence` (referencias a comandos o tests) y un `note` con límite estricto de caracteres validado.
- Solo en hitos: fin de tarea o bloqueo. Nunca por paso.
- Reglas deterministas de discrepancia, cada una como evento enlazado a los eventos que la demuestran. Ejemplos: `succeeded` con el último comando de tests terminado en error; `succeeded` sin ninguna evidencia de verificación; ficheros modificados fuera del ámbito declarado.

### Interfaz de adaptador (extensibilidad)

```ts
interface AgentAdapter {
  id: "claude-code" | "codex" | string;
  displayName: string;
  detect(): Promise<{ installed: boolean; version?: string }>;
  capabilities(version?: string): AdapterCapabilities; // hooks asíncronos, subagentes, workflows,
                                                       // goals, tareas nativas, OTel, mods, agent teams
  install(opts: InstallOptions): Promise<InstallPlan>;  // plan aplicable y reversible
  uninstall(opts: InstallOptions): Promise<InstallPlan>;
  normalizeHook(payload: unknown, ctx: CaptureContext): HatEventDraft[];
  importSessions(opts: ImportOptions): AsyncIterable<HatEventDraft>;
  normalizeOtel?(record: unknown): HatEventDraft[];     // v0.2
  harnessFiles(): readonly string[];
}
```

Añadir un agente nuevo requiere solo un paquete adaptador y sus fixtures.

---

## 21. Calidad y definición de hecho

Una tarea está hecha cuando:

- Tiene tests (unidad y, si toca I/O o varios paquetes, integración).
- Pasa lint, typecheck y CI en los tres sistemas operativos.
- No añade textos visibles sin traducir.
- En UI: pasa axe y es usable con teclado.
- Si cambia el esquema de eventos: incrementa versión o justifica por qué no, e incluye upcaster y test.
- Si toca un parser de agente: añade fixtures de la versión del agente afectada.
- Si toma una decisión de arquitectura: tiene ADR.
- La documentación afectada está actualizada.

Commits con **Conventional Commits**. PRs pequeños y enfocados.

---

## 22. ADRs iniciales

1. Licencia Apache 2.0.
2. TypeScript en todas las capas.
3. Runtime y distribución (resultado de S2).
4. HAT como observador pasivo en v0.1 (sin orquestación ni LLM).
5. Captura multicanal (hooks, importación, OTel) con deduplicación por identificadores nativos.
6. Spool-first: hooks sin red, servidor como único escritor, arranque y apagado automáticos.
7. Log append-only con cadena de hashes, contenido separado y tablero como proyección.
8. Almacenamiento global en `~/.hat` con configuración opcional por repositorio.
9. Seguridad local: 127.0.0.1, token y validación de Host/Origin.
10. Esquema de eventos versionado y alineado con OpenTelemetry GenAI cuando haya equivalente.
11. Integración con Claude Code como plugin y con Codex mediante hooks de usuario.
12. React Aria Components por accesibilidad.
13. i18n en/es desde el inicio con enums canónicos en inglés.
14. Nombre del paquete y canales de publicación.

---

## 23. Convenciones

- TypeScript `strict`, sin `any` implícito. Errores tipados.
- Código de dominio sin dependencias del runtime: Bun o Node solo en los bordes (almacenamiento, sistema de ficheros, servidor).
- Nombres de eventos en `dominio.accion` en pasado (`tool.completed`).
- Fechas siempre en UTC ISO 8601 en datos; formato local solo en la interfaz.
- Logs internos estructurados en JSON.
- Sin dependencias con licencias incompatibles con Apache 2.0.

---

## 24. Glosario

- **Harness:** todo lo que rodea al modelo y condiciona cómo trabaja el agente: instrucciones (AGENTS.md, CLAUDE.md, reglas), skills, hooks, subagentes, workflows guardados, herramientas, configuración, modelo y esfuerzo.
- **Harness engineering:** disciplina de diseñar y mejorar ese entorno para que los agentes hagan trabajo fiable.
- **Run:** una sesión o hilo de un agente.
- **Árbol de agentes:** el agente principal de un run y todos los agentes que lanza (subagentes, agentes de workflow, compañeros de equipo).
- **Subagente:** trabajador que el agente lanza con su propio contexto y que devuelve un resumen.
- **Workflow dinámico:** script que el agente escribe y un runtime ejecuta para orquestar muchos subagentes en paralelo (Claude Code).
- **Ultracode:** ajuste de Claude Code que hace que el agente planifique un workflow para cada tarea sustancial.
- **Agent team:** varias sesiones coordinadas por un líder con lista de tareas compartida (Claude Code, experimental).
- **Goal:** objetivo con condición de cumplimiento que el agente persigue durante varios turnos (`/goal` en Claude Code y Codex).
- **Mod:** plugin de Claude Code con funciones que se ejecutan dentro de Claude Code y pueden dibujar en su interfaz.
- **Captura multicanal:** combinación de hooks, ficheros de sesión y telemetría para reconstruir lo ocurrido.
- **Autoinforme:** resumen estructurado que el propio agente envía a HAT (v0.3).
- **Discrepancia:** contradicción entre un autoinforme y los hechos capturados.
- **Overhead del observador:** tokens que consume HAT frente a los que consume el run observado.

---

## 25. Referencias oficiales

Verifica siempre la versión vigente de estas fuentes antes de implementar.

**Harness engineering**
- OpenAI. *Harness engineering: leveraging Codex in an agent-first world.* https://openai.com/index/harness-engineering/

**Claude Code** (Anthropic)
- *Hooks reference.* https://code.claude.com/docs/en/hooks
- *Run agents in parallel* (subagentes, agent view, agent teams, workflows). https://code.claude.com/docs/en/agents
- *Orchestrate subagents at scale with dynamic workflows* (incluye ultracode). https://code.claude.com/docs/en/workflows
- *Keep Claude working toward a goal* (`/goal`). https://code.claude.com/docs/en/goal
- *Monitoring usage* (OpenTelemetry). https://code.claude.com/docs/en/monitoring-usage
- *Add components to a plugin.* https://code.claude.com/docs/en/plugins/components
- *Mods overview.* https://code.claude.com/docs/en/plugins/mods
- *Test plugins with evals.* https://code.claude.com/docs/en/plugin-evals
- *Agent view.* https://code.claude.com/docs/en/agent-view

**Codex** (OpenAI)
- *Hooks.* https://learn.chatgpt.com/docs/hooks
- *Codex App Server* (incluye `thread/goal/*`). https://learn.chatgpt.com/docs/app-server
- *Advanced configuration: observability and telemetry.* https://learn.chatgpt.com/docs/config-file/config-advanced
- *Build plugins.* https://developers.openai.com/codex/plugins/build
- *Codex app commands* (`/goal`). https://developers.openai.com/codex/app/commands
- *Using goals in Codex* (Cookbook). https://developers.openai.com/cookbook/examples/codex/using_goals_in_codex

**Estándares**
- Model Context Protocol. *Specification 2026-07-28.* https://modelcontextprotocol.io/specification/2026-07-28
- Anthropic. *Donating Agent Skills to the Agentic AI Foundation.* https://www.anthropic.com/news/donating-agent-skills-to-the-agentic-ai-foundation
- Agent Skills. *Specification.* https://github.com/agentskills/agentskills
- OpenTelemetry. *Semantic Conventions for Generative AI systems* (estado Development). https://opentelemetry.io/docs/specs/semconv/gen-ai/
- Agent Trace. *Open specification for AI code attribution.* https://github.com/cursor/agent-trace
- W3C. *Web Content Accessibility Guidelines (WCAG) 2.2.* https://www.w3.org/TR/WCAG22/
- Apache Software Foundation. *Apache License 2.0.* https://www.apache.org/licenses/LICENSE-2.0

**Runtime**
- Node.js. *Releases.* https://nodejs.org/about/previous-releases
- Node.js. *SQLite* (estado *release candidate* en v26). https://nodejs.org/api/sqlite.html
- Node.js. *Single executable applications.* https://nodejs.org/api/single-executable-applications.html
- Anthropic. *Anthropic acquires Bun as Claude Code reaches $1B milestone.* https://www.anthropic.com/news/anthropic-acquires-bun-as-claude-code-reaches-usd1b-milestone
