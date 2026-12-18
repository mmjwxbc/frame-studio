# Frame Studio

团队 AI 视频创作工作台。运营人员可以从项目素材库选图，先用一条试片确认运镜，再让后台持续生成和验收。人工、平台对话和本地 Agent 共用任务接口，用户离线后仍可继续生产。

**当前阶段为产品与架构设计，仓库包含可运行的交互原型和工作流样例。** Supabase、团队权限、真实 GPU 调度和全天候验收仍需生产联调。原型中的分数、速度与视频产能均为演示数据。

![同一个创作面板切换为首尾帧生视频，左侧选素材，右侧调节时长与画幅](docs/images/generation-ui.png)

## 从哪里开始

| 目标 | 入口 |
| --- | --- |
| 了解用户场景 | [首版产品书 PDF](docs/product/FrameStudio产品书.pdf) · [Word 原件](docs/product/FrameStudio产品书.docx) · [产品插图](docs/product/figures/) |
| 查看最新共识 | [架构决策 1–19 与待定问题 20](docs/decisions.md) |
| 评审用户链路 | [数据表、权限、任务状态与 API 草案](docs/data-api.md) |
| 了解长程任务 | [三层架构、Agent 记忆、调度与恢复](docs/architecture.md) |
| 试用人工创作面板 | [React + Vite 源码与说明](prototypes/generation-ui/) · [单文件演示](prototypes/generation-ui/demo.html) |
| 体验对话委托和循环验收 | [Loop 原型说明](prototypes/loop/先读我.md) · [演示页面](prototypes/loop/Loop视频工作台.html) · [25 张界面图](prototypes/loop/页面原型/) |
| 查看工作流样例 | [H3 量化工作流](workflows/minimax-h3/) · [参数绑定示例](workflows/panel-example/) · [官方模板快照](workflows/upstream/) |
| 查阅调研与成本估算 | [选型、开源参考、算力与历史资料](docs/references.md) · [平台调研表](docs/research/ComfyUI-Video-Platforms.xlsx) |

GitHub 以源码形式展示 HTML。下载仓库并解压后，双击 `prototypes/generation-ui/demo.html` 或 `prototypes/loop/Loop视频工作台.html` 即可试用离线演示。

## 一条视频的生命周期

1. 受邀成员登录，选定项目、可用的工作流版本和模型，在人工面板或对话中确认素材、数量与验收要求。
2. 服务层把用户目标保存为 Task。每个 TaskItem 对应一条交付物，每次实际生成追加一条 TaskAttempt。
3. 开启自动抽卡时，候选版本完成后唤醒 Loop Agent。它按验收 Skill 判断通过、重做或交给人复核。人工也可以指定一个历史版本通过。
4. 每条最多计入一份有效成片。待复核的条目保留名额，异常素材组可以单独隔离。没有可派发工作时释放算力。

## 版本边界

当前采用单账号单团队、项目分级可见、团队共享创作内容和 A/B/C 授权。旧产品书与原型中的“仅本人可见”、独立计划和旧版 `/api/plans` 接口保留作历史参考。发生差异时优先查阅 [决策记录](docs/decisions.md)。表名、路径、状态码等详细约定仍是评审草案。

`archive/` 保留早期方案、多用户与双入口原型。源文件和原型交付包已展开，重复包装不再另存。第三方素材、模板和组件的许可文件随对应目录保留。仓库不含模型权重、线上用户数据或部署凭据。
