import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import type { GitInfo } from "@hat/core/adapter";
import { sha256Hex } from "@hat/core/sha256";

/**
 * Project identity and cheap Git facts, read straight from `.git` without
 * spawning `git` (spawning costs 5-20 ms per call, which the hook budget
 * cannot afford).
 */
export interface ProjectInfo {
  /** Stable, privacy-preserving ID: hash of the normalized remote, or of the root path. */
  id: string;
  /** Display name: repository name from the remote, or the root folder name. */
  name: string;
  /** Absolute project root (the worktree root when inside Git). */
  root: string;
  git?: GitInfo;
}

const MAX_DEPTH = 64;

interface GitLayout {
  root: string;
  gitDir: string;
  commonDir: string;
}

function findGit(start: string): GitLayout | undefined {
  let dir = resolve(start);
  for (let i = 0; i < MAX_DEPTH; i++) {
    const dotGit = join(dir, ".git");
    if (existsSync(dotGit)) {
      let gitDir = dotGit;
      if (statSync(dotGit).isFile()) {
        // Worktree or submodule: ".git" is a file with "gitdir: <path>".
        const match = /^gitdir:\s*(.+)\s*$/m.exec(readFileSync(dotGit, "utf8"));
        if (!match?.[1]) return undefined;
        gitDir = isAbsolute(match[1]) ? match[1] : resolve(dir, match[1]);
      }
      let commonDir = gitDir;
      const commonFile = join(gitDir, "commondir");
      if (existsSync(commonFile)) {
        const rel = readFileSync(commonFile, "utf8").trim();
        commonDir = isAbsolute(rel) ? rel : resolve(gitDir, rel);
      }
      return { root: dir, gitDir, commonDir };
    }
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
  return undefined;
}

function readSafe(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

/** Reads `remote.origin.url` (or the first remote) from a Git config file. */
export function parseRemoteUrl(config: string): string | undefined {
  let current: string | undefined;
  const urls = new Map<string, string>();
  for (const line of config.split(/\r?\n/)) {
    const section = /^\s*\[remote\s+"([^"]+)"\]\s*$/.exec(line);
    if (section) {
      current = section[1];
      continue;
    }
    if (/^\s*\[/.test(line)) {
      current = undefined;
      continue;
    }
    const url = /^\s*url\s*=\s*(.+?)\s*$/.exec(line);
    if (current && url?.[1] && !urls.has(current)) urls.set(current, url[1]);
  }
  return urls.get("origin") ?? urls.values().next().value;
}

/**
 * Normalizes a Git remote so that SSH and HTTPS forms of the same repository
 * match: `git@github.com:Org/Repo.git` and `https://user@github.com/Org/Repo`
 * both become `github.com/org/repo`.
 */
export function normalizeRemote(url: string): string {
  let s = url.trim();
  const scp = /^(?:[\w.-]+@)?([\w.-]+):(?!\/)(.+)$/.exec(s);
  if (scp && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    s = `${scp[1]}/${scp[2]}`;
  } else {
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/^[^@/]+@/, "");
  }
  return s
    .replace(/:\d+\//, "/")
    .replace(/\.git\/?$/, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}

function readHead(layout: GitLayout): GitInfo {
  const head = readSafe(join(layout.gitDir, "HEAD"))?.trim();
  if (!head) return {};
  const ref = /^ref:\s*(.+)$/.exec(head)?.[1];
  if (!ref) return { headSha: head };
  const branch = ref.replace(/^refs\/heads\//, "");
  const loose =
    readSafe(join(layout.commonDir, ref))?.trim() ?? readSafe(join(layout.gitDir, ref))?.trim();
  if (loose) return { branch, headSha: loose };
  const packed = readSafe(join(layout.commonDir, "packed-refs"));
  const line = packed?.split(/\r?\n/).find((l) => l.endsWith(` ${ref}`));
  return { branch, ...(line ? { headSha: line.split(" ")[0] } : {}) };
}

const shortHash = (s: string) => sha256Hex(s).slice(0, 16);

export function detectProject(cwd: string): ProjectInfo {
  const layout = findGit(cwd);
  if (!layout) {
    const root = resolve(cwd);
    return { id: `p_${shortHash(`path:${root}`)}`, name: basename(root) || root, root };
  }
  const git = readHead(layout);
  const remote = parseRemoteUrl(readSafe(join(layout.commonDir, "config")) ?? "");
  if (remote) {
    const normalized = normalizeRemote(remote);
    return {
      id: `p_${shortHash(`remote:${normalized}`)}`,
      name: normalized.split("/").pop() || basename(layout.root),
      root: layout.root,
      git,
    };
  }
  return {
    id: `p_${shortHash(`path:${layout.root}`)}`,
    name: basename(layout.root),
    root: layout.root,
    git,
  };
}
