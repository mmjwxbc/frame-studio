-- Frame Studio v2.1 / PostgreSQL 16
-- 仅在全新临时库中核对核心事务。不是 Supabase 迁移，不面向浏览器或 Agent。
-- 范围为视频计次、公平领取与原任务追加。权限、RLS、工作流校验、引擎槽位、
-- 上下文、分镜版本、复审和真实资产等完整设计见同目录 data-api.md。
-- 使用默认 READ COMMITTED，每次服务调用一个短事务。所有函数为 invoker 权限。
BEGIN;
CREATE SCHEMA frame_review;
REVOKE ALL ON SCHEMA frame_review FROM PUBLIC;
SET LOCAL search_path = frame_review, pg_catalog;

CREATE TABLE tasks (
    id uuid PRIMARY KEY,
    team_id uuid NOT NULL,
    project_id uuid,
    created_by uuid NOT NULL,
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    status text NOT NULL CHECK (status IN
       ('queued','running','paused','waiting_action','partial','completed','expired','failed','stopped')),
    max_attempts_total integer NOT NULL CHECK (max_attempts_total > 0),
    attempts_used integer NOT NULL DEFAULT 0,
    deadline_at timestamptz,
    CHECK (attempts_used BETWEEN 0 AND max_attempts_total),
    UNIQUE (id, team_id, created_by)
);

CREATE TABLE task_segments (
    id uuid PRIMARY KEY,
    task_id uuid NOT NULL REFERENCES tasks(id),
    segment_max_attempts integer NOT NULL CHECK (segment_max_attempts > 0),
    attempts_used integer NOT NULL DEFAULT 0,
    last_attempt_no integer NOT NULL DEFAULT 0,
    ready boolean NOT NULL DEFAULT true,
    user_locked boolean NOT NULL DEFAULT false,
    CHECK (attempts_used BETWEEN 0 AND segment_max_attempts),
    CHECK (last_attempt_no >= attempts_used),
    UNIQUE (task_id, id)
);

CREATE TABLE user_queue_cursors (
    team_id uuid NOT NULL,
    user_id uuid NOT NULL,
    last_turn bigint NOT NULL DEFAULT 0,
    PRIMARY KEY (team_id, user_id)
);
CREATE SEQUENCE dispatch_turn;

CREATE TABLE task_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id uuid NOT NULL,
    task_id uuid NOT NULL,
    owner_user_id uuid NOT NULL,
    segment_id uuid NOT NULL,
    attempt_no integer NOT NULL CHECK (attempt_no > 0),
    idempotency_key text NOT NULL CHECK (length(idempotency_key) > 0),
    request_body jsonb NOT NULL,
    priority smallint NOT NULL CHECK (priority IN (0,10,20)),
    status text NOT NULL DEFAULT 'queued' CHECK (status IN
       ('queued','dispatched','running','storing','reconciling','succeeded','failed','voided','canceled')),
    enqueued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    lease_expires_at timestamptz,
    engine_job_id text,
    FOREIGN KEY (task_id, team_id, owner_user_id) REFERENCES tasks(id, team_id, created_by),
    FOREIGN KEY (task_id, segment_id) REFERENCES task_segments(task_id, id),
    UNIQUE (segment_id, attempt_no),
    UNIQUE (task_id, idempotency_key)
);
CREATE INDEX queue_head ON task_attempts (team_id, owner_user_id, priority, enqueued_at, id)
    WHERE status = 'queued';
CREATE INDEX inflight ON task_attempts (lease_expires_at)
    WHERE status IN ('dispatched','running','storing','reconciling');

CREATE TABLE budget_entries (
    task_id uuid NOT NULL REFERENCES tasks(id),
    command_key text NOT NULL CHECK (length(command_key) > 0),
    actor_id uuid NOT NULL,
    expected_revision integer NOT NULL,
    delta integer NOT NULL CHECK (delta > 0),
    new_limit integer NOT NULL,
    new_revision integer NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (task_id, command_key),
    UNIQUE (task_id, new_revision)
);

CREATE TABLE task_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    task_id uuid NOT NULL REFERENCES tasks(id),
    event_key text NOT NULL,
    event_type text NOT NULL,
    payload jsonb NOT NULL,
    processed_at timestamptz,
    UNIQUE (task_id, event_key)
);

-- 示例中 ready 代表已核验的依赖。生产事务还应锁定计划修订并校验授权和白名单。
-- 先锁任务再查重。相同请求即使已达上限也返回原 ID，不产生第二笔扣次。
CREATE FUNCTION reserve_attempt(p_task uuid, p_segment uuid, p_key text,
                                p_body jsonb, p_priority integer DEFAULT 20)
RETURNS uuid LANGUAGE plpgsql SET search_path = pg_catalog, frame_review AS $fn$
DECLARE
    t tasks%ROWTYPE;
    old task_attempts%ROWTYPE;
    n integer;
    out_id uuid;
