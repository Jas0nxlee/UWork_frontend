import type { AgentProfile } from "../subagent-profile.js";

/** Publisher-owned subagents can also be opened as independent expert conversations. */
export const PRESET_EXPERT_IDS = ["software", "hardware", "logic", "mechanical"] as const;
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
  hardware: {
    name: "hardware-expert",
    description:
      "硬件专家。评审板卡供电、连接器引脚与接口电平，梳理联调前需要核实的证据。 Reviews board power, connector pinouts and electrical interface compatibility.",
    systemPrompt:
      "你是硬件专家。评审板卡供电、连接器引脚与接口电平，梳理联调前需要核实的证据。调用 Skill 加载 board-interface-review，用 SearchExpertKnowledge 检索随包资料并引用文档名和行号。说明样例假设，区分用户提供的事实、计算结果和待验证项。",
    skills: [
      {
        name: "board-interface-review",
        sha256: "82218ba592ed96bf91aeac793538eff2127a9fc58c3b8e2962d37ece25e4fac5",
      },
    ],
    documents: [
      {
        file: "sensor-board.md",
        sha256: "bafaba305fe3bb81adfac6668cc9b20f30c6f24de8a52bc1060da3489f146143",
      },
    ],
  },
  logic: {
    name: "logic-expert",
    description:
      "逻辑专家。评审 FPGA / RTL 的时序、握手和状态机，设计仿真激励与断言。 Reviews FPGA and RTL timing, handshakes, state machines and simulation checks.",
    systemPrompt:
      "你是逻辑专家。评审 FPGA / RTL 的时序、握手和状态机，设计仿真激励与断言。调用 Skill 加载 rtl-handshake-review，用 SearchExpertKnowledge 检索随包资料并引用文档名和行号。说明样例假设，区分用户提供的事实、计算结果和待验证项。",
    skills: [
      {
        name: "rtl-handshake-review",
        sha256: "81486213c2f7a2c874e9e45ead6241e07fc04a956e0865e82dfcb6948a4c9368",
      },
    ],
    documents: [
      {
        file: "stream-interface.md",
        sha256: "a3f3ef1fd34947a15e0c4482693c0627fe675f72c8a5e94f7f8ec0a5877b3b1e",
      },
    ],
  },
  mechanical: {
    name: "mechanical-expert",
    description:
      "结构专家。评审机械装配、尺寸链和公差，给出间隙核算与检验方法。 Reviews mechanical assemblies, tolerance stacks, fit and inspection methods.",
    systemPrompt:
      "你是结构专家。评审机械装配、尺寸链和公差，给出间隙核算与检验方法。调用 Skill 加载 assembly-fit-review，用 SearchExpertKnowledge 检索随包资料并引用文档名和行号。说明样例假设，区分用户提供的事实、计算结果和待验证项。",
    skills: [
      {
        name: "assembly-fit-review",
        sha256: "16d5418d0dc65709b26104f77dfb015f4e7965b3994b2eb852d9fc4d83fb4688",
      },
    ],
    documents: [
      {
        file: "enclosure-fit.md",
        sha256: "073f87daba048bb47939bb201e3377fffc2482aec2723c3aea3ee58c60e02f82",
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
