import { AGENT_IDS, type AgentId } from "@hat/core/enums";
import { which } from "@hat/core/files";
import { type CliContext, flag, type Io, type ParsedArgs, parseArgs } from "../context.ts";
import { clackPrompter, type Prompter, plainPrompter } from "../ui/prompter.ts";
import { createTheme, type Level, logo, tildify } from "../ui/theme.ts";
import { runChecks, summarizeChecks } from "./doctor.ts";
import {
  applyPlan,
  describePlan,
  detectAgents,
  installLauncher,
  newBackupDir,
  prepareInit,
  readManifest,
} from "./install.ts";
import { dashboardUrl, health, openBrowser, startBackground } from "./server.ts";
import { installService, readServiceRecord } from "./service.ts";

/**
 * `hat setup` (ADR 0025): the guided installer. It asks, shows a summary,
 * changes nothing until the user confirms, then applies each step behind a
 * spinner and finishes with a health check. Outside an interactive terminal
 * (or with --yes / --plain) it prints plain lines and takes every default.
 */

const MIN_NODE: [number, number] = [22, 13];

interface AgentInfo {
  id: AgentId;
  detected: boolean;
  version?: string;
}

interface Facts {
  node: string;
  nodeOk: boolean;
  agents: AgentInfo[];
  installedFor: AgentId[];
  serviceInstalled: boolean;
  serverRunning: boolean;
}

export function isCI(env: NodeJS.ProcessEnv): boolean {
  return Boolean(env.CI && env.CI !== "0" && env.CI !== "false");
}

export async function makePrompter(ctx: CliContext, args: ParsedArgs): Promise<Prompter> {
  if (ctx.prompter) return ctx.prompter(args);
  const theme = createTheme(ctx.env, ctx.isTTY, ctx.platform);
  const interactive =
    ctx.isTTY &&
    args.flags.yes !== true &&
    args.flags.plain !== true &&
    !isCI(ctx.env) &&
    ctx.env.TERM !== "dumb";
  return interactive ? clackPrompter(theme) : plainPrompter(ctx.io, theme);
}

function agentVersion(ctx: CliContext, command: string): string | undefined {
  const bin = which(command, ctx.env);
  if (!bin) return undefined;
  try {
    const result = ctx.run([bin, "--version"], ctx.cwd);
    return result.status === 0 ? /\d+\.\d+\.\d+[\w.+-]*/.exec(result.stdout)?.[0] : undefined;
  } catch {
    return undefined;
  }
}

async function gather(ctx: CliContext): Promise<Facts> {
  const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
  const detected = detectAgents(ctx);
  const agents = AGENT_IDS.map((id) => {
    const version = detected[id]
      ? agentVersion(ctx, id === "claude-code" ? "claude" : "codex")
      : undefined;
    return { id, detected: detected[id], ...(version ? { version } : {}) };
  });
  return {
    node: process.versions.node,
    nodeOk: major > MIN_NODE[0] || (major === MIN_NODE[0] && minor >= MIN_NODE[1]),
    agents,
    installedFor: [...new Set(readManifest(ctx.home).records.map((r) => r.agent))],
    serviceInstalled: readServiceRecord(ctx.home) !== null,
    serverRunning: (await health(ctx.home)) !== null,
  };
}

/** Collects what a command prints, so the wizard can show it in its own style. */
function capture(): Io & { lines: string[] } {
  const lines: string[] = [];
  return { lines, out: (l) => lines.push(l), err: (l) => lines.push(l) };
}