BEGIN
    SELECT * INTO STRICT t FROM tasks WHERE id = p_task FOR UPDATE;
    SELECT * INTO old FROM task_attempts WHERE task_id = p_task AND idempotency_key = p_key;
    IF FOUND THEN
        IF old.segment_id IS DISTINCT FROM p_segment OR old.request_body IS DISTINCT FROM p_body
           OR old.priority IS DISTINCT FROM p_priority THEN
            RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
        END IF;
        RETURN old.id;
    END IF;
    IF t.status NOT IN ('queued','running') OR t.deadline_at <= clock_timestamp() THEN
        RAISE EXCEPTION 'TASK_NOT_RUNNABLE';
    END IF;
    UPDATE tasks SET attempts_used = attempts_used + 1
        WHERE id = p_task AND attempts_used < max_attempts_total;
    IF NOT FOUND THEN RAISE EXCEPTION 'BUDGET_EXHAUSTED'; END IF;
    UPDATE task_segments
        SET attempts_used = attempts_used + 1, last_attempt_no = last_attempt_no + 1
        WHERE id = p_segment AND task_id = p_task AND ready AND NOT user_locked
          AND attempts_used < segment_max_attempts
        RETURNING last_attempt_no INTO n;
    IF NOT FOUND THEN RAISE EXCEPTION 'SEGMENT_BLOCKED_OR_EXHAUSTED'; END IF;
    INSERT INTO user_queue_cursors(team_id, user_id) VALUES (t.team_id,t.created_by)
        ON CONFLICT DO NOTHING;
    INSERT INTO task_attempts(team_id,task_id,owner_user_id,segment_id,attempt_no,
                              idempotency_key,request_body,priority)
        VALUES (t.team_id,t.id,t.created_by,p_segment,n,p_key,p_body,p_priority)
        RETURNING id INTO out_id;
    RETURN out_id;
END
$fn$;

-- 只演示授权创建者、预算耗尽后的纯追加路径。额外验收版本与截止变更见文档。
-- 写收据、更新总额和唤醒必须一起提交。重放旧请求返回当时确认的总额。
CREATE FUNCTION extend_and_continue(p_task uuid, p_actor uuid, p_key text,
                                    p_revision integer, p_delta integer)
RETURNS integer LANGUAGE plpgsql SET search_path = pg_catalog, frame_review AS $fn$
DECLARE
    t tasks%ROWTYPE;
    entry budget_entries%ROWTYPE;
BEGIN
    SELECT * INTO STRICT t FROM tasks WHERE id = p_task AND created_by = p_actor FOR UPDATE;
    SELECT * INTO entry FROM budget_entries WHERE task_id = p_task AND command_key = p_key;
    IF FOUND THEN
        IF entry.delta IS DISTINCT FROM p_delta OR entry.expected_revision IS DISTINCT FROM p_revision
           OR entry.actor_id IS DISTINCT FROM p_actor THEN
            RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
        END IF;
        RETURN entry.new_limit;
    END IF;
    IF t.revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'STALE_REVISION'; END IF;
    IF p_delta IS NULL OR p_delta <= 0 OR t.status NOT IN ('partial','failed')
       OR t.attempts_used <> t.max_attempts_total OR t.deadline_at <= clock_timestamp()
       OR NOT EXISTS (SELECT 1 FROM task_segments WHERE task_id = p_task AND ready
                      AND NOT user_locked AND attempts_used < segment_max_attempts)
       OR EXISTS (SELECT 1 FROM task_attempts WHERE task_id = p_task
                  AND status IN ('queued','dispatched','running','storing','reconciling')) THEN
        RAISE EXCEPTION 'TASK_NOT_RUNNABLE';
    END IF;
    UPDATE tasks SET max_attempts_total = max_attempts_total + p_delta,
        revision = revision + 1, status = 'queued' WHERE id = p_task RETURNING * INTO t;
    INSERT INTO budget_entries(task_id,command_key,actor_id,expected_revision,delta,new_limit,new_revision)
        VALUES (p_task,p_key,p_actor,p_revision,p_delta,t.max_attempts_total,t.revision);
    INSERT INTO task_events(task_id,event_key,event_type,payload)
        VALUES (p_task,'continue/' || p_key,'task_resumed',jsonb_build_object('revision',t.revision));
    RETURN t.max_attempts_total;
END
$fn$;

-- 调用者已获得一个空闲引擎槽位。此例假设所有任务兼容同一类设备、同一额度档。
-- 每次只领一条。先锁实体游标，跳过被占用的用户。最后再检查任务、段和尝试。
CREATE VIEW ready_attempts AS
SELECT a.*, c.last_turn
  FROM task_attempts a
  JOIN tasks t ON t.id = a.task_id
  JOIN task_segments s ON s.id = a.segment_id AND s.task_id = t.id
  JOIN user_queue_cursors c ON c.team_id = a.team_id AND c.user_id = a.owner_user_id
 WHERE a.status = 'queued' AND t.status IN ('queued','running')
   AND (t.deadline_at IS NULL OR t.deadline_at > clock_timestamp())
   AND s.ready AND NOT s.user_locked;

CREATE FUNCTION claim_one() RETURNS uuid LANGUAGE plpgsql
SET search_path = pg_catalog, frame_review AS $fn$
DECLARE
    u user_queue_cursors%ROWTYPE;
    picked uuid;
BEGIN
    FOR u IN
        SELECT c.* FROM user_queue_cursors c
        WHERE EXISTS (SELECT 1 FROM ready_attempts q
                      WHERE q.team_id = c.team_id AND q.owner_user_id = c.user_id)
        ORDER BY c.last_turn, c.team_id, c.user_id
        FOR UPDATE OF c SKIP LOCKED
    LOOP
        SELECT q.id INTO picked FROM ready_attempts q
        WHERE q.team_id = u.team_id AND q.owner_user_id = u.user_id
        ORDER BY q.priority, q.enqueued_at, q.id
        LIMIT 1 FOR UPDATE SKIP LOCKED;
        IF picked IS NULL THEN CONTINUE; END IF;
        UPDATE task_attempts SET status = 'dispatched',
            lease_expires_at = clock_timestamp() + interval '5 minutes'
            WHERE id = picked AND status = 'queued';
        IF NOT FOUND THEN CONTINUE; END IF;
        UPDATE user_queue_cursors SET last_turn = nextval('frame_review.dispatch_turn')
            WHERE team_id = u.team_id AND user_id = u.user_id;
        RETURN picked;
    END LOOP;
    RETURN NULL;
END
$fn$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA frame_review FROM PUBLIC;
COMMIT;
