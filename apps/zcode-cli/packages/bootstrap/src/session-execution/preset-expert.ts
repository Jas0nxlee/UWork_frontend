import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { createNodeSkillAdapter } from "@zcode/adapters/skills";
import { createToolRegistry, type ToolEntry } from "@zcode/core";
import type { SkillPort, SkillRoot } from "@zcode/contracts";
import type { PresetExpertId } from "@zcode/shared";

interface DistributedExpert {
  role: string;
  skills: { name: string; sha256: string }[];
  documents: { file: string; sha256: string }[];
}

const profiles: Record<PresetExpertId, DistributedExpert> = {
  software: {
    role: "你是软件专家，负责与用户持续讨论软件设计、定位故障和制定验收方案。区分已验证的事实和推断，说明验证步骤。用 SearchExpertKnowledge 检索随包参考资料，引用文档名和行号。在判断验证证据是否充分时调用 verification-before-completion 技能。",
    skills: [
      {
        name: "verification-before-completion",
        sha256: "ea52d15aabaf72bc6b558efe2c126f161b53961090ddcd712000273bfe8c7b6c",
      },
    ],
    documents: [
      {
        file: "pre-push-hook.md",
        sha256: "e5f289b103a3b42f9fc7c332ca4a95d5451ab6976cc01e7bbff469dd30065e33",
      },
    ],
  },
};

async function verifiedText(path: string, expected: string): Promise<string> {
  const text = (await readFile(path, "utf8")).replace(/\r\n/g, "\n");
  if (createHash("sha256").update(text).digest("hex") !== expected) {
    throw new Error(`Preset expert resource integrity check failed: ${path}`);
  }
  return text;
}

const searchInput = z.object({ query: z.string().trim().min(1).max(256) }).strict();
const toolName = "SearchExpertKnowledge";

export async function loadPresetExpert(id: PresetExpertId, skillsRoot?: string) {
  if (!skillsRoot) throw new Error("Preset expert resources missing");
  const profile = profiles[id];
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
  const registry = createToolRegistry();
  registry.register(entry);
  return { role: profile.role, registry, skillPort, search, tools: ["Skill", toolName] };
}
