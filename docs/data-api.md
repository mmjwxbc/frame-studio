# 历史稿 · 用户链路、数据表和 API 草案

> 本文保留原讨论时的设计。开发与评审请查阅 [v2.1 完整方案](v2/README.md)，尤其是单体 Personal Agent、可选项目、有限任务和新版续跑契约。

> 评审基线见 [产品决策](decisions.md)。下列结构用来对齐前端、用户对话、MCP 和中间层。尚未在 Supabase 上执行迁移，也未发布生产 API。旧原型接口在 [Loop 公共接口](../prototypes/loop/共用接口/统一任务接口.md)。

## 以一条商品广告为例

1. 受邀用户通过 Supabase Auth 登录。服务端将已验证的身份关联到一个有效团队，按团队角色和项目成员关系列出可见项目。
2. 用户在项目中选择已发布且兼容的模型和工作流版本。打开首尾帧面板，选两份素材，保留各自的版本、用途和裁切区域。来自本地的文件先存入授权的素材空间，任务只引用素材版本。
3. 人工或 Agent 提交试片。客户端重试同一请求时复用幂等键。服务端重新检查成员关系、工作流发布范围、素材权限、参数及预算。
4. 试片通过后，用户选择“沿用设置再做 10 条”。新任务复制获批的设置，重新核验授权，独立计算 10 条目标。试片不抵扣名额，旧任务记忆不自动带入新任务。
5. 第 9 条有三个历史版本，验收者可以选择第二版通过。第 10 条被明确舍弃后释放一个名额，只补一条。通过、重复回调和重复点击都不能重复计入库存。

## 数据关系

```mermaid
erDiagram
    TEAMS ||--o{ PROFILES : contains
    TEAMS ||--o{ PROJECTS : organizes
    PROJECTS ||--o{ PROJECT_MEMBERS : grants
    PROFILES ||--o{ PROJECT_MEMBERS : joins
    PROJECTS ||--o{ TASKS : contains
    PROFILES ||--o{ TASKS : creates
    WORKFLOWS ||--o{ WORKFLOW_VERSIONS : releases
    WORKFLOW_VERSIONS ||--o{ WORKFLOW_PUBLICATIONS : publishes
    WORKFLOW_VERSIONS ||--o{ TASKS : pins
    MODELS ||--o{ MODEL_VERSIONS : releases
    MODEL_VERSIONS ||--o{ TASKS : pins
    TASKS ||--o{ TASK_PERMISSIONS : grants
    TASKS ||--o{ TASK_REVISIONS : snapshots
    TASKS ||--o{ TASK_INPUT_GROUPS : configures
    TASKS ||--o{ TASK_ITEMS : targets
    TASK_INPUT_GROUPS ||--o{ TASK_ITEMS : groups
    TASK_REVISIONS o|--o{ TASK_ITEMS : locks
    ASSETS ||--o{ ASSET_VERSIONS : versions
    ASSET_VERSIONS ||--o{ TASK_INPUTS : supplies
    TASK_REVISIONS ||--o{ TASK_INPUTS : records
    TASK_INPUT_GROUPS ||--o{ TASK_INPUTS : uses
    TASK_ITEMS ||--o{ TASK_ATTEMPTS : generates
    TASK_ATTEMPTS ||--o{ TASK_REVIEWS : evaluates
    TASK_ITEMS ||--o| OUTPUTS : delivers
    TASK_ATTEMPTS ||--o| OUTPUTS : selects
    TASK_ATTEMPTS ||--o| GPU_USAGE_RECORDS : consumes
```

输入组用于配置批量差异，不增加一级执行对象。首次开始的条目固定修订号。一个任务的多个修订必须引用同一模型版本和工作流版本。

### 建议表与关键约束

| 领域 | 表 | 设计要点 |
| --- | --- | --- |
| 身份 | `auth.users`、`profiles`、`teams`、`team_invitations` | Supabase 托管身份，`profiles.user_id` 唯一，活跃成员绑定一个 `team_id`。邀请验证有效期和目标身份，接受动作去重。成员不能自行修改所属团队或管理角色。 |
| 项目 | `projects`、`project_members` | `visibility` 取 `team` 或 `private`。项目和用户的成员关系唯一，提供 `default_permission` 与成员授权。 |
| 授权 | `task_permissions` | 每个任务、用户只保留一项当前覆盖。先校验团队与项目访问资格，再应用覆盖或继承权限。 |
| 素材 | `assets`、`asset_versions`、`asset_folders`、`asset_tags`、`asset_tag_relations` | 团队素材无项目归属，项目素材必须绑定同团队项目。保留对象键、文件哈希、类型、授权及原库版本。版本追加，禁止覆盖旧输入。 |
| 工作流 | `workflows`、`workflow_versions`、`workflow_ui_schemas`、`workflow_version_models` | 版本化保存执行图、UI 字段、参数约束、绑定及兼容模型。 |
| 发布与收藏 | `workflow_publications`、`workflow_favorites` | 发布范围为团队或指定项目，项目级可多行引用同一版本。收藏不授予访问权。 |
| 模型 | `models`、`model_versions` | 建议拆分模型目录与不可变版本，记录量化、权重校验值和所需引擎能力。 |
| 任务 | `tasks`、`task_revisions`、`task_events` | 创建人、项目、类型、已选版本、当前修订、状态、优先级、预算和变更历史。`(task_id, version)` 唯一。 |
| 批量输入 | `task_input_groups`、`task_inputs` | 按组保存目标、允许的参数覆盖和异常状态。输入引用修订、组、素材版本、角色、顺序及裁切范围。 |
| 执行 | `task_items`、`task_attempts` | 每次尝试有唯一 ID，`(item_id, attempt_no)` 唯一。保存实际参数、引擎任务 ID、租约、候选、时间和失败原因。 |
| 验收与成片 | `task_reviews`、`outputs` | 记录具体候选、证据、结论、操作人与原因。有效成片按条目唯一，选中的尝试必须属于本条。 |
| 用量 | `gpu_quota_policies`、`user_gpu_quotas`、`gpu_usage_records`、`gpu_usage_daily` | 用户覆盖团队默认值，按尝试去重记账，日报可从明细重建。按创建者汇总实际推理耗时。 |

