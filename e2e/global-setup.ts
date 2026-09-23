import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const STATE_FILE = join(tmpdir(), "hat-e2e-state.json");

/** Starts `hat start` on a free port with a fresh HAT_HOME and seeds the demo project. */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const home = mkdtempSync(join(tmpdir(), "hat-e2e-"));
  const cli = join(import.meta.dirname, "..", "packages", "cli", "dist", "bin.js");
  if (!existsSync(cli)) throw new Error("Build first: pnpm build");
  const server: ChildProcess = spawn(process.execPath, [cli, "start", "--port", "0", "--no-open"], {
    env: { ...process.env, HAT_HOME: home, LANG: "en_US.UTF-8" },
    stdio: "ignore",
  });
  const serverFile = join(home, "server.json");
  for (let i = 0; i < 100 && !existsSync(serverFile); i++)
    await new Promise((r) => setTimeout(r, 100));
  const { port } = JSON.parse(readFileSync(serverFile, "utf8")) as { port: number };
  const token = readFileSync(join(home, "token"), "utf8").trim();
  const url = `http://127.0.0.1:${port}`;
  const seed = spawn(
    process.execPath,
    [join(import.meta.dirname, "..", "scripts", "seed-demo.mjs"), url, token],
    { stdio: "inherit" },
  );
  await new Promise<void>((resolve, reject) =>
    seed.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`seed exited ${code}`)))),
  );
  writeFileSync(STATE_FILE, JSON.stringify({ url, token, home }));
  return async () => {
    server.kill();
    await new Promise((r) => setTimeout(r, 300));
    rmSync(home, { recursive: true, force: true });
    rmSync(STATE_FILE, { force: true });
  };
}
