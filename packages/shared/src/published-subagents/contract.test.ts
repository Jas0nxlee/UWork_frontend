import { describe, expect, it } from "vitest";
import {
  PRESET_EXPERT_IDS,
  customDirectAgentId,
  isDirectAgentKey,
  publishedExpertForAgent,
  publishedExpertProfile,
  publishedSubagents,
} from "./contract.js";

describe("published subagents", () => {
  it("retains all four published identities and keeps scoped names reversible", () => {
    expect(PRESET_EXPERT_IDS).toEqual(["software", "hardware", "logic", "mechanical"]);
    for (const id of PRESET_EXPERT_IDS)
      expect(publishedExpertProfile(id).allowDirectChat).toBe(true);
    const name = "复核.v1";
    const user = customDirectAgentId("user", name);
    const project = customDirectAgentId("project", name);
    expect(user).not.toBe(project);
    expect(user).not.toContain(".");
    for (const key of [user, project]) expect(isDirectAgentKey(key)).toBe(true);
    for (const key of ["removed", "constructor", "user~", "user~bad%", "project~a.b"]) {
      expect(isDirectAgentKey(key)).toBe(false);
    }
  });
  it("maps each reserved name to one persistent identity and a built-in profile", () => {
    for (const id of PRESET_EXPERT_IDS) {
      const profile = publishedExpertProfile(id);
      expect(publishedExpertForAgent(profile.name)).toBe(id);
      expect(profile.source).toBe("built-in");
      expect(profile.skills).toEqual(publishedSubagents[id]!.skills.map((skill) => skill.name));
    }
    expect(publishedExpertForAgent("general-purpose")).toBeUndefined();
  });
});

it("displays a name for an offline expert topic while preserving literal manual and ordinary titles", async () => {
  const { indexedExpertTopicTitle } = await import("../zcode-protocol/index.js");
  const id = "session_preset.user~review.topic";
  expect(indexedExpertTopicTitle(id, "Untitled session", false, 1000)).toMatch(/^review · /);
  expect(indexedExpertTopicTitle(id, "Untitled session", true, 1000)).toBe("Untitled session");
  expect(indexedExpertTopicTitle("ordinary", "Untitled session", false, 1000)).toBe(
    "Untitled session",
  );
  expect(indexedExpertTopicTitle(id, "我的话题", false, 1000)).toBe("我的话题");
});
