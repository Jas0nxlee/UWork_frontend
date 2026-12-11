import { publishedExpertForAgent, publishedExpertProfile } from "./contract.js";

const expertId = publishedExpertForAgent("software-expert");
export const softwareExpertExample = expertId && publishedExpertProfile(expertId);
