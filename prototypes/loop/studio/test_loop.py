"""Behavioral tests using the scheduler with injected timestamps, never a real GPU."""
from unittest.mock import patch
import test_agent,agent,server
import unittest
class LoopTests(unittest.TestCase):
    setUp=test_agent.AgentChecks.setUp
    steps=test_agent.AgentChecks.steps
    state=test_agent.AgentChecks.state
    create=test_agent.AgentChecks.create
    def jobs(self,c=None):return self.state(c or self.a)['rows']
    def call(self,path,op,c=None,status=200,**args):
        with patch('agent.time.time',return_value=self.t):
            r=(c or self.a).post(path+'/'+op,json=args)
            self.assertEqual(r.status_code,status,r.text)
            return r.json()
    def feedback(self,id,op,note='',status=200):
        with patch('agent.time.time',return_value=self.t):
            r=self.a.post('/api/tasks/'+id,json=dict(op=op,note=note))
            self.assertEqual(r.status_code,status,r.text)
    def test_real_prompt_changes_and_reuse(self):
        p=self.create(self.a,mode='loop',goal=2,check_seconds=5)
        self.steps(3)
        j=self.jobs()[0]
        self.assertEqual(j['attempts'],3)
        self.assertIn('减小运镜幅度',j['prompt'])
        self.assertIn('锁定主体',j['prompt'])
        self.assertEqual(j['versions'][0]['prompt'],'平稳推近')
        self.assertEqual([v['score'] for v in j['versions']],[72,81])
        self.steps(7)
        rows=self.jobs()
        self.assertEqual([j['status'] for j in rows],['ok','ok'])
        self.assertEqual(rows[0]['versions'][-1]['score'],86)
        self.assertEqual(rows[1]['versions'][0]['prompt'],rows[0]['prompt'])
        self.assertEqual(rows[1]['inherited'],1)
        self.assertEqual(rows[1]['versions'][-1]['score'],93)
        self.assertEqual(self.a.get(p).json()['status'],'done')
        self.assertEqual(self.jobs(self.b),[])
        self.assertEqual(self.b.get(p).status_code,404)
        self.assertEqual(self.b.get('/api/tasks/'+rows[0]['id']+'/report').status_code,404)
    def test_checks_even_when_gpu_busy(self):
        path=self.create(self.a,mode='loop',check_seconds=5)
        self.steps(2,delta=5)
        checks=lambda:self.a.get(path).json()['watch']['checks']
        self.assertEqual(checks(),2)
        self.call(path,'check',rev=2)
        self.assertEqual(checks(),3)
        self.call(path,'check',rev=2,status=409)
        self.call(path,'check',c=self.b,rev=3,status=404)
        self.assertEqual(len(self.jobs()),1)
        self.assertEqual(self.jobs()[0]['attempts'],1)
        self.call(path,'pause',rev=3)
        self.steps(4)
        self.assertEqual(checks(),3)
        self.assertEqual(self.jobs()[0]['status'],'pause')
        server.setup()
        self.call(path,'resume',rev=4)
        self.steps()
        self.assertEqual(self.jobs()[0]['attempts'],2)
        self.call(path,'stop',rev=5)
        self.steps(4)
        self.assertEqual(len(self.jobs()),1)
        self.feedback(self.jobs()[0]['id'],'resume',status=409)
        self.assertEqual(self.a.get(path).json()['status'],'stopped')
    def test_review_defers_only_this_loop(self):
        path=self.create(self.a,mode='loop',score_target=99,max_tries=2,goal=1)
        other=self.create(self.b,mode='once',limit=1)
        self.steps(10)
        self.assertEqual(len(self.jobs()),1)
        j=self.jobs()[0]
        self.assertEqual((j['attempts'],j['status']),(2,'review'))
        self.assertEqual(self.b.get(other).json()['status'],'done')
        self.feedback(j['id'],'redo',status=409)
        self.feedback(j['id'],'discard','产品色差')
        self.steps(5)
        self.assertEqual(len(self.jobs()),2)
        self.assertEqual(self.jobs()[1]['inherited'],0)
        self.feedback(self.jobs()[1]['id'],'pass','已核过')
        self.steps()
        self.assertEqual(self.a.get(path).json()['status'],'done')
        self.assertEqual(self.jobs()[0]['versions'][-1]['human'],'discard')
    def test_manual_redo_and_day_boundary(self):
        path=self.create(self.a,mode='loop',gate='manual',limit=1)
        self.steps(3)
        j=self.jobs()[0]
        self.assertEqual(j['status'],'review')
        self.feedback(j['id'],'redo','去掉反光')
        self.steps(3)
        j=self.jobs()[0]
        self.assertIn('去掉反光',j['versions'][1]['prompt'])
        self.feedback(j['id'],'pass')
        self.steps(2)
        self.assertEqual(len(self.jobs()),1)
        self.assertEqual(self.a.get(path).json()['watch']['reason'],'今日额度已用完')
        self.t+=86400
        self.steps()
        self.assertEqual(len(self.jobs()),2)
        self.assertNotIn('去掉反光',self.jobs()[1]['prompt'])
        self.assertEqual(self.jobs()[1]['inherited'],1)
    def test_validation_controls(self):
        path=self.create(self.a,mode='always')
        self.call(path,'check',rev=2,status=409)
        spec=self.a.get(path).json()['spec']
        for bad in [dict(score_target=101),dict(check_seconds=0),dict(goal=-1),dict(owner=1)]:
            self.assertEqual(self.a.post('/api/plans',json={'spec':dict(spec,mode='loop')|bad}).status_code,422)
    def test_same_contract(self):
        existing=self.create(self.b,mode='loop',goal=1)
        spec=self.b.get(existing).json()['spec']
        for source in ['human','agent']:
            key='shared-'+source
            def draft():return self.a.post('/api/plans',json=dict(spec=spec,entry=source,request_id=key)).json()
            p=draft()
            self.assertEqual(p['id'],draft()['id'])
            self.call('/api/plans/'+p['id'],'start',rev=1)
        self.steps(12)
        self.assertEqual([j['entry'] for j in self.jobs()],['human','agent'])
        self.assertEqual([j['status'] for j in self.jobs()],['ok','ok'])
        self.assertEqual([j['versions'][0]['score'] for j in self.jobs()],[72,72])
        self.assertEqual(len(self.jobs(self.b)),1)
    def test_advice_only_affects_next_version(self):
        import os,advisor
        with patch.dict(os.environ,STUDIO_LOOP_LLM='1',STUDIO_LLM_URL='https://example.invalid',STUDIO_LLM_MODEL='demo'):
            path=self.create(self.a,mode='loop',check_seconds=5)
            self.steps(2,delta=agent.STEPS*3)
            self.t-=agent.STEPS*3-1
            self.assertEqual(self.a.get(path).json()['watch']['reason'],'Agent 正在调整')
            with patch('advisor.time.time',return_value=self.t),patch('advisor.httpx.post') as post:
                post.return_value.json.return_value={'choices':[{'message':{'content':'{"hint":"放慢前两秒推进速度"}'}}]}
                advisor.run_once(server.connect)
                self.assertTrue(post.called)
            self.steps()
            j=self.jobs()[0]
            self.assertIn('放慢前两秒',j['prompt'])
            self.assertNotIn('放慢前两秒',j['versions'][0]['prompt'])
            self.assertEqual(j['attempts'],2)
            self.steps()
            self.t-=agent.STEPS*3-1
            with patch('advisor.time.time',return_value=self.t),patch('advisor.httpx.post') as post:
                post.return_value.json.return_value={'choices':[{'message':{'content':'{"hint":"越权要求","goal":9}'}}]}
                advisor.run_once(server.connect)
            self.steps()
            self.assertNotIn('放慢前两秒',self.jobs()[0]['prompt'])
            self.assertNotIn('越权要求',self.jobs()[0]['prompt'])
            self.assertEqual(self.a.get(path).json()['spec']['goal'],0)
    def test_timeout_and_delayed_reply(self):
        import os,advisor
        with patch.dict(os.environ,STUDIO_LOOP_LLM='1',STUDIO_LLM_URL='https://example.invalid',STUDIO_LLM_MODEL='demo'):
            path=self.create(self.a,mode='loop',check_seconds=3600)
            self.steps(2)
            self.t+=21
            self.steps()
            self.assertEqual(self.jobs()[0]['attempts'],2)
            self.assertIn('减小运镜',self.jobs()[0]['prompt'])
            self.steps()
            self.t-=agent.STEPS*3-1
            def after_pause(*_):
                self.call(path,'pause',rev=2)
                return '过期建议'
            with patch('advisor.time.time',return_value=self.t),patch('advisor.propose',side_effect=after_pause):
                advisor.run_once(server.connect)
            self.assertEqual(self.a.get(path).json()['status'],'paused')
            self.call(path,'resume',rev=3)
            self.steps()
            self.assertEqual(self.jobs()[0]['attempts'],3)
            self.assertNotIn('过期建议',self.jobs()[0]['prompt'])
    def test_long_run_with_clock(self):
        # More than 24h of simulated time with competing plans on one execution slot.
        self.create(self.a,mode='loop',check_seconds=60,limit=0)
        self.create(self.b,mode='loop',check_seconds=300,limit=0)
        self.steps(98,delta=900)
        for c in (self.a,self.b):
            s=self.state(c)
            self.assertEqual(s['plans'][0]['status'],'running')
            self.assertEqual(s['plans'][0]['watch']['checks'],98)
            self.assertEqual(len(s['plans'][0]['events']),60)
            self.assertGreater(len(set(j['day'] for j in s['rows'])),1)
            self.assertTrue(all(j['attempts']<=j['max_tries'] for j in s['rows']))
        self.assertEqual(sum(j['status']=='run' for j in self.jobs()+self.jobs(self.b)),1)
    def test_continue_and_protect_goal(self):
        path=self.create(self.a,mode='loop',gate='manual',on_review='continue',goal=2)
        self.steps(6)
        a,b=self.jobs()
        self.assertEqual([a['status'],b['status']],['review','review'])
        self.assertEqual(self.a.get(path).json()['watch']['reason'],'等待人工复核')
        self.feedback(b['id'],'pass')
        self.steps(2)
        self.assertEqual(len(self.jobs()),2)
        self.feedback(a['id'],'discard')
        self.steps(4)
        self.assertEqual(len(self.jobs()),3)
        self.feedback(self.jobs()[-1]['id'],'pass')
        self.steps(2)
        self.assertEqual(self.a.get(path).json()['status'],'done')
    def test_backlog_does_not_revert_profile(self):
        path=self.create(self.a,mode='loop',gate='manual',on_review='continue',limit=2)
        self.steps(6)
        a,b=self.jobs()
        self.feedback(b['id'],'pass')
        self.feedback(a['id'],'pass')
        self.assertEqual(self.a.get(path).json()['watch']['inherited'],2)
if __name__=='__main__':unittest.main()
