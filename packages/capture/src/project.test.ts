import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { detectProject, normalizeRemote, parseRemoteUrl } from "./project.ts";

describe("normalizeRemote", () => {
  it.each([
    ["git@github.com:Org/Repo.git", "github.com/org/repo"],
    ["https://github.com/Org/Repo", "github.com/org/repo"],
    ["https://user:pw@github.com/Org/Repo.git/", "github.com/org/repo"],
    ["ssh://git@gitlab.example.com:2222/team/app.git", "gitlab.example.com/team/app"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeRemote(input)).toBe(expected);
  });
});

describe("parseRemoteUrl", () => {
  it("prefers origin", () => {
    const config =
      '[core]\n\tbare = false\n[remote "upstream"]\n\turl = a\n[remote "origin"]\n\turl = b\n';
    expect(parseRemoteUrl(config)).toBe("b");
  });
});

describe("detectProject", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hat-project-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const makeRepo = (root: string, remote?: string) => {
    mkdirSync(join(root, ".git", "refs", "heads"), { recursive: true });
    writeFileSync(join(root, ".git", "HEAD"), "ref: refs/heads/feature/x\n");
    mkdirSync(join(root, ".git", "refs", "heads", "feature"), { recursive: true });
    writeFileSync(join(root, ".git", "refs", "heads", "feature", "x"), "abc123\n");
    writeFileSync(
      join(root, ".git", "config"),
      remote ? `[remote "origin"]\n\turl = ${remote}\n` : "[core]\n",
    );
  };

  it("identifies a repository by its remote, from a subdirectory", () => {
    makeRepo(dir, "git@github.com:Acme/Widget.git");
    mkdirSync(join(dir, "src", "deep"), { recursive: true });
    const a = detectProject(join(dir, "src", "deep"));
    expect(a).toMatchObject({
      name: "widget",
      root: dir,
      git: { branch: "feature/x", headSha: "abc123" },
    });
    expect(a.id).toMatch(/^p_[0-9a-f]{16}$/);
    const clone = mkdtempSync(join(tmpdir(), "hat-project-"));
    try {
      makeRepo(clone, "https://github.com/acme/widget");
      expect(detectProject(clone).id).toBe(a.id);
    } finally {
      rmSync(clone, { recursive: true, force: true });
    }
  });

  it("reads packed refs and worktree gitdir files", () => {
    const main = join(dir, "main");
    makeRepo(main, "https://example.com/a/b.git");
    rmSync(join(main, ".git", "refs", "heads", "feature"), { recursive: true });
    writeFileSync(join(main, ".git", "packed-refs"), "# pack-refs\ndef456 refs/heads/feature/x\n");
    const wtGit = join(main, ".git", "worktrees", "wt");
    mkdirSync(wtGit, { recursive: true });
    writeFileSync(join(wtGit, "HEAD"), "ref: refs/heads/feature/x\n");
    writeFileSync(join(wtGit, "commondir"), "../..\n");
    const wt = join(dir, "wt");
    mkdirSync(wt);
    writeFileSync(join(wt, ".git"), `gitdir: ${wtGit}\n`);
    expect(detectProject(wt)).toMatchObject({
      name: "b",
      root: wt,
      git: { branch: "feature/x", headSha: "def456" },
    });
    expect(detectProject(wt).id).toBe(detectProject(main).id);
  });

  it("falls back to the folder when there is no Git", () => {
    const project = detectProject(dir);
    expect(project.root).toBe(dir);
    expect(project.git).toBeUndefined();
  });
});
