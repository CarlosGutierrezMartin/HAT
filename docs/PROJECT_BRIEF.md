# HAT: Harness Engineering & Agentic Organization Tool

> Documento de definición del proyecto. Es la fuente de verdad inicial para construir HAT desde cero con un agente de código (Claude Code). Describe la visión completa, pero el alcance a implementar ahora es **v0.1**.

---

## 0. Instrucciones para el agente que construye HAT

1. Lee este documento completo antes de escribir código.
2. **Alcance actual: v0.1.** Las secciones de v0.2 y v0.3 existen para que el diseño de hoy no bloquee el de mañana. No las implementes salvo petición explícita.
3. Empieza por el hito M0 y los spikes de investigación (§17). No pases de hito sin cumplir sus criterios de aceptación.
4. Registra cada decisión relevante como ADR en `docs/adr/` (formato MADR). Si necesitas contradecir una decisión de este documento, redacta un ADR con la propuesta y **pregunta antes de aplicarlo**.
5. Los formatos de hooks de Claude Code y Codex cambian con frecuencia. Verifica siempre contra la documentación oficial (§23) y trabaja con payloads reales capturados como fixtures. No inventes campos.
6. Idioma: código, comentarios, commits, README, ADRs y documentación del repo en **inglés** (proyecto open source). La interfaz de usuario en **inglés y español**.
7. Crea en la raíz un `CLAUDE.md` y un `AGENTS.md` con las convenciones del repo. HAT se construirá con agentes y debe ser legible para ellos.
8. Ante ambigüedad, pregunta. Ante dos opciones válidas, elige la más simple y reversible.

---

## 1. Visión

**En una frase:** HAT es un observador local y open source para agentes de código que convierte su actividad en un tablero kanban auditable y responde a una pregunta: *¿mi harness está mejorando?*

**Problema.** Hoy existen dos familias de herramientas:

- Tableros que orquestan agentes (lanzan tareas, gestionan worktrees, revisan diffs).
- Plataformas de observabilidad de LLMs que trabajan a nivel de llamada al modelo o traza.

Falta la capa intermedia: la **unidad de trabajo** (tarea, intento, objetivo) conectada con el **harness** (instrucciones, skills, hooks, configuración, modelo). En harness engineering, cuando un agente falla, la pregunta útil es qué capacidad le falta al entorno y cómo hacerla legible y aplicable para el agente. Ninguna herramienta muestra de forma sistemática qué fallos se repiten ni si los cambios en el harness los corrigen.

**Qué es HAT en v0.1:** un observador pasivo. Captura eventos de Claude Code y Codex mediante hooks, los guarda en un log local auditable y los muestra en un dashboard en localhost.

**Qué NO es HAT en v0.1:** no lanza agentes, no orquesta, no llama a ningún LLM y no envía datos fuera de la máquina.

---

## 2. Principios de producto

1. **Observador primero.** Los agentes se ejecutan donde ya lo hacen. HAT escucha y muestra. La orquestación, si llega, será una capa opcional.
2. **Tres capas de información:**
   - **Hechos:** eventos capturados por hooks. Inmutables. Cero tokens.
   - **Métricas:** cálculos deterministas sobre los hechos. Cero tokens.
   - **Interpretación:** autoinformes del agente o análisis con IA (v0.3+). Siempre etiquetada como tal y enlazada a los hechos en que se apoya.
3. **Local-first y privado.** Todo vive en la máquina del usuario. Nada sale sin acción explícita.
4. **Nunca estorbar al agente.** Un hook de HAT jamás bloquea, ralentiza de forma perceptible ni rompe una sesión. Si algo falla, falla en silencio hacia HAT, nunca hacia el agente.
5. **Gasto de tokens mínimo y visible.** v0.1 no gasta tokens. Cuando haya interpretación (v0.3), su coste se mide y se muestra como *overhead del observador*.
6. **Auditable por diseño.** Log append-only con cadena de hashes. El tablero es una proyección del log.
7. **Enums antes que texto libre.** Estados, causas y categorías son valores cerrados: se traducen gratis, se comparan entre usuarios y abaratan cualquier uso futuro de LLM.
8. **Accesible, claro y profesional.** Potente sin ser lioso. Divulgación progresiva: el novato ve resúmenes; el profesional baja hasta el evento crudo.
9. **Evolución sin roturas.** Esquema versionado, proyecciones reconstruibles desde el log y adaptadores desacoplados por agente.

---

## 3. Usuarios

