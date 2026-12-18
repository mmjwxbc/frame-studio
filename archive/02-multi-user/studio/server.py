"""Local multi-account prototype. Start with python server.py. No GPU or cloud calls."""
import json, os, sqlite3, time, hashlib, hmac, secrets
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import Literal
from fastapi import FastAPI, HTTPException, Request, Response, Depends
from fastapi.responses import FileResponse
from pydantic import BaseModel,Field,ConfigDict
from samples import projects,sample
import uvicorn

BASE=Path(__file__).resolve().parent
DATABASE=Path(os.environ.get('STUDIO_DB',BASE/'studio.sqlite3'))
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
def today():
    return datetime.now(timezone(timedelta(hours=8))).date().isoformat()
def connect():
    c=sqlite3.connect(DATABASE,timeout=10)
    c.row_factory=sqlite3.Row
    c.execute('PRAGMA foreign_keys=ON')
    return c
def setup():
    db=connect()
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
    if name not in {'style.css','app.js','icons.js','cup.png','products.png'}:raise HTTPException(404)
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
    op:Literal['pass','redo','pause','resume','claim']
def insert(db,uid,item):
    tid=secrets.token_hex(12)
    db.execute('INSERT INTO tasks VALUES(?,?,?,?,?)',(tid,uid,item['project'],item['number'],json.dumps(item,ensure_ascii=False)))
def session(req:Request,db=Depends(conn)):
    tok=tokenkey(req.cookies.get('studio_session',''))
    row=db.execute('SELECT owner FROM sessions WHERE token=? AND expires>?',(tok,int(time.time()))).fetchone()
    if row is None:raise HTTPException(401,'请登录')
    return row[0]
@app.post('/api/auth/{mode}')
def auth(mode:Literal['login','register'],credentials:Credentials,req:Request,res:Response,db=Depends(conn)):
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
def logout(req:Request,res:Response,db=Depends(conn)):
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
def state(uid=Depends(session),db=Depends(conn)):
    name=db.execute('SELECT name FROM accounts WHERE id=?',(uid,)).fetchone()[0]
    items=db.execute('SELECT id,payload FROM tasks WHERE owner=? ORDER BY rowid',(uid,))
    return dict(name=name,rule=read_rule(db,uid),rows=[dict(id=j[0],**json.loads(j[1])) for j in items])
@app.get('/api/tasks/{tid}')
def detail(tid:str,uid=Depends(session),db=Depends(conn)):return private_row(db,uid,tid)
@app.get('/api/tasks/{tid}/report')
def report(tid:str,uid=Depends(session),db=Depends(conn)):
    data=private_row(db,uid,tid)
    return Response(json.dumps(data,ensure_ascii=False,indent=2),media_type='application/json',headers={'Content-Disposition':'attachment; filename="task-'+data['id']+'.json"'})
def batch(db,uid,values,count,source):
    proj=values['project']
    start=db.execute('SELECT coalesce(max(number),0) FROM tasks WHERE owner=? AND project=?',(uid,proj)).fetchone()[0]
    for k in range(count):
        insert(db,uid,dict(**values,number=start+k+1,claimed=False,status='wait',attempts=0,source=source))
@app.post('/api/tasks')
def create(job:Job,uid=Depends(session),db=Depends(conn)):
    if not job.title.strip() or not job.prompt.strip():raise HTTPException(422,'请填写完整内容')
    if job.scene not in ([0,1,2] if job.project==0 else [projects[job.project][1]]):
        raise HTTPException(422,'素材与项目不匹配或授权已过期')
    db.execute('BEGIN IMMEDIATE')
    batch(db,uid,job.model_dump(exclude={'count'}),job.count,'人工排期')
    return {'added':job.count}
@app.post('/api/tasks/{tid}')
def action(tid:str,a:Operation,uid=Depends(session),db=Depends(conn)):
    db.execute('BEGIN IMMEDIATE')
    j=private_row(db,uid,tid);j.pop('id')
    allowed={'pass':('review','ok'),'redo':('review','wait'),'pause':('wait','pause'),'resume':('pause','wait'),'claim':('ok','ok')}
    before,after=allowed[a.op]
    if j['status']!=before or (a.op=='redo' and j['attempts']>=j['max_tries']) or (a.op=='claim' and j['claimed']):
        raise HTTPException(409,'任务状态已更新，请刷新')
    j['status']=after
    if a.op=='claim':j['claimed']=True
    if a.op=='redo':j['source']='复核退回'
    db.execute('UPDATE tasks SET payload=? WHERE owner=? AND id=?',(json.dumps(j,ensure_ascii=False),uid,tid))
    return {'ok':True}
@app.post('/api/rules/{op}')
def rules(op:Literal['save','dispatch'],r:Rule,uid=Depends(session),db=Depends(conn)):
    if r.high<=r.low:raise HTTPException(422,'目标必须大于触发值')
    db.execute('BEGIN IMMEDIATE')
    rule=dict(**r.model_dump(),used=read_rule(db,uid)['used'])
    n=0
    if op=='dispatch' and r.enabled:
        group=[json.loads(i[0]) for i in db.execute('SELECT payload FROM tasks WHERE owner=? AND project=?',(uid,r.project))]
        good=sum(j['status']=='ok' and not j['claimed'] for j in group)
        held=sum(j['status']!='ok' for j in group)
        if good<r.low:n=max(0,min(r.limit-rule['used'],r.high-good-held))
        if n:
            batch(db,uid,dict(project=r.project,scene=projects[r.project][1],title='库存补片',prompt='保持商品一致，采用不同镜头。',max_tries=3,schedule='立即',aspect='9:16'),n,'Agent 补片')
            rule['used']+=n
    db.execute('UPDATE accounts SET rule=?,day=? WHERE id=?',(json.dumps(rule),today(),uid))
    return {'added':n}
if __name__=='__main__':
    uvicorn.run(app,host='127.0.0.1',port=int(os.environ.get('STUDIO_PORT','8779')))
