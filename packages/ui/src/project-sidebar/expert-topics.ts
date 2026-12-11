import { isTopicOfPresetExpert, type PresetExpertId } from "@zcode/shared";
import type { ProjectTask } from "./contract.js";

export function latestExpertTopic(
  tasks: ProjectTask[],
  workspaceKey: string,
  projectId: string | null,
  expertId: PresetExpertId,
) {
  return tasks
    .filter(
      (task) =>
        !task.archived &&
        task.projectId === projectId &&
        (task.workspaceIdentity?.trim() || task.workspacePath) === workspaceKey &&
        isTopicOfPresetExpert(task.taskId, expertId),
    )
    .sort(
      (a, b) =>
        b.updatedAt - a.updatedAt || b.createdAt - a.createdAt || b.taskId.localeCompare(a.taskId),
    )[0];
}