| Perfil | Necesidad | Cómo le sirve HAT |
|---|---|---|
| **Primerizo** | Entender qué hace su agente y por qué se atasca | Tablero claro, estados legibles, estados vacíos que enseñan, onboarding guiado |
| **Profesional** | Mejorar su harness con datos | Timeline detallada, métricas, comparativa entre versiones del harness (v0.2) |
| **Equipo / empresa** (futuro) | Trazabilidad y auditoría | Log verificable, exportación, retención, instancia autoalojada compartida |

---

## 4. Alcance por versiones

### v0.1: Base determinista (ALCANCE ACTUAL)

- Captura de eventos de **Claude Code y Codex** vía hooks en **macOS, Linux y Windows**.
- Esquema de eventos normalizado y versionado.
- Almacenamiento local SQLite con log append-only y cadena de hashes.
- Captura de la **huella del harness** en cada inicio de sesión (solo datos, sin vista todavía; ver §18).
- Servidor local con API y actualizaciones en vivo.
- Dashboard con **tablero kanban** y **timeline de cada run**.
- Interfaz en inglés y español.
- CLI: `init`, `start`, `status`, `doctor`, `verify`, `export`, `uninstall`.

**Fuera de alcance en v0.1:** servidor MCP, skill, llamadas a LLM, vista de harness, detección de discrepancias, multiusuario, sincronización remota, orquestación de agentes.

### v0.2: Harness

- Vista de versiones del harness con diff entre versiones.
- Comparativa de métricas antes y después de un cambio de harness.
- Etiquetado manual de causas de fallo.

### v0.3: Interpretación y discrepancias

- Servidor MCP con 2 o 3 herramientas de autoinforme.
- Skill breve que indica al agente cuándo y cómo informar.
- Detección de discrepancias entre autoinforme y hechos.
- Tablero de mejoras de harness generado a partir de fallos etiquetados.
- Medición del overhead de tokens del observador.

### Futuro (sin compromiso)

- Instancia de equipo autoalojada con RBAC y sincronización.
- Exportación a OpenTelemetry (convenciones GenAI).
- Adaptadores para otros agentes.
- Análisis opcional con modelos locales.

---

## 5. Arquitectura

```mermaid
flowchart LR
  subgraph Agentes
    CC[Claude Code]
    CX[Codex]
  end
  subgraph HAT
    HK["hat hook (proceso efímero)"]
    SP[("spool/*.jsonl")]
    SV["Servidor local 127.0.0.1"]
    DB[("SQLite: log de eventos + proyecciones")]
    WEB["Dashboard web"]
    MCP["Servidor MCP (v0.3)"]
  end
  CC -- "hook: JSON" --> HK
  CX -- "hook: JSON" --> HK
  HK -- "POST /ingest" --> SV
  HK -. "si el servidor no responde" .-> SP
  SP -. "ingesta al arrancar" .-> SV
  SV --> DB
  SV -- "REST + SSE" --> WEB
  MCP -. "v0.3" .-> SV
```

**Flujo:**

1. El agente dispara un hook. Invoca `hat hook <agent> <event>` pasando el JSON del evento.
2. El proceso `hat hook` lee el JSON, lo normaliza con el adaptador correspondiente, aplica redacción de secretos y lo envía al servidor con un timeout corto.
3. Si el servidor no responde, escribe el evento en `spool/` y termina igualmente con éxito.
4. El servidor es el **único escritor** de la base de datos. Añade el evento al log (con su hash encadenado), actualiza las proyecciones y notifica al dashboard por SSE.
5. Al arrancar, el servidor ingiere el spool pendiente en orden.

**Componentes:**

| Componente | Responsabilidad |
|---|---|
| `core` | Esquema de eventos (Zod), tipos de dominio, enums, versión del esquema, utilidades de hash y redacción |
| `adapters/claude-code` | Traduce payloads de Claude Code al esquema HAT; instala y desinstala sus hooks |
| `adapters/codex` | Lo mismo para Codex |
| `store` | Acceso a SQLite, migraciones, log append-only, proyecciones reconstruibles |
| `server` | API HTTP, ingesta, SSE, servir el dashboard compilado, autenticación local |
| `cli` | Punto de entrada `hat` y todos sus comandos |
| `web` | Dashboard React |
| `i18n` | Catálogos de traducción compartidos (en, es) |
| `mcp` | Servidor MCP (paquete vacío con README en v0.1; se implementa en v0.3) |

---

## 6. Stack técnico

Verifica las versiones estables actuales al iniciar. Cada decisión marcada con ADR debe documentarse en M0.

