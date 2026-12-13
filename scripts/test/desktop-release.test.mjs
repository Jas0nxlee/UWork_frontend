import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { createRequire } from "node:module";
import { parse as parseYaml } from "yaml";
import { resolvePackagedDesktopExecutable } from "../../packages/desktop/scripts/packaged-desktop-executable.mjs";
import { resolveDesktopProductIdentity } from "../../packages/desktop/scripts/desktop-product-identity.mjs";
import {
  releaseTargets,
  stageReleaseAssets,
  validateReleaseAssets,
  validateDependencyAudit,
  buildReleaseNotes,
} from "../desktop-release.mjs";

const version = "3.14.4";
const sha = "a".repeat(40);
test("desktop packaging and browser tooling load the workspace ZIP adapter", () => {
  const require = createRequire(import.meta.url);
  const expected = require.resolve("../../packages/safe-extract-zip/index.cjs");
  for (const [consumer, name] of [
    ["@electron/packager", "extract-zip"],
    ["playwright-core", "@uwork/safe-extract-zip"],
  ]) {
    // hoisted 安装中传递依赖的 workspace 别名可能没落到磁盘，需要在消费方目录实际解析。
    const resolveFromConsumer = createRequire(require.resolve(consumer));
    assert.equal(resolveFromConsumer.resolve(name), expected);
  }
});

test("each release job prepares Electron serially before parallel tests and native consumers", async () => {
  const workflow = parseYaml(
    await readFile(new URL("../../.github/workflows/desktop-release.yml", import.meta.url), "utf8"),
  );
  for (const name of ["checks", "build"]) {
    const { steps } = workflow.jobs[name];
    const dependencies = steps.findIndex((step) => step.run === "pnpm install --frozen-lockfile");
    const ready = steps.findIndex((step) => step.run === "node node_modules/electron/install.js");
    assert.ok(dependencies >= 0, `${name} must retain its frozen dependency install`);
    // Electron 无 postinstall，多个 worker 首次 import 会竞争解压；只允许安装就绪后并行消费。
    assert.equal(ready, dependencies + 1, `${name} must finish Electron installation first`);
    assert.equal(
      steps[ready].if,
      undefined,
      `${name} cannot conditionally skip Electron readiness`,
    );
    assert.ok(
      [undefined, false].includes(steps[ready]["continue-on-error"]),
      `${name} must fail on install errors`,
    );
    const consumers = steps.flatMap((step, index) =>
      /vitest|(?:node|tsx)\s+--test|test:unit:node|native-enterprise-login-smoke|scripts\/bundle\.mjs|build-desktop-agent-cli/.test(
        step.run ?? "",
      )
        ? [index]
        : [],
    );
    assert.ok(consumers.length > 0, `${name} must retain its real runtime consumers`);
    for (const index of consumers)
      assert.ok(ready < index, `${name}: ${steps[index].name} ran before Electron readiness`);
  }
});
test("packaged upgrade evidence survives the hidden artifact directory", async () => {
  const workflow = await readFile(
    new URL("../../.github/workflows/desktop-release.yml", import.meta.url),
    "utf8",
  );
  // `.e2e-artifacts` 以点开头；upload-artifact 默认跳过隐藏路径，失败证据会被静默丢弃。
  const upload = workflow.match(
    /- name: Preserve packaged upgrade evidence[\s\S]*?retention-days: 7/,
  );
  assert.ok(upload, "packaged upgrade evidence upload step is missing");
  assert.match(upload[0], /path: packages\/desktop\/\.e2e-artifacts\/packaged-upgrade-\*/);
  assert.match(upload[0], /include-hidden-files: true/);
});
test("release notes use current version changes and retain identity and installer details", () => {
  const changes = "## 本次更新\n\n- 企业网关与独立数据目录。\n- 历史 MCP 凭据需重新授权。";
  const name = "UWork-3.15.0-win-x64.exe";
  const notes = buildReleaseNotes({ version: "3.15.0", sha, changes, files: [{ name }] });
  assert.ok(notes.startsWith("UWork 3.15.0\n"));
  assert.ok(notes.includes(sha));
  assert.ok(notes.includes(changes));
  assert.ok(notes.includes(name));
  assert.match(notes, /SHA256SUMS/);
  assert.match(notes, /未经过 Apple 公证/);
  assert.doesNotMatch(notes, /缺少默认 UCAS API Key 时弹出/);
});
test("missing current release changes cannot silently reuse old notes", () => {
  for (const changes of [undefined, "", " \n"]) {
    assert.throws(
      () => buildReleaseNotes({ version, sha, changes, files: [] }),
      /Missing release changes/,
    );
  }
});
test("packaged Electron runtime uses the version pinned in the desktop manifest", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../../packages/desktop/package.json", import.meta.url), "utf8"),
  );
  const { default: config } = await import("../../packages/desktop/electron-builder.config.js");
  assert.equal(config.electronVersion, manifest.devDependencies.electron);
  assert.ok(config.win.target.includes("zip"));
  assert.ok(config.linux.target.includes("zip"));
});

