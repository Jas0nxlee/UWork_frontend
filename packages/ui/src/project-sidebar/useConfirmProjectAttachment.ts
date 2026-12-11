import { useConfirmDialog } from "@/hooks/useConfirmDialog.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";

export function useConfirmProjectAttachment() {
  const confirm = useConfirmDialog();
  const { intl } = useZCodeIntl();

  // 旧弹窗只给出内部会话路径，用户无法核对目的地。两个移动入口都使用所选项目的名称。
  return (projectName: string) =>
    confirm({
      title: intl.formatMessage({ id: "project.attachConversation" }),
      description: intl.formatMessage(
        { id: "project.attachConversationWithFolder" },
        { projectName },
      ),
      confirmLabel: intl.formatMessage({ id: "project.confirmAttachment" }),
      showKeyboardHints: false,
    });
}