| Área | Decisión | Motivo |
|---|---|---|
| Lenguaje | **TypeScript** estricto en todas las capas | Un único esquema compartido entre hooks, servidor y web (ADR) |
| Runtime | **Node.js LTS** (≥ 22) | Ecosistema de Claude Code y Codex; SDK de MCP de referencia |
| Monorepo | **pnpm workspaces** | Paquetes internos desacoplados, un solo paquete publicado |
| Validación | **Zod** | Esquemas en runtime y tipos derivados |
| Base de datos | **SQLite** | Local, un fichero, cero configuración |
| Driver SQLite | A decidir en spike S2: `node:sqlite` frente a `better-sqlite3` | Criterio: instalación sin compilación en las tres plataformas (ADR) |
| Servidor HTTP | **Fastify** | Maduro, rápido, validación por esquema |
| Tiempo real | **Server-Sent Events** | Unidireccional, simple, suficiente |
| Frontend | **React + Vite** | Ecosistema amplio, fácil de contribuir |
| Componentes accesibles | **React Aria Components** | Accesibilidad sólida, incluido arrastrar y soltar con teclado (ADR) |
| Estilos | **Tailwind CSS** con tokens de diseño en variables CSS | Temas claro/oscuro y densidad configurables |
| Datos en cliente | **TanStack Query** | Caché y sincronización con SSE |
| i18n | **i18next / react-i18next** | Estándar, soporta pluralización e interpolación |
| Iconos | **Lucide** | Licencia permisiva, consistente |
| IDs | **ULID** | Ordenables por tiempo |
| Tests | **Vitest** (unidad e integración), **Playwright** + **axe-core** (e2e y accesibilidad) | |
| Lint y formato | **Biome** o ESLint + Prettier (ADR) | |
| Build | **tsup** (o equivalente) para CLI y servidor | Un paquete npm con CLI, servidor y web compilada |
| CI | **GitHub Actions**, matriz ubuntu, macos y windows | Soporte real de las tres plataformas desde el día uno |
| Versionado | **Changesets** + SemVer | |
| Licencia | **Apache 2.0** | Permisiva y con concesión de patentes |

**Nombre del paquete npm:** verifica disponibilidad antes de publicar. Usa un nombre provisional con scope (por ejemplo `@hat-tool/cli`) y registra la decisión en un ADR. El binario se llama `hat`.

---

## 7. Estructura del repositorio

```
hat/
├── AGENTS.md
├── CLAUDE.md
├── LICENSE                     # Apache 2.0
├── README.md                   # en inglés; enlace a README.es.md
├── README.es.md
├── CONTRIBUTING.md
├── SECURITY.md
├── docs/
│   ├── PROJECT_BRIEF.md        # este documento
│   ├── adr/
│   ├── architecture.md
│   ├── event-schema.md         # generado o sincronizado desde core
│   └── adapters/
│       ├── claude-code.md
│       └── codex.md
├── packages/
│   ├── core/
│   ├── store/
│   ├── adapters/
│   │   ├── claude-code/
│   │   └── codex/
│   ├── server/
│   ├── cli/
│   ├── web/
│   ├── i18n/
│   └── mcp/                    # placeholder hasta v0.3
├── fixtures/
│   ├── claude-code/            # payloads reales capturados, anonimizados
│   └── codex/
├── assets/brand/               # logo SVG, favicon
└── .github/workflows/
```

---

## 8. Modelo de dominio

| Entidad | Definición | Origen en v0.1 |
|---|---|---|
| **Project** | Un repositorio observado | ID derivado del remoto Git normalizado; si no hay remoto, de la ruta absoluta |
| **Run** | Una sesión o hilo de un agente | `session_id` / identificador de hilo del agente |
| **Task** | Unidad de trabajo que el humano quiere conseguir | Se crea automáticamente una por run (título = primer prompt truncado). El usuario puede renombrarla y **vincular varios runs como intentos** de la misma tarea |
| **Goal** | Objetivo con criterios de aceptación que agrupa tareas | Manual en v0.1. Detección de `/goal` de Codex según spike S3 |
| **Event** | Hecho atómico capturado | Hooks |
| **HarnessSnapshot** | Huella de los ficheros y configuración del harness | Capturada en cada inicio de sesión (§18) |
| **FailureCause** | Causa de un fallo (enum) | v0.2 manual; v0.3 sugerida |
| **Report** | Autoinforme del agente | v0.3 vía MCP |

Relaciones: `Project 1..n Goal`, `Goal 0..n Task`, `Task 1..n Run`, `Run 1..n Event`, `Run n..1 HarnessSnapshot`.

