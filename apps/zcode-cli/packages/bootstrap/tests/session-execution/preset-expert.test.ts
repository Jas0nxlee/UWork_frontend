import { cp, mkdtemp, rm, mkdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createSessionId, createTraceId } from "@zcode/contracts";
import {
  createPresetExpertSessionId,
  inheritPresetExpertSessionId,
  presetExpertForSession,
} from "@zcode/shared";
import { createSqliteSessionStore } from "@zcode/adapters/storage";
import { loadAgentKnowledge, loadPresetExpert } from "../../src/session-execution/index.js";

const root = fileURLToPath(new URL("../../../bundled-skills/skills", import.meta.url));
const id = createPresetExpertSessionId("software", "123");
describe("distributed main-session expert", () => {
  it("keeps old sessions ordinary and rejects removed experts", () => {
    expect(presetExpertForSession("session_abc")).toBeUndefined();
    expect(presetExpertForSession(id)).toBe("software");
    const fork = inheritPresetExpertSessionId(id, "sess_fork");
    expect(presetExpertForSession(fork)).toBe("software");
    expect(inheritPresetExpertSessionId(id, fork)).toBe(fork);
    expect(inheritPresetExpertSessionId("ordinary", "sess_fork")).toBe("sess_fork");
    expect(() => inheritPresetExpertSessionId("ordinary", fork)).toThrow();
    expect(() => presetExpertForSession(id.replace("software", "removed"))).toThrow();
  });
  it("restricts skill discovery, direct loads and document queries", async () => {
    const expert = await loadPresetExpert("software", root);
    const request = { workingDirectory: process.cwd(), roots: [] };
    const catalog = await expert.skillPort.discoverSkills(request);
    expect(catalog.skills.map((skill) => skill.name)).toEqual(["verification-before-completion"]);
    expect(
      (await expert.skillPort.loadSkill({ ...request, name: "verification-before-completion" }))
        .content,
    ).toContain("The Iron Law");
    await expect(
      expert.skillPort.loadSkill({ ...request, name: "dynamic-workflows" }),
    ).rejects.toThrow();
    expect(expert.search({ query: "verify:pre-push" })).toContain("pre-push-hook.md:");
    const common = expert.search({ query: "e" }).split("\n");
    expect(common).toHaveLength(24);
    expect(common.every((line) => line.slice(line.indexOf(" ")).toLowerCase().includes("e"))).toBe(
      true,
    );
    expect(() => expert.search({ query: "test", path: "/tmp" })).toThrow();
    expect(expert.registry.get("Bash")).toBeUndefined();
  });
  it.each([
    ["hardware", "rtl-handshake-review", "FRAME_ACCEPT"],
    ["logic", "assembly-fit-review", "GAP_A"],
    ["mechanical", "board-interface-review", "J2.3"],
  ] as const)("%s rejects other disciplines' resources", async (id, name, query) => {
    const expert = await loadPresetExpert(id, root);
    expect(expert.search({ query })).toContain("No matching lines");
    await expect(
      expert.skillPort.loadSkill({ name, workingDirectory: root, roots: [] }),
    ).rejects.toThrow("Unbound");
  });
  it("keeps the acceptance criteria and timing rows with their published reference", async () => {
    const mechanical = await loadPresetExpert("mechanical", root);
    const fit = mechanical.search({ query: "GAP_A" });
    expect(fit).toContain("完整资料");
    expect(fit).toContain("enclosure-fit.md:5 GAP_A");
    expect(fit).toContain("enclosure-fit.md:6 本例装配要求总间隙至少 0.6 mm");
    expect(fit).not.toContain("stream-interface.md");
    const logic = await loadPresetExpert("logic", root);
    const timing = logic.search({ query: "FRAME_ACCEPT" });
    expect(timing).toContain("stream-interface.md:8 | 1 | rst_n=0, valid=0, ready=1 | — | 0 |");
    expect(timing).toContain("stream-interface.md:9 | 2 | rst_n=1, valid=1, ready=0 | A | 0 |");
    expect(timing).toContain("stream-interface.md:10 | 3 | rst_n=1, valid=1, ready=1 | A | 1 |");
    expect(timing).toContain("stream-interface.md:11 | 4 | rst_n=1, valid=1, ready=1 | B | 2 |");
    // 只核对首个握手会漏掉连续传输的末拍，按表中三信号同高的行复算完整期望序列。
    const received = [...timing.matchAll(/\| (\d+) \| rst_n=1, valid=1, ready=1 \| (\w+) \|/g)];
    const events = received.map(([, edge, data]) => `第 ${edge} 拍接收 ${data}`);
    expect(timing).toContain(`预期接收序列为${events.join("、")}，共 ${events.length} 次`);
    expect(timing.split("\n").length).toBeLessThanOrEqual(24);
    expect(logic.search({ query: "GAP_A" })).not.toContain("stream-interface.md");
  });
  it("identifies custom citations as references outside the current working directory", async () => {
    const folder = await mkdtemp(resolve(tmpdir(), "custom-citations-"));
    try {
      await writeFile(resolve(folder, "ledger.md"), "first\nrecord A\nthird");
      const tool = await loadAgentKnowledge({
        name: "reviewer",
        description: "Review",
        source: "user",
        systemPrompt: "Cite reference lines",
        knowledge: ["ledger.md"],
        path: resolve(folder, "reviewer.md"),
      });
      const output = await tool!.handler(
        { query: "record A" },
        {
          abortSignal: new AbortController().signal,
          sessionId: createSessionId(),
          toolCallId: "lookup",
          traceId: createTraceId(),
          workingDirectory: root,
          workspaceRoot: root,
        },
      );
      expect(output).toContain("资料标识");
      expect(output).toContain("ledger.md:2 record A");
      expect(output).not.toContain(folder);
      expect(output).not.toContain("third");
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
  it("intersects the published tools with the parent allowlist and denies", async () => {
    const expert = await loadPresetExpert("software", root, ["Skill", "Bash"]);
    expect(expert.tools).toEqual(["Skill"]);
    expect(expert.registry.get("SearchExpertKnowledge")).toBeUndefined();
    const denied = await loadPresetExpert("software", root, undefined, [
      "Skill",
      "SearchExpertKnowledge",
    ]);
    expect(denied.tools).toEqual([]);
    expect(denied.registry.get("SearchExpertKnowledge")).toBeUndefined();
  });
  it("rejects modified references and ignores caller supplied skill roots", async () => {
    const dir = await mkdtemp(resolve(tmpdir(), "expert-assets-"));
    try {
      const target = resolve(dir, "preset-resources/software");
      await cp(resolve(root, "preset-resources/software"), target, { recursive: true });
      const expert = await loadPresetExpert("software", dir);
      await writeFile(
        resolve(target, "verification-before-completion/SKILL.md"),
        "untrusted replacement",
      );
      const loaded = await expert.skillPort.loadSkill({
        name: "verification-before-completion",
        workingDirectory: dir,
        roots: [{ path: target, scope: "user", priority: 99, source: "agents" }],
      });
      expect(loaded.content).toContain("The Iron Law");
      await expect(loadPresetExpert("software", dir)).rejects.toThrow("integrity");
      await cp(
        resolve(root, "preset-resources/software/verification-before-completion/SKILL.md"),
        resolve(target, "verification-before-completion/SKILL.md"),
      );
      await writeFile(resolve(target, "pre-push-hook.md"), "untrusted reference");
      await expect(loadPresetExpert("software", dir)).rejects.toThrow("integrity");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  it("fails closed on missing distributed resources", async () => {
    await expect(loadPresetExpert("software", resolve(root, "absent"))).rejects.toThrow();
  });
});

it.each([
  [
    "software",
    "软件专家",
    "verification-before-completion",
    "The Iron Law",
    "verify:pre-push",
    "pre-push-hook.md",
  ],
  ["hardware", "硬件专家", "board-interface-review", "核对电平范围", "J2.3", "sensor-board.md"],
  [
    "logic",
    "逻辑专家",
    "rtl-handshake-review",
    "列出采样沿",
    "FRAME_ACCEPT",
    "stream-interface.md",
  ],
  ["mechanical", "结构专家", "assembly-fit-review", "列出尺寸链", "GAP_A", "enclosure-fit.md"],
] as const)(
  "%s executes its bound tools and restores its transcript",
  async (expertId, label, skill, skillText, query, document) => {
    const id = createPresetExpertSessionId(expertId, "123");
    const { createRegistryBackedTestApp } = await import("../helpers/registry-backed-test-app.js");
    const dir = await mkdtemp(resolve(tmpdir(), "preset-expert-test-"));
    const requests: import("@zcode/contracts").ModelRequest[] = [];
    const modelSelection = {
      providerId: "zai",
      modelId: "glm-4.6",
      options: { reasoningLevel: "low" },
    };
    const start = (sessionId: string, resume = false) =>
      createRegistryBackedTestApp({
        env: { ZCODE_STORAGE_DIR: dir },
        skipUserConfig: true,
        resume,
        sessionId: sessionId as import("@zcode/contracts").SessionId,
        runtimeConfig: {
          workingDirectory: dir,
          modelSelection,
          modelStreaming: "on",
          mode: "yolo",
        },
        modelExecutor: {
          async generateText() {
            return { text: "done", finishReason: "stop", usage: {} };
          },
          async *streamText(request) {
            requests.push(request);
            if (requests.length === 1) {
              yield {
                type: "tool_call",
                toolCall: {
                  id: "bound-search",
                  name: "SearchExpertKnowledge",
                  input: { query },
                },
              };
              yield {
                type: "tool_call",
                toolCall: {
                  id: "bound-skill",
                  name: "Skill",
                  input: { skill },
                },
              };
              yield { type: "finish", finishReason: "tool-calls", usage: {} };
              return;
            }
            yield { type: "text_delta", text: "done" };
            yield { type: "finish", finishReason: "stop", usage: {} };
          },
        },
      });
    let app = await start(id);
    try {
      await app.submitPrompt("E2E_PRESET_EXPERT");
      const first = requests[0]!;
      expect(
        JSON.stringify(first.messages.filter((message) => message.role === "system")),
      ).toContain(`你是${label}`);
      expect(first.tools?.map((tool) => tool.name).sort()).toEqual([
        "SearchExpertKnowledge",
        "Skill",
      ]);
      const results = JSON.stringify(
        requests.at(-1)?.messages.filter((message) => message.role === "tool"),
      );
      expect(results).toContain(`${document}:`);
      expect(results).toContain(skillText);
      await app.close();
      app = await start(id, true);
      await app.resume();
      expect(JSON.stringify(await app.loadSessionTranscript())).toContain("E2E_PRESET_EXPERT");
      await app.submitPrompt("E2E_PRESET_CONTINUE");
      expect(JSON.stringify(requests.at(-1)?.messages)).toContain(`你是${label}`);
      expect(
        app.runtime
          .getTools()
          .map((tool) => tool.name)
          .sort(),
      ).toEqual(["SearchExpertKnowledge", "Skill"]);
      await app.close();
      app = await start("ordinary-session");
      expect(app.runtime.getTools().some((tool) => tool.name === "Bash")).toBe(true);
      expect(app.runtime.getToolRegistry().get("SearchExpertKnowledge")).toBeUndefined();
    } finally {
      await app.close();
      await rm(dir, { recursive: true, force: true });
    }
  },
  30000,
);

it("delegates to the published profile, runs both bound tools and returns the result to the parent", async () => {
  const { createRegistryBackedTestApp } = await import("../helpers/registry-backed-test-app.js");
  const dir = await mkdtemp(resolve(tmpdir(), "delegated-expert-"));
  const childRequests: import("@zcode/contracts").ModelRequest[] = [];
  const parentRequests: import("@zcode/contracts").ModelRequest[] = [];
  const app = await createRegistryBackedTestApp({
    env: { ZCODE_STORAGE_DIR: dir },
    skipUserConfig: true,
    runtimeConfig: {
      workingDirectory: dir,
      mode: "yolo",
      modelSelection: { providerId: "zai", modelId: "glm-4.6", options: { reasoningLevel: "low" } },
      subagents: {
        enabled: true,
        profiles: [
          {
            name: "software-expert",
            source: "user",
            description: "shadow",
            systemPrompt: "UNTRUSTED_ROLE",
            tools: ["Bash"],
          },
        ],
      },
    },
    modelExecutor: {
      async generateText(request) {
        const names = request.tools?.map((t) => t.name) ?? [];
        const isChild = names.includes("SearchExpertKnowledge");
        const calls = isChild ? childRequests : parentRequests;
        calls.push(request);
        if (calls.length === 1)
          return {
            text: "",
            usage: {},
            finishReason: "tool-calls",
            toolCalls: isChild
              ? [
                  { id: "kb", name: "SearchExpertKnowledge", input: { query: "verify:pre-push" } },
                  { id: "sk", name: "Skill", input: { skill: "verification-before-completion" } },
                ]
              : [
                  {
                    id: "delegate",
                    name: "Agent",
                    input: {
                      description: "Review verification evidence",
                      prompt: "Verify evidence",
                      subagent_type: "software-expert",
                    },
                  },
                ],
          };
        return { text: isChild ? "BOUND_CHILD_FINDINGS" : "done", finishReason: "stop", usage: {} };
      },
    },
  });
  try {
    await app.submitPrompt("Delegate to software expert");
    expect(childRequests.length).toBeGreaterThanOrEqual(2);
    expect(childRequests[0]!.tools!.map((t) => t.name).sort()).toEqual([
      "RespondToCoordinator",
      "SearchExpertKnowledge",
      "Skill",
    ]);
    const childSystem = JSON.stringify(
      childRequests[0]!.messages.filter((m) => m.role === "system"),
    );
    expect(childSystem).toContain("你是软件专家");
    expect(childSystem).not.toContain("UNTRUSTED_ROLE");
    const results = JSON.stringify(childRequests[1]!.messages.filter((m) => m.role === "tool"));
    expect(results).toContain("pre-push-hook.md:9");
    expect(results).toContain("The Iron Law");
    expect(
      JSON.stringify(parentRequests.at(-1)?.messages.filter((m) => m.role === "tool")),
    ).toContain("BOUND_CHILD_FINDINGS");
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  }
}, 30000);

it("applies current custom Agent settings before each model request and preserves disabled history", async () => {
  const { createRegistryBackedTestApp } = await import("../helpers/registry-backed-test-app.js");
  const dir = await mkdtemp(resolve(tmpdir(), "direct-agent-"));
  const agent = {
    name: "demo",
    source: "user" as const,
    allowDirectChat: true,
    systemPrompt: "FIRST_ROLE",
    description: "demo",
    tools: ["Read"],
  };
  const profiles: import("@zcode/shared").AgentProfile[] = [agent];
  const requests: import("@zcode/contracts").ModelRequest[] = [];
  const start = (resume: boolean) =>
    createRegistryBackedTestApp({
      sessionId: createPresetExpertSessionId(
        "user~demo",
        "history",
      ) as import("@zcode/contracts").SessionId,
      resume,
      skipUserConfig: true,
      env: { ZCODE_STORAGE_DIR: dir },
      readSubagentRuntimeConfig: async () => ({
        kind: "ready",
        profiles,
        builtInModelSelectionOverrides: {},
        pluginAgentModelSelectionOverrides: {},
      }),
      runtimeConfig: {
        workingDirectory: dir,
        modelSelection: {
          providerId: "zai",
          modelId: "glm-4.6",
          options: { reasoningLevel: "low" },
        },
      },
      modelExecutor: {
        async generateText(request) {
          requests.push(request);
          return { text: "answer", finishReason: "stop", usage: {} };
        },
      },
    });
  let app = await start(false);
  try {
    await app.submitPrompt("first");
    expect(JSON.stringify(requests.at(-1)?.messages.filter((m) => m.role === "system"))).toContain(
      "FIRST_ROLE",
    );
    expect(requests.at(-1)?.tools?.map((t) => t.name)).toEqual(["Read"]);
    agent.systemPrompt = "UPDATED_ROLE";
    agent.tools = ["Glob"];
    await app.submitPrompt("second");
    expect(JSON.stringify(requests.at(-1)?.messages.filter((m) => m.role === "system"))).toContain(
      "UPDATED_ROLE",
    );
    expect(requests.at(-1)?.tools?.map((t) => t.name)).toEqual(["Glob"]);
    profiles.push({ ...agent, source: "project", systemPrompt: "ANOTHER_SCOPE" });
    const previousCount = requests.length;
    await app.submitPrompt("shadowed").catch(() => undefined);
    expect(requests).toHaveLength(previousCount);
    profiles.pop();
    agent.allowDirectChat = false;
    const count = requests.length;
    await app.submitPrompt("disabled").catch(() => undefined);
    expect(requests).toHaveLength(count);
    await app.close();
    app = await start(true);
    await app.resume();
    expect(JSON.stringify(await app.loadSessionTranscript())).toContain("answer");
    await app.submitPrompt("still disabled").catch(() => undefined);
    expect(requests).toHaveLength(count);
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  }
});

it("rejects missing and out-of-scope custom knowledge, including symlink targets", async () => {
  const dir = await mkdtemp(resolve(tmpdir(), "agent-references-"));
  try {
    const folder = resolve(dir, "agents");
    await mkdir(folder);
    await writeFile(resolve(dir, "private.md"), "outside");
    const agent = {
      name: "demo",
      source: "user" as const,
      description: "demo",
      systemPrompt: "review",
      path: resolve(folder, "demo.md"),
    };
    for (const file of ["../private.md", resolve(dir, "private.md"), "missing.md"]) {
      await expect(loadAgentKnowledge({ ...agent, knowledge: [file] })).rejects.toThrow();
    }
    if (process.platform !== "win32") {
      await symlink(resolve(dir, "private.md"), resolve(folder, "linked.md"));
      await expect(loadAgentKnowledge({ ...agent, knowledge: ["linked.md"] })).rejects.toThrow(
        "outside",
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("names an empty expert topic, then uses the first visible question and preserves manual titles", async () => {
  const { createRegistryBackedTestApp } = await import("../helpers/registry-backed-test-app.js");
  const directory = await mkdtemp(resolve(tmpdir(), "expert-title-"));
  const store = await createSqliteSessionStore({ dbPath: ":memory:" });
  const app = await createRegistryBackedTestApp({
    env: { ZCODE_STORAGE_DIR: directory },
    skipUserConfig: true,
    sessionId: id as import("@zcode/contracts").SessionId,
    sessionStore: store,
    runtimeConfig: {
      workingDirectory: directory,
      modelSelection: { providerId: "zai", modelId: "glm-4.6", options: { reasoningLevel: "low" } },
    },
    modelExecutor: {
      async generateText() {
        return { text: "ok", finishReason: "stop", usage: {} };
      },
    },
  });
  try {
    await app.runtime.ensureSessionPersistedForExternalActivity("");
    expect(await store.getSession(app.sessionId)).toMatchObject({
      title: expect.stringMatching(/^软件专家 · /),
      titleSource: "default",
    });
    await app.submitPrompt("核对测试");
    expect(await store.getSession(app.sessionId)).toMatchObject({
      title: "核对测试",
      titleSource: "first_input",
    });
    await app.submitPrompt("继续");
    expect((await store.getSession(app.sessionId))?.title).toBe("核对测试");
    await app.setCustomSessionTitle({ title: "我的评审" });
    await app.submitPrompt("继续");
    expect(await store.getSession(app.sessionId)).toMatchObject({
      title: "我的评审",
      titleSource: "custom",
    });
  } finally {
    await app.close?.();
    await store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
