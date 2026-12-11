import { useRef, useState } from "react";
import { ChevronDown, FolderPlus } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.js";
import { toast } from "@/components/ui/toast.js";
import { useConfirmDialog } from "@/hooks/useConfirmDialog.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { useOptionalProjectDirectory } from "./ProjectDirectoryProvider.js";
import { moveTaskToProject } from "./move-task-to-project.js";
import { ProjectCreation } from "./ProjectCreation.js";
import { projectKey } from "./view.js";
import type { ProjectTaskRef, VirtualProject } from "./contract.js";

export function ExpertProjectMenu(ref: ProjectTaskRef) {
  const directory = useOptionalProjectDirectory();
  const { intl } = useZCodeIntl();
  const confirm = useConfirmDialog();
  const pending = useRef(false);
  const createOnMenuClose = useRef(false);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!directory?.service) return null;
  const { service, projects, availability, preferences, refresh, factTree } = directory;
  const workspaceKey = ref.workspaceIdentity?.trim() || ref.workspacePath;
  const task = factTree.tasks.find(
    (t) =>
      t.taskId === ref.taskId && (t.workspaceIdentity?.trim() || t.workspacePath) === workspaceKey,
  );
  const choices = projects.filter((p) => p.hostId === task?.hostId && !p.legacySingleRoot);
  const selected = choices.find((p) => p.id === task?.projectId);
  const title = intl.formatMessage({ id: "expert.attachProject" });
  const attach = async (project: VirtualProject) => {
    if (!task || pending.current || project.id === task.projectId) return;
    pending.current = true;
    setBusy(true);
    try {
      const moved = await moveTaskToProject(service, ref, project, () =>
        confirm({
          title: intl.formatMessage({ id: "project.addFolder" }),
          description: ref.workspacePath,
        }),
      );
      if (moved) {
        preferences.setExpanded(project, true);
        await refresh();
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            disabled={!task || busy}
            aria-label={title}
            data-testid="expert-project-menu"
            className="min-w-0 max-w-44"
          >
            <span className="truncate">{selected?.name ?? title}</span>
            <ChevronDown className="size-3.5 shrink-0" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          onCloseAutoFocus={(event) => {
            if (createOnMenuClose.current) {
              // 等菜单退出后再把焦点交给创建弹窗，避免取消弹窗时菜单仍在处理焦点。
              event.preventDefault();
              createOnMenuClose.current = false;
              setCreating(true);
            }
          }}
        >
          {choices.map((project) => (
            <DropdownMenuCheckboxItem
              key={projectKey(project)}
              checked={project.id === task?.projectId}
              data-testid="expert-project-option"
              data-project-name={project.name}
              disabled={availability.get(projectKey(project))?.online === false}
              onSelect={() =>
                void attach(project).catch((error) =>
                  toast(error instanceof Error ? error.message : String(error)),
                )
              }
            >
              {project.name}
            </DropdownMenuCheckboxItem>
          ))}
          {choices.length === 0 && (
            <DropdownMenuItem disabled>
              {intl.formatMessage({ id: "expert.noProjects" })}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            data-testid="expert-project-create"
            disabled={
              task?.hostId !== "local" &&
              (!directory.remoteService ||
                !directory.directory.hosts.some(
                  (host) => host.id === task?.hostId && host.connectionStatus === "online",
                ))
            }
            onSelect={() => {
              createOnMenuClose.current = true;
            }}
          >
            <FolderPlus className="size-4" />
            {intl.formatMessage({ id: "expert.createProject" })}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {creating && task && (
        <ProjectCreation
          workspacePath={ref.workspacePath}
          workspaceIdentity={ref.workspaceIdentity}
          sessionTarget={{ hostId: task.hostId, attach }}
          projects={factTree.projects.filter((project) => project.hostId === task.hostId)}
          directory={directory.directory}
          service={service}
          remoteService={directory.remoteService}
          onClose={() => setCreating(false)}
          onSaved={refresh}
        />
      )}
    </>
  );
}