### Columnas del tablero en v0.1

El estado de una tarea se **deriva** de los eventos de su último run, salvo las transiciones humanas.

| Columna | Regla |
|---|---|
| **Backlog** | Tarea creada a mano sin runs |
| **Working** | Run activo con actividad reciente |
| **Needs you** | Última señal = petición de permiso o notificación de espera |
| **Review** | El run terminó y la tarea no ha sido aceptada |
| **Done** | El humano la marca como aceptada (acción explícita, queda en el log) |
| **Dropped** | El humano la descarta, o el run terminó en error sin reintento |

Los umbrales (por ejemplo, minutos sin actividad) son configurables. Las transiciones humanas se registran como eventos con `source: "user"`.

---

## 9. Esquema de eventos

### Sobre (envelope)

```ts
// packages/core: definido con Zod; este es el tipo resultante
interface HatEvent {
  id: string;               // ULID
  schemaVersion: number;    // empieza en 1
  occurredAt: string;       // ISO 8601; momento del evento según el agente si existe, si no el de captura
  receivedAt: string;       // ISO 8601; momento de ingesta en el servidor
  source: "claude-code" | "codex" | "user" | "hat";
  sourceVersion?: string;   // versión del agente, si está disponible
  type: HatEventType;       // enum normalizado
  projectId: string;
  runId?: string;
  taskId?: string;
  goalId?: string;
  git?: { branch?: string; headSha?: string };
  payload: Record<string, unknown>; // tipado por `type` mediante unión discriminada
  raw?: unknown;            // payload original redactado, según nivel de captura
  prevHash: string;         // hash del evento anterior en la cadena
  hash: string;             // sha256(prevHash + JSON canónico del evento sin `hash`)
}
```

### Tipos normalizados en v0.1

`session.started`, `session.ended`, `prompt.submitted`, `tool.started`, `tool.completed`, `tool.failed`, `permission.requested`, `turn.stopped`, `turn.failed`, `subagent.started`, `subagent.stopped`, `context.compacted`, `harness.snapshot`, `task.created`, `task.updated`, `task.accepted`, `task.dropped`, `run.linked`, `goal.created`, `goal.updated`.

Nombres alineados con las convenciones GenAI de OpenTelemetry cuando haya equivalente directo, para facilitar una exportación futura.

### Correspondencia orientativa con los hooks

| HAT | Claude Code | Codex |
|---|---|---|
| `session.started` | `SessionStart` | `SessionStart` |
| `session.ended` | `SessionEnd` | `SessionEnd` |
| `prompt.submitted` | `UserPromptSubmit` | `UserPromptSubmit` |
| `tool.started` | `PreToolUse` | `PreToolUse` |
| `tool.completed` | `PostToolUse` | `PostToolUse` |
| `tool.failed` | `PostToolUseFailure` | (derivar del payload de `PostToolUse` si procede) |
| `permission.requested` | `PermissionRequest`, `Notification` | `PermissionRequest` |
| `turn.stopped` | `Stop` | `Stop` |
| `turn.failed` | `StopFailure` | (verificar) |
| `subagent.*` | `SubagentStart`, `SubagentStop` | `SubagentStart`, `SubagentStop` |
| `context.compacted` | `PreCompact` / `PostCompact` | `PreCompact` / `PostCompact` |

**Esta tabla es orientativa.** Confírmala en el spike S1 contra la documentación oficial vigente y los payloads reales. Registra solo los hooks necesarios para v0.1.

### Versionado

- Cualquier cambio incompatible incrementa `schemaVersion`.
- Los eventos antiguos nunca se reescriben. Se leen mediante *upcasters* (funciones `vN -> vN+1`) en `core`.
- Las proyecciones se pueden borrar y reconstruir desde el log con `hat rebuild` (comando interno de desarrollo en v0.1).

---

## 10. Almacenamiento y auditoría

### Rutas

```
~/.hat/                  # sobrescribible con la variable HAT_HOME
├── hat.db               # SQLite
├── config.json          # configuración global
├── token                # token local aleatorio, permisos 0600 (o equivalente en Windows)
├── server.json          # puerto y PID del servidor en ejecución
├── spool/               # eventos pendientes de ingesta (*.jsonl)
└── logs/                # logs internos de HAT, con rotación
```

En cada repositorio observado, un fichero opcional y versionable `hat.config.json` con el nombre del proyecto, los ficheros que forman el harness y el nivel de captura.

### Tablas (orientativo)