test("packaged copyright expands in electron-builder without changing upstream attribution", async () => {
  const fromDesktop = createRequire(
    new URL("../../packages/desktop/package.json", import.meta.url),
  );
  const { AppInfo } = fromDesktop("electron-builder");
  const manifest = JSON.parse(
    await readFile(new URL("../../packages/desktop/package.json", import.meta.url)),
  );
  const { default: config } = await import("../../packages/desktop/electron-builder.config.js");
  const appInfo = new AppInfo({ config, metadata: { ...manifest, ...config.extraMetadata } });
  assert.equal(appInfo.copyright, `Copyright © ${new Date().getFullYear()} UWork`);
  assert.equal(appInfo.companyName, "ZCode");
});
test("Linux startup validation uses the retained executable from the production identity", () => {
  const identity = resolveDesktopProductIdentity({
    ZCODE_ENV: "production",
    ZCODE_PREVIEW_IDENTITY: "0",
  });
  const executable = resolvePackagedDesktopExecutable("linux", "arm64", "/fixture/dist");
  assert.equal(basename(executable), identity.linuxExecutableName);
  assert.equal(dirname(executable), join("/fixture/dist", "linux-arm64-unpacked"));
});
async function fixture(run) {
  const directory = await mkdtemp(join(tmpdir(), "uwork-release-"));
  try {
    for (const target of releaseTargets) {
      const [platform, arch] = target.split("-");
      const source = join(directory, `source-${target}`);
      await mkdir(source);
      const extensions =
        platform === "mac"
          ? [".dmg", ".zip"]
          : platform === "win"
            ? [".exe", ".zip"]
            : [".AppImage", ".deb", ".rpm", ".pkg.tar.zst", ".zip"];
      for (const ext of extensions)
        await writeFile(
          join(source, `UWork-${version}-${target}${ext}`),
          `fixture-${target}-${ext}`,
        );
      await stageReleaseAssets({ source, destination: directory, platform, arch, version, sha });
    }
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
test("a complete release has 14 application artifacts from one version and commit", async () => {
  await fixture(async (directory) =>
    assert.equal((await validateReleaseAssets({ directory, version, sha })).length, 14),
  );
});
test("a mutated installer cannot be published", async () => {
  await fixture(async (directory) => {
    await writeFile(join(directory, `UWork-${version}-win-x64.exe`), "changed");
    await assert.rejects(validateReleaseAssets({ directory, version, sha }), /checksum mismatch/);
  });
});
test("a missing platform and a mixed source commit each block release", async () => {
  await fixture(async (directory) => {
    const file = join(directory, "uwork-mac-arm64.json");
    const manifest = JSON.parse(await readFile(file, "utf8"));
    manifest.sha = "b".repeat(40);
    await writeFile(file, JSON.stringify(manifest));
    await assert.rejects(validateReleaseAssets({ directory, version, sha }), /identity mismatch/);
    await rm(file);
    await assert.rejects(validateReleaseAssets({ directory, version, sha }), { code: "ENOENT" });
  });
});
test("unsafe manifest filenames cannot escape the artifact directory", async () => {
  await fixture(async (directory) => {
    const file = join(directory, "uwork-win-x64.json");
    const manifest = JSON.parse(await readFile(file, "utf8"));
    manifest.files[0].name = `../UWork-${version}-win-x64.exe`;
    await writeFile(file, JSON.stringify(manifest));
    await assert.rejects(validateReleaseAssets({ directory, version, sha }), /asset name/);
  });
});

test("Linux distribution architecture aliases retain the correct target", async () => {
  const source = await mkdtemp(join(tmpdir(), "uwork-linux-names-"));
  try {
    for (const [arch, aliases] of [
      ["x64", ["x86_64", "amd64", "x86_64", "x64"]],
      ["arm64", ["aarch64", "arm64", "aarch64", "arm64"]],
    ]) {
      const input = join(source, arch),
        output = join(source, `${arch}-assets`);
      await mkdir(input);
      const extensions = [".AppImage", ".deb", ".rpm", ".pkg.tar.zst", ".zip"];
      for (let i = 0; i < extensions.length; i++)
        await writeFile(
          join(input, `UWork-${version}-linux-${aliases[i] ?? arch}${extensions[i]}`),
          "fixture",
        );
      await stageReleaseAssets({
        source: input,
        destination: output,
        platform: "linux",
        arch,
        version,
        sha,
      });
      assert.equal(
        JSON.parse(await readFile(join(output, `uwork-linux-${arch}.json`))).files.length,
        5,
      );
    }
  } finally {
    await rm(source, { recursive: true, force: true });
  }
});
test("a complete audit with zero high and critical findings is required", () => {
  validateDependencyAudit({ metadata: { vulnerabilities: { high: 0, critical: 0 } } });
  for (const counts of [
    {},
    { high: 1, critical: 0 },
    { high: 0, critical: -1 },
    { high: "0", critical: 0 },
  ])
    assert.throws(
      () => validateDependencyAudit({ metadata: { vulnerabilities: counts } }),
      /audit/,
    );
});
