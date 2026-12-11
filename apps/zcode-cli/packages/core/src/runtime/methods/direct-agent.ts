import { computeOfficialCuaServerNames } from "./mcp.js";
import { registerMcpTools } from "../../mcp/index.js";
import {
  resolveSubagentMcpAccess,
  validateSubagentMcpRequirements,
  resolveSubagentSkillPort,
} from "./subagent.js";
import { createOfficialCuaPolicy } from "../../subagent/computer-use-policy.js";
import { rebuildContextPrefix } from "./context-refresh.js";
import {
  createRuntimeToolExecutor,
  registerRuntimeBuiltInTools,
} from "../helpers/runtime-tools.js";
import { isToolNameDisallowed } from "../../tool/tool-visibility.js";
import type { AgentRuntimeInternal } from "../internal.js";
import type { AgentRuntimeConfig, AgentRuntimeDeps } from "../types.js";

type LoadDirectAgent = NonNullable<AgentRuntimeDeps["loadDirectAgent"]>;

export async function prepareDirectAgent(
  runtime: AgentRuntimeInternal,
  config: AgentRuntimeConfig,
  deps: AgentRuntimeDeps,
  loadDirect: LoadDirectAgent,
  input: Parameters<LoadDirectAgent>[0],
): Promise<void> {
  const { profile, knowledge } = await loadDirect(input);
  input.signal.throwIfAborted();
  // 每轮读取同一 Host 快照；设置里撤销直聊或收紧工具后，旧 runtime 不能继续使用旧权限。
  const allowed = profile.tools?.length && !profile.tools.includes("*") ? profile.tools : undefined;
  runtime.config.toolAllowlist =
    allowed && config.toolAllowlist
      ? allowed.filter((tool) => config.toolAllowlist!.includes(tool))
      : (allowed ?? config.toolAllowlist);
  runtime.config.toolDisallowlist = [
    ...(config.toolDisallowlist ?? []),
    ...(profile.disallowedTools ?? []),
  ];
  runtime.config.systemPrompt = profile.systemPrompt;
  runtime.config.subagentContext = {
    agentPrompt: profile.systemPrompt,
    userInstructions:
      profile.injectAgentsMd === false
        ? undefined
        : runtime.contextSourceSnapshot?.userInstructions,
  };
  const officialServers = computeOfficialCuaServerNames(
    config.mcp?.servers ?? {},
    new Set(config.mcp?.trustedOfficialCuaServerNames),
  );
  const request = { agentType: profile.name, profile, allowedTools: profile.tools ?? [] };
  const mcp = await resolveSubagentMcpAccess.call(runtime, request, officialServers);
  validateSubagentMcpRequirements(request, runtime.config.toolAllowlist ?? [], mcp);
  const cuaPolicy = createOfficialCuaPolicy(
    officialServers,
    mcp.parentSnapshot?.tools ?? [],
    config.pluginReferenceCatalog,
  );
  runtime.skillPort = resolveSubagentSkillPort(deps.skillPort, profile.skills, cuaPolicy);
  for (const name of runtime.registry.list()) runtime.registry.unregister(name);
  if (
    knowledge &&
    (!runtime.config.toolAllowlist ||
      runtime.config.toolAllowlist.includes(knowledge.metadata.name)) &&
    !isToolNameDisallowed(knowledge.metadata.name, runtime.config.toolDisallowlist)
  )
    runtime.registry.register(knowledge);
  if (mcp.port && mcp.snapshot)
    registerMcpTools(runtime.registry, mcp.port, mcp.snapshot.tools, {
      allowedTools: runtime.config.toolAllowlist,
      disallowedTools: runtime.config.toolDisallowlist,
    });
  registerRuntimeBuiltInTools(runtime, deps);
  runtime.executor = createRuntimeToolExecutor(
    runtime,
    { ...deps, skillPort: runtime.skillPort },
    runtime.hookRunner,
  );
  runtime.cachedTools = null;
  runtime.skillLoadOutcome = await runtime.discoverSkillsForContext(input.traceContext);
  rebuildContextPrefix(runtime);
}