- `events`: log append-only. Sin `UPDATE` ni `DELETE` salvo por política de retención explícita, que también se registra.
- `projects`, `goals`, `tasks`, `runs`, `harness_snapshots`, `harness_blobs`: proyecciones y datos derivados.
- `meta`: versión del esquema de base de datos y del esquema de eventos.

### Auditoría

- **Cadena de hashes** global: cada evento incluye el hash del anterior.
- `hat verify` recorre la cadena y señala la primera ruptura.
- `hat export` produce JSONL con eventos completos y hashes, verificable fuera de HAT.
- Las acciones humanas en el dashboard (aceptar, descartar, vincular, renombrar) son eventos del log.

---

## 11. Captura: hooks, instalación y rendimiento

### Comportamiento de `hat hook`

- **Siempre termina con código 0** y sin salida que altere el comportamiento del agente. Un fallo interno se escribe en `~/.hat/logs/`.
- **Presupuesto de latencia:** objetivo p95 < 150 ms en total. El punto de entrada importa lo mínimo imprescindible; nada de cargar el servidor ni el frontend.
- Timeout de red corto (orientativo 300 ms). Si vence, escribe en el spool.
- Si el agente permite ejecución asíncrona o en segundo plano para hooks de observación, úsala.
- Los hooks nunca se invocan con `npx` (añade segundos). `hat init` escribe la ruta absoluta del ejecutable de Node y del script.
- Datos baratos que puede añadir: rama y SHA de Git. Cálculos costosos (parsear transcripts, estadísticas de diff) los hace el **servidor** de forma asíncrona.

### `hat init`

- Detecta qué agentes están instalados.
- Pregunta el ámbito: usuario (global) o proyecto.
- Modifica la configuración de hooks de cada agente **de forma segura**: copia de seguridad previa, fusión sin pisar hooks existentes, marcadores para identificar las entradas de HAT, idempotente.
- Ofrece `--dry-run` que muestra el diff sin aplicarlo.
- Explica los pasos manuales necesarios. Por ejemplo, Codex exige revisar y confiar en los hooks no gestionados antes de ejecutarlos: el onboarding debe indicarlo con claridad.
- `hat uninstall` revierte exactamente lo añadido.

### `hat doctor`

Comprueba: versión de Node, hooks instalados y reconocidos por cada agente, servidor accesible, permisos del token, spool pendiente, integridad de la cadena (resumen). Da mensajes accionables en el idioma del usuario.

### Windows

- Hooks como scripts de Node, nunca bash.
- Rutas con `path` de Node; cuidado con espacios y comillas en las rutas de los comandos de hook.
- Tests e2e de instalación en Windows dentro de CI.

---

## 12. Servidor y API

- Escucha **solo en 127.0.0.1**, en un puerto configurable (con reintento en el siguiente libre y registro en `server.json`).
- Sirve el dashboard compilado en `/` y la API en `/api`.

Endpoints v0.1 (orientativos):

| Método | Ruta | Uso |
|---|---|---|
| POST | `/api/ingest` | Ingesta de eventos desde `hat hook` |
| GET | `/api/projects` | Lista de proyectos |
| GET | `/api/projects/:id/board` | Tareas agrupadas por columna |
| GET | `/api/runs/:id` | Detalle de un run |
| GET | `/api/runs/:id/events` | Timeline paginada |
| POST | `/api/tasks` / PATCH `/api/tasks/:id` | Crear, renombrar, aceptar, descartar |
| POST | `/api/tasks/:id/link-run` | Vincular un run como intento |
| GET | `/api/stream` | SSE con cambios |
| GET | `/api/health` | Estado |

Todas las mutaciones generan eventos en el log. Los esquemas de entrada y salida se definen en `core` y se reutilizan en el cliente.

---

## 13. Seguridad y privacidad

- **Token local obligatorio** en cada petición (cabecera). El dashboard lo recibe al abrirse desde `hat start` (por ejemplo, en un fragmento de URL que se guarda en memoria y se elimina de la barra).
- **Validación de `Host` y `Origin`** para impedir DNS rebinding y peticiones desde otras webs abiertas en el navegador. CORS cerrado.
- **Niveles de captura** configurables:
  - `metadata` (por defecto): tipos, tiempos, nombres de herramientas, códigos de salida, rutas de fichero. Prompts y salidas truncados.
  - `full`: payload completo redactado.
  - `minimal`: solo tipos y tiempos.
