import type { Io } from "../context.ts";
import { icon, type Level, type Theme } from "./theme.ts";

/**
 * What the guided commands need from a terminal (ADR 0025). Prompts return
 * `null` when the user cancels (Ctrl+C, Esc). Three implementations: clack
 * for interactive terminals, plain lines for scripts and CI (every prompt
 * takes its default), and a scripted one for tests.
 */
export interface Choice<T> {
  value: T;
  label: string;
  hint?: string;
}

export interface Prompter {
  readonly interactive: boolean;
  intro(banner: string, title: string): void;
  note(body: string, title?: string): void;
  log(level: Level | "info", message: string): void;
  select<T>(message: string, choices: Choice<T>[], initial: T): Promise<T | null>;
  multiselect<T>(message: string, choices: Choice<T>[], initial: T[]): Promise<T[] | null>;
  confirm(message: string, initial: boolean): Promise<boolean | null>;
  /** Runs `work` behind a spinner; the returned text replaces the spinner line. */
  task<R>(
    message: string,
    work: () => Promise<R> | R,
    done: (result: R) => [Level, string],
  ): Promise<R>;
  outro(message: string): void;
  cancel(message: string): void;
}

/** Plain, non-interactive output: every prompt answers its default. */
export function plainPrompter(io: Io, theme: Theme): Prompter {
  const out = io.out;
  return {
    interactive: false,
    intro: (banner) => out(`${banner}\n`),
    note: (body, title) => {
      if (title) out(theme.bold(title));
      for (const line of body.split("\n")) out(`  ${line}`);
    },
    log: (level, message) =>
      (level === "fail" ? io.err : out)(
        level === "info" ? message : `${icon(theme, level)} ${message}`,
      ),
    select: async (message, choices, initial) => {
      out(
        `${message} ${theme.dim(`→ ${choices.find((c) => c.value === initial)?.label ?? String(initial)}`)}`,
      );
      return initial;
    },
    multiselect: async (message, choices, initial) => {
      const labels = choices.filter((c) => initial.includes(c.value)).map((c) => c.label);
      out(`${message} ${theme.dim(`→ ${labels.join(", ")}`)}`);
      return initial;
    },
    confirm: async (message, initial) => {
      out(`${message} ${icon(theme, initial ? "ok" : "fail")}`);
      return initial;
    },
    task: async (message, work, done) => {
      const result = await work();
      const [level, text] = done(result);
      (level === "fail" ? io.err : out)(`${icon(theme, level)} ${text || message}`);
      return result;
    },
    outro: (message) => out(`\n${message}`),
    cancel: (message) => io.err(message),
  };
}

/** Interactive prompts rendered by @clack/prompts, loaded only when needed. */
export async function clackPrompter(theme: Theme): Promise<Prompter> {
  const p = await import("@clack/prompts");
  // Some terminals (embedded, SSH without a size) report 0 columns; clack would wrap every character.
  if (!process.stdout.columns) process.stdout.columns = 80;
  const orNull = <T>(value: T | symbol): T | null => (p.isCancel(value) ? null : (value as T));
  return {
    interactive: true,
    intro: (banner, title) => {
      process.stdout.write(`\n${banner}\n\n`);
      p.intro(theme.bold(title));
    },
    note: (body, title) => p.note(body, title),
    log: (level, message) =>
      level === "ok"
        ? p.log.success(message)
        : level === "warn"
          ? p.log.warn(message)
          : level === "fail"
            ? p.log.error(message)
            : p.log.info(message),
    select: async (message, choices, initial) =>
      orNull(
        await p.select({
          message,
          initialValue: initial,
          options: choices.map((c) => ({
            value: c.value,
            label: c.label,
            ...(c.hint ? { hint: c.hint } : {}),
          })) as never,
        }),
      ) as never,
    multiselect: async (message, choices, initial) =>
      orNull(
        await p.multiselect({
          message,
          initialValues: initial,
          required: true,
          options: choices.map((c) => ({
            value: c.value,
            label: c.label,
            ...(c.hint ? { hint: c.hint } : {}),
          })) as never,
        }),
      ) as never,
    confirm: async (message, initial) =>
      orNull<boolean>(await p.confirm({ message, initialValue: initial })),
    task: async (message, work, done) => {
      const s = p.spinner();
      s.start(message);
      try {
        const result = await work();
        const [level, text] = done(result);
        if (level === "fail") s.error(text || message);
        else s.stop(level === "warn" ? `${theme.warn("!")} ${text || message}` : text || message);
        return result;
      } catch (error) {
        s.error(message);
        throw error;
      }
    },
    outro: (message) => p.outro(message),
    cancel: (message) => p.cancel(message),
  };
}

/** Test double: answers prompts from a queue and records every line. */
export function scriptedPrompter(answers: unknown[]): Prompter & { lines: string[] } {
  const lines: string[] = [];
  const next = <T>(fallback: T): T | null => {
    if (answers.length === 0) return fallback;
    const answer = answers.shift();
    return answer === "cancel" ? null : (answer as T);
  };
  return {
    lines,
    interactive: true,
    intro: (_banner, title) => lines.push(`intro: ${title}`),
    note: (body, title) => lines.push(`note: ${title ?? ""}\n${body}`),
    log: (level, message) => lines.push(`${level}: ${message}`),
    select: async (message, _choices, initial) => {
      lines.push(`select: ${message}`);
      return next(initial);
    },
    multiselect: async (message, _choices, initial) => {
      lines.push(`multiselect: ${message}`);
      return next(initial);
    },
    confirm: async (message, initial) => {
      lines.push(`confirm: ${message}`);
      return next(initial);
    },
    task: async (message, work, done) => {
      const result = await work();
      const [level, text] = done(result);
      lines.push(`task ${level}: ${text || message}`);
      return result;
    },
    outro: (message) => lines.push(`outro: ${message}`),
    cancel: (message) => lines.push(`cancel: ${message}`),
  };
}
