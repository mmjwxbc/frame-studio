"""Owner-scoped conversation, constrained plan tools and a durable single-slot simulator."""
import json, time, os, secrets, sqlite3, re, logging
from datetime import datetime, timezone, timedelta
from typing import Literal
from pydantic import BaseModel, Field, ConfigDict
from fastapi import HTTPException
from samples import projects
import httpx, loop_policy, advisor

CST=timezone(timedelta(hours=8))
STEPS=max(2,int(os.getenv('STUDIO_STEP','6')))
def stamp(t):return datetime.fromtimestamp(t,CST)
def local_day(t):return stamp(t).date().isoformat()
def enc(value):return json.dumps(value,ensure_ascii=False,separators=(',',':'))
def setup(db):
    db.executescript("""
      CREATE TABLE IF NOT EXISTS plans(
        id TEXT PRIMARY KEY,owner INTEGER NOT NULL REFERENCES accounts(id),body TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS by_user ON plans(owner);
      CREATE TABLE IF NOT EXISTS receipts(
        owner INTEGER NOT NULL REFERENCES accounts(id),request_id TEXT NOT NULL,pid TEXT NOT NULL REFERENCES plans(id),
        PRIMARY KEY(owner,request_id));
      CREATE TABLE IF NOT EXISTS runner(
        slot INTEGER PRIMARY KEY,job TEXT NOT NULL DEFAULT '',due INTEGER DEFAULT 0,
        owner INTEGER DEFAULT 0,prev INTEGER DEFAULT 0,beat INTEGER DEFAULT 0);
      INSERT OR IGNORE INTO runner(slot) VALUES(1);
    """)
