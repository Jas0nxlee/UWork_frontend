import { useLayoutEffect, useRef, useState } from "react";
import { Braces, Plus } from "lucide-react";
import { PRESET_EXPERT_IDS, presetExpertForSession, type PresetExpertId } from "@zcode/shared";
import { useWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { Button } from "@/components/ui/button.js";
import { toast } from "@/components/ui/toast.js";
import { useZCodeSessionStore } from "@/store/zcodeSessionStore.js";
import { resolveDraftInitialModelSelection } from "@/lib/composerRecent.js";
import { latestExpertTopic } from "./expert-topics.js";
import type { ProjectSidebarProps } from "./contract.js";

type Props = Pick<
  ProjectSidebarProps,
  "workspacePath" | "workspaceIdentity" | "workspaceRemoteSessionId" | "onSelectTask"
>;
export function PresetExpertNavigation({
  workspacePath,
  workspaceIdentity,
  workspaceRemoteSessionId,
  onSelectTask,
}: Props) {
  const services = useWorkspaceServices(workspacePath, workspaceRemoteSessionId, workspaceIdentity);
  const { intl } = useZCodeIntl();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useLayoutEffect(
    () => () => {
      generation.current++;
    },
    [workspacePath, workspaceIdentity, workspaceRemoteSessionId],
  );
  const open = async (expertId: PresetExpertId, newTopic: boolean) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    const start = generation.current;
    const focus = () =>
      useZCodeSessionStore.getState().getWorkspaceState(workspacePath, workspaceIdentity);
    const { activeTaskId, draftProjectId, draftFocusVersion } = focus();
    const current = () =>
      start === generation.current &&
      focus().activeTaskId === activeTaskId &&
      focus().draftFocusVersion === draftFocusVersion;
    try {
      const workspaceKey = workspaceIdentity?.trim() || workspacePath;
      if (!services.projectService)
        throw new Error(intl.formatMessage({ id: "expert.unsupported" }));
      const tree = await services.projectService.readTree();
      if (!current()) return;
      const active = tree.tasks.find(
        (task) =>
          task.taskId === activeTaskId &&
          (task.workspaceIdentity?.trim() || task.workspacePath) === workspaceKey,
      );
      const candidates = tree.projects.filter(
        (project) =>
          !project.deleted && project.roots.some((root) => root.rootPath === workspacePath),
      );
      const projectId = active
        ? active.projectId
        : (draftProjectId ?? (candidates.length === 1 ? candidates[0]!.id : null));
      if (!active && !projectId && candidates.length > 1)
        throw new Error(intl.formatMessage({ id: "expert.chooseProject" }));
      const latest = !newTopic && latestExpertTopic(tree.tasks, workspaceKey, projectId, expertId);
      let taskId = latest ? latest.taskId : undefined;
      if (!taskId) {
        const view = await services.modelSelectionService?.getView();
        const model = resolveDraftInitialModelSelection(view ?? null, null).selection;
        if (!current()) return;
        const created = await services.zcodeAgentService.createSession({
          workspacePath,
          workspaceIdentity,
          remoteSessionId: workspaceRemoteSessionId,
          projectId,
          presetExpertId: expertId,
          ...(model ? { model, thoughtLevel: model.options?.reasoningLevel } : {}),
        });
        taskId = created.session.sessionId;
      }
      if (presetExpertForSession(taskId) !== expertId)
        throw new Error(intl.formatMessage({ id: "expert.unsupported" }));
      if (current())
        onSelectTask(workspacePath, taskId, workspaceIdentity, workspaceRemoteSessionId);
    } catch (error) {
      if (current()) toast(error instanceof Error ? error.message : String(error));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col px-2" aria-label={intl.formatMessage({ id: "expert.heading" })}>
      <span className="px-3 text-ui-caption text-muted-foreground">
        {intl.formatMessage({ id: "expert.heading" })}
      </span>
      {PRESET_EXPERT_IDS.map((id) => (
        <div key={id} className="flex items-center">
          <Button
            variant="ghost"
            className="flex-1 justify-start gap-2"
            disabled={busy}
            data-testid={`preset-expert-${id}`}
            onClick={() => void open(id, false)}
          >
            <Braces className="size-4" />
            {intl.formatMessage({ id: `expert.${id}` })}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={busy}
            title={intl.formatMessage({ id: "expert.newTopic" })}
            aria-label={intl.formatMessage({ id: "expert.newTopic" })}
            data-testid={`preset-expert-new-${id}`}
            onClick={() => void open(id, true)}
          >
            <Plus className="size-4" />
          </Button>
        </div>
      ))}
    </div>
  );
}
