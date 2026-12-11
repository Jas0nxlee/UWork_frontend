# 随包专家主会话

软件专家供桌面项目中的用户持续讨论设计、故障定位、验证与验收。主界面的“选择专家”打开预置专家选择框，预置专家行可继续最近话题或新开话题。最近按当前 workspaceIdentity（空值回退 workspacePath）、项目和专家过滤未归档任务，再按 CLI 更新时间排序。没有匹配项时创建独立主会话。新开话题立即持久化，即使尚未输入也可恢复。

```mermaid
sequenceDiagram
  participant UI as 项目侧栏
  participant Host as 项目及任务索引
  participant CLI as 主会话运行时
  UI->>Host: 从当前项目投影选择最近专家会话
  UI->>Host: 无匹配或另开话题时请求指定预置专家
  Host->>CLI: 预留任务归属并创建持久会话
  CLI->>CLI: 从稳定会话标识解析发布方配置并验证资源
  CLI-->>UI: 返回可继续聊天的会话
  UI->>CLI: 通过现有会话命令发送或恢复
```

CLI 会话 ID 的保留前缀携带稳定专家键。Host 与 CLI 使用同一个协议解析器。普通历史 ID 保持原语义。未知专家键或缺少随包资源时明确报错。创建字段经过严格协议校验，旧 CLI 不支持时终止。分发前维护专家名录、职责、技能源文件及知识文档指纹，打包收录资产。软件专家样例取本仓库 verification-before-completion 技能和 pre-push 测试文档。真实企业检索接入时，发布方需要提供已授权的后端绑定，并在真实账号下分别核验授权和拒绝结果。

新建和冷恢复使用同一运行时装配。角色进入系统上下文。Skill 工具发现和加载均限定到分发清单。检索只接收查询文本，返回匹配的随包文档和行号。工具调用继续使用原权限执行器。普通用户可以选择专家、项目、话题和模型。配置文件随产品维护，界面没有绑定编辑器。

| 场景                        | 验收                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| PX01 首次点击、再点、另开   | 首次出现可输入的主聊天，再点回到同一话题，另开生成新 ID                                          |
| PX02 重启、跨项目、普通历史 | 冷打开保留角色和正文，只选当前项目最近专家话题，普通聊天继续原有行为                             |
| PX03 资源绑定               | 系统身份、实际工具调用、技能正文与知识出处可核查；同名用户技能、外部路径、未绑定工具无法替代绑定 |
| PX04 失败                   | 资源缺少、指纹不匹配、未知键和旧运行时均不降级为普通聊天                                         |

## 分发前替换资料

1. 在 `apps/zcode-cli/packages/bundled-skills/skills/preset-resources/<专家键>/` 放入已获准随包交付的 UTF-8 文档和技能目录，保留许可证。样例技能来自仓库内 Superpowers 插件的同名目录（MIT），样例资料来自 `docs/testing/pre-push-hook.md`。
2. 在 `packages/shared/src/published-subagents/contract.ts` 的 `publishedSubagents` 修改角色和绑定清单，登记按 LF 换行计算的 SHA-256。资料由本地工具逐行匹配，工具参数仅有查询字符串。企业在线库需要独立接入查询端口，服务端按实际用户权限和发布方指定库共同限定结果。
3. 桌面和 SEA 的必备资产清单分别在 `packages/desktop/scripts/prepare-agent-node-bundle.mjs`、`apps/zcode-cli/packages/cli/scripts/sea-bundled-skill-assets.mjs`。更换绑定后同步更新对应路径，重跑运行时用例和桌面用例。新增专家还须扩展共享协议的 `PRESET_EXPERT_IDS` 和双语显示名。

## 验证入口

- 运行时测试在 `apps/zcode-cli/packages/bootstrap/tests/session-execution/preset-expert.test.ts`。测试模型请求两个绑定工具，检查工具正文，再关闭应用、重新打开 SQLite 并续聊。同一套测试覆盖替换文件、未绑定技能、外部路径和普通会话。
- 桌面用例在 `packages/desktop/test/e2e/conversation-session/manual-review/pending/preset-expert.test.ts`。用户在两个真实本地项目间操作，覆盖重开客户端、继续话题和普通任务。HTTP 模型使用本地回放，专家与普通请求分别匹配各自的工具和系统上下文。
- 在仓库根目录运行下面的命令可复现桌面用例。运行前准备桌面构建依赖和与 Electron 匹配的 ChromeDriver。测试账号可以走客户端自带的匿名入口。

