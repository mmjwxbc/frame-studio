"""Temporary SQLite and an injected clock. No network or cloud resource is required."""
import os, unittest, tempfile, secrets, sys
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from concurrent.futures import ThreadPoolExecutor
_tmp=tempfile.TemporaryDirectory()
os.environ['STUDIO_DB']=str(Path(_tmp.name)/'lab.db')
import server,agent
from datetime import datetime
class AgentChecks(unittest.TestCase):
 def setUp(self):
    self.tmp=tempfile.TemporaryDirectory()
    self.addCleanup(self.tmp.cleanup)
    old=server.DATABASE;self.addCleanup(setattr,server,'DATABASE',old)
    server.DATABASE=Path(self.tmp.name)/'agents.db';server.setup()
    self.t=int(datetime(2026,1,1,12,tzinfo=agent.CST).timestamp())
    self.a,self.b=[TestClient(server.app,headers={'X-Studio':'1'}) for _ in range(2)]
    for c in (self.a,self.b):
        x=c.post('/api/auth/register',json={'name':secrets.token_hex(4),'password':secrets.token_hex(12)})
        self.assertEqual(x.status_code,200)
 def steps(self,n=1,delta=None):
    for _ in range(n):
        db=server.connect()
        with db:agent.tick(db,self.t)
        db.close()
        self.t+=agent.STEPS*3 if delta is None else delta
 def state(self,c):return c.get('/api/state').json()
 def create(self,c,**kw):
    spec=dict(title='晨光测试',scene=1,mode='always',limit=0,aspect='9:16',max_tries=3,gate='auto',
              start='22:00',end='07:00',at='',low=6,high=12,prompt='平稳推近')
    spec.update(kw)
    res=c.post('/api/plans',json={'spec':spec,'messages':[dict(role='user',text='测试对话')]})
    self.assertEqual(res.status_code,200,res.text)
    line='/api/plans/'+res.json()['id']
    with patch('agent.time.time',return_value=self.t):
        self.assertEqual(c.post(line+'/start',json={'rev':1}).status_code,200)
    return line
 def test_private_controls(self):
    path=self.create(self.a)
    self.assertEqual(self.b.get(path).status_code,404)
    self.assertEqual(self.b.post(path+'/pause',json={'rev':2}).status_code,404)
    self.assertEqual(self.b.post(path+'/talk',json={'rev':2}).status_code,404)
    self.assertEqual(self.state(self.b)['plans'],[])
    self.assertEqual(self.a.post(path+'/start',json={'rev':1}).status_code,409)
    self.steps(1)
    self.assertEqual(self.a.post(path+'/pause',json={'rev':2}).status_code,200)
    self.steps(3);self.assertEqual(len(self.state(self.a)['rows']),1)
    self.assertEqual(self.a.post(path+'/resume',json={'rev':3}).status_code,200)
    self.steps(1);self.assertEqual(len(self.state(self.a)['rows']),2)
    self.assertEqual(self.a.post(path+'/stop',json={'rev':4}).status_code,200)
    self.steps(2);self.assertEqual(len(self.state(self.a)['rows']),2)
 def test_round_robin_restart(self):
    self.create(self.a);self.create(self.b)
    self.steps();server.setup()
    self.steps(5)
    a,b=[self.state(c)['rows'] for c in (self.a,self.b)]
    self.assertEqual((len(a),len(b)),(3,3))
    self.assertEqual(sum(j['status']=='run' for j in a+b),1)
    self.steps(2);self.assertEqual(self.state(self.a)['rows'][2]['attempts'],2)
 def test_day_and_quota(self):
    p=self.create(self.a,mode='day',limit=1)
    self.steps(3);self.assertEqual(len(self.state(self.a)['rows']),1)
    self.t+=86400;self.steps()
    self.assertEqual(self.a.get(p).json()['status'],'done')
    self.assertEqual(len(self.state(self.a)['rows']),1)
    self.create(self.b,limit=1);self.steps(2);self.t+=86400;self.steps()
    self.assertEqual(len(self.state(self.b)['rows']),2)
 def test_night_stock_and_claim(self):
    self.create(self.a,mode='night')
    self.create(self.b,mode='stock',low=1,high=2)
    self.steps(4)
    self.assertEqual(len(self.state(self.a)['rows']),0)
    b=self.state(self.b)['rows'];self.assertEqual(len(b),2)
    self.assertEqual(self.b.post('/api/tasks/'+b[0]['id'],json={'op':'claim'}).status_code,200)
    self.steps(2);self.assertEqual(len(self.state(self.b)['rows']),3)
    self.t+=11*3600;self.steps()
    self.assertEqual(len(self.state(self.a)['rows']),1)
 def test_contended_start(self):
    self.create(self.a,mode='once',limit=2)
    def at_once(_):
        db=server.connect()
        with db:agent.tick(db,self.t)
        db.close()
    with ThreadPoolExecutor(4) as pool:list(pool.map(at_once,range(4)))
    self.assertEqual(sum(j['status']=='run' for j in self.state(self.a)['rows']),1)
    self.steps(5);self.assertEqual(len(self.state(self.a)['rows']),2)
    self.assertEqual(self.state(self.a)['plans'][0]['status'],'done')
 def test_one_submission_contract(self):
    ids=[]
    cfg=dict(title='相同视频',scene=1,mode='once',limit=2,aspect='9:16',max_tries=3,gate='manual',
              start='22:00',end='07:00',at='',low=6,high=12,prompt='平稳推近')
    for entry in ['human','agent']:
        body={'spec':cfg,'entry':entry,'request_id':'e2e-'+entry}
        p=self.a.post('/api/plans',json=body).json()
        self.assertEqual(self.a.post('/api/plans',json=body).json()['id'],p['id'])
        self.assertEqual(self.a.post('/api/plans/'+p['id']+'/start',json={'rev':p['rev']}).status_code,200)
        ids.append(p['id'])
    self.assertEqual(len(self.state(self.a)['rows']),4)
    self.assertEqual(self.state(self.b)['rows'],[])
    self.steps(6)
    group=self.state(self.a)['rows']
    self.assertEqual([r['entry'] for r in group],['human']*2+['agent']*2)
    for row in group:
        self.assertEqual(row['status'],'review')
        self.assertEqual(row['prompt'],cfg['prompt'])
        self.assertEqual(self.a.post('/api/tasks/'+row['id'],json={'op':'pass'}).status_code,200)
        self.assertEqual(self.b.get('/api/tasks/'+row['id']).status_code,404)
    self.assertEqual(self.a.post('/api/plans',json={**body,'owner':2}).status_code,422)
 def test_constrained_model(self):
    p=self.create(self.a)
    body=dict(message='改成 8 条',spec=self.a.get(p).json()['spec'])
    with patch.dict(os.environ,STUDIO_LLM_URL='https://example.invalid',STUDIO_LLM_MODEL='test'),patch('agent.httpx.post') as post:
        post.return_value.json.return_value={'choices':[{'message':{'content':'{"limit":8}'}}]}
        self.assertEqual(self.a.post('/api/agent/interpret',json=body).json()['limit'],8)
        post.return_value.json.return_value={'choices':[{'message':{'content':'{"owner":99,"limit":-1}'}}]}
        self.assertEqual(self.a.post('/api/agent/interpret',json=body).status_code,502)
        self.assertEqual(self.a.get(p).json()['spec']['limit'],0)
if __name__=='__main__':unittest.main()
