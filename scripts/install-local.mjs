#!/usr/bin/env node
// One-command install from a source checkout (ADR 0025):
//
//   pnpm install:local
//
// Checks Node, installs dependencies, builds, packs the CLI, installs it
// globally with npm, then hands over to the guided installer (`hat setup`).
// Each step runs quietly behind a spinner; its full output goes to a log file
// that is shown only if the step fails. Dependency-free on purpose: it runs
// before `pnpm install`.
import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const win = process.platform === "win32";
const env = process.env;

// Texts come from the shared catalogs (AGENTS.md: no visible text in code).
const lang = (env.LC_ALL || env.LC_MESSAGES || env.LANG || "").toLowerCase().split(/[_.@-]/)[0];
const catalog = JSON.parse(
  readFileSync(
    join(root, "packages", "i18n", "src", "locales", `${lang === "es" ? "es" : "en"}.json`),
    "utf8",
  ),
).cli.installLocal;
const t = (key, params = {}) => catalog[key].replace(/\{\{(\w+)\}\}/g, (m, k) => params[k] ?? m);

const tty = Boolean(process.stdout.isTTY);
const color = tty && !env.NO_COLOR && env.TERM !== "dumb";
const paint = (code) => (s) => (color ? `\u001b[${code}m${s}\u001b[0m` : s);
const amber = paint(
  env.COLORTERM === "truecolor" || env.COLORTERM === "24bit" ? "38;2;254;173;0" : "38;5;214",
);
const [green, red, dim, bold] = [paint("32"), paint("31"), paint("2"), paint("1")];
const unicode = !win || Boolean(env.WT_SESSION || env.TERM_PROGRAM);
const OK = green(unicode ? "✓" : "+");
const FAIL = red(unicode ? "✗" : "x");
const FRAMES = unicode ? ["◒", "◐", "◓", "◑"] : ["-", "\\", "|", "/"];

const logDir = mkdtempSync(join(tmpdir(), "hat-install-"));
const logFile = join(logDir, "install.log");
const log = createWriteStream(logFile);

function runQuiet(cmd, args, cwd = root) {
  return new Promise((resolve) => {
    log.write(`\n$ ${cmd} ${args.join(" ")}\n`);
    const child = spawn(cmd, args, { cwd, env, shell: win, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    child.on("error", (error) => {
      log.write(`${error.message}\n`);
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function step(label, work) {
  const started = Date.now();
  let frame = 0;
  const timer = tty
    ? setInterval(
        () => process.stdout.write(`\r  ${amber(FRAMES[frame++ % FRAMES.length])} ${label}`),
        90,
      )
    : undefined;
  if (!tty) process.stdout.write(`  … ${label}\n`);
  const ok = await work();
  if (timer) clearInterval(timer);
  const seconds = dim(`${((Date.now() - started) / 1000).toFixed(1)}s`);
  process.stdout.write(`${tty ? "\r\u001b[2K" : ""}  ${ok ? OK : FAIL} ${label} ${seconds}\n`);
  if (!ok) {
    const tail = readFileSync(logFile, "utf8").trimEnd().split("\n").slice(-25).join("\n");
    process.stdout.write(`\n${dim(tail)}\n\n  ${red(t("failed", { path: logFile }))}\n`);
    process.exit(1);
  }
}

process.stdout.write(
  `\n  ${amber(unicode ? "▄▄████▄▄" : '.-""""-.')}  ${bold(t("title"))}\n  ${dim(t("subtitle"))}\n\n`,
);

const [major, minor] = process.versions.node.split(".").map(Number);
await step(
  t("node", { version: process.versions.node }),
  async () => major > 22 || (major === 22 && minor >= 13),
);
await step(
  t("dependencies"),
  async () => (await runQuiet("pnpm", ["install", "--frozen-lockfile"])) === 0,
);
await step(t("build"), async () => (await runQuiet("pnpm", ["build"])) === 0);
const packDir = mkdtempSync(join(tmpdir(), "hat-pack-"));
await step(
  t("pack"),
  async () =>
    (await runQuiet(
      "pnpm",
      ["pack", "--pack-destination", packDir],
      join(root, "packages", "cli"),
    )) === 0,
);
const tgz = readdirSync(packDir).find((f) => f.endsWith(".tgz"));
await step(t("globalInstall"), async () => {
  const code = await runQuiet("npm", [
    "install",
    "-g",
    join(packDir, tgz ?? "missing.tgz"),
    "--no-audit",
    "--no-fund",
  ]);
  if (code !== 0 && /EACCES/.test(readFileSync(logFile, "utf8"))) log.write(`\n${t("eacces")}\n`);
  return code === 0;
});

// Run the freshly installed CLI from npm's global folder, so a stale `hat` earlier on PATH cannot interfere.
const globalRoot = spawnSync("npm", ["root", "-g"], { encoding: "utf8", shell: win }).stdout.trim();
const bin = join(globalRoot, "@hat-tool", "cli", "dist", "bin.js");
const onPath =
  spawnSync(win ? "where" : "which", ["hat"], { encoding: "utf8", shell: win }).status === 0;
process.stdout.write(
  `\n  ${OK} ${t("installed")}${onPath ? "" : `\n  ${red("!")} ${t("notOnPath", { path: dirname(globalRoot) })}`}\n`,
);
log.end();

const setup = spawnSync(process.execPath, [bin, "setup", ...process.argv.slice(2)], {
  stdio: "inherit",
  env,
});
process.exit(setup.status ?? 1);
