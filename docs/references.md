# 调研、原型和工作流索引

## 产品与交互

- [开源平台调研表](research/ComfyUI-Video-Platforms.xlsx) 汇总早期选型。部署和商业使用前应复查当前版本许可。
- [Kivo Dashboard](https://nextjs-project-management-dashboard-kivo.shadcnadmin.com/) 仅用作视觉参考。本项目的生成面板采用 React、TypeScript、Vite。
- [LTX Desktop 表单](https://github.com/Lightricks/LTX-Desktop/blob/2ab055b98f7590581c56f9e0b2ff55ac56d459b7/frontend/ltx-io/screens/Feature/definitions/imageToVideo.ts#L212-L245) 展示如何组合首帧、尾帧、正负提示词和视频设置。
- [InvokeAI 图片槽](https://github.com/invoke-ai/InvokeAI/blob/912ea2a28badb02c5d4e364701ee52b2a1007e7a/invokeai/frontend/webv2/src/features/video/ui/VideoFrameImageField.tsx#L15-L61) 展示如何复用素材选择、拖拽和上传能力。
- [ComfyUI App Mode](https://docs.comfy.org/zh/interface/app-mode) 与 [ViewComfy](https://github.com/ViewComfy/ViewComfy) 可用于比较工作流表单发布方式。
- [React Dropzone](https://github.com/react-dropzone/react-dropzone)、[react-easy-crop](https://github.com/ValentinH/react-easy-crop) 与 [Radix Slider](https://github.com/radix-ui/primitives/tree/main/packages/react/slider) 用于本地组件演示。详见 [组件说明](../prototypes/generation-ui/README.md) 和 [依赖许可](../prototypes/generation-ui/THIRD_PARTY_NOTICES.txt)。[早期参数面板](../prototypes/manual-workflow.fragment.html) 为嵌入片段，直接试用请打开 [独立演示](../prototypes/generation-ui/demo.html)。
- [Supabase Auth](https://supabase.com/docs/guides/auth)、[RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)、[Storage 权限](https://supabase.com/docs/guides/storage/security/access-control) 和 [Queues](https://supabase.com/docs/guides/queues) 分别对应身份、业务数据、文件与队列能力。

## 历史成果

| 阶段 | 对应目录 |
| --- | --- |
| 平台调研与初稿 | [产品与技术方案、使用指南、看板及 HTML](../archive/01-research/) |
| 单卡预算、多用户操作与权限 | [多用户工作台、示意图、源码及成本测算](../archive/02-multi-user/) |
| 人工和 Agent 双入口 | [双入口原型、接口与源码](../archive/03-agent/) |
| 长程执行与版本验收 | [Loop 原型、模拟后端、示例数据与测试](../prototypes/loop/) |
| 人工创作 | [六种模式共用的面板与演示](../prototypes/generation-ui/) |

交付包按目录展开，重复封装的源码、演示和文档仅保留对应文件。旧版说明中的权限、路由和业务对象以各原型当时的设计为准。

## AutoDL 成本估算

原始估算见 [多用户原型与技术方案第 7–8 页](../archive/02-multi-user/视频工作台原型与技术方案.pdf)。以下沿用当时公开参考价，仅作为预算记录，未取得特定主机预付包月报价。

以 RTX 4090 24 GB、连续 30 天共 720 小时计算。假定普通容器免费数据盘为 50 GB，扩容按每天每 GB 0.0066 元估算。

| 场景 | 算力费用 | 数据盘费用 | 合计 |
| --- | ---: | ---: | ---: |
| 会员每小时 1.88 元，数据盘总量 200 GB | 1,353.60 元 | 29.70 元 | 1,383.30 元 |
| 会员同价，额外扩容 200 GB | 1,353.60 元 | 39.60 元 | 1,393.20 元 |
| 普通每小时 1.98 元，总量 200 GB，假设盘价不变 | 1,425.60 元 | 29.70 元 | 1,455.30 元 |

单卡和数据盘参考预算 1,400–1,500 元。业务服务、备份、外部模型调用等另计。用户实际下单前需核对主机、账号折扣、盘价和结算方式。

## H3 与 ComfyUI

- [量化工作流包](../workflows/minimax-h3/README.md) 包含 INT8、W6A8 两个系列，每个系列有文生、图生与参考图三种场景的画布和 API 图。`UI` 供画布导入，`API` 用于提交流程的 prompt 字段。
- [参数映射样例](../workflows/panel-example/README.md) 以四个预设演示组件与执行图的对应关系。首尾帧示意图尚未做真实推理测试。
- [官方模板快照](../workflows/upstream/) 取自 [Comfy-Org/workflow_templates 固定版本](https://github.com/Comfy-Org/workflow_templates/tree/1e877c8e3544b1e499fcaeb6c03bcc7778ee4d4a/templates)，含文生、图生、多参考图、按时间点引导四份模板与上游许可。需要另备示例输入与模型。
- [官方 H3 节点](https://github.com/Comfy-Org/ComfyUI/blob/d54bc8caa78b93b53f1c04a6e807331fa6d2922d/comfy_extras/nodes_minimax_h3.py#L133-L179) 支持可选首尾帧。[参考输入节点](https://github.com/Comfy-Org/ComfyUI/blob/d54bc8caa78b93b53f1c04a6e807331fa6d2922d/comfy_extras/nodes_minimax_h3.py#L260-L305) 使用另一类主模型。生成带声音的视频与上传独立参考音轨是两项能力。面板只展示实际工作流可接收的字段。
- 以现有样例计，H3 24 fps 按 17k + 5 对齐帧数。124 帧约 5.17 秒，362 帧约 15.08 秒。精确 15 秒需同步裁切音视频。可先用 608 × 352 或 864 × 480 短测，再评估竖屏及长片。
- 现有 W6A8 主模型、编码器及两份 VAE 的文件总量约 35.09 GB。权重文件总量不等同于峰值显存。24 GB 单卡应评估 CPU 卸载，48 GB 也需实测显存余量。应记录推理耗时、峰值占用、每份合格成片的成本及恢复能力。
