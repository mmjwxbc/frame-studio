"""Run in a temporary database. No credentials or user data required."""
import os,tempfile,unittest,secrets
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from fastapi.testclient import TestClient
temp=tempfile.TemporaryDirectory()
os.environ['STUDIO_DB']=str(Path(temp.name)/'test.db')
import server
class Demo(unittest.TestCase):
 def setUp(self):
    self.a,self.b=[TestClient(server.app,headers={'X-Studio':'1'}) for _ in range(2)]
    self.cred={}
    for client,k in [(self.a,1),(self.b,2)]:
        creds=dict(name='demo-'+secrets.token_hex(5),password=secrets.token_hex(12),example=k)
        self.cred[client]=creds
        self.assertEqual(client.post('/api/auth/register',json=creds).status_code,200)
 def state(self,client):
    res=client.get('/api/state')
    self.assertEqual(res.status_code,200)
    return res.json()
 def test_accounts(self):
    a,b=self.state(self.a),self.state(self.b)
    self.assertEqual([len(d['rows']) for d in (a,b)],[20,8])
    self.assertTrue({i['id'] for i in a['rows']}.isdisjoint({i['id'] for i in b['rows']}))
    task=next(i for i in a['rows'] if i['status']=='review')
    detail='/api/tasks/'+task['id']
    self.assertEqual(self.a.get(detail).status_code,200)
    self.assertEqual(self.b.get(detail).status_code,404)
    self.assertEqual(self.b.post(detail,json={'op':'pass'}).status_code,404)
    self.assertEqual(self.b.get(detail+'/report').status_code,404)
    self.assertEqual(self.a.get(detail+'/report').json(),task)
    self.assertEqual(self.a.post(detail,json={'op':'pass'}).status_code,200)
    self.assertEqual(self.a.post(detail,json={'op':'pass'}).status_code,409)
    self.assertEqual(self.state(self.b),b)
    self.assertEqual(self.a.post('/api/logout',json={}).status_code,200)
    self.assertEqual(self.a.get('/api/state').status_code,401)
    self.assertEqual(self.a.post('/api/auth/login',json=self.cred[self.a]).status_code,200)
    self.assertEqual(self.a.get(detail).json()['status'],'ok')
 def test_dispatch(self):
    a,b=self.state(self.a),self.state(self.b)
    rule=a['rule'];rule.pop('used')
    def run(_):return self.a.post('/api/rules/dispatch',json=rule).json()['added']
    with ThreadPoolExecutor(2) as pool:self.assertEqual(sorted(pool.map(run,[0,1])),[0,4])
    self.assertEqual(len(self.state(self.a)['rows']),24)
    self.assertEqual(self.state(self.b),b)
 def test_jobs(self):
    item=dict(project=1,scene=4,title='咖啡新品',count=2,aspect='9:16',prompt='保持封面不变',max_tries=3,schedule='立即')
    self.assertEqual(self.a.post('/api/tasks',json=item).json()['added'],2)
    self.assertEqual(len(self.state(self.a)['rows']),22)
    self.assertEqual(len(self.state(self.b)['rows']),8)
    self.assertEqual(self.a.post('/api/tasks',json={**item,'owner':0}).status_code,422)
    self.assertEqual(self.a.post('/api/tasks',json={**item,'scene':3}).status_code,422)
if __name__=='__main__':unittest.main()
