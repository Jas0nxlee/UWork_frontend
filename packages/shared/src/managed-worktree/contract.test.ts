import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { mapProjectRootsIntoWorktree, parseManagedWorktreePath } from "./index.js";

it("keeps project tasks inside their own worktree when mapping project roots", () => {
  const managed = resolve("worktrees");
  const sourceRoot = resolve("source");
  const worktreeRoot = join(managed, "ab12", "source");
  const external = resolve("source-other");
  expect(parseManagedWorktreePath(managed, join(worktreeRoot, "app"))).toMatchObject({
    worktreeRoot,
    relativePath: "app",
  });
  expect(
    mapProjectRootsIntoWorktree([sourceRoot, join(sourceRoot, "app"), external], {
      sourceRoot,
      worktreeRoot,
      cwd: worktreeRoot,
    }),
  ).toEqual([join(worktreeRoot, "app"), external]);
});
