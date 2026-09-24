import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as claude from "@hat/adapter-claude-code";
import * as codex from "@hat/adapter-codex";
import type { AgentId } from "@hat/core/enums";
import { applyChanges, backupPathFor, type FileChange, lineDiff, which } from "@hat/core/files";
import { homePath } from "@hat/core/home";
import type { InstallContext, InstallPlan, InstallRecord, InstallScope } from "@hat/core/install";
import { type CliContext, flag, type ParsedArgs } from "../context.ts";

/** `~/.hat/install.json`: what HAT installed, so `hat uninstall` can revert exactly that. */
export interface InstallManifest {
  version: 1;
  records: InstallRecord[];
}

export function readManifest(home: string): InstallManifest {
  try {
    const parsed = JSON.parse(readFileSync(homePath(home, "install"), "utf8")) as InstallManifest;
    return { version: 1, records: Array.isArray(parsed.records) ? parsed.records : [] };
  } catch {
    return { version: 1, records: [] };
  }
}

function writeManifest(home: string, manifest: InstallManifest): void {
  mkdirSync(home, { recursive: true });
  writeFileSync(homePath(home, "install"), `${JSON.stringify(manifest, null, 2)}\n`);
}

export function detectAgents(ctx: CliContext): Record<AgentId, boolean> {
  const exists = (p: string) => existsSync(p);
  return {
    "claude-code":
      Boolean(which("claude", ctx.env)) ||
      exists(claude.claudeConfigDir({ env: ctx.env, userHome: ctx.userHome })),
    codex:
      Boolean(which("codex", ctx.env)) ||
      exists(codex.codexHome({ env: ctx.env, userHome: ctx.userHome })),
  };
}

function installContext(ctx: CliContext, scope: InstallScope): InstallContext {
  return {
    scope,
    projectRoot: ctx.cwd,
    userHome: ctx.userHome,
    hatHome: ctx.home,
    env: ctx.env,
    nodePath: ctx.nodePath,
    launcherPath: homePath(ctx.home, "hookLauncher"),
  };
}

export function printChanges(ctx: CliContext, changes: FileChange[]): void {
  for (const change of changes) {
    ctx.io.out(`--- ${change.path}`);
    ctx.io.out(lineDiff(change.before, change.after));
  }
}

function selectedAgents(ctx: CliContext, args: ParsedArgs): AgentId[] | null {
  const requested = flag(args, "agent") ?? "all";
  if (requested === "all") {
    const detected = detectAgents(ctx);
    return (Object.keys(detected) as AgentId[]).filter((a) => detected[a]);
  }
  if (requested === "claude-code" || requested === "codex") return [requested];
  ctx.io.err(ctx.t("cli.init.badAgent", { agent: requested }));
  return null;
}

export interface PreparedInit {
  scope: InstallScope;
  icx: InstallContext;
  bundle: string;
  plans: InstallPlan[];
}

export type PrepareResult =
  | { ok: true; prepared: PreparedInit }
  | { ok: false; key: string; params?: Record<string, string> };

/** Builds the install plans without touching anything (used by `init` and `setup`). */
export function prepareInit(
  ctx: CliContext,
  agents: AgentId[],
  scope: string,
  mode?: string,
): PrepareResult {
  if (scope !== "user" && scope !== "project") {
    return { ok: false, key: "cli.init.badScope", params: { scope } };
  }
  const icx = installContext(ctx, scope);
  const manifest = readManifest(ctx.home);
  const bundle = join(ctx.distDir, "hook.cjs");
  if (!existsSync(bundle)) return { ok: false, key: "cli.init.noBundle", params: { path: bundle } };
  const plans: InstallPlan[] = [];
  for (const agent of agents) {
    const previous = manifest.records.find((r) => r.agent === agent && r.scope === scope);
    if (agent === "claude-code") {
      const claudePath = which("claude", ctx.env);
      const usePlugin = mode !== "settings" && claudePath !== undefined;
      plans.push(
        usePlugin && claudePath
          ? claude.planPluginInstall(icx, claudePath)
          : claude.planSettingsInstall(icx, previous),
      );
    } else {
      plans.push(codex.planInstall(icx, previous));
    }
  }
  return { ok: true, prepared: { scope, icx, bundle, plans } };
}

/** Copies the self-contained hook bundle to its stable path under ~/.hat/bin. */
export function installLauncher(ctx: CliContext, prepared: PreparedInit): void {
  mkdirSync(join(ctx.home, "bin"), { recursive: true });
  copyFileSync(prepared.bundle, prepared.icx.launcherPath);
}

export function newBackupDir(ctx: CliContext, prefix = ""): string {
  return join(
    homePath(ctx.home, "backups"),
    `${prefix}${new Date().toISOString().replace(/[:.]/g, "-")}`,
  );
}

/**
 * Applies one agent's plan: file changes (with backups), agent CLI commands,
 * then the manifest. Returns an error message if a command failed.
 */