- **Redacción de secretos** antes de persistir: patrones comunes de claves y tokens, valores de variables de entorno con nombres sensibles, cabeceras de autorización. Probado con fixtures.
- Ningún dato sale de la máquina. Sin telemetría de HAT. Si en el futuro hubiera telemetría, será opt-in explícito.
- `SECURITY.md` con el proceso de reporte de vulnerabilidades.

---

## 14. Dashboard: UX, accesibilidad e i18n

### Vistas v0.1

1. **Inicio del proyecto:** responde en cinco segundos a "¿cómo va?". Tareas activas, tareas que necesitan al humano, últimos runs terminados.
2. **Tablero:** columnas del §8, tarjetas con título, agente, estado, duración, nº de herramientas y fallos. Filtros por agente y por goal.
3. **Detalle de run (timeline):** eventos en orden, agrupados por turno, con iconos por tipo, duración entre eventos, fallos resaltados y payload expandible. Divulgación progresiva: resumen arriba, detalle al expandir, JSON crudo al final.
4. **Ajustes:** idioma, tema, densidad, nivel de captura, proyectos observados.
5. **Onboarding:** si no hay datos, estado vacío que explica qué hacer (`hat init`, abrir el agente, lanzar una tarea).

### Requisitos de UX

- Aspecto sobrio y profesional. Paleta contenida; el color se reserva para estados.
- Navegación completa con teclado. Atajos documentados. Paleta de comandos (se puede posponer a v0.2, pero el diseño debe preverla).
- Actualizaciones en vivo sin saltos de layout.
- Densidad ajustable: cómoda y compacta.
- Tema claro, oscuro y automático.
- Cualquier contenido generado por IA (v0.3) lleva una etiqueta visible y enlaza a los eventos que lo respaldan.
- Nunca mostrar como dato algo estimado. Si una métrica no está disponible (por ejemplo, tokens), se indica "no disponible".

### Accesibilidad (requisito, no mejora)

- Objetivo **WCAG 2.2 nivel AA**.
- El tablero debe permitir mover tarjetas **sin arrastrar** (menú "Mover a…" y teclado), en línea con el criterio 2.5.7 *Dragging Movements*.
- Los estados se comunican con **color, icono y texto** a la vez.
- Contraste suficiente en ambos temas. Foco siempre visible.
- Anuncios en regiones `aria-live` para cambios relevantes (por ejemplo, "Task moved to Needs you"), sin saturar.
- Respeto a `prefers-reduced-motion`.
- Tests automáticos con axe-core en CI sin violaciones; revisión manual con lector de pantalla antes de cada release.

### i18n

- Inglés y español desde el primer componente. **Ningún texto visible en código**; todo en catálogos.
- Regla de lint o test que detecte cadenas sin traducir y claves que falten en algún idioma.
- Los enums (estados, tipos de evento, causas) se traducen en la interfaz; en los datos se guardan siempre en su forma canónica en inglés.
- Fechas, números y duraciones con `Intl`.

---

## 15. Identidad visual

- **Nombre:** HAT (Harness Engineering & Agentic Organization Tool).
- **Logo:** un sombrero o casco, en SVG simple, legible a 16 px y en monocromo.
- **Propuesta de concepto:** un **casco de ingeniería** (hard hat). Encaja con "engineering" y con el doble sentido de *harness* como arnés de seguridad: el equipo de protección que permite trabajar con seguridad.
- **Restricción:** evitar cualquier parecido con logotipos existentes de la industria del software basados en sombreros (en particular, un fedora rojo). Formas y colores propios.
- Entregables en `assets/brand/`: logo, isotipo, favicon y variantes clara y oscura. En v0.1 basta con una versión provisional limpia; el diseño final se decidirá más adelante.

---

## 16. Métricas en v0.1

Todas deterministas y calculadas desde el log:

- Duración de cada run y de cada tarea.
- Nº de turnos, de llamadas a herramientas y de herramientas fallidas.
- Tiempo esperando al humano (entre `permission.requested` y el siguiente evento).
- Nº de intentos por tarea.
- Tareas aceptadas frente a descartadas.
- Tokens y coste **solo si** el agente los expone en el payload o transcript; se extraen en el servidor de forma asíncrona. Si no, "no disponible".

---

## 17. Plan de trabajo v0.1

### Spikes de investigación (antes de M1, resultados en `docs/`)

