"""Rule-based Loop supervisor. No model, filesystem, clock or network side effects."""
AXES = ("主体一致性", "运镜稳定性", "曝光稳定性")
FIXES = (
    ("锁定主体轮廓与比例", "固定主体朝向，避免遮挡和轮廓拉伸"),
    ("减小运镜幅度，保持匀速", "锁定机位，去除快速横移与抖动"),
    ("柔化侧光，锁定曝光", "使用恒定柔光，避免高光闪烁"),
)
# Deterministic observations for a demo. Production should measure the actual artifact.
BASE = ((81, 72, 94), (89, 84, 79), (70, 85, 84), (83, 69, 78))
def new_watch():
    return dict(checks=0, checked=0, next_at=0, reason="等待首次检查",
                baseline=[0,0,0], inherited=0, versions=0)

def inspect(p, items, now, day):
    """Reconcile one plan. Caller owns the SQLite write transaction and account filter."""
    w, c = p["watch"], p["spec"]
    if p["status"] != "running" or w["next_at"] > now:
        return False
    own = [j for j in items if j.get("plan") == p["id"]]
    state = {j["status"] for j in own}
    count = sum(j["status"]=="ok" for j in own)
    if c["goal"] and count >= c["goal"]:
        p.update(status="done", rev=p["rev"]+1)
        why = "已达到入库目标"
    elif "run" in state:
        why = "正在生成"
    elif "pause" in state:
        why = "等待恢复单条"
    elif w.get("pending") and "wait" in state:
        why = "Agent 正在调整"
    elif "wait" in state:
        why = "继续重做"
    elif "review" in state and (c.get("on_review")!="continue" or
          (c["goal"] and count+sum(j["status"]=="review" for j in own)>=c["goal"])):
        why = "等待人工复核"
    elif c["limit"] and sum(j.get("day")==day for j in own) >= c["limit"]:
        why = "今日额度已用完"
    else:
        why = "可派单"
    w.update(checked=now, next_at=now+c["check_seconds"] if p["status"]=="running" else 0,
             reason=why, checks=w["checks"]+1)
    return True

def begin(p,j):
    """Freeze the prompt actually used for this version. Never stack old prompt text."""
    w = p["watch"]
    if "versions" not in j:
        j.update(versions=[], inherited=w["inherited"], adjustments=w["baseline"].copy())
    elif j["versions"]:
        last=j["versions"][-1]
        if last["score"] < p["spec"]["score_target"]:
            j["adjustments"][last["weak"]] = min(2,j["adjustments"][last["weak"]]+1)
    parts=[FIXES[i][level-1] for i,level in enumerate(j["adjustments"]) if level]
    j["prompt"]=p["spec"]["prompt"]+(" 镜头约束 · "+"。".join(parts)+"。" if parts else "")
    if j.get("next_hint"):
        j["prompt"]+=" 运镜补充 · "+j.pop("next_hint")
    if j.get("repair"):
        j["prompt"]+=" 人工意见 · "+j["repair"]

def approve(p,j):
    """Only accept reusable camera settings from an approved item of this plan."""
    if j["order"]<p["watch"]["inherited"]:
        return
    p["watch"].update(baseline=j["adjustments"].copy(),inherited=j["order"])

def evaluate(p,j,t):
    """Replace metrics with measured observations when a video QA worker is connected."""
    w,c=p["watch"],p["spec"]
    scores=[min(97,value+level*14) for value,level in zip(BASE[(j["order"]-1)%4],j["adjustments"])]
    score=min(scores)
    weak=scores.index(score)
    below=score<c["score_target"]
    adjustment=FIXES[weak][min(1,j["adjustments"][weak])]
    if c["gate"]=="manual" or (below and j["attempts"]>=j["max_tries"]):
        state="review"
        action="等待逐条复核" if c["gate"]=="manual" else "次数用完，转人工"
    elif below:
        state="wait"
        action="调整后重做"
    else:
        state="ok"
        action="通过并入库"
        approve(p,j)
    proposal=adjustment if below else ("复核通过后沿用镜头约束" if state=="review" else "下一条沿用本版镜头约束")
    reason=AXES[weak]+"低于目标" if below else "三项均达标"
    w.update(versions=w["versions"]+1,next_at=0)
    record=dict(at=t, attempt=j["attempts"], score=score, metrics=scores, weak=weak,
                reason=reason, suggestion=proposal, action=action, outcome=state, prompt=j["prompt"])
    j["versions"].append(record)
    return state, f'V{j["attempts"]} · {score} 分 · {reason} · {action}'

def human(p,j,op,note,t,tid):
    if op=="pause" and p["watch"].get("pending",{}).get("job")==tid:
        p["watch"].pop("pending",None)
    if op in ("pass","redo","discard"):
        j["versions"][-1].update(human=op,note=note,human_at=t)
    if op=="pass":
        approve(p,j)
    if op=="redo":
        j["repair"]=note
    p["watch"]["next_at"]=0

