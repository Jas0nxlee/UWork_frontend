import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { extractPrebuiltArchive } from "../../../scripts/prebuilt-binary-extract.mjs";
import { runCommand } from "../../../scripts/spawn-command.mjs";

vi.mock("../../../scripts/spawn-command.mjs", () => ({ runCommand: vi.fn() }));
vi.mock("node:process", () => ({
  default: { platform: "win32", env: { SystemRoot: "C:/Windows" } },
}));

it("extracts a Windows ZIP with the system bsdtar and passes spaced paths as separate arguments", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "native search "));
  const archivePath = join(cwd, "ugrep windows.zip");
  const extractDir = join(cwd, "extracted files");
  try {
    extractPrebuiltArchive({ archivePath, archiveExt: "zip", extractDir, cwd });
    expect(runCommand).toHaveBeenCalledExactlyOnceWith(
      join("C:/Windows", "System32", "tar.exe"),
      ["-xf", archivePath, "-C", extractDir],
      { cwd },
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