| ID | Pregunta | Resultado esperado |
|---|---|---|
| **S1** | ¿Qué hooks exponen hoy Claude Code y Codex, con qué payload y en qué ficheros se configuran? | Tabla confirmada del §9, fixtures reales anonimizados de ambos agentes en las tres plataformas si es posible |
| **S2** | ¿`node:sqlite` o `better-sqlite3`? | ADR con la elección según instalación sin compilación en Windows, macOS y Linux, estabilidad y rendimiento |
| **S3** | ¿Cómo detectar el estado de un `/goal` de Codex (pursuing, paused, achieved, unmet, budget-limited)? | Método viable (hooks, transcript, logs) o conclusión de que requiere el autoinforme de v0.3 |
| **S4** | ¿Qué datos de uso de tokens exponen ambos agentes y dónde? | Nota técnica y decisión sobre qué mostrar en v0.1 |

### Hitos

| Hito | Contenido | Criterios de aceptación |
|---|---|---|
| **M0** Scaffolding | Monorepo, TypeScript estricto, lint, tests, CI en 3 SO, licencia, README, CONTRIBUTING, SECURITY, CLAUDE.md, AGENTS.md, ADRs iniciales (§20) | CI verde en ubuntu, macos y windows con un test trivial por paquete |
| **M1** Core y store | Esquema Zod, enums, upcasters, hash encadenado, redacción, SQLite con migraciones, log append-only, proyecciones y `rebuild` | Tests de cadena (incluida detección de manipulación), de redacción con fixtures y de reconstrucción de proyecciones |
| **M2** Captura | `hat hook`, adaptadores de Claude Code y Codex, spool, instalador seguro | Fixtures de S1 normalizados correctamente; hook con código 0 ante cualquier error; p95 dentro de presupuesto en CI |
| **M3** Servidor | Fastify, API, SSE, token, validación de Host/Origin, ingesta de spool | Tests de integración de ingesta, orden de eventos, rechazo sin token y con Origin ajeno |
| **M4** Dashboard | Inicio, tablero, timeline, ajustes, onboarding, i18n, temas, densidad | axe sin violaciones; e2e de mover tarjeta con teclado; todas las cadenas en en/es |
| **M5** CLI completa | `init`, `start`, `status`, `doctor`, `verify`, `export`, `uninstall` | e2e de init y uninstall en los 3 SO dejan la configuración del agente como estaba |
| **M6** Release 0.1.0 | Dogfooding: usar HAT mientras se desarrolla HAT; documentación de usuario en/es; changelog | Una semana de uso real sin pérdida de eventos ni fallos que afecten al agente |

---

## 18. Preparación para v0.2 y v0.3

Estas decisiones se toman **ahora** para no tener que migrar después.

### Huella del harness (se captura desde v0.1)

- En `session.started`, `hat hook` (o el servidor, si es costoso) calcula la huella del harness: hash de cada fichero configurado más versión del agente y modelo si están disponibles.
- Ficheros por defecto (configurables en `hat.config.json`): `AGENTS.md`, `CLAUDE.md`, `.claude/settings.json`, `.claude/skills/**`, `.codex/config.toml`, `.codex/hooks.json`, skills de Codex y ficheros de plan o goal habituales.
- El contenido se guarda **direccionado por contenido** en `harness_blobs` (deduplicado por hash), con un límite de tamaño por fichero, y respetando el nivel de captura.
- `HarnessSnapshot.id` = hash del conjunto. Cada run referencia su snapshot.
- Resultado: cuando llegue v0.2 ya habrá historial real para comparar versiones.

### Autoinformes vía MCP (v0.3, solo diseño)

- Máximo 2 o 3 herramientas: `report_task`, `report_blocker` y quizá `report_evidence`.
- Campos principalmente enum: `outcome` (`succeeded` | `partial` | `failed` | `blocked`), `cause` (`missing_context` | `missing_tool` | `ambiguous_spec` | `flaky_test` | `environment` | `budget` | `other`), `evidence` (referencias a comandos o tests), y un `note` de texto libre con límite estricto de caracteres validado por el servidor.
- Solo en hitos: fin de tarea o bloqueo. Nunca por paso.
- Skill breve; descripciones de herramientas cortas, porque ocupan contexto en cada sesión.
- El servidor estima los tokens de los autoinformes y muestra el **overhead del observador** como porcentaje del run.

### Discrepancias (v0.3, solo diseño)

Reglas deterministas que comparan autoinforme y hechos. Ejemplos:

- El agente informa `succeeded` y el último comando de tests terminó con código distinto de 0.
- El agente informa que no modificó ficheros fuera de un directorio y hay eventos de escritura fuera.
- El agente informa `succeeded` sin ninguna evidencia de verificación en el run.

Cada discrepancia es un evento propio enlazado a los eventos que la demuestran.

### Interfaz de adaptador (extensibilidad)

