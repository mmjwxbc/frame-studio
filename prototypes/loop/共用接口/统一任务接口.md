# 双入口的统一任务接口

## 谁在为谁做事

业务对象分为计划与任务。一个计划保存执行范围和目标，一个任务对应一条候选视频。一次性批次提交后预留全部条目。长期计划按空闲时段逐条创建，本轮达到上限就等待。生成重试沿用任务 ID，并增加尝试次数。

人工表单与对话最终都调用 `savePlan`。表单“提交并启动”直接顺序完成两步。对话先保存草稿，可继续对话或改表单，然后确认启动。委托生效后 Agent 在计划范围内自主派单，不逐条询问。调度器统一调用 `agent.newjob` 创建条目，按用户轮转，同一用户的计划按最近执行时间轮转。

`entry` 仅用于展示最初入口。来自表单的草稿转入对话会保留人工来源。它不代表权限、用户身份或可信的操作人审计。真实所有者从服务端会话读取，模型无法选择 owner。演示中模型只输出计划参数，宿主应用负责认证和工具调用。接入外部 Agent 时应另配受托身份、所有者绑定、有效期、预算及可撤销权限。当前没有外部服务账号授权。

## 同一份请求

服务端版本要求已登录的同源会话。所有 POST 携带 `X-Studio: 1` 与 `Content-Type: application/json`。不把会话交给模型。以下是 Agent 起草的示例，人工表单的 `entry` 取 `human`。每次新委托生成新的 request_id，重试同一次委托沿用原值。

```json
{
  "entry": "agent",
  "request_id": "example-coffee-001",
  "spec": {
    "title": "山野咖啡 · 晨光展示",
    "scene": 4,
    "mode": "always",
    "limit": 0,
    "aspect": "9:16",
    "max_tries": 3,
    "gate": "auto",
    "start": "22:00",
    "end": "07:00",
    "at": "",
    "low": 6,
    "high": 12,
    "prompt": "缓慢推近咖啡袋，保持轮廓和颜色，保留环境声。"
  }
}
```

| 操作 | 路径 | 约定 |
| --- | --- | --- |
| 生成字段建议 | POST /api/agent/interpret | 可选，message 和 spec，返回校验后的参数，不创建任务 |
| 创建计划 | POST /api/plans | 提交上方对象，返回 id、rev 与 draft 状态。request_id 在同一账号内去重 |
| 查看计划 | GET /api/plans/{id} | 返回本人计划、最近 60 条对话与 60 条事件 |
| 更新草稿 | POST /api/plans/{id}/edit | 传最新 rev 与完整 spec，可附 messages |
| 启动 | POST /api/plans/{id}/start | 传最新 rev，例如 `{"rev":1}`。服务端在事务中检查状态、校验参数并预留批次 |
| 暂停、恢复、结束 | POST /api/plans/{id}/{pause、resume 或 stop} | 每次使用最新 rev，旧版本返回 409 |
| 查询个人空间 | GET /api/state | 本人计划、条目、规则、调度心跳等 |
| 查看或导出条目 | GET /api/tasks/{id} 或 /api/tasks/{id}/report | 均要求当前会话拥有该任务 |
| 单条操作 | POST /api/tasks/{id} | `{"op":"redo","note":"降低侧光"}`，另有 pass、pause、resume、claim |

`always` 为全天，`day` 为自启动起计 24 小时，`night` 为每日时段，`daily` 每日定时，`once` 单批，`timed` 定时单批，`stock` 库存补片。limit 是新增条目数，持续模式可用 0 表示不限。max_tries 包含第一次。gate 为 auto 时疑点转本人，manual 时逐条本人复核。格式遵循 plan-schema.json。库存一次性派单和旧表单接口作为兼容入口保留，最终也进入同一个计划服务。

## 生产落地

在执行层把模拟器替换成持久任务 Worker。只读取服务端批准的工作流和素材版本。使用 attempt_id 和租约核对回调，按所有者、计划、条目和版本隔离候选与成片。每个版本都先做音画、时长与主体质检，疑点提交本人复核。保留原有计划、任务和验收 API，两个创建入口不需要各自维护生成逻辑。

## 双入口共用流程

```mermaid
flowchart TB
  H["人工创建 · 选择素材并填写参数"] --> SPEC["统一任务参数 spec"]
  A["Agent 对话 · 从委托中提取字段"] --> SPEC
  SPEC --> PLAN["POST /api/plans"]
  PLAN --> DRAFT["读取登录用户 · 校验参数 · 按请求编号去重"]
  DRAFT -->|修改草稿| EDIT["人工编辑或 Agent 调整"]
  EDIT -->|提交最新版本| DRAFT
  DRAFT -->|人工提交或确认委托| START["POST /api/plans/{id}/start"]
  START --> SCHED["后台调度 · 检查运行窗口、上限与库存"]
  SCHED -->|满足条件| QUEUE["同一队列 · 按账号轮转"]
  QUEUE --> EXEC["生成与质检 · 原型使用模拟器"]
  EXEC --> CHECK{"验收结果"}
  CHECK -->|通过| READY["入本人可用库存"]
  CHECK -->|疑点或人工验收| REVIEW["提交本人复核"]
  CHECK -->|可重试| RETRY["保留任务编号 · 增加尝试次数"]
  REVIEW -->|通过| READY
  REVIEW -->|退回| RETRY
  RETRY -->|次数内| QUEUE
  RETRY -->|用尽| HOLD["等待人工处理"]
  READY -->|持续计划继续检查| SCHED
  SCHED -->|暂停、到期或完成| STOP["停止新增 · 保留在途任务与历史"]
```

