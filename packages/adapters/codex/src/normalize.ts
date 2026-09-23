import type { HatEventDraft } from "@hat/core";
import {
  type AgentNormalizer,
  baseDraft,
  type CaptureContext,
  field,
  rawWithoutContent,
  str,
} from "@hat/core/adapter";

/**
 * Codex hook normalization. Field names follow the hook input schemas generated
 * from the Codex source (fixtures/codex/schema/, spike S1).
 */
export const HOOK_EVENTS = [
  "SessionStart",
  "SessionEnd",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "PermissionRequest",
  "Stop",
  "Interrupt",
  "SubagentStart",
  "SubagentStop",
  "PostCompact",
] as const;

/** Default harness files. The project-level Codex skills folder is still to be confirmed (S1). */
export const HARNESS_FILES = [
  "AGENTS.md",
  "AGENTS.override.md",
  ".codex/config.toml",
  ".codex/hooks.json",
  ".codex/skills/**",
  ".agents/skills/**",
] as const;

const SESSION_TRIGGERS = new Set(["startup", "resume", "clear", "compact", "fork"]);

type Draft = HatEventDraft;

function compact<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

export function normalize(nativeEvent: string, p: unknown, ctx: CaptureContext): Draft[] {
  const runId = str(p, "session_id");
  const turnId = str(p, "turn_id");
  const one = <T extends Draft["type"]>(
    type: T,
    payload: Extract<Draft, { type: T }>["payload"],
  ): Draft[] => [
    {
      ...baseDraft(ctx, "codex", runId),
      type,
      payload: compact(payload as Record<string, unknown>),
      ...(ctx.captureLevel === "full" ? { raw: rawWithoutContent(p) } : {}),
    } as Draft,
  ];
  switch (nativeEvent) {
    case "SessionStart": {
      const source = str(p, "source");
      return one("session.started", {
        trigger: source && SESSION_TRIGGERS.has(source) ? (source as "startup") : undefined,
        model: str(p, "model"),
        permissionMode: str(p, "permission_mode"),
        cwd: str(p, "cwd"),
        projectName: ctx.projectName,
      });
    }
    case "SessionEnd":
      return one("session.ended", { reason: str(p, "reason")?.slice(0, 500) });
    case "UserPromptSubmit": {
      const prompt = str(p, "prompt");
      return one("prompt.submitted", { turnId, prompt, promptLength: prompt?.length });
    }
    case "PreToolUse":
      return one("tool.started", {
        toolUseId: str(p, "tool_use_id"),
        toolName: str(p, "tool_name") ?? "unknown",
        input: field(p, "tool_input"),
      });
    case "PostToolUse":
      // Codex has no failure hook; `tool_response` is untyped, so no failure is derived (S1).
      return one("tool.completed", {
        toolUseId: str(p, "tool_use_id"),
        toolName: str(p, "tool_name") ?? "unknown",
        output: field(p, "tool_response"),
      });
    case "PermissionRequest":
      return one("permission.requested", { reason: "permission", toolName: str(p, "tool_name") });
    case "Stop":
      return one("turn.stopped", { turnId, message: str(p, "last_assistant_message") });
    case "Interrupt":
      return one("turn.interrupted", { turnId });
    case "SubagentStart":
      return one("subagent.started", {
        agentId: str(p, "agent_id") ?? "unknown",
        agentType: str(p, "agent_type"),
      });
    case "SubagentStop":
      return one("subagent.stopped", {
        agentId: str(p, "agent_id") ?? "unknown",
        agentType: str(p, "agent_type"),
        message: str(p, "last_assistant_message"),
      });
    case "PostCompact": {
      const trigger = str(p, "trigger");
      return one("context.compacted", {
        trigger: trigger === "manual" || trigger === "auto" ? trigger : undefined,
      });
    }
    default:
      return [];
  }
}

export const codexNormalizer: AgentNormalizer = {
  id: "codex",
  displayName: "Codex",
  hookEvents: HOOK_EVENTS,
  harnessFiles: HARNESS_FILES,
  normalize,
};
