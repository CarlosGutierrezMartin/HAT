import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { anonymizeCaptured, anonymizePayload, NORMALIZERS } from "@hat/capture";
import { homePath } from "@hat/core/home";
import { type CliContext, flag, type ParsedArgs } from "../context.ts";

/** Sets `captureFixtures` in `~/.hat/config.json`, keeping every other key. */
function setCapture(ctx: CliContext, on: boolean): number {
  const path = homePath(ctx.home, "config");
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    // No config yet.
  }
  if (on) config.captureFixtures = true;
  else delete config.captureFixtures;
  mkdirSync(ctx.home, { recursive: true });
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  ctx.io.out(
    ctx.t(on ? "cli.fixtures.enabled" : "cli.fixtures.disabled", {
      path: homePath(ctx.home, "fixtures"),
    }),
  );
  return 0;
}

/**
 * `hat fixtures enable|disable` turns raw payload capture on or off.
 * `hat fixtures anonymize [file] [--output <dir>]` (internal, see
 * docs/contributing-fixtures.md). With a file, prints it anonymized; without
 * one, anonymizes everything captured under `~/.hat/fixtures/` into
 * `--output` (default `./fixtures`) and lists the hook events still missing.
 */
export async function fixtures(ctx: CliContext, args: ParsedArgs): Promise<number> {
  const [action, file] = args.positionals;
  if (action === "enable" || action === "disable") return setCapture(ctx, action === "enable");
  if (action !== "anonymize") {
    ctx.io.err(ctx.t("cli.fixtures.usage"));
    return 2;
  }
  if (file) {
    const payload = JSON.parse(readFileSync(resolve(ctx.cwd, file), "utf8")) as unknown;
    ctx.io.out(JSON.stringify(anonymizePayload(payload), null, 2));
    return 0;
  }
  const out = resolve(ctx.cwd, flag(args, "output") ?? "fixtures");
  const result = anonymizeCaptured(ctx.home, out);
  if (result.written.length === 0) {
    ctx.io.out(ctx.t("cli.fixtures.none"));
    return 0;
  }
  ctx.io.out(ctx.t("cli.fixtures.written", { count: result.written.length, path: out }));
  for (const [agent, events] of Object.entries(result.captured)) {
    const expected = NORMALIZERS[agent]?.hookEvents ?? [];
    const missing = expected.filter((e) => !events.includes(e));
    ctx.io.out(
      ctx.t("cli.fixtures.captured", {
        agent,
        events: events.join(", ") || "-",
        missing: missing.join(", ") || "-",
      }),
    );
  }
  ctx.io.out(ctx.t("cli.fixtures.review"));
  return 0;
}
