export const runtimeConfigModule = {
  id: "host-subagent-runtime-config",
  requires: ["services", "shared"],
  provides: ["host-subagent-runtime-config"],
  publicEntrypoints: ["contract.ts"],
} as const;
