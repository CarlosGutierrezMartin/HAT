#!/usr/bin/env node
// Packs, checks and publishes @hat-tool/cli (ADR 0022). Run after `pnpm build`.
//
//   node scripts/release.mjs --check     pack and check the tarball contents only
//   node scripts/release.mjs --dry-run   also build the SBOM and run `npm publish --dry-run`
//   node scripts/release.mjs             publish to npm, then create the GitHub release
//   node scripts/release.mjs --npm-only  publish to npm only (first publish from a
//                                        maintainer's machine, with npm's 2FA prompt)
//
// When the version is already on npm but its GitHub release is missing (for
// example after a first publish with --npm-only), the workflow run creates
// the GitHub release without publishing again.
//
// Publishing is skipped when the version is already on npm, so the release
// workflow can run on every push to main. Authentication comes from npm
// trusted publishing (OIDC) in GitHub Actions, or NODE_AUTH_TOKEN if set.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cliDir = join(root, "packages", "cli");
const mode = process.argv.includes("--check")
  ? "check"
  : process.argv.includes("--dry-run")
    ? "dry-run"
    : process.argv.includes("--npm-only")
      ? "npm-only"
      : "publish";
const win = process.platform === "win32";

const run = (cmd, args, options = {}) =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    shell: win,
    ...options,
  });

/** Reads the regular files of a .tgz without external tools (ustar headers). */
export function tarballEntries(tgz) {
  const tar = gunzipSync(readFileSync(tgz));
  const entries = new Map();
  for (let offset = 0; offset + 512 <= tar.length; ) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const field = (start, length) =>
      header
        .subarray(start, start + length)
        .toString("utf8")
        .replace(/\0.*$/s, "");
    const name = field(0, 100);
    const prefix = field(345, 155);
    const size = Number.parseInt(field(124, 12).trim() || "0", 8);
    const type = field(156, 1);
    if (type === "0" || type === "") {
      entries.set(
        prefix ? `${prefix}/${name}` : name,
        tar.subarray(offset + 512, offset + 512 + size),
      );
    }
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return entries;
}

const REQUIRED = [
  "package/package.json",
  "package/README.md",
  "package/LICENSE",
  "package/dist/bin.js",
  "package/dist/hook.cjs",
  "package/dist/verify-export.mjs",
  "package/dist/web/index.html",
];
const FORBIDDEN = [
  /^package\/src\//,
  /\.test\.[cm]?[jt]s$/,
  /^package\/scripts\//,
  /\.map$/,
  /\.ts$/,
];

export function checkTarball(tgz) {
  const entries = tarballEntries(tgz);
  const files = [...entries.keys()];
  const problems = [
    ...REQUIRED.filter((f) => !entries.has(f)).map((f) => `missing ${f}`),
    ...files.filter((f) => FORBIDDEN.some((re) => re.test(f))).map((f) => `unexpected ${f}`),
  ];
  const manifest = JSON.parse(entries.get("package/package.json")?.toString("utf8") ?? "{}");
  for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
    for (const [dep, spec] of Object.entries(manifest[field] ?? {})) {
      if (String(spec).startsWith("workspace:")) problems.push(`${field}.${dep} is ${spec}`);
      if (dep.startsWith("@hat/")) problems.push(`${field}.${dep} is private and must be bundled`);
    }
  }
  if (!manifest.repository?.url) problems.push("repository.url is required for trusted publishing");
  return { files, problems };
}

function pack() {
  const out = mkdtempSync(join(tmpdir(), "hat-pack-"));
  run("pnpm", ["pack", "--pack-destination", out], { cwd: cliDir });
  const tgz = readdirSync(out).find((f) => f.endsWith(".tgz"));
  if (!tgz) throw new Error("pnpm pack produced no tarball");
  return join(out, tgz);
}

/** CycloneDX SBOM of what users get: the tarball installed into an empty project. */
function sbom(tgz, target) {
  const project = mkdtempSync(join(tmpdir(), "hat-sbom-"));
  writeFileSync(
    join(project, "package.json"),
    '{"name":"hat-sbom","version":"0.0.0","private":true}\n',
  );
  run("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: project });
  const bom = run("npm", ["sbom", "--sbom-format", "cyclonedx", "--omit", "dev"], { cwd: project });
  writeFileSync(target, bom);
  rmSync(project, { recursive: true, force: true });
}

function changelogSection(version) {
  try {
    const text = readFileSync(join(cliDir, "CHANGELOG.md"), "utf8");
    const start = text.indexOf(`## ${version}`);
    if (start < 0) return `Release ${version}.`;
    const next = text.indexOf("\n## ", start + 1);
    return text.slice(start, next < 0 ? undefined : next).trim();
  } catch {
    return `Release ${version}.`;
  }
}

function publishedVersion(name, version) {
  try {
    return run("npm", ["view", `${name}@${version}`, "version"]).trim() === version;
  } catch {
    return false; // 404: not published yet.
  }
}

function githubReleaseExists(tag) {
  try {
    run("gh", ["release", "view", tag, "--json", "tagName"]);
    return true;
  } catch {
    return false;
  }
}

const { name, version } = JSON.parse(readFileSync(join(cliDir, "package.json"), "utf8"));
const tag = `v${version}`;
const onNpm = (mode === "publish" || mode === "npm-only") && publishedVersion(name, version);
if (onNpm && (mode === "npm-only" || githubReleaseExists(tag))) {
  console.log(`${name}@${version} is already on npm; nothing to publish.`);
  process.exit(0);
}

const tgz = pack();
const { files, problems } = checkTarball(tgz);
console.log(`Packed ${name}@${version}: ${files.length} files.`);
if (problems.length > 0) {
  console.error(`Package check failed:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
if (mode === "check") process.exit(0);

const outDir = join(root, "release");
mkdirSync(outDir, { recursive: true });
const bomFile = join(outDir, `hat-tool-cli-${version}.cdx.json`);
sbom(tgz, bomFile);
console.log(`SBOM written to ${bomFile}.`);

const publishArgs = ["publish", tgz, "--access", "public"];
if (mode === "dry-run") {
  // Between releases the current version is already on npm, and npm refuses even a
  // dry run over it. The tarball and SBOM checks above still ran.
  if (publishedVersion(name, version)) {
    console.log(`${name}@${version} is already on npm; skipping npm publish --dry-run.`);
  } else {
    run("npm", [...publishArgs, "--dry-run"], { stdio: "inherit" });
  }
  console.log("Dry run complete: nothing was published.");
  process.exit(0);
}

if (onNpm) {
  console.log(`${name}@${version} is already on npm; creating the missing GitHub release.`);
} else {
  // stdio inherit: on a maintainer's machine npm can ask for the 2FA code.
  execFileSync("npm", publishArgs, { stdio: "inherit", shell: win });
}
if (mode === "npm-only") {
  console.log(`Published ${name}@${version} to npm. The release workflow adds the GitHub release.`);
  process.exit(0);
}
const notes = join(outDir, "notes.md");
writeFileSync(notes, `${changelogSection(version)}\n`);
run(
  "gh",
  [
    "release",
    "create",
    tag,
    tgz,
    join(cliDir, "dist", "verify-export.mjs"),
    bomFile,
    "--title",
    tag,
    "--notes-file",
    notes,
    "--target",
    process.env.GITHUB_SHA ?? "main",
  ],
  { stdio: "inherit" },
);
console.log(`${name}@${version} is on npm and the GitHub release ${tag} exists.`);
