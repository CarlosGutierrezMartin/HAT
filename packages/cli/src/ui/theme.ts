/**
 * Terminal styling for the CLI (ADR 0025). Colour is decoration only: every
 * status also has an icon and words. Honours NO_COLOR, FORCE_COLOR and
 * TERM=dumb, and uses the brand amber in truecolor terminals.
 */

export interface Theme {
  color: boolean;
  /** 24-bit colour available (COLORTERM=truecolor), else the 256-colour palette. */
  truecolor: boolean;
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
      truecolor: false,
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
    truecolor,
    unicode,
    // Hard-hat amber from assets/brand/logo.svg (#FEAD00); 256-colour 214 otherwise.
    brand: truecolor ? sgr("38;2;254;173;0", "39") : sgr("38;5;214", "39"),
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

/**
 * The hard hat from assets/brand/logo.svg as pixel art (rasterized at 20 px,
 * then cleaned by hand): three dome panels (yellow, amber, orange) over a gold
 * brim. Two pixel rows per text line, drawn with half blocks.
 */
const HAT_PIXELS = [
  "........AAA.........",
  "......Y.AAA.OOO.....",
  ".....YY.AAA.OOOO....",
  "....YY.AAAA.OOOOO...",
  "...YYY.AAAA.OOOOOO..",
  "...YY.AAAA.OOOOOOO..",
  "...YY.AAAA.OOOOOOO..",
  "...YY.AAAA.OOOOOOOO.",
  "...YY.AAAA.OOOOOOOO.",
  "...YY.AAAA.OOOOOOO.G",
  ".GG...AAAA.OOOOOO.GG",
  ".GGGG.........GGGGG.",
  ".GGGGGGGGGGGGGGGG...",
  "...GGGGGGGGGGGG.....",
];
const HAT_RGB: Record<string, [number, number, number]> = {
  Y: [254, 194, 0],
  A: [254, 173, 0],
  G: [254, 162, 0],
  O: [253, 133, 0],
};
/** Closest xterm-256 colours: 220, 214, 214, 208. */
const HAT_256: Record<string, number> = { Y: 220, A: 214, G: 214, O: 208 };

function pixelHat(theme: Theme): string[] {
  const fg = (c: string) =>
    !theme.color ? "" : theme.truecolor ? `38;2;${HAT_RGB[c]?.join(";")}` : `38;5;${HAT_256[c]}`;
  const bg = (c: string) =>
    theme.truecolor ? `48;2;${HAT_RGB[c]?.join(";")}` : `48;5;${HAT_256[c]}`;
  const lines: string[] = [];
  for (let row = 0; row < HAT_PIXELS.length; row += 2) {
    const top = HAT_PIXELS[row] ?? "";
    const bottom = HAT_PIXELS[row + 1] ?? "";
    let line = "";
    for (let x = 0; x < Math.max(top.length, bottom.length); x++) {
      const t = top[x] ?? ".";
      const b = bottom[x] ?? ".";
      if (t === "." && b === ".") line += " ";
      else if (!theme.color) line += t === "." ? "▄" : b === "." ? "▀" : "█";
      else if (t === ".") line += `\u001b[${fg(b)}m▄\u001b[0m`;
      else if (b === "." || b === t) line += `\u001b[${fg(t)}m${b === t ? "█" : "▀"}\u001b[0m`;
      else line += `\u001b[${fg(t)};${bg(b)}m▀\u001b[0m`;
    }
    lines.push(line);
  }
  return lines;
}

/** The logo with the product name beside it; ASCII when the terminal lacks Unicode. */
export function logo(theme: Theme, title: string, subtitle: string): string {
  const art = theme.unicode
    ? pixelHat(theme)
    : ['    .-""""-.     ', "  /   ||   \\    ", " |    ||    |   ", "=============    "];
  const text =
    art.length > 4
      ? ["", "", "", theme.bold(title), theme.dim(subtitle)]
      : ["", theme.bold(title), theme.dim(subtitle)];
  const width = Math.max(...(theme.unicode ? HAT_PIXELS : art).map((l) => l.length));
  return art
    .map((line, i) => {
      const pad = " ".repeat(
        Math.max(0, width - (theme.unicode ? (HAT_PIXELS[i * 2]?.length ?? 0) : line.length)),
      );
      return `  ${line}${pad}   ${text[i] ?? ""}`.trimEnd();
    })
    .join("\n");
}

/** Shows paths under the user's home directory as `~/…`. */
export function tildify(path: string, userHome: string): string {
  return userHome && path.startsWith(userHome) ? `~${path.slice(userHome.length)}` : path;
}
