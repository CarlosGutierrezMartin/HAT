import type { HatEventDraft } from "@hat/core";
import {
  type AgentNormalizer,
  baseDraft,
  bool,
  type CaptureContext,
  field,
  int,
  portablePath,
  rawWithoutContent,
  str,
} from "@hat/core/adapter";

/**
 * Claude Code hook normalization. Mapping and field names follow the official
 * hooks reference (https://code.claude.com/docs/en/hooks) and the real
 * payloads in fixtures/claude-code/ (spike S1).
 */
export const HOOK_EVENTS = [
  "SessionStart",
  "SessionEnd",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "PermissionRequest",
  "Notification",
  "Stop",
  "StopFailure",
  "SubagentStart",
  "SubagentStop",
  "PostCompact",
  "InstructionsLoaded",
  "ConfigChange",
] as const;

export const HARNESS_FILES = [
  "AGENTS.md",
  "CLAUDE.md",
  "CLAUDE.local.md",
  ".claude/settings.json",
  ".claude/skills/**",
  ".claude/agents/**",
  ".claude/commands/**",
  ".claude/rules/**",
] as const;

const SESSION_TRIGGERS = new Set(["startup", "resume", "clear", "compact", "fork"]);

type Draft = HatEventDraft;

/** Removes keys whose value is undefined so drafts stay minimal. */
function compact<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

export function normalize(nativeEvent: string, p: unknown, ctx: CaptureContext): Draft[] {
  const runId = str(p, "session_id");
  const one = <T extends Draft["type"]>(
    type: T,
    payload: Extract<Draft, { type: T }>["payload"],
  ): Draft[] => [
    {
      ...baseDraft(ctx, "claude-code", runId),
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
      return one("prompt.submitted", {
        promptId: str(p, "prompt_id"),
        prompt,
        promptLength: prompt?.length,
      });
    }
    case "PreToolUse":
      return one("tool.started", {
        toolUseId: str(p, "tool_use_id"),
        toolName: str(p, "tool_name") ?? "unknown",
        input: field(p, "tool_input"),
      });
    case "PostToolUse":
      return one("tool.completed", {
        toolUseId: str(p, "tool_use_id"),
        toolName: str(p, "tool_name") ?? "unknown",
        durationMs: int(p, "duration_ms"),
        output: field(p, "tool_response"),
      });
    case "PostToolUseFailure":
      return one("tool.failed", {
        toolUseId: str(p, "tool_use_id"),
        toolName: str(p, "tool_name") ?? "unknown",
        durationMs: int(p, "duration_ms"),
        isInterrupt: bool(p, "is_interrupt"),
        error: str(p, "error"),
      });
    case "PermissionRequest":
      return one("permission.requested", { reason: "permission", toolName: str(p, "tool_name") });
    case "Notification":
      // permission_prompt duplicates PermissionRequest (and fires ~6 s later); only
      // idle_prompt adds a signal of its own.
      return str(p, "notification_type") === "idle_prompt"
        ? one("permission.requested", { reason: "idle" })
        : [];
    case "Stop":
      return one("turn.stopped", { message: str(p, "last_assistant_message") });
    case "StopFailure":
      return one("turn.failed", {
        errorType: (str(p, "error") ?? "unknown").slice(0, 500),
        error: str(p, "error_details") ?? str(p, "last_assistant_message"),
      });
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
    case "InstructionsLoaded": {
      // One hook call per file (https://code.claude.com/docs/en/hooks#instructionsloaded).
      const path = str(p, "file_path");
      if (!path) return [];
      return one("instructions.loaded", {
        files: [
          compact({
            path: portablePath(path, ctx),
            memoryType: str(p, "memory_type")?.slice(0, 500),
            loadReason: str(p, "load_reason")?.slice(0, 500),
          }),
        ],
      });
    }
    case "ConfigChange": {
      const path = str(p, "file_path");
      return one("config.changed", {
        source: (str(p, "source") ?? "unknown").slice(0, 500),
        path: path ? portablePath(path, ctx) : undefined,
      });
    }
    default:
      return [];
  }
}

export const claudeCodeNormalizer: AgentNormalizer = {
  id: "claude-code",
  displayName: "Claude Code",
  hookEvents: HOOK_EVENTS,
  harnessFiles: HARNESS_FILES,
  normalize,
};
