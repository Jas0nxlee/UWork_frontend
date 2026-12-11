import { useLayoutEffect, useRef, useState } from "react";
import { Braces, Plus } from "lucide-react";
import { presetExpertForSession, type PresetExpertId } from "@zcode/shared";
import { useWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { Button } from "@/components/ui/button.js";
import { toast } from "@/components/ui/toast.js";
import { useZCodeSessionStore } from "@/store/zcodeSessionStore.js";
import { resolveDraftInitialModelSelection } from "@/lib/composerRecent.js";
import { latestExpertTopic } from "./expert-topics.js";
import { useWorkspaceTaskNavigation } from "@/app-shell/useWorkspaceTaskNavigation.js";
import { useTabStore } from "@/store/TabStoreProvider.js";

type Props = {
  workspacePath: string;
  workspaceIdentity?: string;
  workspaceRemoteSessionId?: string;
  expertId: PresetExpertId;
};
export function PresetExpertNavigation({
  workspacePath,
  workspaceIdentity,
  workspaceRemoteSessionId,
  expertId,
}: Props) {
  const services = useWorkspaceServices(workspacePath, workspaceRemoteSessionId, workspaceIdentity);
  const { intl } = useZCodeIntl();
  const activateTabByPath = useTabStore((s) => s.activateTabByPath);
  const { handleSelectTask } = useWorkspaceTaskNavigation({
    intl,
    workspaceAbsPath: workspacePath,
    workspaceIdentity,
    activateTabByPath,
  });
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useLayoutEffect(
    () => () => {
      generation.current++;
    },
    [workspacePath, workspaceIdentity, workspaceRemoteSessionId],
  );
  const open = async (newTopic: boolean) => {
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
      if (current()) handleSelectTask(workspacePath, taskId, workspaceIdentity);
    } catch (error) {
      if (current()) toast(error instanceof Error ? error.message : String(error));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Braces className="size-5 shrink-0 text-foreground-subtle" />
      <div className="min-w-0 flex-1">
        <Button
          variant="ghost"
          className="h-auto px-0 py-1 font-medium"
          disabled={busy}
          data-testid={`preset-expert-${expertId}`}
          onClick={() => void open(false)}
        >
          {intl.formatMessage({ id: `expert.${expertId}` })}
        </Button>
        <p className="text-ui-sm text-foreground-subtle">
          {intl.formatMessage({ id: `expert.${expertId}.description` })}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        data-testid={`preset-expert-new-${expertId}`}
        onClick={() => void open(true)}
      >
        <Plus className="size-4" />
        {intl.formatMessage({ id: "expert.newTopic" })}
      </Button>
    </div>
  );
}
