# 三层架构与执行可靠性

[方案总览](README.md) · [数据契约](data-api.md) · [部署与验收](delivery.md)

## 1. 拓扑和信任边界

```mermaid
flowchart TB
    subgraph web["入口层 · React 19 / Vite"]
      C["人工创作与项目素材"] --> UI["共享任务客户端"]
      H["对话与 Personal Agents"] --> UI
      B["看板 / Inbox / 选片"] --> UI
    end
    subgraph middle["服务层 · 独立于 GPU 主机"]
      AU["Supabase Auth"]
      REST["PostgREST 受权视图 / Realtime"]
      API["FastAPI 核心写操作与 Tool API"]
      DB[("Supabase PostgreSQL")]
      AG["事件监听与沙箱管理"]
      BOX["单任务沙箱 · Codex + Skills"]
      LL["Bifrost 统一网关"]
      W["公平调度 / 对账 / 转存"]
      AD["工作流编译与引擎适配"]
      ST[("私有对象存储")]
    end
    subgraph engine["执行层 · 受控网络"]
      MOCK["Mock ComfyUI"]
      GPU["AutoDL · ComfyUI / GPU TTS"]
    end
    UI --> AU
    UI -->|携带 JWT 查询| REST
    REST <--> DB
    UI -->|提交命令| API
    API <--> DB
    UI <-->|短时签名上传下载| ST
    DB -->|任务事件| AG
    AG --> BOX
    BOX -->|短时任务凭据| API
    BOX -->|受限模型请求| LL
    DB <--> W
    W --> AD
    AD --> MOCK
    AD --> GPU
    W <-->|产物校验与登记| ST
```

- 使用一套 Supabase 的 Auth、PostgreSQL、PostgREST、Storage 和 Realtime。普通页面从有行级保护的只读投影取数。核心写入、授权、签发文件地址和 Agent 工具统一经过 FastAPI。Realtime 只提示刷新，断线按游标重读。
- Web、Agent 和未来的外部客户端共用领域服务。首版入口为 Web。外部本地 MCP 延后。沙箱内的工具客户端只访问受控 HTTP 接口。
- 单仓建议保留现有原型，在实施阶段新增 `apps/web`、`apps/api`、`packages/contracts`、`packages/sandbox-skills` 和 `supabase/migrations`。Python 3.12、FastAPI、Pydantic v2、SQLAlchemy 2 / asyncpg。API、调度、事件监听、清理可共用镜像分进程运行。持久工作队列落 PostgreSQL，首版无需额外消息服务。
- 复用[现成组件](../../prototypes/generation-ui/src/generation/)和[依赖清单](../../prototypes/generation-ui/package.json)里的 react-dropzone、react-easy-crop、Radix Slider、Lucide。Kivo 提供布局参考，不引入 Next.js 运行栈。

## 2. 长任务如何在无人值守时继续

```mermaid
sequenceDiagram
    participant U as 用户
    participant A as FastAPI
    participant D as PostgreSQL
    participant R as 沙箱管理器
    participant C as 任务内 Codex
    participant W as GPU Worker
    U->>A: 选择 Agent 与目标，创建有限任务
    A->>D: 同事务保存任务、配置快照和启动事件
    R->>D: 领取事件并锁定任务执行权
    R->>C: 恢复会话、工作区和任务记忆
    C->>A: 按白名单提议下一次尝试
    A->>D: 去重、预扣、入队
    C->>R: 保存检查点并释放运行资源
    W->>D: 领取一条任务，保存派发意图
    W->>W: 执行引擎调用，校验对象存储结果
    W->>D: 产物、状态和完成事件一次提交
    R->>C: 唤醒原任务验收
    C->>A: 提交证据与后续决定
    A->>D: 记录结果，决定继续、等待或结束
    D-->>U: 刷新看板和 Inbox
```

**Agent 身份与进程分开管理。** 一个 Personal Agent 允许并行承担多个任务。对话只保存来源关联和用户同意交给任务的摘要。每个长任务绑定一个执行线程、一个工作区和一个快照链。普通对话用用户身份提交明确的管理指令，不能借一个任务的令牌控制另一个任务。

