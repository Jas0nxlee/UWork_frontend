import { useState } from "react";
import { Users } from "lucide-react";
import { directChatKey } from "@zcode/shared";
import { useWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useSubagents } from "@/hooks/useSubagents.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { Button } from "@/components/ui/button.js";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog.js";
import { PresetExpertNavigation } from "./PresetExpertNavigation.js";
import type { ProjectSidebarProps } from "./contract.js";

export function ExpertPicker(
  props: Pick<
    ProjectSidebarProps,
    "workspacePath" | "workspaceIdentity" | "workspaceRemoteSessionId" | "onSelectTask"
  >,
) {
  const { intl } = useZCodeIntl();
  const [open, setOpen] = useState(false);
  const services = useWorkspaceServices(
    props.workspacePath,
    props.workspaceRemoteSessionId,
    props.workspaceIdentity,
  );
  const { agents, refresh, error } = useSubagents(
    props.workspacePath,
    "glm",
    props.workspaceIdentity,
    {
      service: services.subagentsService,
      remoteSessionId: props.workspaceRemoteSessionId,
    },
  );
  const title = intl.formatMessage({ id: "expert.choose" });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void refresh();
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="lg"
          className="w-full justify-start gap-2"
          data-testid="expert-picker-open"
        >
          <Users className="size-4" />
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[85vh] overflow-y-auto"
        data-testid="expert-picker"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {error && <p role="alert">{error}</p>}
        {agents.map((agent) => {
          const expertId = directChatKey(agent);
          if (!expertId) return null;
          return (
            <PresetExpertNavigation
              {...props}
              key={expertId}
              agent={agent}
              expertId={expertId}
              onSelectTask={(path, id, identity, remoteSessionId) => {
                setOpen(false);
                props.onSelectTask(path, id, identity, remoteSessionId);
              }}
            />
          );
        })}
      </DialogContent>
    </Dialog>
  );
}
