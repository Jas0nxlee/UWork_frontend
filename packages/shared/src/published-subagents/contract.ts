import {
  parseAgentFrontmatter,
  splitMarkdownFrontmatter,
} from "../subagent-profile-frontmatter.js";
import { parseAgentProfileFromMarkdown } from "../subagent-profile-parser.js";
import type { AgentProfile } from "../subagent-profile.js";
import type { AgentSummary } from "../subagents-types.js";
import catalog from "./catalog.generated.json" with { type: "json" };

export type PresetExpertId = string;

function definition(entry: (typeof catalog)[number]) {
  const result = parseAgentProfileFromMarkdown({ content: entry.markdown, source: "built-in" });
  if (!result.profile || result.diagnostic) throw new Error(`Invalid published Agent: ${entry.id}`);
  const files: Record<string, string | undefined> = entry.files;
  function digest(path: string) {
    const hash = files[path];
    if (!hash) throw new Error(`Missing published Agent asset: ${entry.id}/${path}`);
    return hash;
  }
  const profile = result.profile;
  const { values } = parseAgentFrontmatter(splitMarkdownFrontmatter(entry.markdown).frontmatter!);
  const label = (field: string) =>
    typeof values[field] === "string" ? (values[field] as string) : undefined;
  return {
    profile,
    displayName: label("displayName"),
    displayNameEn: label("displayNameEn"),
    descriptionEn: label("descriptionEn"),
    skills: (profile.skills ?? []).map((name) => ({ name, sha256: digest(name + "/SKILL.md") })),
    documents: (profile.knowledge ?? []).map((file) => ({ file, sha256: digest(file) })),
  };
}

export const PRESET_EXPERT_IDS = catalog.map((entry) => entry.id);
export const publishedSubagents: Record<string, ReturnType<typeof definition>> = Object.fromEntries(
  catalog.map((entry) => [entry.id, definition(entry)]),
);
export function publishedExpertForAgent(name: string) {
  return PRESET_EXPERT_IDS.find((id) => publishedSubagents[id]!.profile.name === name);
}
export function publishedExpertProfile(id: string): AgentProfile {
  if (!Object.hasOwn(publishedSubagents, id)) throw new Error("Unknown published Agent");
  return publishedSubagents[id]!.profile;
}

/** Only path-free, reversible identifiers enter the persisted session name. */
export function customDirectAgentId(source: "user" | "project", name: string): string {
  return `${source}~${encodeURIComponent(name).replaceAll(".", "%2E")}`;
}
export function isDirectAgentKey(value: string): boolean {
  if (Object.hasOwn(publishedSubagents, value)) return true;
  const match = /^(user|project)~(.+)$/u.exec(value);
  if (!match) return false;
  try {
    const name = decodeURIComponent(match[2]!);
    return customDirectAgentId(match[1] as "user" | "project", name) === value;
  } catch {
    return false;
  }
}
export function directChatKey(agent: AgentSummary): string | undefined {
  if (!agent.enabled || !agent.allowDirectChat) return;
  if (agent.scope === "built-in") return publishedExpertForAgent(agent.name);
  if (agent.source === "user")
    return customDirectAgentId(agent.scope === "workspace" ? "project" : "user", agent.name);
  return undefined;
}