```sh
E2E_PROVIDER_HTTP_MODE=replay \
E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/preset-expert.json \
ZCODE_E2E_MANUAL_REVIEW=1 \
pnpm --filter @zcode/desktop exec wdio run wdio.conf.ts \
  --spec ./test/e2e/conversation-session/manual-review/pending/preset-expert.test.ts
```

## 子智能体目录与委派

主界面的“选择专家”只列出发布方预置的专家，提供继续话题、另开话题两个动作。设置页保留子智能体管理。直接聊天沿用已发布的专家会话键、当前工作区和项目归属。设置、提及目录和普通聊天的 Agent 工具使用同一个发布方名录；保留名不能被用户、项目或插件的同名 profile 替换。

普通主会话可以用 Agent 工具委派给软件专家。使用已有子会话生命周期、父子消息和结果返回机制。子会话继承父模型与权限，调用与直接聊天相同的发布方角色、技能和知识库装配。子会话保留返回协调者的协议工具。缺少或损坏资源时，仅专家执行失败，普通主会话继续可用。

```mermaid
sequenceDiagram
  participant U as 用户
  participant L as 子智能体目录
  participant M as 主会话
  participant C as 专家子会话
  participant P as 发布方配置与随包资源
  U->>L: 在当前项目点软件专家
  L->>M: 继续或新开独立专家话题
  M->>P: 核验绑定并执行
  U->>M: 在普通会话请求软件专家审阅
  M->>C: Agent 按预置 profile 委派
  C->>P: 核验同一绑定并执行
  C-->>M: 子会话结果
  M-->>U: 在原话题答复
```

| 场景            | 验收                                                                                          |
| --------------- | --------------------------------------------------------------------------------------------- |
| PX05 目录与历史 | 从选择专家继续原专家话题或另开；原工作区与项目隔离规则继续生效                            |
| PX06 委派       | 普通会话从 Agent 目录选择软件专家，子运行时使用绑定角色、真实技能和检索结果，父会话收到子结果 |
| PX07 不可替换   | 同名自定义 profile 无法改写发布方角色、资源或工具面；普通子智能体继续原有行为                 |

## 专家话题归入项目

从项目发起时继承当前项目。明确选择项目外工作时创建无项目的专家话题。发起后可在聊天标题旁点“关联项目”，选择同一设备的在线项目。已关联时显示项目名称，可以再次选择。项目归属由 Host 的既有 moveTask 命令写入，成功后展开目标项目。缺少会话目录时沿用项目移动的确认流程，取消保留原归属。已有会话 ID、工作目录、消息和专家身份贯穿移动与重启。

```mermaid
sequenceDiagram
  participant U as 专家聊天
  participant H as 项目服务
  participant S as 项目侧栏
  U->>H: 按工作区身份、话题 ID、目标项目请求移动
  opt 本地项目需要加入当前目录
    H-->>U: 要求确认
    U->>H: 用户同意后带目录确认重新提交
  end
  H-->>S: 投影新项目归属
  S-->>U: 同一话题可从目标项目继续
```

PX08 在无项目的专家话题中发送消息，通过标题旁的关联入口归入项目，确认目标项目出现原话题，重启仍可打开相同消息。普通聊天沿用原有项目交互。

PX09 “关联项目”菜单常驻“新建项目”。创建表单默认带入当前会话目录，在该会话所在设备创建。保存后以返回的项目 ID 归入当前会话并展开新项目，继续使用原话题及消息。取消创建或目录信任确认时保留原归属。保存成功但关联失败时可重试同一项目。已存在项目的选择和普通草稿创建仍走原入口。

## 预置工程专家

PX10 桌面按软件、硬件、逻辑、结构的顺序列出四位专家。硬件专家负责板卡电源及接口评审，逻辑专家负责 FPGA / RTL 数字逻辑与仿真验证，结构专家负责机械装配与公差评审。三位新增专家各绑定一套发布方编写的技能和带版本的教学样例。样例中的接口、尺寸和观测值只适用于对应示例，部署方可在分发前替换为获准使用的正式资料。

通过已有名录配置直接会话、委派、继续话题、新话题及项目关联。同一项目中切换专家后再次选择，应返回该专家自己的话题。运行时测试逐位核对角色、实际工具结果、隔离和冷恢复。每位专家的检索只返回自己的资料，不能加载其他专家的技能。
