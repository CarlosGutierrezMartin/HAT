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

function printChanges(ctx: CliContext, changes: FileChange[]): void {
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
  if (scope !== "user" && scope !== "project") {
    ctx.io.err(ctx.t("cli.init.badScope", { scope }));
    return 2;
  }
  const mode = flag(args, "mode");
  const icx = installContext(ctx, scope);
  const manifest = readManifest(ctx.home);
  const bundle = join(ctx.distDir, "hook.cjs");
  if (!existsSync(bundle)) {
    ctx.io.err(ctx.t("cli.init.noBundle", { path: bundle }));
    return 1;
  }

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

  ctx.io.out(ctx.t("cli.init.launcher", { path: icx.launcherPath }));
  for (const plan of plans) {
    ctx.io.out(
      ctx.t("cli.init.planFor", {
        agent: ctx.t(`web.agents.${plan.agent}`),
        mode: plan.mode,
        scope,
      }),
    );
    printChanges(ctx, plan.changes);
    for (const command of plan.commands) ctx.io.out(`$ ${command.argv.join(" ")}`);
  }
  if (dryRun) {
    ctx.io.out(ctx.t("cli.init.dryRun"));
    return 0;
  }

  mkdirSync(join(ctx.home, "bin"), { recursive: true });
  copyFileSync(bundle, icx.launcherPath);
  const backupDir = join(
    homePath(ctx.home, "backups"),
    new Date().toISOString().replace(/[:.]/g, "-"),
  );
  for (const plan of plans) {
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
        ctx.io.err(
          ctx.t("cli.init.commandFailed", {
            command: command.argv.slice(1).join(" "),
            output: result.stderr.trim() || result.stdout.trim(),
          }),
        );
        return 1;
      }
    }
    manifest.records = [
      ...manifest.records.filter((r) => !(r.agent === plan.agent && r.scope === scope)),
      plan.record,
    ];
    writeManifest(ctx.home, manifest);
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
  const backupDir = join(
    homePath(ctx.home, "backups"),
    `uninstall-${new Date().toISOString().replace(/[:.]/g, "-")}`,
  );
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
