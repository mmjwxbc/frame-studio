# 数据、权限、状态与接口契约

[方案总览](README.md) · [执行链路](architecture.md) · [PostgreSQL 事务参考](reference.sql) · [验收用例](delivery.md)

以下是拟实施契约。接口前缀 `/v1`，资源 ID 使用 UUID，时间用带时区的 UTC，时长用整数毫秒。除明确说明的计数、预算与状态记录外，版本只追加。参考 SQL 仅演示最容易出错的执行链路，不应作为生产迁移运行。

## 1. 数据关系

```mermaid
erDiagram
    TEAMS ||--o{ PROFILES : contains
    TEAMS ||--o{ PROJECTS : owns
    PROFILES ||--o{ PERSONAL_AGENTS : owns
    PERSONAL_AGENTS ||--o{ CONVERSATIONS : hosts
    PERSONAL_AGENTS o|--o{ TASKS : executes
    CONVERSATIONS o|--o{ TASKS : originates
    PROJECTS o|--o{ TASKS : archives
    TASKS ||--o| TASK_RUNTIMES : isolates
    TASKS ||--|{ TASK_REVISIONS : versions
    TASKS ||--|{ TASK_ITEMS : targets
    TASK_ITEMS ||--o{ TASK_SEGMENTS : contains
    TASK_SEGMENTS ||--o{ TASK_ATTEMPTS : generates
    TASK_ATTEMPTS ||--o{ EVALUATIONS : reviewed
    ASSET_VERSIONS o|--o{ TASK_ATTEMPTS : output
    TASKS ||--o{ TASK_EVENTS : wakes
    TASKS ||--o{ TASK_MEMORIES : recalls
```

**区分目标与次数**。人工填 N 条，建 N 个 single，共用 batch_id，每个有一个 item、一个 segment、一次独立尝试。自动抽卡单条是目标为 1 的有限 loop。目标 20 条建一个 loop，20 个 item，各有自己的可用候选。四镜短片是一个 item、四个 segment，20 次生成是 20 次 attempt，不能计为 20 条完成。分镜型交付由有序清单确认，首版不要求存在合成 MP4。计划尚未生成时允许 item 暂无 segment。

### 组织、资产和身份

| 建议表 | 主字段与约束 |
| --- | --- |
| `teams` / `profiles` | profiles.user_id 为 auth.users 主键引用，唯一 team_id，role、status、display_name。单账号只加入一个团队，移出改状态保留审计。 |
| `team_invitations` | team_id、标准化邮箱、role、token_hash、expires_at、accepted_at、revoked_at、invited_by。令牌只存摘要，接受时校验登录邮箱并原子消费。 |
| `projects` / `project_members` | visibility 为 team 或 private，default_permission、created_by、archived_at。成员按 project_id + user_id 唯一。 |
| `task_permissions` | task_id + user_id 唯一，permission、granted_by。授予 A/C，预留 B 枚举。任务授权不能绕过项目可见性。 |
| `assets` / `asset_versions` | scope 显式区分 personal、team、project，owner_id、project_id、media_type、source_type。版本键 asset_id + version_no 唯一，保存不可变对象键、哈希、大小、时长、尺寸与来源。 |
| `asset_lifecycle` / `asset_refs` | 版本级状态、expires_at、deleted_at、保护原因、引用人或业务对象。收藏按用户与版本唯一，清理时检查所有引用。 |
| `workflows` / `workflow_versions` / `workflow_publications` | 能力、版本、模板、绑定、UI Schema、白名单、模型选项、环境摘要与状态。团队级和项目级发布分别建唯一索引。 |
| `personal_agents` / `agent_revisions` | owner_id、名称、状态、并发限制。修订保存人设、harness、llm_route_id、skill_versions 和工具授权声明。执行固定修订，更新时不暗改旧任务。 |
| `agent_templates` / `skill_versions` | 可复制配置快照、哈希、作者、来源版本、可见范围。复制生成新实例，重新授权依赖。 |
| `conversations` / `messages` | owner_id、agent_id、可空 project_id、归档时间。按 conversation_id + seq 唯一，私人会话与团队任务分开查询。 |

### 执行、版本和通知

