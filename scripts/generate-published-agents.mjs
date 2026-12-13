import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  parseAgentFrontmatter,
  splitMarkdownFrontmatter,
} from "../packages/shared/src/subagent-profile-frontmatter.ts";

const root = new URL(
  "../apps/zcode-cli/packages/bundled-skills/skills/preset-resources/",
  import.meta.url,
);
const output = new URL(
  "../packages/shared/src/published-subagents/catalog.generated.json",
  import.meta.url,
);
const entries = [];
const names = new Set();
for (const dir of await readdir(root, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  const id = dir.name;
  if (!/^[a-z][a-z0-9-]*$/u.test(id)) throw new Error(`Invalid published Agent ID: ${id}`);
  const directory = new URL(id + "/", root);
  const markdown = (await readFile(new URL("AGENT.md", directory), "utf8")).replace(/\r\n/g, "\n");
  const { frontmatter } = splitMarkdownFrontmatter(markdown);
  if (!frontmatter) throw new Error(`Missing Agent frontmatter: ${id}`);
  const { values } = parseAgentFrontmatter(frontmatter);
  if (!values.name || names.has(values.name))
    throw new Error(`Invalid or duplicate Agent name: ${values.name}`);
  names.add(values.name);
  const files = {};
  for (const [key, suffix] of [
    ["skills", "/SKILL.md"],
    ["knowledge", ""],
  ]) {
    const list = values[key] ?? [];
    if (!Array.isArray(list)) throw new Error(`Expected a list for ${id}.${key}`);
    for (const name of list) {
      if (typeof name !== "string" || !/^[\w-][\w.-]*$/u.test(name))
        throw new Error(`Invalid Agent asset: ${name}`);
      const path = name + suffix;
      const body = (await readFile(new URL(path, directory), "utf8")).replace(/\r\n/g, "\n");
      files[path] = createHash("sha256").update(body).digest("hex");
    }
  }
  entries.push({ id, order: Number(values.order ?? 0), markdown, files });
}
entries.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
const source = JSON.stringify(entries, null, 2) + "\n";
const previous = await readFile(output, "utf8").catch(() => "");
if (previous !== source) {
  if (process.argv.includes("--check"))
    throw new Error(`Stale published Agent catalog: ${fileURLToPath(output)}`);
  await writeFile(output, source);
}