export async function setup(ctx: CliContext, args: ParsedArgs): Promise<number> {
  const t = ctx.t;
  const theme = createTheme(ctx.env, ctx.isTTY, ctx.platform);
  const p = await makePrompter(ctx, args);
  const agentName = (id: AgentId) => t(`web.agents.${id}`);
  const cancelled = () => {
    p.cancel(t("cli.setup.cancelled"));
    return 1;
  };

  p.intro(
    logo(theme, t("cli.setup.title"), t("cli.setup.subtitle", { version: ctx.version })),
    t("cli.setup.intro"),
  );

  // 1. Look around.
  const facts = await p.task(
    t("cli.setup.checking"),
    () => gather(ctx),
    () => ["ok", t("cli.setup.checked")],
  );
  const system = [
    `${facts.nodeOk ? "✓" : "✗"} ${t("cli.setup.node", { version: facts.node })}`,
    ...facts.agents.map((a) =>
      a.detected
        ? `✓ ${t("cli.setup.agentFound", { agent: agentName(a.id), version: a.version ?? "" }).trim()}`
        : `· ${t("cli.setup.agentMissing", { agent: agentName(a.id) })}`,
    ),
  ];
  if (facts.installedFor.length > 0) {
    system.push(
      `• ${t("cli.setup.alreadyInstalled", { agents: facts.installedFor.map(agentName).join(", ") })}`,
    );
  }
  p.note(system.join("\n"), t("cli.setup.systemTitle"));
  if (!facts.nodeOk) {
    p.cancel(t("cli.doctor.nodeOld", { version: facts.node }));
    return 1;
  }
  const available = facts.agents.filter((a) => a.detected);
  if (available.length === 0) {
    p.cancel(t("cli.init.noAgents"));
    return 1;
  }

  // 2. Ask.
  const agents = await p.multiselect(
    t("cli.setup.askAgents"),
    available.map((a) => ({
      value: a.id,
      label: agentName(a.id),
      ...(a.version ? { hint: a.version } : {}),
    })),
    available.map((a) => a.id),
  );
  if (!agents || agents.length === 0) return cancelled();
  const scope = await p.select(
    t("cli.setup.askScope"),
    [
      { value: "user", label: t("cli.setup.scopeUser"), hint: t("cli.setup.recommended") },
      { value: "project", label: t("cli.setup.scopeProject"), hint: ctx.cwd },
    ],
    flag(args, "scope") ?? "user",
  );
  if (!scope) return cancelled();
  const noStart = args.flags["no-start"] === true;
  let autostart = facts.serviceInstalled;
  if (!noStart && !facts.serviceInstalled) {
    const answer = await p.confirm(t("cli.setup.askAutostart"), true);
    if (answer === null) return cancelled();
    autostart = answer;
  }

  // 3. Plan and confirm. Nothing has been written so far.
  const prepared = prepareInit(ctx, agents, scope, flag(args, "mode"));
  if (!prepared.ok) {
    p.cancel(t(prepared.key, prepared.params));
    return 1;
  }
  const { plans, icx } = prepared.prepared;
  const summary = [
    ...plans.map((plan) =>
      t("cli.setup.summaryAgent", {
        agent: agentName(plan.agent),
        mode: t(`cli.setup.modes.${plan.mode}`),
        files: plan.changes.length,
      }),
    ),
    t("cli.setup.summaryLauncher", { path: tildify(icx.launcherPath, ctx.userHome) }),
    t("cli.setup.summaryBackups"),
    ...(autostart && !facts.serviceInstalled ? [t("cli.setup.summaryService")] : []),
  ];
  p.note(summary.map((l) => `• ${l}`).join("\n"), t("cli.setup.summaryTitle"));
  for (;;) {
    const action = await p.select(
      t("cli.setup.proceed"),
      [
        { value: "install", label: t("cli.setup.actionInstall") },
        { value: "review", label: t("cli.setup.actionReview") },
        { value: "cancel", label: t("cli.setup.actionCancel") },
      ],
      "install",
    );
    if (action === "review") {
      for (const plan of plans) {
        const out = capture();
        describePlan(ctx, plan, out.out);
        p.note(out.lines.join("\n"), agentName(plan.agent));
      }
      continue;
    }
    if (action !== "install") return cancelled();
    break;
  }

  // 4. Apply, one visible step at a time.
  await p.task(
    t("cli.setup.installingLauncher"),
    () => installLauncher(ctx, prepared.prepared),
    () => ["ok", t("cli.setup.launcherDone")],
  );
  const backupDir = newBackupDir(ctx);
  for (const plan of plans) {
    const applied = await p.task(
      t("cli.setup.configuring", { agent: agentName(plan.agent) }),
      () => applyPlan(ctx, prepared.prepared, plan, backupDir),
      (r): [Level, string] =>
        r.ok
          ? [
              "ok",
              t("cli.setup.configured", {
                agent: agentName(plan.agent),
                mode: t(`cli.setup.modes.${plan.mode}`),
              }),
            ]
          : ["fail", t("cli.setup.configureFailed", { agent: agentName(plan.agent) })],
    );
    if (!applied.ok) {
      p.log("fail", applied.error);
      p.cancel(t("cli.setup.partial"));
      return 1;
    }
    for (const note of plan.notes) p.log("warn", t(`cli.${note}`));
  }

  // 5. Keep the dashboard running.
  let url: string | undefined;
  if (!noStart) {
    if (autostart && !facts.serviceInstalled) {
      const out = capture();
      const code = await p.task(
        t("cli.setup.installingService"),
        () => installService(ctx, false, out),
        (c) =>
          c === 0 ? ["ok", t("cli.setup.serviceDone")] : ["fail", t("cli.setup.serviceFailed")],
      );
      if (code !== 0) for (const line of out.lines) p.log("warn", line);
    }
    if (!(await health(ctx.home))) {
      const out = capture();
      const code = await p.task(
        t("cli.setup.startingServer"),
        () => startBackground(ctx, parseArgs(["start", "--no-open"]), out),
        (c) =>
          c === 0 ? ["ok", t("cli.setup.serverStarted")] : ["fail", t("cli.setup.serverFailed")],
      );
      if (code !== 0) for (const line of out.lines) p.log("warn", line);
    }
    if (await health(ctx.home)) url = dashboardUrl(ctx.home);
  }

  // 6. Prove it works.
  const checks = await p.task(
    t("cli.setup.checkingHealth"),
    () => runChecks(ctx),
    (c): [Level, string] => [
      c.some(([l]) => l === "fail") ? "fail" : c.some(([l]) => l === "warn") ? "warn" : "ok",
      summarizeChecks(ctx, c),
    ],
  );
  for (const [level, message] of checks) if (level !== "ok") p.log(level, message);

  const next = [
    t("cli.setup.nextAgent"),
    url ? t("cli.setup.nextDashboard", { url: theme.link(url) }) : t("cli.setup.nextStart"),
    t("cli.setup.nextDoctor"),
    t("cli.setup.nextUndo"),
  ];
  p.note(next.map((l, i) => `${i + 1}. ${l}`).join("\n"), t("cli.setup.nextTitle"));
  if (url && p.interactive && args.flags["no-open"] !== true) {
    const open = await p.confirm(t("cli.setup.openNow"), true);
    if (open) openBrowser(ctx, url);
  }
  p.outro(t("cli.setup.done"));
  return checks.some(([l]) => l === "fail") ? 1 : 0;
}