class Model(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
class Spec(Model):
    title:str=Field(min_length=1,max_length=48)
    scene:Literal[0,1,2,4,5,6,7]
    mode:Literal['loop','always','day','night','stock','once','daily','timed']
    check_seconds:int=Field(default=30,ge=5,le=86400)
    on_review:Literal['hold','continue']='hold'
    score_target:int=Field(default=85,ge=1,le=100)
    goal:int=Field(default=0,ge=0,le=5000)
    limit:int=Field(ge=0,le=500)
    aspect:Literal['9:16','16:9','1:1']
    max_tries:int=Field(ge=1,le=5)
    gate:Literal['auto','manual']
    start:str=Field(pattern=r'^([01]\d|2[0-3]):[0-5]\d$')
    end:str=Field(pattern=r'^([01]\d|2[0-3]):[0-5]\d$')
    at:str=Field(default='',max_length=24)
    low:int=Field(ge=1,le=98)
    high:int=Field(ge=2,le=99)
    prompt:str=Field(min_length=1,max_length=800)
    def checked(self):
        if self.mode in ['once','daily','timed'] and not self.limit:raise HTTPException(422,'批量任务需填写数量')
        if self.mode=='stock' and self.low>=self.high:raise HTTPException(422,'目标库存要大于触发值')
        if self.mode=='night' and self.start==self.end:raise HTTPException(422,'请选择不同的起止时间')
        if self.mode=='timed':
            try:datetime.strptime(self.at,'%Y-%m-%dT%H:%M')
            except ValueError:raise HTTPException(422,'定时时间无效')
        return self.model_dump()
class Message(Model):
    role:Literal['user','assistant']
    text:str=Field(min_length=1,max_length=1400)
class Edit(Model):
    entry:Literal['human','agent']='agent'
    request_id:str=Field(default='',max_length=80)
    spec:Spec|None=None
    messages:list[Message]=Field(default_factory=list,max_length=4)
    rev:int=Field(default=0,ge=0)
class Interpret(Model):
    message:str=Field(min_length=1,max_length=800)
    spec:Spec
def model_active():return bool(os.getenv('STUDIO_LLM_URL') and os.getenv('STUDIO_LLM_MODEL'))
def interpret(request):
    if not model_active():raise HTTPException(503,'未配置语言模型')
    # The model only proposes fields on one draft. No tools, file paths, URLs or user IDs.
    system="""把用户对一条商品短片计划的描述转成 JSON 增量字段，回答只含 JSON 对象。未提及的字段省略。
可改字段 title,scene,mode,limit,aspect,max_tries,gate,start,end,low,high,prompt,check_seconds,score_target,goal,on_review。
持续检查并迭代、Loop 或自动优化时用 mode=loop，check_seconds 为检查周期秒数，score_target 为最低验收分，goal 为累计入库数，0 表示持续。limit 仅指每日新增上限。on_review=continue 为转人工后仍然继续下一条，hold 为等待复核。
scene 是素材序号 0 松绿随行杯，1 晨光窗边，2 山涧，4 咖啡，5 香氛，6 耳机，7 背包。mode 选 always(长期全天)、day(仅未来24小时)、night(每天时段)、once(单批)、stock(库存补片)、daily(每日定时)。limit 是每日或批次条数，明确不限时设0。gate 选 auto(疑点转人) 或 manual(每条人工)。aspect 仅9:16/16:9/1:1，start和end为HH:MM。max_tries含首次。prompt 仅写镜头、声音和验收要求。禁止声称已执行。"""
    body={'model':os.environ['STUDIO_LLM_MODEL'],'messages':[{'role':'system','content':system},
          {'role':'user','content':enc({'当前草稿':request.spec.model_dump(),'要求':request.message})}],
          'temperature':0,'max_tokens':600}
    key=os.getenv('STUDIO_LLM_KEY')
    try:
        res=httpx.post(os.environ['STUDIO_LLM_URL'],json=body,headers={'Authorization':'Bearer '+key} if key else {},timeout=12,follow_redirects=False)
        res.raise_for_status()
        content=res.json()['choices'][0]['message']['content']
        patch=json.loads(re.sub(r'^\s*```(?:json)?\s*|\s*```\s*$','',content))
        if not isinstance(patch,dict) or 'at' in patch or patch.get('mode')=='timed':raise ValueError()
        return Spec.model_validate({**request.spec.model_dump(),**patch}).checked()
    except Exception:raise HTTPException(502,'模型未返回可用计划，已改用本地解析')
def log(p,t,what):
    p['events']=([{'at':t,'text':what}]+p.get('events',[]))[:60]
def fetch(db,uid,pid):
    row=db.execute('SELECT body FROM plans WHERE owner=? AND id=?',(uid,pid)).fetchone()
    if not row:raise HTTPException(404,'未找到该对话')
    return json.loads(row[0])
def all_plans(db,uid):
    return [json.loads(i[0]) for i in db.execute('SELECT body FROM plans WHERE owner=? ORDER BY rowid DESC',(uid,))]
def save(db,uid,p):
    db.execute('UPDATE plans SET body=? WHERE owner=? AND id=?',(enc(p),uid,p['id']))
def tasks(db,uid):
    return [dict(id=r[0],**json.loads(r[1])) for r in db.execute('SELECT id,payload FROM tasks WHERE owner=? ORDER BY rowid',(uid,))]
def write_job(db,uid,j):
    db.execute('UPDATE tasks SET payload=? WHERE id=? AND owner=?',(enc({k:v for k,v in j.items() if k!='id'}),j['id'],uid))
def change(db,uid,op,req,pid='',now=None):
    t=int(time.time()) if now is None else now
    if not db.in_transaction:db.execute('BEGIN IMMEDIATE')
    if not pid:
        if req.request_id:
            receipt=db.execute('SELECT pid FROM receipts WHERE owner=? AND request_id=?',(uid,req.request_id)).fetchone()
            if receipt:return fetch(db,uid,receipt[0])
        if op!='new' or not req.spec:raise HTTPException(422,'请描述一个任务')
        pid=secrets.token_hex(12)
        p=dict(id=pid,status='draft',entry=req.entry,origin='人工创建' if req.entry=='human' else 'Agent 对话',rev=0,spec=req.spec.checked(),messages=[],events=[],created=t,started=0,last=0)
        db.execute('INSERT INTO plans VALUES(?,?,?)',(pid,uid,enc(p)))
        if req.request_id:db.execute('INSERT INTO receipts VALUES(?,?,?)',(uid,req.request_id,pid))
    else:
        p=fetch(db,uid,pid)
        if req.rev!=p['rev']:raise HTTPException(409,'计划已更新，请刷新后再试')
    old=p['status']
    allowed={'new':['draft'],'edit':['draft'],'talk':['draft','running','paused','stopped','done'],
             'check':['running'],'start':['draft'],'pause':['running'],'resume':['paused'],'stop':['running','paused']}
    if old not in allowed.get(op,[]):raise HTTPException(409,'当前计划状态不允许此操作')
    if req.spec:
        if op not in ('new','edit','start'):raise HTTPException(409,'运行中请另建计划')
        p['spec']=req.spec.checked()
    if op=='start':
        c=p['spec']
        if c['mode']=='timed' and c['at']<=stamp(t).strftime('%Y-%m-%dT%H:%M'):
            raise HTTPException(422,'定时已过，请更新启动时间')
        p.update(started=t,status='running')
        if c['mode']=='loop':
            p['watch']=loop_policy.new_watch()
        # Both entry points reserve finite batches through the exact same task factory.
        if c['mode'] in ('once','timed'):
            group=tasks(db,uid)
            for _ in range(c['limit']):
                j=newjob(db,uid,p,group,t)
                j.update(status='wait',schedule=c['at'].replace('T',' ') if c['mode']=='timed' else '立即')
                j.pop('day',None)
                group.append(j);write_job(db,uid,j)
        log(p,t,'计划已启动，等待调度')
    if op=='check':
        if p['spec']['mode']!='loop':raise HTTPException(409,'仅 Loop 任务可立即检查')
        p['watch']['next_at']=0
        loop_policy.inspect(p,tasks(db,uid),t,local_day(t))
        log(p,t,'立即检查 · '+p['watch']['reason'])
    if op in ['pause','stop','resume']:
        if 'watch' in p:
            p['watch'].pop('pending',None)
            p['watch']['next_at']=0
        p['status']={'pause':'paused','resume':'running','stop':'stopped'}[op]
        log(p,t,{'pause':'已暂停，当前条完成后不再领单','stop':'已结束派单，保留任务和记录','resume':'已恢复调度'}[op])
        for j in tasks(db,uid):
            if j.get('plan')!=pid:continue
            if op=='resume' and j.get('byPlan'):
                j.update(status='wait',byPlan=False);write_job(db,uid,j)
            elif op!='resume' and j['status']=='wait':
                j.update(status='pause',byPlan=True);write_job(db,uid,j)
    p['rev']+=1
    p['messages']=(p['messages']+[dict(**m.model_dump(),at=t) for m in req.messages])[-60:]
    save(db,uid,p)
    return p
def project(c):return 0 if c['scene']<4 else c['scene']-3
def decision(p,items,t):
    c=p['spec'];m=c['mode'];cap=c['limit']
    own=[j for j in items if j.get('plan')==p['id']]
    if p['status']!='running':return ''
    if m=='loop':return p['watch']['reason']
    if m=='day' and t>=p['started']+86400:return '到达 24 小时终点'
    if any(j['status']=='run' for j in own):return '正在生成'
    hm=stamp(t).strftime('%H:%M')
    a,b=c['start'],c['end']
    if m=='night' and not (a<=hm<b if a<b else hm>=a or hm<b):return '等待时段'
    if m=='daily' and hm<a:return '等待时段'
    if m=='timed' and stamp(t).strftime('%Y-%m-%dT%H:%M')<c['at']:return '等待开始时间'
    if any(j['status']=='wait' for j in own):return '继续重做'
    if any(j['status']=='pause' for j in own) and m in ('once','timed'):return '有暂停条目'
    if m in ['once','timed']:
        if len(own)>=cap:return '批次已派完'
    elif cap and sum(j.get('day')==local_day(t) for j in own)>=cap:return '今日额度已用完'
    if m=='stock':
        group=[j for j in items if j['project']==project(c)]
        good=sum(j['status']=='ok' and not j['claimed'] for j in group)
        held=sum(j['status'] not in ('ok','discard') for j in group)
        if good+held>=c['high']:p['filling']=False
        elif good<c['low']:p['filling']=True
        if not p.get('filling'):return '库存已覆盖'
    return '可派单'
def ordinary_result(p,j):
        flag=j['order']%4
        if p['spec']['gate']=='manual':state='review'
        elif flag==3 and j['attempts']==1 and j['max_tries']>1:state='wait'
        elif flag in [2,3] and j['attempts']==1:state='review'
        else:state='ok'
        if state=='wait' and p['status']!='running':
            state='pause';j['byPlan']=True
        info={'ok':'质检通过，已入库','review':'等待本人复核','wait':'运镜不稳，缩小幅度重试','pause':'暂停重试'}[state]
        return state,info

def finish(db,slot,t):
    uid=slot['owner']
    r=db.execute('SELECT payload FROM tasks WHERE id=? AND owner=?',(slot['job'],uid)).fetchone()
    if r:
        j=dict(id=slot['job'],**json.loads(r[0]));p=fetch(db,uid,j['plan'])
        if p['spec']['mode']=='loop':
            state,info=loop_policy.evaluate(p,j,t)
            if state=='wait':advisor.schedule(p,j,t)
            if state=='wait' and p['status']!='running':
                state='pause';j['byPlan']=True
                info+=' · 计划已暂停或结束'
        else:
            state,info=ordinary_result(p,j)
        j['history'].append({'at':t,'text':info})
        j.update(status=state,finished=t)
        log(p,t,'第 '+str(j['order'])+' 条 · '+info)
        write_job(db,uid,j);save(db,uid,p)
    db.execute("UPDATE runner SET job='',due=0 WHERE slot=1")
def newjob(db,uid,p,group,t):
    c=p['spec'];proj=project(c)
    n=max((j['number'] for j in group if j['project']==proj),default=0)+1
    order=1+sum(j.get('plan')==p['id'] for j in group)
    j=dict(id=secrets.token_hex(12),project=proj,scene=c['scene'],number=n,title=c['title'],prompt=c['prompt'],
         aspect=c['aspect'],max_tries=c['max_tries'],attempts=0,plan=p['id'],order=order,
         claimed=False,source=p['origin'],entry=p['entry'],schedule=stamp(t).strftime('%m/%d %H:%M'),day=local_day(t),created=t,history=[])
    db.execute('INSERT INTO tasks VALUES(?,?,?,?,?)',(j['id'],uid,proj,n,'{}'))
    return j
def tick(db,t=None):
    """Exactly one simulated execution across users. Commit before sleeping or returning."""
    t=int(time.time()) if t is None else t
    db.execute('BEGIN IMMEDIATE')
    slot=db.execute('SELECT * FROM runner WHERE slot=1').fetchone()
    db.execute('UPDATE runner SET beat=? WHERE slot=1',(t,))
    busy=bool(slot['job'] and slot['due']>t)
    if slot['job'] and not busy:finish(db,slot,t)
    candidates={};groups={}
    for r in db.execute("SELECT owner,body FROM plans WHERE json_extract(body,'$.status')='running' ORDER BY rowid").fetchall():
        uid=r[0];p=json.loads(r[1])
        watching=p['spec']['mode']=='loop'
        if watching and 'pending' in p['watch']:
            w=p['watch']
            if t>=w['pending']['deadline'] or not advisor.enabled():
                w.pop('pending')
                w['next_at']=0
                log(p,t,'模型建议超时或已关闭，采用本地镜头约束')
        if busy and (not watching or p['watch']['next_at']>t):continue
        if uid not in groups:groups[uid]=tasks(db,uid)
        if watching:
            previous=p['watch']['reason']
            if loop_policy.inspect(p,groups[uid],t,local_day(t)):
                why=p['watch']['reason']
                if previous!=why:log(p,t,'Loop 检查 · '+why)
                save(db,uid,p)
            if p['status']!='running':continue
        if busy:continue
        previous=p.get('filling')
        reason=decision(p,groups[uid],t)
        if p.get('filling')!=previous:save(db,uid,p)
        if reason in ('到达 24 小时终点','批次已派完'):
            p.update(status='done',rev=p['rev']+1);log(p,t,reason);save(db,uid,p)
        elif reason in ('可派单','继续重做'):
            candidates.setdefault(uid,[]).append(p)
    if not candidates:return
    uid=min(candidates,key=lambda i:(i<=slot['prev'],i))
    p=min(candidates[uid],key=lambda v:v['last'])
    group=groups[uid]
    j=next((j for j in group if j.get('plan')==p['id'] and j['status']=='wait'),None)
    if not j:j=newjob(db,uid,p,group,t)
    if p['spec']['mode']=='loop':
        loop_policy.begin(p,j)
        p['watch']['reason']='正在生成'
    j.setdefault('day',local_day(t))
    j.update(status='run',attempts=j['attempts']+1,begin=t,due=t+STEPS*3,byPlan=False)
    note='第 '+str(j['order'])+' 条 · 开始第 '+str(j['attempts'])+' 次生成'
    j['history'].append(dict(at=t,text=note))
    write_job(db,uid,j)
    log(p,t,note);p['last']=t;save(db,uid,p)
    db.execute('UPDATE runner SET job=?,owner=?,due=?,prev=? WHERE slot=1',(j['id'],uid,j['due'],uid))
def loop(connect,stop):
    while not stop.is_set():
        db=connect()
        try:
            with db:tick(db)
        except Exception:logging.exception("Agent scheduler tick failed")
        finally:db.close()
        stop.wait(1)

