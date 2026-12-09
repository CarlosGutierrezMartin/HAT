# Guía de pruebas manuales

[English](testing.md)

Pruebas para hacer en tu propio ordenador antes de publicar la 0.1.0. Cada
prueba tiene un código (T1, T2…), los pasos, lo que **deberías ver** y qué
enviar si algo no cuadra.

## Cómo reportar

Para cada prueba basta con una línea:

- `T4 ✅`: todo como se describe.
- `T4 ❌` + qué hiciste, qué esperabas y qué viste.

Cuando algo falle, adjunta **siempre**:

1. **La salida del terminal**: cópiala y pégala tal cual (mejor que una captura).
2. **El informe de diagnóstico**: ejecuta `hat doctor --report`, que crea
   `hat-report.md` en la carpeta actual. Ábrelo, compruébalo y adjúntalo.
   Incluye versiones, instalación, comprobaciones y los últimos logs, con
   secretos redactados y rutas acortadas. No incluye tus prompts ni tu código.
3. **Una captura de pantalla** si el fallo es visual (dashboard, instalador).
   En macOS: `Cmd+Shift+4` y selecciona la zona.

Puedes mandarlo por el chat o abrir un issue en GitHub con la plantilla
"Bug report / Informe de fallo", que ya tiene esos campos.

## T0. Preparación

1. Necesitas Node.js 22.13 o posterior (`node --version`), pnpm
   (`npm install -g pnpm@12.6.0`) y al menos Claude Code o Codex.
2. Si ya clonaste el repositorio en `~/hat-src`, actualízalo:
   `cd ~/hat-src && git pull`. Si no, en T1 se clona.

## T1. Instalación desde el código

```sh
git clone https://github.com/CarlosGutierrezMartin/HAT ~/hat-src
cd ~/hat-src
pnpm install:local
```

**Deberías ver:** el casco de HAT y cinco pasos con ✓ y su tiempo
(Node, dependencias, compilación, empaquetado, comando `hat`). Después empieza
la instalación guiada.

**Si falla:** el instalador muestra las últimas líneas y la ruta del log
completo. Envíame ese fichero.

## T2. Instalación guiada: cancelar no cambia nada

1. En la instalación guiada, acepta las preguntas hasta "¿Listo para
   instalar?".
2. Elige **Ver antes los cambios exactos**: deberías ver los ficheros y
   líneas que se añadirían.
3. Después elige **Cancelar**.
4. Ejecuta `hat status`.

**Deberías ver:** "Instalación cancelada. No se ha cambiado nada." y
`hat status` sin hooks instalados.

## T3. Instalación guiada completa

1. Ejecuta `hat setup`.
2. Acepta las opciones recomendadas: tus agentes, "En todos los proyectos" y
   "Arrancar HAT automáticamente al iniciar sesión".
3. Cuando pregunte, abre el dashboard.

**Deberías ver:** cada paso con ✓, un resumen de comprobaciones sin fallos,
los siguientes pasos y el dashboard abierto en el navegador. Envía una captura
del final del instalador y otra del dashboard.

## T4. Arranque automático

1. Reinicia el ordenador (o cierra sesión y vuelve a entrar).
2. Ejecuta `hat status`.

**Deberías ver:** "Servidor: en marcha en el puerto …".

## T5. Captura con Claude Code

1. Abre una sesión **nueva** de Claude Code en cualquier repositorio.
2. Pídele algo pequeño, por ejemplo "lista los ficheros y resume el README".
3. Mira el dashboard mientras trabaja.

**Deberías ver:** una tarjeta en **Working** que pasa a **Review** al
terminar. Al abrir la tarjeta, la timeline muestra el prompt, las herramientas
usadas y el final del turno. Envía una captura del tablero y otra de la
timeline.

## T6. "Needs you" (petición de permiso)

1. En Claude Code, sin modo de permisos automático, pide algo que necesite
   aprobación, por ejemplo "crea un fichero prueba.txt".
2. **No** respondas durante unos segundos y mira el dashboard.

**Deberías ver:** la tarjeta pasa a **Needs you** en pocos segundos y vuelve
a **Working** al aprobar.

## T7. Codex (si lo tienes)

1. `codex login` si no lo has hecho. Después ejecuta `hat setup` y marca Codex.
2. Abre `codex`. La primera vez te pedirá **confiar en los hooks de HAT**:
   acéptalo.
3. Dale una tarea pequeña.

**Deberías ver:** lo mismo que en T5, con el agente Codex. Si Codex no pide
confiar en los hooks o no aparece nada, envía `hat doctor --report`.

## T8. Tablero con teclado, idioma y tema

1. En el tablero, usa solo el teclado: `Tab` hasta una tarjeta, abre
   **Move to… / Mover a…** y muévela a **Done**.
2. En **Ajustes**, cambia el idioma (español/inglés), el tema
   (claro/oscuro) y la densidad.

**Deberías ver:** la tarjeta se mueve sin ratón, con un aviso de texto; los
cambios de ajustes se aplican al instante y se mantienen al recargar.

## T9. Nada se pierde con el servidor parado

1. `hat stop`.
2. Usa Claude Code o Codex durante un par de minutos.
3. `hat start --background`.

**Deberías ver:** al arrancar se ingieren los eventos pendientes, y el
tablero muestra lo que hiciste mientras estaba parado.

## T10. Integridad del log

```sh
hat verify
hat export --output eventos.jsonl
node "$(npm root -g)/@hat-tool/cli/dist/verify-export.mjs" eventos.jsonl
```

**Deberías ver:** "Chain intact" / "Cadena intacta" en ambos casos.

## T11. Captura de eventos que faltan (fixtures)

Sigue [contributing-fixtures.md](contributing-fixtures.md). En resumen:
`hat fixtures enable`, provoca los eventos de la tabla (permiso, `/compact`,
esperar 60 s…), después `hat fixtures anonymize --output ~/hat-captured`,
**revisa los ficheros** y envíame la carpeta comprimida. Termina con
`hat fixtures disable`.

## T12. Lector de pantalla (VoiceOver o NVDA)

Sigue [a11y/screen-reader-script.md](a11y/screen-reader-script.md) con
VoiceOver (`Cmd+F5`) y Safari en macOS, o NVDA y Firefox en Windows. Rellena
la tabla del final y envíamela.

## T13. Desinstalar y reinstalar

1. Guarda una copia de tu configuración:
   `cp ~/.claude/settings.json ~/settings-antes.json` (si existe).
2. `hat service uninstall` y `hat uninstall`.
3. Compara: `diff ~/.claude/settings.json ~/settings-antes.json`.
4. `hat setup` para volver a instalarlo.

**Deberías ver:** `diff` sin diferencias en el paso 3 (o solo las que hayas
hecho tú entre medias) y la reinstalación sin errores.

## Durante la semana de uso

Una vez al día, ejecuta `hat doctor`. Si aparece algún `!` o `✗`, envía
`hat doctor --report`. Apunta también cualquier cosa rara o incómoda aunque no
sea un error: textos confusos, pasos lentos, cosas que echas en falta.
