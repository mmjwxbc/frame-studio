"""Local multi-account prototype. Start with python server.py. No GPU or cloud calls."""
import json, os, sqlite3, time, hashlib, hmac, secrets
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import Literal
from fastapi import FastAPI, HTTPException, Request, Response, Depends
from fastapi.responses import FileResponse
from pydantic import BaseModel,Field,ConfigDict
from samples import projects,sample
import uvicorn, threading, agent, loop_policy, advisor
from contextlib import asynccontextmanager

@asynccontextmanager
async def lifespan(app):
    stop=threading.Event()
    worker=threading.Thread(target=agent.loop,args=(connect,stop),daemon=True)
    helper=threading.Thread(target=advisor.worker,args=(connect,stop),daemon=True) if advisor.enabled() else None
    worker.start()
    if helper:helper.start()
    try:yield
    finally:
        stop.set()
        worker.join(timeout=4)
        if helper:helper.join(timeout=3)

BASE=Path(__file__).resolve().parent
DATABASE=Path(os.environ.get('STUDIO_DB',BASE/'studio-v2.sqlite3'))
app=FastAPI(lifespan=lifespan,docs_url=None,redoc_url=None,openapi_url=None)
def today():
    return datetime.now(timezone(timedelta(hours=8))).date().isoformat()
def connect():
    c=sqlite3.connect(DATABASE,timeout=10,check_same_thread=False)
    c.row_factory=sqlite3.Row
    c.execute('PRAGMA foreign_keys=ON')
    return c
