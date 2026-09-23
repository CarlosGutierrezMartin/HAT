// Entry point of the hook bundle (dist/hook.cjs), copied by `hat init` to
// ~/.hat/bin/hook.cjs. Keep imports minimal: this runs on every agent event.
// Built as CommonJS on purpose: importing `node:http` from ESM builds a module
// facade that evaluates every export, which loads undici (fetch) and costs
// ~10 ms per invocation.
import { runHook } from "@hat/capture";

const MAX_STDIN_BYTES = 8 * 1024 * 1024;
const STDIN_TIMEOUT_MS = 2000;

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const finish = () => resolve(Buffer.concat(chunks).toString("utf8"));
    const timer = setTimeout(finish, STDIN_TIMEOUT_MS);
    process.stdin.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_STDIN_BYTES) chunks.push(chunk);
    });
    process.stdin.on("end", () => {
      clearTimeout(timer);
      finish();
    });
    process.stdin.on("error", () => {
      clearTimeout(timer);
      finish();
    });
  });
}

async function main(): Promise<void> {
  const [agent = "", event = ""] = process.argv.slice(2);
  try {
    await runHook(agent, event, { env: process.env, stdin: await readStdin() });
  } finally {
    // Never fail the agent (brief §11).
    process.exitCode = 0;
  }
}

void main();