## Loop 的统一接口

无论由人工还是 Agent 发起，只有 `entry` 的来源标签不同。下面的请求会开启一个长期任务的草稿，示例不限制总量和当日新增数。确认时按返回的 `id` 和最新 `rev` 调用启动接口。

```json
{
  "entry": "agent",
  "request_id": "loop-coffee-001",
  "spec": {
    "title": "山野咖啡 · 晨间特写",
    "mode": "loop",
    "scene": 4,
    "aspect": "9:16",
    "prompt": "窗边晨光，缓慢推近咖啡袋，保持包装和颜色一致。",
    "check_seconds": 30,
    "score_target": 85,
    "max_tries": 3,
    "goal": 0,
    "limit": 0,
    "gate": "auto",
    "on_review": "continue",
    "start": "22:00",
    "end": "07:00",
    "low": 6,
    "high": 12
  }
}
```

| 字段 | 范围和行为 |
| --- | --- |
| `mode` | `loop` 对应持续检查并迭代。与普通全天、时段、库存模式互斥，沿用共同结构里的时段和库存字段，但该模式不使用这些字段 |
| `check_seconds` | 5 至 86400 秒，默认 30。定时检查外，生成、人工决策、恢复等事件触发提前核对 |
| `score_target` | 1 至 100，默认 85。三项中的最低分必须达标才能自动入库 |
| `max_tries` | 1 至 5，含首次和人工退回。重做沿用同一条目标识 |
| `goal` | 0 至 5000 条，默认 0，表示持续到用户停止。正数表示累计入库目标 |
| `limit` | 0 至 500 条，0 不限。按北京时间自然日统计本计划首次新增条目。重做不占第二个名额 |
| `gate` | `auto` 达标入库，低分则调整重做，次数用尽后转人工。`manual` 逐版人工验收 |
| `on_review` | `hold` 默认等待复核。`continue` 有剩余名额就继续下一条。目标为正且已入库加待复核达到目标时只处理存量 |

- 运行中的 Loop 可调用 `POST /api/plans/{id}/check`，传 `{"rev":2}`。手动检查会更新版本号，返回对应的计划，调度器在下一次可用时分配执行位置。定时检查不增加控制操作的版本号。用户操作需使用最新版本，已过期的请求返回 409。
- `GET /api/plans/{id}` 的 `watch` 含 `checks`、`checked`、`next_at`、`reason`、`versions` 和 `inherited`。时间使用 Unix 秒，0 表示尚未排期或需立即重查。`baseline` 是当前可复用的三项镜头约束档位。`pending` 仅在等待可选模型建议时存在。
- `GET /api/tasks/{id}` 的 `versions` 按时间追加。每版保留尝试编号、提示词、三项分数、最低分及对应项、判断理由、建议和决策。`metrics` 的顺序为主体一致性、运镜稳定性、曝光稳定性。`weak` 从 0 开始。模型补充写入 `advice`，只影响下一版。
- `POST /api/tasks/{id}` 支持 `{"op":"pass"}`、`{"op":"redo","note":"减弱侧光"}` 和 `{"op":"discard","note":"包装变形"}`。舍弃仅对待复核的 Loop 条目生效。操作写到该版本的 `human`、`human_at` 和 `note` 字段。已结束的 Loop 不自动重新启动。历史复核结果不会覆盖较新条目已通过的镜头约束。
- 模拟器在一个 SQLite 写事务内完成检查与派单，单卡同时执行一个版本。模型调用在事务之外，返回结果需匹配原账号、计划、条目、尝试次数和未过期请求。部署说明见 README。

### Loop 反馈流程

```mermaid
flowchart TB
  H["人工设置 Loop"] --> API["统一计划服务 · POST /api/plans"]
  C["Agent 提取目标和边界"] --> API
  API --> START["提交或确认 · POST /api/plans/{id}/start"]
  START --> W["后台定时检查 · 出片或复核后立即重查"]
  W --> Q{"计划与当前条目"}
  Q -->|暂停或结束| X["停止派发 · 保留已有版本"]
  Q -->|达到目标| ENDPOINT["计划完成"]
  Q -->|已有在途或额度不足| WAIT["等待条件变化或下次检查"]
  WAIT --> W
  Q -->|允许新增或重做| S["同一队列 · 账号轮转 · 单卡串行"]
  S --> G["生成候选版 · 记录本次提示词"]
  G --> J{"三项最低分和验收策略"}
  J -->|自动验收且达标| OK["入库 · 下一条继承已通过的镜头约束"]
  OK --> W
  J -->|低分且有余次| ADJUST["调整最低分项 · 可选异步模型建议"]
  ADJUST -->|沿用条目编号| W
  J -->|次数耗尽或指定人工| HUMAN["个人复核台 · 释放显卡"]
  HUMAN -->|允许并行且目标有余量| W
  HUMAN -->|确认通过| OK
  HUMAN -->|退回且有余次| EDIT["保存人工意见 · 只修正当前条目"]
  EDIT --> W
  HUMAN -->|舍弃| W
  classDef main fill:#f1edff,stroke:#aa99eb,color:#452689
  classDef success fill:#e8f9ef,stroke:#57b590,color:#155741
  classDef attention fill:#fff5e1,stroke:#dfaf51,color:#804618
  class API,W,S,ADJUST main
  class OK,ENDPOINT success
  class J,HUMAN attention
```