| 建议表 | 主字段与约束 |
| --- | --- |
| `tasks` | team_id、可空 project_id、created_by、type(single/loop)、origin、batch_id、可空 agent_id / source_conversation_id、target_count、status、reason、revision、deadline_at、max_attempts_total、attempts_used。loop 必须指定 Agent，0 ≤ 已用含预占 ≤ 总额。 |
| `task_revisions` / `acceptance_versions` | task_id + version 唯一。记录配置、自由度、素材版本、原始剧情、用户已选工作流与模型、试片开关、验收要求、适用范围、变更人。 |
| `task_items` / `task_segments` | 每个 item 是一个交付名额。segment 为稳定镜头 ID，保存工作流版本、时间范围、上限、已用、失败计数和当前选片。单条也统一为一段。 |
| `storyboard_versions` / `plan_slots` | item_id + version 唯一。顺序、segment_id、前置依赖、时长和用户锁独立保存。版本内校验无环、同一 item、总时长及锁定不变。 |
| `task_attempts` | task_id、item_id、segment_id、attempt_no、方案与配置版本、前置候选 ID、owner_user_id、actor、来源、输入、解析参数、租约、引擎作业 ID、状态、输出、耗时、错误。段序号与任务幂等键分别唯一。 |
| `evaluations` | attempt_id、验收版本、评审动作键、verdict、证据时间点、理由、评分、人工覆盖人。复审写新记录，报表只取有效结论。 |
| `selections` / `selection_slots` / `deliveries` | 方案、选片版本、分镜与候选引用。每个 item 最多一个当前有效交付，提交时校验候选归属、资产可用及用户锁。 |
| `task_runtimes` / `task_events` | 每个托管任务独占执行线程、快照引用、lease_epoch、租约和游标。事件包含 task_id、event_key、seq、payload、available_at、lease_until、processed_at。任务内事件键唯一。 |
| `task_memories` | task_id、可空 segment_id、来源、证据引用、已脱敏内容和时间。分镜级为 L1，任务级为 L2。 |
| `user_queue_cursors` / `engine_slots` | 创建者最后被服务的顺序、槽位持有人、过期时间和 fencing token。索引覆盖可派发队头和过期租约。 |
| `budget_entries` / `usage_entries` | 增量、原因、操作人、动作键、退款关联、GPU 秒、Token 与费用。每个作废动作最多退一次，追加预算不覆盖已发生账目。 |
| `command_receipts` / `inbox_entries` / `audit_log` | 主体、操作、资源、幂等键、请求摘要与响应。通知按接收人和事件去重。授权与付费动作记录操作者、创建者、入口、修改前后值和 trace_id。 |

同团队复合外键阻止跨团队关联。任务对来源会话只保留可空的弱关联，删除对话不能级联删除执行记录。镜头引用的候选须属于同一任务、条目和镜头。项目归档保留原授权，禁止把原私有项目文件通过 `ON DELETE SET NULL` 变成公共文件。

## 2. 用户、团队和 RLS

| 操作 | A 查看复用 | C 共同控制 | 创建者 / 相应管理员 |
| --- | --- | --- | --- |
| 已授权项目的成片、候选与任务公开摘要 | 查看、下载、在自身许可范围复用 | 同 A | 同 A |
| 采纳、退回、锁定、调整后续要求、暂停与恢复 | 禁止 | 允许，仍受用户锁和预算限制 | 允许 |
| 增加他人预算、变更授权、归档项目 | 禁止 | 无默认权限 | 按专项权限和预算归属校验 |
| 私人对话、私有工作区、原始沙箱快照 | 禁止 | 禁止 | 仅本人可访问私人内容，管理员无默认解密或读取权 |

- 首版仅邀请加入。平台管理员建团队并配置供应商和引擎。团队管理员邀请成员、管理项目、验证并发布工作流。B 验收者仅预留，不开放分配。用户可在获准范围创建自己的任务。
- 读路径先用 `auth.uid()` 检查 active profile 和 team，再校验项目是否团队公开或创建者、指定成员、团队管理员。个人历史仅本人可读。工作流、素材、项目可用范围取交集，项目之外的私人历史与协作任务摘要分离。
- 暴露给 PostgREST 的表全部启用 RLS，投影视图使用 `security_invoker`，不暴露原始日志和敏感列。撤销客户端对核心表的增删改及调度函数执行权。私有桶与 Realtime 采用相同授权。服务端特权访问必须显式复查租户、对象和动作。
- 移除成员后拒绝新请求，失效短期凭据，取消未派发工作并暂停该作用域内受影响的托管任务。在途产物仅结算入原归属，不能把私人 Agent 转给管理员。接管时由获授权成员用自己的 Agent 从可共享任务摘要另建续作并关联原记录。

