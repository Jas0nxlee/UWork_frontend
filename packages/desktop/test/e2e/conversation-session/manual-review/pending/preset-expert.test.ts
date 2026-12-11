import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { selectNativeProjectDirectories } from "../../../helpers/project-sidebar.js";
import { sendV4PromptAndWaitAccepted } from "../../../helpers/v4-conversation.js";
import { DEFAULT_WORKSPACE, waitForWorkspaceApp } from "../../../helpers/desktop-app.js";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";

const software = '[data-testid="preset-expert-software"]';
const directory = '[data-testid="subagent-directory-open"]';
async function openExpertList() {
  await $(directory).waitForClickable();
  await $(directory).click();
  await $(software).waitForClickable({ timeout: 15000 });
}
const active = (workspacePath = DEFAULT_WORKSPACE) =>
  browser.execute(
    (path) =>
      (
        window as Window & {
          __zcodeSessionStoreE2E?: {
            getState(): { getWorkspaceState(path: string): { activeTaskId: string | null } };
          };
        }
      ).__zcodeSessionStoreE2E
        ?.getState()
        .getWorkspaceState(path).activeTaskId,
    workspacePath,
  );

describe("预置软件专家主会话", () => {
  it("继续和新开专家话题，冷启动恢复正文，切换项目并验证普通聊天", async () => {
    const skipLogin = await $('[data-testid="enterprise-login-skip"]');
    await skipLogin.waitForClickable({ timeout: 20000 });
    await skipLogin.click();
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 60000);
    const project = await $('[data-testid="virtual-project-row"]');
    await project.moveTo();
    await project.$('[data-testid="virtual-project-create-task"]').click();
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 15000);
    await openExpertList();
    await browser.saveScreenshot(
      join(process.env.ZCODE_E2E_ARTIFACT_DIR!, "software-expert-directory.png"),
    );
    await $(software).click();
    await browser.waitUntil(
      async () => (await active())?.startsWith("session_preset.software.") === true,
    );
    const first = await active();
    await openExpertList();
    await $(software).click();
    await $(directory).waitForClickable();
    expect(await active()).toBe(first);
    await openExpertList();
    await $('[data-testid="preset-expert-new-software"]').waitForClickable();
    await $('[data-testid="preset-expert-new-software"]').click();
    await browser.waitUntil(async () => {
      const id = await active();
      return Boolean(id && id !== first && id.startsWith("session_preset.software."));
    });
    const second = await active();
    await sendV4PromptAndWaitAccepted(
      "E2E_PRESET_EXPERT_HELLO",
      "E2E_PRESET_EXPERT_HELLO",
      "专家消息未接纳",
    );
    await browser.waitUntil(async () => (await $("body").getText()).includes("expert-chat-reply"), {
      timeout: 45000,
    });
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE);
    const restartLogin = await $('[data-testid="enterprise-login-skip"]');
    await browser.waitUntil(
      async () => (await restartLogin.isClickable()) || (await $(directory).isClickable()),
      { timeout: 20000 },
    );
    if (await restartLogin.isClickable()) await restartLogin.click();
    await openExpertList();
    await $(software).click();
    await browser.waitUntil(async () => (await active()) === second);
    await browser.waitUntil(async () => (await $("body").getText()).includes("expert-chat-reply"));

    await browser.saveScreenshot(
      join(process.env.ZCODE_E2E_ARTIFACT_DIR!, "software-expert-restored.png"),
    );

    const otherPath = join(DEFAULT_WORKSPACE, "second-expert-project");
    await mkdir(otherPath, { recursive: true });
    await $('[data-testid="project-section"]').moveTo();
    await $('[data-testid="virtual-project-add"]').click();
    await $('[data-testid="virtual-project-name"]').setValue("Expert Project B");
    await selectNativeProjectDirectories([otherPath]);
    await $('[data-testid="virtual-project-save"]').click();
    const trust = await $('[data-testid="project-folder-trust-confirm"]');
    const other = await $('[data-project-name="Expert Project B"]');
    await browser.waitUntil(async () => (await trust.isDisplayed()) || (await other.isDisplayed()));
    if (await trust.isDisplayed()) await trust.click();
    await other.waitForDisplayed();
    await other.$('[data-testid="virtual-project-row"]').moveTo();
    await other.$('[data-testid="virtual-project-create-task"]').click();
    await waitForWorkspaceApp(otherPath, 15000);
    await openExpertList();
    await $(software).click();
    await browser.waitUntil(async () => {
      const id = await active(otherPath);
      return Boolean(id?.startsWith("session_preset.software.") && id !== second && id !== first);
    });
    expect(await $("body").getText()).not.toContain("expert-chat-reply");
    await other.$('[data-testid="virtual-project-row"]').moveTo();
    await other.$('[data-testid="virtual-project-create-task"]').click();
    await sendV4PromptAndWaitAccepted(
      "E2E_ORDINARY_CHAT_HELLO",
      "E2E_ORDINARY_CHAT_HELLO",
      "普通消息未接纳",
    );
    await browser.waitUntil(
      async () => (await $("body").getText()).includes("ordinary-control-reply"),
      { timeout: 45000 },
    );
    const ordinaryId = await active(otherPath);
    expect(ordinaryId).toBeTruthy();
    expect(ordinaryId).not.toMatch(/^session_preset/);
  });
});
