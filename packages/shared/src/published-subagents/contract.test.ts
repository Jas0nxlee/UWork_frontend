import { describe, expect, it } from "vitest";
import {
  PRESET_EXPERT_IDS,
  publishedExpertForAgent,
  publishedExpertProfile,
  publishedSubagents,
} from "./contract.js";

describe("published subagents", () => {
  it("maps each reserved name to one persistent identity and a built-in profile", () => {
    for (const id of PRESET_EXPERT_IDS) {
      const profile = publishedExpertProfile(id);
      expect(publishedExpertForAgent(profile.name)).toBe(id);
      expect(profile.source).toBe("built-in");
      expect(profile.skills).toEqual(publishedSubagents[id].skills.map((skill) => skill.name));
    }
    expect(publishedExpertForAgent("general-purpose")).toBeUndefined();
  });
});
