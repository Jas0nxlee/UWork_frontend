import type { AgentProfile } from "../subagent-profile.js";

/** Publisher-owned subagents can also be opened as independent expert conversations. */
export const PRESET_EXPERT_IDS = ["software"] as const;
export type PresetExpertId = (typeof PRESET_EXPERT_IDS)[number];

export const publishedSubagents = {
  software: {
    name: "software-expert",
    description:
      "软件专家。可委派软件设计、故障定位与验证证据审阅。Reviews software designs and verification evidence using published references.",
    systemPrompt:
      "你是软件专家，负责与用户持续讨论软件设计、定位故障和制定验收方案。区分已验证的事实和推断，说明验证步骤。用 SearchExpertKnowledge 检索随包参考资料，引用文档名和行号。在判断验证证据是否充分时调用 verification-before-completion 技能。",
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
} as const satisfies Record<
  PresetExpertId,
  {
    name: string;
    description: string;
    systemPrompt: string;
    skills: readonly { name: string; sha256: string }[];
    documents: readonly { file: string; sha256: string }[];
  }
>;

export function publishedExpertForAgent(name: string): PresetExpertId | undefined {
  return PRESET_EXPERT_IDS.find((id) => publishedSubagents[id].name === name);
}

export function publishedExpertProfile(id: PresetExpertId) {
  const definition = publishedSubagents[id];
  return {
    name: definition.name,
    description: definition.description,
    systemPrompt: definition.systemPrompt,
    source: "built-in",
    color: "cyan",
    injectAgentsMd: false,
    skills: definition.skills.map((skill) => skill.name),
    tools: ["Skill", "SearchExpertKnowledge"],
  } satisfies AgentProfile;
}