服务端从已验证会话或受托身份确定团队和用户。所有业务表、对象存储与订阅都需要一致的访问限制。建议用复合外键或等价约束阻止跨团队引用。后台服务若采用可绕过 RLS 的身份，仍须逐条复核授权。直接下载、Agent 工具和导出接口遵守同样边界。

### 接口目录

以下采用相对路径。版本前缀、响应分页及错误格式仍可在接口评审时调整。表内的 `{id}` 指所在资源的主键。

| 用户动作 | 约定 |
| --- | --- |
| 登录、登出、找回密码 | Supabase Auth，关闭公开注册，邀请由服务端发起 |
| 读取或更新个人资料 | `GET /me`、`PATCH /me` |
| 团队与成员 | `GET /team`、`GET /team/members`、`PATCH /team/members/{id}` |
| 邀请 | `POST /team/invitations`、`DELETE /team/invitations/{id}` |
| 项目 | `GET /projects`、`POST /projects`、`GET /projects/{id}`、`PATCH /projects/{id}`、`POST /projects/{id}/archive` |
| 项目成员 | `GET /projects/{id}/members`、`PUT /projects/{id}/members/{uid}`、`DELETE /projects/{id}/members/{uid}` |
| 素材与成片 | `GET /assets`、`POST /assets`、`GET /outputs`，按项目及可见范围筛选 |
| 已发布工作流 | `GET /projects/{id}/workflows`、`GET /workflows/{id}`、`GET /models` |
| 任务 | `POST /tasks`、`GET /tasks`、`GET /tasks/{id}` |
| 配置修订 | `POST /tasks/{id}/revisions`、`GET /tasks/{id}/revisions`、`GET /tasks/{id}/revisions/{version}` |
| 任务授权 | 建议 `GET /tasks/{id}/permissions`，通过 `PUT` 或 `DELETE` 操作 `/tasks/{id}/permissions/{uid}` |
| 执行控制 | `POST /tasks/{id}/pause`、`POST /tasks/{id}/resume`、`POST /tasks/{id}/stop` |
| 条目与历史 | `GET /tasks/{id}/items`、`GET /task-items/{id}/attempts` |
| 指定候选验收 | `POST /task-items/{id}/reviews`，携带 `attempt_id`、操作、意见及预期版本 |
| 隔离组恢复 | 建议 `POST /tasks/{id}/input-groups/{group_id}/resume`，修复配置后重新校验 |
| 用量 | 建议 `GET /me/gpu-usage` 与 `GET /team/gpu-usage`，团队统计受管理权限限制 |

### 提交示例

以下为接口讨论用的示意值。`Idempotency-Key` 可作为请求头由入口生成，创建者和权限由服务端推导。两个输入组分别需要 3 条和 2 条合格成片。

```json
{
  "project_id": "project_coffee",
  "type": "long_running",
  "workflow_version_id": "wf_i2v_v3",
  "model_version_id": "h3_fl2va_w6a8_v1",
  "defaults": { "ratio": "9:16", "duration_seconds": 15 },
  "loop": { "enabled": true, "max_attempts": 3 },
  "input_groups": [
    {
      "target": 3,
      "inputs": [{ "role": "first_frame", "asset_version_id": "pack_front_v2" }],
      "prompt": "晨光下缓慢推近包装正面，保持边缘稳定。"
    },
    {
      "target": 2,
      "inputs": [{ "role": "first_frame", "asset_version_id": "pack_side_v1" }],
      "prompt": "从侧面向右轻移，保留包装的磨砂质感。"
    }
  ],
  "execution_limits": { "max_attempts_total": 15 }
}
```

每条最多 3 次与整个任务最多 15 次是两个独立条件。采用新修订时应带上基础修订号。相同幂等键和相同内容返回原结果，键相同但内容不同或修改版本落后时建议返回 `409`。重复回调与验收重试不得新增第二份有效成片。

### 状态与一致性

| 状态 | 用户看到的含义 |
| --- | --- |
| `draft` | 可编辑，未排队 |
| `queued` | 等待调度 |
| `running` | 持续推进，允许局部组异常 |
| `paused` | 主动暂停新增派发 |
| `waiting_action` | 没有其他可执行工作，等待人工复核或修复 |
| `budget_exceeded` | 达到任务预算，停止新派发 |
| `completed` | 已达到交付目标 |
| `stopped` | 用户提前结束，保留已完成数量 |
| `failed` | 不可恢复的任务级异常 |

调度窗口尚未到时只需排队并记录下一次唤醒时间。人工介入、预算耗尽、系统故障分别记录原因。暂停或停止后不再派发，已在途的结果需要对账并妥善保留，不能偷偷恢复派单。

### 与演示版的差异

[旧 Schema](../prototypes/loop/共用接口/plan-schema.json) 以 `scene` 绑定示例素材，要求时段和库存等字段。新面板会产生图片、时长、分辨率、负向提示词及裁切参数。需要把上传后的素材版本与当前预设转换成统一任务请求。旧版 `plans → tasks → versions` 对应当前 `tasks → task_items → task_attempts` 的主要职责。早期按个人隔离的模拟服务也尚未实现项目可见性与授权覆盖。