```ts
interface AgentAdapter {
  id: "claude-code" | "codex" | string;
  displayName: string;
  detect(): Promise<{ installed: boolean; version?: string }>;
  hookEvents(): readonly string[];                // eventos nativos que HAT registra
  install(opts: InstallOptions): Promise<InstallPlan>;   // plan aplicable y reversible
  uninstall(opts: InstallOptions): Promise<InstallPlan>;
  normalize(nativeEvent: string, payload: unknown, ctx: CaptureContext): HatEventDraft[];
  harnessFiles(): readonly string[];              // rutas por defecto de su harness
}
```

Añadir un agente nuevo debe requerir solo un paquete adaptador y sus fixtures.

---

## 19. Calidad y definición de hecho

Una tarea está hecha cuando:

- Tiene tests (unidad y, si toca I/O o varios paquetes, integración).
- Pasa lint, typecheck y CI en los tres sistemas operativos.
- No añade textos visibles sin traducir.
- En UI: pasa axe y es usable con teclado.
- Si cambia el esquema de eventos: incrementa versión o justifica por qué no, e incluye upcaster y test.
- Si toma una decisión de arquitectura: tiene ADR.
- La documentación afectada está actualizada.

Commits con **Conventional Commits**. PRs pequeños y enfocados.

---

## 20. ADRs iniciales (a redactar en M0)

1. Licencia Apache 2.0.
2. TypeScript en todas las capas y monorepo con pnpm.
3. HAT como observador pasivo en v0.1 (sin orquestación ni LLM).
4. Log append-only con cadena de hashes; tablero como proyección.
5. Servidor como único escritor; hooks efímeros con spool de respaldo.
6. Almacenamiento global en `~/.hat` con configuración opcional por repositorio.
7. Seguridad local: 127.0.0.1, token y validación de Host/Origin.
8. Esquema de eventos normalizado, versionado y alineado con OpenTelemetry GenAI cuando haya equivalente.
9. React Aria Components por accesibilidad.
10. i18n en/es desde el inicio con enums canónicos en inglés.
11. Driver SQLite (resultado de S2).
12. Nombre del paquete npm.

---

## 21. Convenciones

- TypeScript `strict`, sin `any` implícito. Errores tipados.
- Paquetes internos privados; solo se publica el paquete de la CLI, que empaqueta servidor y web.
- Nombres de eventos en `dominio.accion` en pasado (`tool.completed`).
- Fechas siempre en UTC ISO 8601 en datos; formato local solo en la interfaz.
- Logs internos estructurados en JSON.
- Sin dependencias con licencias incompatibles con Apache 2.0.

---

## 22. Glosario

- **Harness:** todo lo que rodea al modelo y condiciona cómo trabaja el agente: instrucciones (AGENTS.md, CLAUDE.md), skills, hooks, herramientas, configuración, modelo y restricciones del repositorio.
- **Harness engineering:** disciplina de diseñar y mejorar ese entorno para que los agentes hagan trabajo fiable.
- **Run:** una sesión o hilo de un agente.
- **Task:** unidad de trabajo que el humano quiere conseguir; puede tener varios runs como intentos.
- **Goal:** objetivo con criterios de aceptación que agrupa tareas. En Codex, relacionado con `/goal`.
- **Autoinforme:** resumen estructurado que el propio agente envía a HAT (v0.3).
- **Discrepancia:** contradicción detectada entre un autoinforme y los hechos capturados.
- **Overhead del observador:** tokens que consume HAT frente a los que consume el run observado.

---

## 23. Referencias oficiales

Verifica siempre la versión vigente de estas fuentes antes de implementar.

- OpenAI. *Harness engineering: leveraging Codex in an agent-first world.* https://openai.com/index/harness-engineering/
- OpenAI. *Codex: Hooks.* https://developers.openai.com/codex/hooks
- OpenAI. *Codex app commands* (incluye `/goal`). https://developers.openai.com/codex/app/commands
- Anthropic. *Claude Code: Hooks reference.* https://code.claude.com/docs/en/hooks
- Anthropic. *Claude Code documentation.* https://docs.claude.com/en/docs/claude-code/overview
- Model Context Protocol. *Specification.* https://modelcontextprotocol.io
- OpenTelemetry. *Semantic Conventions for GenAI agent and framework spans* (estado Development). https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-agent-spans/
- W3C. *Web Content Accessibility Guidelines (WCAG) 2.2.* https://www.w3.org/TR/WCAG22/
- Apache Software Foundation. *Apache License 2.0.* https://www.apache.org/licenses/LICENSE-2.0