## 3. 状态和收尾

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> running
    queued --> paused
    running --> paused
    running --> waiting_action
    running --> partial
    running --> failed
    running --> completed
    running --> expired
    running --> stopped
    paused --> queued
    waiting_action --> queued
    partial --> queued
    failed --> queued
    expired --> queued
    completed --> [*]
    stopped --> [*]
```

图示主路径。所有非终态都可以显式停止。到期先冻结新派发，再对账在途结果。单次尝试独立经历 `queued → dispatched → running → storing → succeeded`，异常时可进入 `reconciling`，确认后归为成功、失败、已取消或未执行作废。验收失败是已生成视频的质量结论，不能改写该次推理成功的事实。

| 判断顺序 | 结果 |
| --- | --- |
| 已手动停止或已完成 | 冻结结果，重新生产另建关联任务 |
| 实际生成已达标且必须的交付物均已登记 | completed，禁止再补单 |
| 未达标且到期 | expired，延长截止并满足其他条件后可显式续跑 |
| 试片、锁冲突、账户失权、状态未知或无自动修复路径 | waiting_action 或 paused，写清阻塞原因 |
| 额度用尽且无待验、在途或可复用结果 | 有交付为 partial，零交付为 failed，原因 budget_exhausted |
| 仍有可执行、待调度、在途或待验工作 | queued 或 running，标明具体阶段 |

## 4. HTTP 与工具接口

普通查询用 Supabase 只读视图 `my_profile`、`visible_projects`、`published_workflows`、`my_agents`、`my_conversations`、`visible_tasks`、`visible_candidates`、`my_inbox` 和 `usage_summary`。列表按 `created_at + id` 游标分页。下面列出的写命令统一走 FastAPI。表中的花括号动作列表代表独立路径。

| 路径（相对 /v1） | 语义与关键约束 |
| --- | --- |
| `POST /team/invitations`、`POST /invitations/{id}/accept`、`DELETE /team/members/{uid}` | 邀请、核验并加入团队、移出与暂停 |
| `POST /projects`、`PUT /projects/{id}/members/{uid}`、`DELETE /projects/{id}/members/{uid}` | 可见范围与成员授权，收回时同步失效访问 |
| `POST /assets/presign`、`POST /assets/commit`、`POST /assets/{id}/download-url` | 限制对象键、大小、类型、哈希和有效期，上传后登记不可变版本 |
| `POST /workflows/{id}/versions`、`POST /workflow-versions/{id}/{validate,publish}` | 验证声明、目标环境、试运行与发布范围 |
| `POST /agents`、`PATCH /agents/{id}`、`POST /agents/{id}/templates`、`POST /agent-templates/{id}/copy` | 新建、修订、发布脱敏模板、复制并重新授权 |
| `POST /agents/{id}/conversations`、`POST /conversations/{id}/messages` | 仅所有者。消息可引用任务和候选，服务器再次验证归属 |
| `POST /tasks/single`、`POST /tasks/loop` | 单次 count 批量原子创建或有限委托。表单与对话调用相同命令 |
| `POST /tasks/{id}/{pause,resume,stop,feedback}`、`POST /attempts/{id}/cancel` | 调度状态、人工意见、候选取消，幂等处理迟到结果 |
| `POST /tasks/{id}/revisions`、`POST /tasks/{id}/continue` | 后续配置修订。追加预算、变更验收与续跑作为同一命令 |
| `POST /tasks/{id}/trial-decision`、`POST /tasks/{id}/selections`、`POST /segments/{id}/{lock,unlock,regenerate}` | 试片决策、提交组合、手动锁与局部重抽 |
| `PUT /candidates/{id}/favorite`、`DELETE /candidates/{id}/favorite`、`POST /tasks/{id}/download-bundles` | 个人收藏和按清单打包已获授权的原片 |
| `POST /inbox/{id}/read` | 只改已读。处理业务命令成功后才解除对应待办 |
| `GET /agent/tasks/{id}/context`、`POST /agent/tasks/{id}/{segments,attempts,evaluations,memories,complete}` | 只接受绑定当前任务与回合的令牌，服务端逐项校验参数、预算、依赖、动作和状态 |

写入约定使用 `Authorization: Bearer <token>` 和 `Idempotency-Key`。相同主体、操作、资源、键及请求摘要返回原结果，内容变化返回 409。先鉴权再读取幂等收据，幂等命中优先于版本冲突。修改命令带 `If-Match`，旧版本返回 412 并附当前版本。重试整个批次复用一条命令收据和原 N 个 ID，不能在 N 条任务上写同一唯一键。

### 创建有限委托

`POST /v1/tasks/loop` 的示例使用数量目标。服务端从登录态派生团队和创建者。分镜目标改用 `goal.kind = storyboard`，附目标总时长和固定剧情。`project_id` 允许为 null。

```json
{
  "project_id": null,
  "agent_id": "aa000000-0000-4000-8000-000000000001",
  "goal": {"kind": "count", "target_count": 20},
  "creative_level": "L2",
  "trial_required": false,
  "budget": {"max_attempts_total": 100, "deadline_at": null},
  "acceptance": {"instructions": "人物一致，行走自然，画面不闪烁"},
  "generation": {
    "workflow_version_id": "11111111-1111-4111-8111-111111111111",
    "model_choice": "W6A8",
    "capability": "t2v",
    "inputs": {},
    "params": {"prompt": "古风人物在长廊行走", "duration_seconds": 15, "orientation": "portrait", "seed": "random"}
  }
}
```

创建成功返回 201 与 task_id、status、revision 和预算快照。`POST /v1/tasks/single` 使用相同 generation，加 project_id 和 count，成功返回 201、batch_id 和 task_ids。执行与验收异步进行。模型与工作流版本按任务锁定，新的验收要求独立版本化，不能修改历史实际执行参数。

### 原任务续跑

`POST /v1/tasks/{id}/continue`，携带 `If-Match: "7"` 与新的命令幂等键。用增量避免把 30 解释为新总额。

```json
{
  "additional_attempts": 30,
  "acceptance": {"instructions": "人物全程正脸，行走自然，动作连续"},
  "review_scope": "future_only",
  "reason": "增加正脸要求并补足剩余作品"
}
```

服务端验证任务可续跑、用户有额度权限且仍有可行工作，写修订、预算账和唯一唤醒事件。若仍受其他阻塞则拒绝整笔请求并指明原因。示例响应为 202，表示已接收。

```json
{
  "task_id": "bb000000-0000-4000-8000-000000000002",
  "revision": 8,
  "acceptance_version": 2,
  "status": "queued",
  "budget": {"limit": 130, "used": 100, "reserved": 0, "remaining": 30},
  "progress": {"goal": 20, "accepted": 17, "carried_from_previous_rules": 17, "missing": 3}
}
```

`review_scope` 必须显式传入。建议另一个值为 `available_history`，先复审再补缺。该默认行为仍待确认。新标准不会重写历史打分或解除手动锁定。

| 返回码 | 客户端动作 |
| --- | --- |
| 401 / 403 / 404 | 重新取得合法身份或停止。不可见资源统一返回 404，避免泄露存在性。 |
| 409 | 展示 `BUDGET_EXHAUSTED`、`SEGMENT_CAP`、`DEPENDENCY_PENDING`、`LOCKED`、`IDEMPOTENCY_CONFLICT` 或 `TASK_NOT_RUNNABLE` 的具体恢复入口。 |
| 412 / 422 | 重读最新修订，或定位不合法的字段、素材、流程组合和时长。 |
| 429 / 503 | 遵循 Retry-After，使用同一命令键退避重试。引擎提交结果未知时转对账。 |

统一错误对象含 code、message、trace_id、retryable 和获准返回的 details。日志中不记录完整私人对话、访问令牌或预签名 URL。
