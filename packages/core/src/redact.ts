/**
 * Secret redaction, applied before anything is persisted (brief §13).
 *
 * Token patterns are adapted from gitleaks' default rules
 * (https://github.com/gitleaks/gitleaks, config/gitleaks.toml at commit
 * b58d3f10, MIT License, Copyright (c) 2019 Zachary Rice). Adaptations:
 * JavaScript syntax, and the trailing delimiter groups replaced by word
 * boundaries. Keys with sensitive names are redacted regardless of value.
 */

export interface RedactionRule {
  id: string;
  pattern: RegExp;
}

export const REDACTION_RULES: readonly RedactionRule[] = [
  {
    id: "private-key",
    pattern:
      /-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----/g,
  },
  { id: "anthropic-api-key", pattern: /\bsk-ant-(?:api03|admin01)-[a-zA-Z0-9_-]{93}AA\b/g },
  {
    id: "openai-api-key",
    pattern:
      /\bsk-(?:(?:proj|svcacct|admin)-(?:[A-Za-z0-9_-]{74}|[A-Za-z0-9_-]{58})T3BlbkFJ(?:[A-Za-z0-9_-]{74}|[A-Za-z0-9_-]{58})|[a-zA-Z0-9]{20}T3BlbkFJ[a-zA-Z0-9]{20})\b/g,
  },
  { id: "github-token", pattern: /\b(?:gh[pousr]_[0-9a-zA-Z]{36}|github_pat_\w{82})\b/g },
  { id: "gitlab-pat", pattern: /\bglpat-[\w-]{20}\b/g },
  { id: "aws-access-key-id", pattern: /\b(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}\b/g },
  { id: "gcp-api-key", pattern: /\bAIza[\w-]{35}\b/g },
  { id: "slack-token", pattern: /\bxox[bpe]-[0-9]{10,13}-[0-9A-Za-z-]{10,}/g },
  { id: "stripe-key", pattern: /\b(?:sk|rk)_(?:test|live|prod)_[a-zA-Z0-9]{10,99}\b/g },
  { id: "npm-token", pattern: /\bnpm_[a-zA-Z0-9]{36}\b/g },
  { id: "huggingface-token", pattern: /\bhf_[a-zA-Z]{34}\b/g },
  {
    id: "jwt",
    pattern: /\bey[a-zA-Z0-9]{17,}\.ey[a-zA-Z0-9/\\_-]{17,}\.(?:[a-zA-Z0-9/\\_-]{10,}={0,2})?/g,
  },
  // Not from gitleaks: HTTP credentials and URL userinfo.
  {
    id: "authorization-header",
    pattern:
      /\b(Authorization|Proxy-Authorization)(\s*[:=]\s*)(?:Bearer|Basic|Token)\s+[^\s"'`]+/gi,
  },
  { id: "url-credentials", pattern: /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/:@"'`]+:[^\s/@"'`]+@/gi },
  // Not from gitleaks: VAR=value where VAR has a sensitive name.
  {
    id: "env-assignment",
    pattern:
      /\b([A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_KEY|ACCESS_KEY|CREDENTIALS?)[A-Z0-9_]*)=(?!\[REDACTED)("[^"]*"|'[^']*'|[^\s"'`]+)/g,
  },
];

/** Object keys whose string values are always redacted. */
export const SENSITIVE_KEY =
  /^(?:.*[-_]?)?(?:password|passwd|secret|api[-_]?key|access[-_]?key|private[-_]?key|client[-_]?secret|auth(?:orization)?|cookie|set-cookie|credentials?|token)$/i;

export const REDACTED = "[REDACTED]";

export interface RedactionResult<T> {
  value: T;
  count: number;
}

export function redactString(input: string): RedactionResult<string> {
  let count = 0;
  let value = input;
  for (const rule of REDACTION_RULES) {
    value = value.replace(rule.pattern, (...args: unknown[]) => {
      count++;
      const groups = args.slice(1, -2) as (string | undefined)[];
      const marker = `[REDACTED:${rule.id}]`;
      switch (rule.id) {
        case "authorization-header":
          return `${groups[0]}${groups[1]}${marker}`;
        case "url-credentials":
          return `${groups[0]}${marker}@`;
        case "env-assignment":
          return `${groups[0]}=${marker}`;
        default:
          return marker;
      }
    });
  }
  return { value, count };
}

/** Deeply redacts strings and sensitive keys. Returns a new value; the input is not modified. */
export function redact<T>(input: T): RedactionResult<T> {
  let count = 0;
  const walk = (value: unknown, key?: string): unknown => {
    if (typeof value === "string") {
      if (key !== undefined && SENSITIVE_KEY.test(key) && value.length > 0) {
        count++;
        return REDACTED;
      }
      const result = redactString(value);
      count += result.count;
      return result.value;
    }
    if (Array.isArray(value)) {
      return value.map((item) => walk(item));
    }
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, k)]));
    }
    return value;
  };
  const value = walk(input) as T;
  return { value, count };
}
