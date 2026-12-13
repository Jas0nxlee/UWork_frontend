import { expect, it } from "vitest";
import { parseWorktreeListPorcelain } from "./index.js";

it("preserves paths with spaces and keeps detached worktrees separate from named branches", () => {
  const output = [
    "worktree /project root",
    "HEAD abc",
    "branch refs/heads/main",
    "",
    "worktree /worktrees/ab12/project root",
    "HEAD def",
    "detached",
    "",
    "",
  ].join("\0");
  expect(parseWorktreeListPorcelain(output)).toMatchObject([
    { path: "/project root", head: "abc", branchName: "main" },
    { path: "/worktrees/ab12/project root", head: "def", branchName: null },
  ]);
});
