import type { createSubagentRuntimeConfigCache } from "./contract.js";

export async function readWorkspaceAgentDefinitions(
  cache: ReturnType<typeof createSubagentRuntimeConfigCache>,
  workspace: { workspacePath: string; workspaceIdentity?: string },
) {
  await cache.prepare(workspace);
  return cache.read(workspace);
}
