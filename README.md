# Frame Studio

面向内部团队的 AI 视频创作工作台。用户可以手动批量生成，也可以指定自己的 Personal Agent，在明确的目标和预算内自动生成、验收、局部修复和交付。

**[完整产品与技术方案 v2.1](docs/v2/README.md)**　[页面与交互](docs/v2/product.md) · [技术架构](docs/v2/architecture.md) · [数据与 API](docs/v2/data-api.md) · [里程碑与验收](docs/v2/delivery.md)

当前阶段为产品与架构设计。仓库已有可运行的交互原型和工作流样例，尚未交付生产后端。方案中的容量、实机生成和 24 小时稳定性需要后续验证。

![分镜对比工作台静态概念图，选中 A2、B4、C1 和 D3 跨行预览](docs/images/storyboard-review.png)

## 一次创作如何进行

1. 受邀成员选择工作流、模型和素材。项目可选，关联后作品自动归档。
2. 人工批次独立排队，成功即入历史。托管任务由用户指派的单体 Agent 处理，按任务独立会话和沙箱，等待时休眠。
3. 看板显示进度、预算和质量。可在分镜矩阵中横向连看、纵向比较、跨行选片。锁定镜头受保护，收藏长期保留，未采纳候选默认保留 7 天。
4. 原任务可以追加预算、修改验收要求并继续。任务有明确终点，全天候服务持续处理已授权工作。

## 仓库导航

| 目标 | 入口 |
| --- | --- |
| 评审当前方案 | [产品与技术总览](docs/v2/README.md) · [PostgreSQL 核心事务参考](docs/v2/reference.sql) |
| 试用人工创作面板 | [React + Vite 源码与说明](prototypes/generation-ui/) · [单文件演示](prototypes/generation-ui/demo.html) |
| 体验对话委托和循环验收 | [Loop 原型说明](prototypes/loop/先读我.md) · [演示页面](prototypes/loop/Loop视频工作台.html) · [25 张界面图](prototypes/loop/页面原型/) |
| 查看工作流样例 | [H3 量化工作流](workflows/minimax-h3/) · [参数绑定示例](workflows/panel-example/) · [官方模板快照](workflows/upstream/) |
| 查阅调研与成本估算 | [选型、开源参考、算力与历史资料](docs/references.md) · [平台调研表](docs/research/ComfyUI-Video-Platforms.xlsx) |

GitHub 以源码形式展示 HTML。下载仓库并解压后，双击 `prototypes/generation-ui/demo.html` 或 `prototypes/loop/Loop视频工作台.html` 即可试用离线演示。

## 历史版本

[旧版产品书 PDF](docs/product/FrameStudio产品书.pdf) · [Word](docs/product/FrameStudio产品书.docx) · [产品插图](docs/product/figures/) · [决策 1–19](docs/decisions.md) · [架构初稿](docs/architecture.md) · [旧数据与 API](docs/data-api.md)

旧原型保留当时的界面、参数与业务流程。双 Agent、强制项目、无限补片等历史设定以[当前方案](docs/v2/README.md)为准。原型中的分数、速度和产能仅为演示。

`archive/` 保留早期方案、多用户与双入口原型。第三方素材、模板和组件的许可文件随对应目录保留。仓库不含模型权重、线上用户数据或部署凭据。
