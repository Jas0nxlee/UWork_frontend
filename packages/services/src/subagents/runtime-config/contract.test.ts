import { describe, expect, it } from "vitest";
import { createSubagentRuntimeConfigCache } from "./contract.js";

describe("Host Agent runtime configuration", () => {
  it("requires an explicitly prepared workspace before serving its definitions", async () => {
    const cache = createSubagentRuntimeConfigCache({
      readUserRoot: async () => "",
      readStatePath: async () => "",
      readState: async () => ({
        disabledAgentIds: [],
        builtInModelSelectionOverrides: {},
        pluginAgentModelSelectionOverrides: {},
      }),
    });
    try {
      await expect(cache.read({ workspacePath: "/example" })).rejects.toThrow("not prepared");
    } finally {
      cache.dispose();
    }
  });
});
