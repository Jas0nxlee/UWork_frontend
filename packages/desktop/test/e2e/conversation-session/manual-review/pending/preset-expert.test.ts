import { TID_TASK_ITEM, testId } from "@zcode/shared/test-ids";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveE2EStorageRoot } from "../../../helpers/e2e-runtime-paths.js";
import { selectNativeProjectDirectories } from "../../../helpers/project-sidebar.js";
import { sendV4PromptAndWaitAccepted } from "../../../helpers/v4-conversation.js";
import { DEFAULT_WORKSPACE, waitForWorkspaceApp } from "../../../helpers/desktop-app.js";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";

const software = '[data-testid="preset-expert-software"]';
const directory = '[data-testid="expert-picker-open"]';
async function openExpertList() {
  await $(directory).waitForClickable();
  expect(await $(directory).getText()).toMatch(/选择专家|Choose an expert/i);
  await $(directory).click();
  await $('[data-testid="expert-picker"]').waitForDisplayed();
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
    const agentDir = join(resolveE2EStorageRoot(), "agents");
    await mkdir(agentDir, { recursive: true });
    const name = "direct-review-e2e";
    const agentPath = join(agentDir, name + ".md");
    await writeFile(
      agentPath,
      `---\nname: ${name}\ndescription: Review evidence\ntools: [Read]\n---\nReview the supplied evidence.`,
    );
    await openExpertList();
    const customChoice = $(`[data-testid="preset-expert-user~${name}"]`);
    expect(await customChoice.isExisting()).toBe(false);
    await browser.keys("Escape");
    await $('[data-testid="task-settings-button"]').click();
    await $('[data-testid="settings-section-nav-subagents"]').click();
    const agentRow = $(`[data-testid="subagent-row-${name}"]`);
    await agentRow.waitForClickable();
    await agentRow.click();
    const toggle = $('[data-testid="subagent-allow-direct-chat"]');
    await toggle.waitForClickable();
    expect(await toggle.getAttribute("aria-checked")).toBe("false");
    await toggle.click();
    await $(
      'form:has([data-testid="subagent-allow-direct-chat"]) button[type="submit"][data-size="lg"]',
    ).click();
    await browser.waitUntil(async () =>
      (await readFile(agentPath, "utf8")).includes("allowDirectChat: true"),
    );
    await $('[data-testid="settings-back-button"]').click();
    await openExpertList();
    await customChoice.waitForClickable();
    await customChoice.click();
    await browser.waitUntil(
      async () => (await active())?.startsWith(`session_preset.user~${name}.`) === true,
    );
    const header = $('[data-testid="workspace-title"]');
    await browser.waitUntil(async () => (await header.getText()).startsWith(name + " · "));
    const project = await $('[data-testid="virtual-project-row"]');
    await project.moveTo();
    await project.$('[data-testid="virtual-project-create-task"]').click();
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 15000);
    await openExpertList();
    await browser.saveScreenshot(
      join(process.env.ZCODE_E2E_ARTIFACT_DIR!, "software-expert-directory.png"),
    );
    const topics = new Map<string, string>();
    for (const [id, label] of [
      ["hardware", "硬件专家"],
      ["logic", "逻辑专家"],
      ["mechanical", "结构专家"],
    ] as const) {
      const choice = $(`[data-testid="preset-expert-${id}"]`);
      expect(await choice.getText()).toBe(label);
      await choice.click();
      await browser.waitUntil(
        async () => (await active())?.startsWith(`session_preset.${id}.`) === true,
      );
      await browser.waitUntil(async () => (await header.getText()).startsWith(label + " · "));
      topics.set(id, (await active())!);
      await openExpertList();
    }
    for (const [id, session] of topics) {
      await $(`[data-testid="preset-expert-${id}"]`).click();
      await browser.waitUntil(async () => (await active()) === session);
      await openExpertList();
    }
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
    const targetName = "Expert Project B-" + "Interface".repeat(12);
    await $('[data-testid="virtual-project-name"]').setValue(targetName);
    await selectNativeProjectDirectories([otherPath]);
    await $('[data-testid="virtual-project-save"]').click();
    const trust = await $('[data-testid="project-folder-trust-confirm"]');
    const other = await $(`[data-project-name="${targetName}"]`);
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
    const attach = '[data-testid="expert-project-menu"]';
    expect(await $(attach).isExisting()).toBe(false);
    await $('[data-testid="virtual-project-new-task"]').click();
    await browser.waitUntil(
      async () =>
        (await $('[data-testid="v4-session-pane-workspace-main"]').getAttribute(
          "data-session-id",
        )) === "draft",
    );
    await openExpertList();
    await $('[data-testid="preset-expert-new-software"]').click();
    const pane = $('[data-testid="v4-session-pane-workspace-main"]');
    await browser.waitUntil(
      async () =>
        (await pane.getAttribute("data-session-id"))?.startsWith("session_preset.software.") ===
        true,
    );
    const detached = await pane.getAttribute("data-session-id");
    await sendV4PromptAndWaitAccepted(
      "E2E_PRESET_EXPERT_HELLO",
      "E2E_PRESET_EXPERT_HELLO",
      "项目外专家消息未接纳",
    );
    await browser.waitUntil(async () => (await pane.getText()).includes("expert-chat-reply"), {
      timeout: 45000,
    });
    await $(attach).waitForClickable();
    expect(await $(attach).getText()).toMatch(/关联项目|Attach to project/i);
    await $(attach).click();
    const chooseB = await $(
      `[data-testid="expert-project-option"][data-project-name="${targetName}"]`,
    );
    await chooseB.waitForClickable();
    await chooseB.click();
    const confirm = $('[data-testid="confirm-dialog-confirm"]');
    await confirm.waitForClickable();
    const dialog = $('[role="dialog"][data-state="open"]');
    expect(await dialog.getText()).toContain(targetName);
    const sessionPath = await $('[data-testid="workspace-path"]').getAttribute(
      "data-workspace-abs-path",
    );
    expect(sessionPath).toBeTruthy();
    expect(await dialog.getText()).not.toContain(sessionPath!);
    expect(
      await browser.execute(() => {
        const panel = document.querySelector('[role="dialog"][data-state="open"]')!;
        const action = panel.querySelector('[data-testid="confirm-dialog-confirm"]')!;
        return (
          panel.scrollWidth <= panel.clientWidth &&
          action.getBoundingClientRect().right <= panel.getBoundingClientRect().right
        );
      }),
    ).toBe(true);
    await browser.saveScreenshot(
      join(process.env.ZCODE_E2E_ARTIFACT_DIR!, "expert-target-project.png"),
    );
    await browser.keys("Escape");
    await confirm.waitForDisplayed({ reverse: true });
    expect(await $(attach).getText()).toMatch(/关联项目|Attach to project/i);
    expect(await pane.getAttribute("data-session-id")).toBe(detached);
    await $(attach).click();
    await chooseB.click();
    await confirm.waitForClickable();
    await confirm.click();
    const moved = other.$(`[data-testid="${testId(TID_TASK_ITEM, detached!)}"]`);
    await moved.waitForDisplayed();
    expect(await $(attach).getText()).toContain(targetName);
    expect(await pane.getAttribute("data-session-id")).toBe(detached);
    await $(attach).click();
    const createProject = '[data-testid="expert-project-create"]';
    await $(createProject).waitForClickable();
    await $(createProject).click();
    const projectName = '[data-testid="virtual-project-name"]';
    await $(projectName).waitForDisplayed();
    await browser.keys("Escape");
    await $(projectName).waitForDisplayed({ reverse: true });
    expect(await $(attach).getText()).toContain(targetName);
    await $(attach).waitForClickable();
    await $(attach).click();
    await $(createProject).waitForClickable();
    await $(createProject).click();
    await $(projectName).setValue("Expert Project C");
    await $('[data-testid="virtual-project-save"]').click();
    await $('[data-testid="project-folder-trust-confirm"]').waitForClickable();
    await $('[data-testid="project-folder-trust-confirm"]').click();
    const newProjectRow = `[data-project-name="Expert Project C"] [data-testid="${testId(TID_TASK_ITEM, detached!)}"]`;
    await $(newProjectRow).waitForDisplayed();
    expect(await $(attach).getText()).toContain("Expert Project C");
    expect(await pane.getAttribute("data-session-id")).toBe(detached);
    expect(await pane.getText()).toContain("expert-chat-reply");
    const boundPath = await $('[data-testid="workspace-path"]').getAttribute(
      "data-workspace-abs-path",
    );
    expect(boundPath).toBeTruthy();
    await restartIntoWorkspacePreservingProfile(boundPath!);
    const loginAfterMove = $('[data-testid="enterprise-login-skip"]');
    const restoredPane = $('[data-testid="v4-session-pane-workspace-main"]');
    const restoredRow = $(newProjectRow);
    await browser.waitUntil(
      async () => (await loginAfterMove.isClickable()) || (await $(directory).isClickable()),
      { timeout: 20000 },
    );
    if (await loginAfterMove.isClickable()) await loginAfterMove.click();
    await restoredRow.waitForClickable();
    await restoredRow.click();
    await browser.waitUntil(
      async () =>
        (await restoredPane.getAttribute("data-session-id")) === detached &&
        (await restoredPane.getText()).includes("expert-chat-reply"),
    );
    expect(await $(attach).getText()).toContain("Expert Project C");
    await browser.saveScreenshot(
      join(process.env.ZCODE_E2E_ARTIFACT_DIR!, "expert-project-restored.png"),
    );
  });
});
