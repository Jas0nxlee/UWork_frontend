import type { IProjectService, ProjectTaskRef, VirtualProject } from "./contract.js";

export async function moveTaskToProject(
  service: IProjectService,
  task: ProjectTaskRef,
  project: VirtualProject,
  confirmAddFolder: () => Promise<boolean>,
) {
  const input = { task, projectId: project.id, hostId: project.hostId };
  try {
    await service.moveTask(input);
  } catch (cause) {
    if (project.hostId !== "local" || !String(cause).includes("project.root-confirmation-required"))
      throw cause;
    if (!(await confirmAddFolder())) return false;
    await service.moveTask({ ...input, addMissingRoot: true });
  }
  return true;
}
