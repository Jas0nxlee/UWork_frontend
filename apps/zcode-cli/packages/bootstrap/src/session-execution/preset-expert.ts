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

const searchInput = z
  .object({
    query: z
      .string()
      .trim()
      .min(1)
      .max(256)
      .describe("Use one exact identifier or continuous phrase from the document."),
  })
  .strict();
const toolName = "SearchExpertKnowledge";
const maxResultLines = 24;
const maxResultBytes = 16_384;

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
  const { search, entry } = knowledgeTool(documents, "published");
  const registry = createToolRegistry();
  const tools = (publishedExpertProfile(id).tools ?? []).filter(
    (name) => (!allowlist || allowlist.includes(name)) && !disallowlist?.includes(name),
  );
  if (tools.includes(toolName)) registry.register(entry);
  return { role: profile.profile.systemPrompt, registry, skillPort, search, tools };
}

function knowledgeTool(
  documents: { file: string; lines: string[] }[],
  source: "published" | "custom",
) {
  function search(input: unknown): string {
    const query = searchInput.parse(input).query.toLowerCase();
    const hits: string[] = [];
    const contextual: string[] = [];
    let complete = source === "published";
    for (const { file, lines } of documents) {
      const cite = (line: string, index: number) => `${file}:${index + 1} ${line}`;
      const before = hits.length;
      for (const [index, line] of lines.entries()) {
        if (!line.toLowerCase().includes(query)) continue;
        hits.push(cite(line, index));
        if (hits.length === maxResultLines) return hits.join("\n");
      }
      if (hits.length === before) continue;
      // 只返回关键词所在行会漏掉相邻的验收条件和时序表。短篇随包文档保留完整上下文，
      // 多文档合计超限时优先保留实际命中行，避免前一篇的上下文挤掉后续命中。
      if (source === "published" && lines.length <= maxResultLines) {
        lines.forEach((line, index) => {
          if (line.trim()) contextual.push(cite(line, index));
        });
      } else {
        complete = false;
        contextual.push(...hits.slice(before));
      }
    }
    if (!hits.length) return "No matching lines in the bound documents. Try one exact identifier.";
    // 子会话曾把绑定相对名拼接到自己的 cwd，生成不存在的文件链接。
    if (source === "custom") {
      return ["请原样引用资料标识和行号，勿拼接工作目录。", ...hits].join("\n");
    }
    if (complete && contextual.length < maxResultLines) {
      const result = ["以下是命中文档的完整资料，请按原标识和行号引用。", ...contextual].join("\n");
      if (Buffer.byteLength(result) <= maxResultBytes) return result;
    }
    return (contextual.length <= maxResultLines ? contextual : hits).join("\n");
  }

  const entry: ToolEntry = {
    capability: "Search the expert's published reference documents",
    metadata: {
      name: toolName,
      description:
        "Search this expert's bound knowledge base for a single literal phrase. Cite returned reference IDs and line numbers verbatim, without adding workspace paths. Stop once the evidence answers the question.",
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
      maxInlineBytes: maxResultBytes,
      maxModelBytes: maxResultBytes,
      strategy: "truncate",
      preview: { maxBytes: maxResultBytes, direction: "head" },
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
  return knowledgeTool(documents, "custom").entry;
}
