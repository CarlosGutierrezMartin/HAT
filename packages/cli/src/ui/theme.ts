/**
 * Terminal styling for the CLI (ADR 0025). Colour is decoration only: every
 * status also has an icon and words. Honours NO_COLOR, FORCE_COLOR and
 * TERM=dumb, and uses the brand amber in truecolor terminals.
 */

export interface Theme {
  color: boolean;
  unicode: boolean;
  brand: (s: string) => string;
  bold: (s: string) => string;
  dim: (s: string) => string;
  ok: (s: string) => string;
  warn: (s: string) => string;
  fail: (s: string) => string;
  link: (s: string) => string;
}

export type Level = "ok" | "warn" | "fail";

export function colorEnabled(env: NodeJS.ProcessEnv, isTTY: boolean): boolean {
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== "") return false;
  if (env.TERM === "dumb") return false;
  if (env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== "0") return true;
  return isTTY;
}

export function unicodeEnabled(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): boolean {
  if (platform !== "win32") return env.TERM !== "linux";
  // Windows Terminal, VS Code and modern consoles render Unicode; legacy conhost may not.
  return Boolean(env.WT_SESSION || env.TERM_PROGRAM || env.ConEmuTask || env.TERMINAL_EMULATOR);
}

const sgr = (open: string, close: string) => (s: string) => `\u001b[${open}m${s}\u001b[${close}m`;

export function createTheme(
  env: NodeJS.ProcessEnv,
  isTTY: boolean,
  platform: NodeJS.Platform = process.platform,
): Theme {
  const color = colorEnabled(env, isTTY);
  const unicode = unicodeEnabled(env, platform);
  const plain = (s: string) => s;
  if (!color) {
    return {
      color,
      unicode,
      brand: plain,
      bold: plain,
      dim: plain,
      ok: plain,
      warn: plain,
      fail: plain,
      link: plain,
    };
  }
  const truecolor = env.COLORTERM === "truecolor" || env.COLORTERM === "24bit";
  return {
    color,
    unicode,
    // Safety amber, as in assets/brand/logo.svg (#E8A317); 16-colour yellow otherwise.
    brand: truecolor ? sgr("38;2;232;163;23", "39") : sgr("33", "39"),
    bold: sgr("1", "22"),
    dim: sgr("2", "22"),
    ok: sgr("32", "39"),
    warn: sgr("33", "39"),
    fail: sgr("31", "39"),
    link: sgr("4;36", "24;39"),
  };
}

export function icon(theme: Theme, level: Level): string {
  const glyph = theme.unicode
    ? { ok: "✓", warn: "!", fail: "✗" }[level]
    : { ok: "+", warn: "!", fail: "x" }[level];
  return level === "ok"
    ? theme.ok(glyph)
    : level === "warn"
      ? theme.warn(glyph)
      : theme.fail(glyph);
}

/** The hard-hat mark (brief §15), drawn with block characters, with an ASCII fallback. */
export function logo(theme: Theme, title: string, subtitle: string): string {
  const art = theme.unicode
    ? [
        "       ▄▄████▄▄       ",
        "     ▟████▌▐████▙     ",
        "    ▐█████▌▐█████▌    ",
        "  ▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀  ",
      ]
    : [
        '       .-""""-.       ',
        "     /    ||    \\     ",
        "    |     ||     |    ",
        "  ==================  ",
      ];
  const text = ["", theme.bold(title), theme.dim(subtitle), ""];
  return art.map((line, i) => `  ${theme.brand(line)}   ${text[i]}`.trimEnd()).join("\n");
}

/** Shows paths under the user's home directory as `~/…`. */
export function tildify(path: string, userHome: string): string {
  return userHome && path.startsWith(userHome) ? `~${path.slice(userHome.length)}` : path;
}