export function applyPlan(
  ctx: CliContext,
  prepared: PreparedInit,
  plan: InstallPlan,
  backupDir: string,
): { ok: true } | { ok: false; error: string } {
  applyChanges(plan.changes, backupDir);
  for (const file of plan.record.files) {
    const change = plan.changes.find((c) => c.path === file.path);
    if (
      !file.backupPath &&
      change?.before !== null &&
      change?.before !== undefined &&
      !file.createdFile
    ) {
      file.backupPath = backupPathFor(backupDir, file.path);
    }
  }
  for (const command of plan.commands) {
    const result = ctx.run(command.argv, command.cwd);
    if (result.status !== 0) {
      return {
        ok: false,
        error: ctx.t("cli.init.commandFailed", {
          command: command.argv.slice(1).join(" "),
          output: result.stderr.trim() || result.stdout.trim(),
        }),
      };
    }
  }
  const manifest = readManifest(ctx.home);
  manifest.records = [
    ...manifest.records.filter((r) => !(r.agent === plan.agent && r.scope === prepared.scope)),
    plan.record,
  ];
  writeManifest(ctx.home, manifest);
  return { ok: true };
}

/** Prints the diff of every file a plan changes, and its commands. */
export function describePlan(ctx: CliContext, plan: InstallPlan, write = ctx.io.out): void {
  for (const change of plan.changes) {
    write(`--- ${change.path}`);
    write(lineDiff(change.before, change.after));
  }
  for (const command of plan.commands) write(`$ ${command.argv.join(" ")}`);
}

/** `hat init`: install HAT's hooks for the detected agents (brief §11). */
export async function init(ctx: CliContext, args: ParsedArgs): Promise<number> {
  const dryRun = args.flags["dry-run"] === true;
  const agents = selectedAgents(ctx, args);
  if (!agents) return 2;
  if (agents.length === 0) {
    ctx.io.err(ctx.t("cli.init.noAgents"));
    return 1;
  }
  let scope = flag(args, "scope");
  if (!scope) scope = await ctx.ask(ctx.t("cli.init.askScope"), ["user", "project"], "user");
  const result = prepareInit(ctx, agents, scope, flag(args, "mode"));
  if (!result.ok) {
    ctx.io.err(ctx.t(result.key, result.params));
    return result.key === "cli.init.badScope" ? 2 : 1;
  }
  const { prepared } = result;

  ctx.io.out(ctx.t("cli.init.launcher", { path: prepared.icx.launcherPath }));
  for (const plan of prepared.plans) {
    ctx.io.out(
      ctx.t("cli.init.planFor", {
        agent: ctx.t(`web.agents.${plan.agent}`),
        mode: plan.mode,
        scope: prepared.scope,
      }),
    );
    describePlan(ctx, plan);
  }
  if (dryRun) {
    ctx.io.out(ctx.t("cli.init.dryRun"));
    return 0;
  }

  installLauncher(ctx, prepared);
  const backupDir = newBackupDir(ctx);
  for (const plan of prepared.plans) {
    const applied = applyPlan(ctx, prepared, plan, backupDir);
    if (!applied.ok) {
      ctx.io.err(applied.error);
      return 1;
    }
    ctx.io.out(ctx.t("cli.init.done", { agent: ctx.t(`web.agents.${plan.agent}`) }));
    for (const note of plan.notes) ctx.io.out(`  • ${ctx.t(`cli.${note}`)}`);
  }
  ctx.io.out(ctx.t("cli.init.next"));
  return 0;
}

/** `hat uninstall`: revert exactly what `hat init` added. Captured data in ~/.hat is kept. */
export async function uninstall(ctx: CliContext, args: ParsedArgs): Promise<number> {
  const dryRun = args.flags["dry-run"] === true;
  const agentFlag = flag(args, "agent");
  const manifest = readManifest(ctx.home);
  const targets = manifest.records.filter(
    (r) => !agentFlag || agentFlag === "all" || r.agent === agentFlag,
  );
  if (targets.length === 0) {
    ctx.io.out(ctx.t("cli.uninstall.nothing"));
    return 0;
  }
  const backupDir = newBackupDir(ctx, "uninstall-");
  for (const record of targets) {
    const icx = installContext(ctx, record.scope);
    if (record.projectRoot) icx.projectRoot = record.projectRoot;
    ctx.io.out(
      ctx.t("cli.uninstall.planFor", {
        agent: ctx.t(`web.agents.${record.agent}`),
        mode: record.mode,
        scope: record.scope,
      }),
    );
    if (record.agent === "claude-code") {
      const plan = claude.planUninstall(record, icx, which("claude", ctx.env));
      printChanges(ctx, plan.changes);
      for (const command of plan.commands) ctx.io.out(`$ ${command.argv.join(" ")}`);
      if (dryRun) continue;
      applyChanges(plan.changes, backupDir);
      for (const command of plan.commands) {
        const result = ctx.run(command.argv, command.cwd);
        if (result.status !== 0) {
          ctx.io.err(
            ctx.t("cli.init.commandFailed", {
              command: command.argv.slice(1).join(" "),
              output: result.stderr.trim(),
            }),
          );
          return 1;
        }
      }
      applyChanges(plan.cleanup(), backupDir);
    } else {
      const changes = codex.planUninstall(record, icx);
      printChanges(ctx, changes);
      if (dryRun) continue;
      applyChanges(changes, backupDir);
    }
    manifest.records = manifest.records.filter((r) => r !== record);
    writeManifest(ctx.home, manifest);
    ctx.io.out(ctx.t("cli.uninstall.done", { agent: ctx.t(`web.agents.${record.agent}`) }));
  }
  if (dryRun) ctx.io.out(ctx.t("cli.init.dryRun"));
  else ctx.io.out(ctx.t("cli.uninstall.dataKept", { path: ctx.home }));
  return 0;
}
