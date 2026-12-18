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
