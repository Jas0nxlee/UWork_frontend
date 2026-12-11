import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { z } from "zod";
import { createNodeSkillAdapter } from "@zcode/adapters/skills";
import { createToolRegistry, type ToolEntry } from "@zcode/core";
import type { SkillPort, SkillRoot } from "@zcode/contracts";
import {
  publishedSubagents,
  publishedExpertProfile,
  type AgentProfile,
  type PresetExpertId,
} from "@zcode/shared";

async function verifiedText(path: string, expected: string): Promise<string> {
  const text = (await readFile(path, "utf8")).replace(/\r\n/g, "\n");
  if (createHash("sha256").update(text).digest("hex") !== expected) {
    throw new Error(`Preset expert resource integrity check failed: ${path}`);
  }
  return text;
}

const searchInput = z.object({ query: z.string().trim().min(1).max(256) }).strict();
const toolName = "SearchExpertKnowledge";

export async function loadPresetExpert(
  id: PresetExpertId,
  skillsRoot?: string,
  allowlist?: readonly string[],
  disallowlist?: readonly string[],
) {
  if (!skillsRoot) throw new Error("Preset expert resources missing");
  const profile = publishedSubagents[id]!;
  const root = join(skillsRoot, "preset-resources", id);
  const adapter = createNodeSkillAdapter();
  const skills = await Promise.all(
    profile.skills.map(async ({ name, sha256 }) => {
      const directory = join(root, name);
      const raw = await verifiedText(join(directory, "SKILL.md"), sha256);
      const roots: SkillRoot[] = [
        { path: directory, priority: 0, scope: "system", source: "bundled" },
      ];
      const loaded = await adapter.loadSkill({ name, roots, workingDirectory: directory });
      if (
        loaded.metadata.path !== join(directory, "SKILL.md") ||
        loaded.content !== raw.slice(raw.indexOf("\n---\n") + 5).trim()
      ) {
        throw new Error(`Invalid distributed skill: ${name}`);
      }
      return loaded;
    }),
  );
  const skillPort: SkillPort = {
    async discoverSkills() {
      return {
        skills: skills.map((skill) => ({ ...skill.metadata })),
        diagnostics: [],
        totalDiscovered: skills.length,
      };
    },
    async loadSkill({ name }) {
      const skill = skills.find((item) => item.metadata.name === name);
      if (!skill) throw new Error(`Unbound expert skill: ${name}`);
      return skill;
    },
  };
  const documents = await Promise.all(
    profile.documents.map(async ({ file, sha256 }) => ({
      file,
      lines: (await verifiedText(join(root, file), sha256)).split("\n"),
    })),
  );
  const { search, entry } = knowledgeTool(documents);
  const registry = createToolRegistry();
  const tools = (publishedExpertProfile(id).tools ?? []).filter(
    (name) => (!allowlist || allowlist.includes(name)) && !disallowlist?.includes(name),
  );
  if (tools.includes(toolName)) registry.register(entry);
  return { role: profile.profile.systemPrompt, registry, skillPort, search, tools };
}

function knowledgeTool(documents: { file: string; lines: string[] }[]) {
  function search(input: unknown): string {
    const query = searchInput.parse(input).query.toLowerCase();
    const hits = documents.flatMap(({ file, lines }) =>
      lines.flatMap((line, index) =>
        line.toLowerCase().includes(query) ? [`${file}:${index + 1} ${line}`] : [],
      ),
    );
    return hits.slice(0, 24).join("\n") || "No matching lines in the bound documents.";
  }

  const entry: ToolEntry = {
    capability: "Search the expert's published reference documents",
    metadata: {
      name: toolName,
      description:
        "Find literal text in this expert's bound knowledge base. Results include document names and line numbers.",
      readOnly: true,
      destructive: false,
      concurrentSafe: true,
      sideEffectScope: "none",
      riskLevel: "low",
      needsApproval: false,
    },
    inputSchema: z.toJSONSchema(searchInput),
    outputSchema: { type: "string" },
    runtimeInputSchema: searchInput,
    handler: async (input) => search(input),
    permission: {
      permission: "read",
      reason: "Search published reference text",
      riskLevel: "low",
      sideEffectScope: "none",
      needsApproval: false,
      patternSources: ["toolName"],
      denyPriority: "beforeAsk",
    },
    resultBudget: {
      maxInlineBytes: 16384,
      maxModelBytes: 16384,
      strategy: "truncate",
      preview: { maxBytes: 16384, direction: "head" },
    },
    timeout: { defaultMs: 5000, maxMs: 5000, allowCallOverride: false },
    cancellation: { supported: true, cleanup: "none", userVisibleMessage: "Search cancelled" },
    trace: {
      required: true,
      propagateToAdapters: false,
      recordInput: "summary",
      recordOutput: "summary",
    },
  };
  return { search, entry };
}

/** Custom Agent references are relative to its definition; never accept a path in a tool call. */
export async function loadAgentKnowledge(profile: AgentProfile): Promise<ToolEntry | undefined> {
  if (!profile.knowledge?.length) return;
  if (!profile.path) throw new Error("Missing Agent definition path");
  const base = await realpath(dirname(profile.path));
  const documents = await Promise.all(
    profile.knowledge.map(async (file) => {
      if (isAbsolute(file) || file.split(/[\\/]/u).includes(".."))
        throw new Error("Invalid Agent knowledge path");
      const path = await realpath(join(base, file));
      const rel = relative(base, path);
      if (!rel || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel))
        throw new Error("Agent knowledge outside definition directory");
      return { file, lines: (await readFile(path, "utf8")).split(/\r?\n/u) };
    }),
  );
  return knowledgeTool(documents).entry;
}