def setup():
    db=connect()
    db.execute("PRAGMA journal_mode=WAL")
    with db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS accounts(
          id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, salt BLOB NOT NULL, digest BLOB NOT NULL,
          rule TEXT NOT NULL, day TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions(
          token BLOB PRIMARY KEY, owner INTEGER NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS tasks(
          id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES accounts(id), project INTEGER NOT NULL,
          number INTEGER NOT NULL, payload TEXT NOT NULL, UNIQUE(owner, project, number));
        CREATE INDEX IF NOT EXISTS tasks_owner ON tasks(owner);
        """)
        agent.setup(db)
    db.close()
setup()
def conn():
    db=connect()
    try:
        with db: yield db
    finally:db.close()
def tokenkey(s):return hashlib.sha256(s.encode()).digest()
def password(p,salt):return hashlib.pbkdf2_hmac('sha256',p.encode(),salt,600000)
@app.middleware('http')
async def private_data(req:Request,call_next):
    if req.method=='POST' and req.headers.get('X-Studio')!='1':
        return Response(status_code=403)
    res=await call_next(req)
    res.headers['Cache-Control']='private, no-store'
    res.headers['X-Content-Type-Options']='nosniff'
    res.headers['X-Frame-Options']='DENY'
    return res
@app.get('/')
def home():return FileResponse(BASE/'index.html')
@app.get('/static/{name}')
def resource(name:str):
    if name not in {'style.css','app.js','icons.js','cup.png','products.png','agent.js','v2.css','workflow.js','engine.js','desk.js','loop.js','loop.css'}:raise HTTPException(404)
    return FileResponse(BASE/name)

class Model(BaseModel):
    model_config=ConfigDict(extra='forbid')
class Credentials(Model):
    name:str=Field(min_length=1,max_length=30)
    password:str=Field(min_length=8,max_length=128)
    example:int=Field(ge=0,le=2,default=0)
class Job(Model):
    project:int=Field(ge=0,le=4)
    scene:int=Field(ge=0,le=7)
    title:str=Field(min_length=1,max_length=48)
    prompt:str=Field(min_length=1,max_length=800)
    count:int=Field(ge=1,le=30)
    aspect:Literal['9:16','16:9','1:1']
    schedule:str=Field(max_length=64)
    max_tries:int=Field(ge=1,le=5)
class Rule(Model):
    project:int=Field(ge=0,le=4)
    low:int=Field(ge=1,le=98)
    high:int=Field(ge=2,le=99)
    limit:int=Field(ge=1,le=50)
    enabled:bool
class Operation(Model):
    note:str=Field(default='',max_length=400)
    op:Literal['pass','discard','redo','pause','resume','claim']
def insert(db,uid,item):
    tid=secrets.token_hex(12)
    db.execute('INSERT INTO tasks VALUES(?,?,?,?,?)',(tid,uid,item['project'],item['number'],json.dumps(item,ensure_ascii=False)))
def session(req:Request,db=Depends(conn,scope="function")):
    tok=tokenkey(req.cookies.get('studio_session',''))
    row=db.execute('SELECT owner FROM sessions WHERE token=? AND expires>?',(tok,int(time.time()))).fetchone()
    if row is None:raise HTTPException(401,'请登录')
    return row[0]
@app.post('/api/auth/{mode}')
def auth(mode:Literal['login','register'],credentials:Credentials,req:Request,res:Response,db=Depends(conn,scope="function")):
    name=credentials.name.strip()
    if not name:raise HTTPException(422,'请输入账号名称')
    if mode=='register':
        salt=secrets.token_bytes(16);data=sample(credentials.example)
        try:
            row=db.execute('INSERT INTO accounts(name,salt,digest,rule,day) VALUES(?,?,?,?,?)',
                (name,salt,password(credentials.password,salt),json.dumps(data['rule']),today()))
        except sqlite3.IntegrityError:raise HTTPException(409,'账号名称已被使用')
        uid=row.lastrowid
        for j in data['rows']:insert(db,uid,j)
    else:
        u=db.execute('SELECT * FROM accounts WHERE name=?',(name,)).fetchone()
        if u is None or not hmac.compare_digest(u['digest'],password(credentials.password,u['salt'])):
            raise HTTPException(401,'账号或密码不正确')
        uid=u['id']
    secret=secrets.token_urlsafe(32)
    db.execute('DELETE FROM sessions WHERE expires<=? OR token=?',(int(time.time()),tokenkey(req.cookies.get('studio_session',''))))
    db.execute('INSERT INTO sessions VALUES(?,?,?)',(tokenkey(secret),uid,int(time.time())+43200))
    res.set_cookie('studio_session',secret,httponly=True,samesite='strict',max_age=43200,secure=req.url.scheme=='https')
    return {'ok':True}
@app.post('/api/logout')
def logout(req:Request,res:Response,db=Depends(conn,scope="function")):
    db.execute('DELETE FROM sessions WHERE token=?',(tokenkey(req.cookies.get('studio_session','')),))
    res.delete_cookie('studio_session')
    return {'ok':True}
def private_row(db,uid,tid):
    task=db.execute('SELECT payload FROM tasks WHERE id=? AND owner=?',(tid,uid)).fetchone()
    if not task:raise HTTPException(404,'未找到该任务')
    return dict(id=tid,**json.loads(task[0]))
def read_rule(db,uid):
    a=db.execute('SELECT rule,day FROM accounts WHERE id=?',(uid,)).fetchone()
    rule=json.loads(a['rule'])
    if a['day']!=today():rule['used']=0
    return rule
@app.get('/api/state')
def state(uid=Depends(session),db=Depends(conn,scope="function")):
    db.execute('BEGIN')
    name=db.execute('SELECT name FROM accounts WHERE id=?',(uid,)).fetchone()[0]
    items=db.execute('SELECT id,payload FROM tasks WHERE owner=? ORDER BY rowid',(uid,))
    beat=db.execute("SELECT beat FROM runner WHERE slot=1").fetchone()[0]
    return dict(name=name,plans=agent.all_plans(db,uid),llm=agent.model_active(),advisor=advisor.enabled(),heartbeat=beat,rule=read_rule(db,uid),rows=[dict(id=j[0],**json.loads(j[1])) for j in items])
@app.get('/api/tasks/{tid}')
def detail(tid:str,uid=Depends(session),db=Depends(conn,scope="function")):return private_row(db,uid,tid)
@app.get('/api/tasks/{tid}/report')
def report(tid:str,uid=Depends(session),db=Depends(conn,scope="function")):
    data=private_row(db,uid,tid)
    return Response(json.dumps(data,ensure_ascii=False,indent=2),media_type='application/json',headers={'Content-Disposition':'attachment; filename="task-'+data['id']+'.json"'})
def batch(db,uid,values,count,source):
    starttime=values['schedule']
    mode='daily' if starttime.startswith('每天') else 'once' if starttime=='立即' else 'timed'
    cfg=dict(title=values['title'],scene=values['scene'],aspect=values['aspect'],prompt=values['prompt'],
        max_tries=values['max_tries'],mode=mode,limit=count,gate='auto',start=starttime[-5:] if mode=='daily' else '22:00',
        end='07:00',at=starttime.replace(' ','T') if mode=='timed' else '',low=6,high=12)
    try:cfg=agent.Spec.model_validate(cfg).checked()
    except ValueError:raise HTTPException(422,'请确认任务时间和画面说明')
    entry='agent' if source.startswith('Agent') else 'human'
    draft=agent.change(db,uid,'new',agent.Edit(spec=cfg,entry=entry))
    agent.change(db,uid,'start',agent.Edit(rev=draft['rev']),draft['id'])
@app.post('/api/tasks')
def create(job:Job,uid=Depends(session),db=Depends(conn,scope="function")):
    if not job.title.strip() or not job.prompt.strip():raise HTTPException(422,'请填写完整内容')
    if job.scene not in ([0,1,2] if job.project==0 else [projects[job.project][1]]):
        raise HTTPException(422,'素材与项目不匹配或授权已过期')
    db.execute('BEGIN IMMEDIATE')
    batch(db,uid,job.model_dump(exclude={'count'}),job.count,'人工排期')
    return {'added':job.count}
@app.post('/api/tasks/{tid}')
def action(tid:str,a:Operation,uid=Depends(session),db=Depends(conn,scope="function")):
    db.execute('BEGIN IMMEDIATE')
    j=private_row(db,uid,tid);j.pop('id')
    allowed={'discard':('review','discard'),'pass':('review','ok'),'redo':('review','wait'),'pause':('wait','pause'),'resume':('pause','wait'),'claim':('ok','ok')}
    before,after=allowed[a.op]
    if a.op=='discard' and not j.get('versions'):raise HTTPException(409,'只能舍弃待复核的 Loop 候选')
    if j['status']!=before or (a.op=='redo' and j['attempts']>=j['max_tries']) or (a.op=='claim' and j['claimed']):
        raise HTTPException(409,'任务状态已更新，请刷新')
    t=int(time.time())
    note={'discard':'已舍弃，不计入成片','pass':'人工验收通过','redo':'退回重做','pause':'已暂停单条','resume':'重新排队','claim':'已领用'}[a.op]
    if a.note.strip():note+=' · '+a.note.strip()
    j.setdefault('history',[]).append(dict(at=t,text=note))
    if a.op=='redo' and a.note.strip():j['repair']=a.note.strip()
    if not j.get('plan') and a.op in ('redo','resume'):
        cfg=agent.Spec(title=j['title'],scene=j['scene'],mode='once',limit=1,aspect=j['aspect'],max_tries=j['max_tries'],
                 gate='auto',start='22:00',end='07:00',low=6,high=12,prompt=j['prompt'])
        p=agent.change(db,uid,'new',agent.Edit(spec=cfg,entry='agent' if j['source'].startswith('Agent') else 'human'))
        p.update(status='running',started=t)
        agent.save(db,uid,p)
        j.update(plan=p['id'],order=1,byPlan=False)
    if j.get('plan'):
        p=agent.fetch(db,uid,j['plan'])
        if p['spec']['mode']=='loop':
            if a.op in ('redo','resume') and p['status'] in ('stopped','done'):
                raise HTTPException(409,'该 Loop 已结束，请新建计划')
            loop_policy.human(p,j,a.op,a.note.strip(),t,tid)
            if j.get('byPlan') and a.op=='resume':j['byPlan']=False
        if a.op in ('redo','resume') and p['status'] in ('done','stopped'):
            # One explicit retry uses a fresh, finite plan and cannot restart a continuous order.
            newpid=secrets.token_hex(12)
            once=dict(id=newpid,status='running',rev=1,spec=dict(p['spec'],mode='once',limit=1),created=t,started=t,last=0,
                     messages=[],events=[dict(at=t,text='应本人要求重新排队')],origin=p['origin'],entry=p['entry'])
            db.execute('INSERT INTO plans VALUES(?,?,?)',(newpid,uid,agent.enc(once)))
            j.update(plan=newpid,order=1,byPlan=False)
        elif a.op in ('redo','resume') and p['status']=='paused':
            if a.op=='resume':raise HTTPException(409,'请先恢复所属计划')
            after='pause';j['byPlan']=True
        agent.log(p,t,'第 '+str(j['order'])+' 条 · '+note)
        agent.save(db,uid,p)
    j['status']=after
    if a.op=='claim':j['claimed']=True
    if a.op=='redo':j['requeued']=True
    db.execute('UPDATE tasks SET payload=? WHERE owner=? AND id=?',(json.dumps(j,ensure_ascii=False),uid,tid))
    return {'ok':True}
@app.post('/api/rules/{op}')
def rules(op:Literal['save','dispatch'],r:Rule,uid=Depends(session),db=Depends(conn,scope="function")):
    if r.high<=r.low:raise HTTPException(422,'目标必须大于触发值')
    db.execute('BEGIN IMMEDIATE')
    rule=dict(**r.model_dump(),used=read_rule(db,uid)['used'])
    n=0
    if op=='dispatch' and r.enabled:
        group=[json.loads(i[0]) for i in db.execute('SELECT payload FROM tasks WHERE owner=? AND project=?',(uid,r.project))]
        good=sum(j['status']=='ok' and not j['claimed'] for j in group)
        held=sum(j['status'] not in ('ok','discard') for j in group)
        if good<r.low:n=max(0,min(r.limit-rule['used'],r.high-good-held))
        if n:
            batch(db,uid,dict(project=r.project,scene=projects[r.project][1],title='库存补片',prompt='保持商品一致，采用不同镜头。',max_tries=3,schedule='立即',aspect='9:16'),n,'Agent 补片')
            rule['used']+=n
    db.execute('UPDATE accounts SET rule=?,day=? WHERE id=?',(json.dumps(rule),today(),uid))
    return {'added':n}
@app.post('/api/agent/interpret')
def model(request:agent.Interpret,uid=Depends(session)):
    return agent.interpret(request)
@app.post('/api/plans')
def new_plan(data:agent.Edit,uid=Depends(session),db=Depends(conn,scope="function")):
    return agent.change(db,uid,'new',data)
@app.get('/api/plans/{pid}')
def get_plan(pid:str,uid=Depends(session),db=Depends(conn,scope="function")):
    return agent.fetch(db,uid,pid)
@app.post('/api/plans/{pid}/{op}')
def plan_action(pid:str,op:Literal['edit','check','talk','start','pause','resume','stop'],data:agent.Edit,uid=Depends(session),db=Depends(conn,scope="function")):
    return agent.change(db,uid,op,data,pid)
if __name__=='__main__':
    uvicorn.run(app,host='127.0.0.1',port=int(os.environ.get('STUDIO_PORT','8793')))
