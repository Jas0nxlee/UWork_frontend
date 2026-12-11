import { useState } from "react";
import { Users } from "lucide-react";
import { PRESET_EXPERT_IDS } from "@zcode/shared";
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
  const title = intl.formatMessage({ id: "expert.choose" });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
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
      <DialogContent data-testid="expert-picker" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {PRESET_EXPERT_IDS.map((expertId) => (
          <PresetExpertNavigation
            {...props}
            key={expertId}
            expertId={expertId}
            onSelectTask={(path, id, identity, remoteSessionId) => {
              setOpen(false);
              props.onSelectTask(path, id, identity, remoteSessionId);
            }}
          />
        ))}
      </DialogContent>
    </Dialog>
  );
}