1. 任务变更与 `task_events` 写入同一事务。监听器使用短轮询或数据库通知快速发现新事件，重启扫描未确认记录。按任务合并可并发到达的通知，保留每条业务事件。
2. 每个任务一次仅一个决策回合。领取时增加 `lease_epoch`，续租和写回都校验 epoch。过期执行者的迟到决定被拒绝。事件按至少一次投递设计，工具调用使用稳定动作键，不能以本次进程 ID 去重。
3. 运行前重查团队、项目权限与状态，签发绑定任务、用户、动作、期限的短期凭据。按需注入 L1 证据、L2 进度、预算、当前选片、已锁项与上次动作结果。生成、验收和收尾由同一 Agent 执行。
4. 关键结果先提交服务端，再持久化游标并确认事件。若进程在提交和确认之间中断，重放时复用原动作结果。等待引擎、人工或预算时暂停沙箱。快照不可用时从服务端清单与受权文件恢复，不重放已提交的生成。
5. 使用[Codex](https://github.com/openai/codex) SDK 或 app-server 作为首个 Harness 实现。封装 create、resume、run、interrupt、checkpoint、close，持久化原生线程 ID 和运行时版本。其他 CLI 可后续评估 [acpx](https://github.com/openclaw/acpx)。不引入 Agent 间消息总线或另一个调度平台。

## 3. 沙箱、模型网关与验收

| 组件 | 首版选择和限制 |
| --- | --- |
| 隔离运行 | 优先验证 [CubeSandbox](https://github.com/TencentCloud/CubeSandbox) 的 KVM 快照。上线前检查 Linux 主机虚拟化能力。无 KVM 时评估 Docker + gVisor，保存文件、线程 ID 与任务检查点后冷启动，不承诺内存级恢复。 |
| 沙箱运行权限 | 可写代码和运行 FFmpeg、ffprobe、Python 脚本。隔离文件系统、CPU、内存、进程、临时盘与出口。禁止宿主套接字、数据库凭据、其他任务目录和 ComfyUI 直连。任务资产通过限定对象与有效期的授权拉取。 |
| 统一网关 | 平台管理员维护 [Bifrost](https://github.com/maximhq/bifrost) 的供应商、密钥、路由、模型权限和速率。沙箱只持短期代理身份。先验证 Codex 所需 Responses 流式事件、工具调用、取消与错误回传，失败显式报错。 |
| 缓存 | 固定稳定前缀的顺序、版本和工具 Schema，把当轮结果及预算放在尾部。按租户、模型、路由统计可缓存输入与实际缓存 Token，避免跨租户复用。工具副作用、授权和动态验收结论不做语义缓存。 |
| 质检 | ffprobe 查时长、帧率、音轨与可解码性，FFmpeg 抽时间网格和转场帧。VLM 对照原始要求和参考资产，返回问题时间点、证据、置信度和修改建议。证据不足时加密抽帧或请求人工判定。 |
| Skill | 固定可用版本，允许在任务沙箱临时编写检查脚本。由平台校验返回结构与动作权限。不得自行改验收标准、上限、模型或发布团队技能。 |

主模型和 VLM 走统一网关。工作流生成模型由用户另选，两者的路由、费用和权限分别记录。快照前撤销或隔离短期凭据，恢复后重新鉴权。

## 4. 有限预算和单卡公平调度

**三个时点分开**。请求入队预占一次，确认实际执行后视为已消耗，质量不达标照常计入。剩余 = 上限 − 已执行 − 未结预占。SQL 中 `attempts_used` 合并后两项。视频次数、TTS 作业、GPU 秒、LLM/VLM Token 和存储分别记账。只有后端有证据证明未执行，才允许一次性作废并释放预占。重新查询、下载、复审不会自行产生新视频次数。

| 阶段 | 同一短事务内完成的工作 |
| --- | --- |
| 入队 | 先按主体、命令和业务键查幂等收据。锁任务后再查，校验状态、授权、截止、当前修订、依赖、段上限和全局上限。原子预扣并插入尝试，任何失败整笔回滚。 |
| 调度 | 先获得可用引擎槽位，再从有就绪任务的创建者中按最近获配顺序轮转。锁游标和一条就绪作业，记录租约、派发标识并前移游标。提交后才调用 GPU。 |
| 收尾 | 校验作业身份、产物哈希及文件大小，同事务登记素材版本、尝试结果、用量和唤醒事件。重复回调只返回已有结果。 |
| 续跑 | 锁原任务，校验操作者和版本，写预算增量账本、验收版本和恢复事件。旧尝试号单调递增，不用可退款计数生成序号。 |

队列键取 `created_by`，不同 Agent、项目、批次和协作者均不能帮同一用户占多个轮次。用户内优先级建议人工试片 0、人工批量 10、托管 20，同级先到先服务，长等候作业按等待时间提级。每日 GPU 秒额度是竞争软限制，空闲时可借用。多人同时等待时超额用户降低获配权重并保留最低轮次。任务次数上限独立强制执行。

例如甲同时提交 4 条，乙有 2 条，都已就绪且额度相同时，顺序为甲1、乙1、甲2、乙2、甲3、甲4。一个创建者空队列、暂停、依赖未就绪或不兼容当前槽位时跳过。单张 4090 初始只开放一个渲染槽，预处理和 CPU 验收可并行。不要把整批请求预先灌入 ComfyUI。

## 5. 工作流、模型关联和引擎升级

| 边界 | 输入与输出 | 变更策略 |
| --- | --- | --- |
| Workflow Adapter | 把能力标识、标准输入和版本化绑定编译成独立 API 图，并识别产物 | 默认按键数组 Patch，特殊拓扑用受信插件。浏览器不传任意节点图 |
| 模型关联 | `workflow_version_id + model_choice` 定位模板、权重清单、哈希、加载器和精度 | 不另建可自由组合的业务模型表。平台维护文件和兼容矩阵，用户只能选已发布组合 |
| 环境管理 | 固定镜像、ComfyUI 提交、节点版本、量化依赖、CUDA、显存和 offload 策略 | 新版本在独立环境回放样例，验证后放量。旧任务固定旧清单，保留回退环境 |
| Engine Adapter | capabilities、validate、submit、status、cancel、outputs、cleanup | Mock 和真实引擎遵守同一契约。引擎无法确认原请求时必须报告未知 |

**发布**。团队管理员导入受控 API 图，声明能力、媒体槽、参数约束、节点依赖、输出规则和发布范围。静态校验后执行 dry-run。通过的版本冻结，撤销发布阻止新任务。遇到风险版本还要暂停相关派发。已有加载器支持量化格式时先配置验证，缺少算子或兼容加载器时在引擎插件侧补适配。

**样例编译**。把[现有面板输入](../../workflows/panel-example/example-task.json)映射到[绑定路径](../../workflows/panel-example/comfy-bindings.json)。标准化为 snake_case，把素材 ID 解析为不可变版本。H3 首尾帧示例分别写节点 5 与 16，节点 6 保留连线，`ref_images.ref_image_0` 为完整键。随机种子首次解析成具体整数，重发同一尝试不得改种子。裁切以原图和归一化矩形传递，由适配器换算像素后写裁切节点。样例图未配置裁切节点时拒绝裁切，不能静默忽略。输出强制使用平台分配的团队及尝试独占前缀。

```json
{
  "capability": "fl2v",
  "workflow_version_id": "11111111-1111-4111-8111-111111111111",
  "model_choice": "W6A8",
  "inputs": {
    "firstFrame": {"asset_version_id": "22222222-2222-4222-8222-222222222222", "crop_rect": null},
    "lastFrame": {"asset_version_id": "33333333-3333-4333-8333-333333333333", "crop_rect": null}
  },
  "params": {"prompt": "沿雨巷缓缓推近，保持伞面红色", "duration_seconds": 5, "orientation": "landscape", "seed": "random"}
}
```

24 fps 样例按 `17k + 5` 帧对齐，5、10、15 秒对应 124、243、362 帧。362 帧约 15.08 秒。UI 分列目标与实测，精确时长合同必须有可用的自动对齐能力，缺少时提交前说明限制。参见 [H3 样例边界](../../workflows/panel-example/README.md)。

## 6. 从未知状态恢复

| 情况 | 恢复策略 |
| --- | --- |
| POST 超时或返回 5xx | 保留预占，以平台派发号、引擎作业号、队列、历史和输出前缀核对。无法证实未执行时挂起并提醒，不自动退款或再次提交。 |
| Worker 重启 | 过期租约由对账器接管。已运行只查状态，已完成只补转存。确认从未被接收时才允许原尝试重派或作废，二者互斥。 |
| GPU 掉线或显存不足 | 暂停对应槽位或发布版本，隔离连续异常的输入组，健康组继续。不得擅自切换模型、工作流或降画质。 |
| 转存中断 | 写入独占对象键，核验长度、哈希和可读性后登记。相同对象重复上传先校验。提交成功后才删引擎临时文件，清理失败另行重试。 |
| 取消或暂停与完成同时到达 | 停止新派发。在途任务按引擎能力取消或结清，迟到结果归原尝试，不能重新打开任务或覆盖锁定片。 |
| 浏览器离线或沙箱崩溃 | 恢复事件游标与工作区。一次审片可以重试，借助动作键避免重复扣生成次数。 |
| 资产清理与收藏并发 | 先锁定资产生命周期记录，重查保护引用，再标记待删。正在删除时收藏需返回明确结果。物理删除成功才标为已清理。 |

[ComfyUI 提交和历史接口示例](https://github.com/Comfy-Org/ComfyUI/blob/c6350a836ef6d76b9456adc068da868fcbb69a97/server.py#L1153-L1237)支持传入 UUID。该版本的[队列和历史实现](https://github.com/Comfy-Org/ComfyUI/blob/c6350a836ef6d76b9456adc068da868fcbb69a97/execution.py#L1414-L1435)使用内存。能力探测必须按实际部署版本执行，不能将引擎 ID 当作跨重启去重保证。

## 7. 后续 30 秒口播能力

保留 v2 的音频优先路径。平台先调用获准的 GPU TTS，一次生成全段音频与时间戳，独立限额。Agent 按时间轴拆出有限镜头，独立段并行准备，连续段引用上一镜头的具体版本和衔接帧。验收后在沙箱用 FFmpeg 按口播时间对齐、合成、校验声画同步并归档。局部修复只重算受影响段。BGM、字幕和精确裁切依赖后续合成能力，不计入首版选片交付。
