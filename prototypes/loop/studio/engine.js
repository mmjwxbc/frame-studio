'use strict';
const modes={loop:'Loop 持续迭代',always:'全天持续',day:'仅运行 24 小时',night:'每天指定时段',stock:'库存补片',once:'一次性批次',daily:'每天定时',timed:'定时一次'};
const phases={draft:['待确认','vio'],running:['运行中','green'],paused:['已暂停','gold'],stopped:['已结束',''],done:['已完成','blue']};
const seconds=()=>Math.floor(Date.now()/1000), cnTime=t=>new Date(t*1000+28800000).toISOString(), clock=t=>t?cnTime(t).slice(11,16):'—', stampText=t=>t?cnTime(t).slice(5,16).replace('T',' '):'—', dayKey=t=>cnTime(t).slice(0,10);
const sceneProject=i=>i<4?0:i-3, pName=s=>projects[sceneProject(s)][0];
const selectOpts=(dict,value)=>Object.entries(dict).map(([key,txt])=>`<option value="${esc(key)}" ${String(value)===key?'selected':''}>${esc(txt)}</option>`).join('');
const sceneMap=Object.fromEntries(names.map((n,i)=>[i,n]).filter(([i])=>i!==3));
const activePlans=()=>state.plans.filter(p=>p.status==='running');
const getPlan=id=>state.plans.find(p=>p.id===id), jobsOf=p=>state.rows.filter(j=>j.plan===p.id);
const freshId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,10);
let thread='',attached=null,draftInput='',projectFilter=-1,mediaFilter='all',assetQ='',orderFilter='',listPage=0,sourceFilter='',taskPlan='',runFilter='all',showProjects=true;
let selectedSet=new Set(),runTab='all',quoteMode=false,chatBusy=false,syncGuard=0;
const baseSpec=(scene=1)=>({scene,title:pName(scene)+' · 日常短片',aspect:'9:16',mode:'always',limit:24,max_tries:3,gate:'auto',start:'22:00',end:'07:00',at:'',low:6,high:12,prompt:'镜头缓慢推近，保持主体外形与颜色一致，保留环境声，无字幕、无旁白。'});
const stage=(j,t=seconds())=>Math.max(0,Math.min(99,Math.floor((t-j.begin)*100/(j.due-j.begin||1))));
const planLimit=c=>!c.limit?'不设日上限':(['once','timed'].includes(c.mode)?c.limit+' 条 / 批':c.limit+' 条 / 天');
function resetView(){resetLoop();editingId='';manualState=null;manualKey='';selected='';thread='';period=0;attached=null;draftInput='';sourceFilter='';runFilter='all';taskPlan='';query='';scope=-1;selectedSet.clear();syncGuard++}
const seedText='用松绿随行杯的晨光素材，24 小时不停做 15 秒竖屏短片。不设每日上限，商品变形就重做，拿不准的交给我。';
function seedDialogue(){
 state.plans??=[];
 if(offline&&!state.seeded){
  state.seeded=true;
  if(actor===0){
    const t=seconds(),spec={...baseSpec(),limit:0,title:'随行杯 · 晨光系列',prompt:'窗边晨光，平稳推近杯身，保留自然环境声。杯盖与杯身同色，轮廓变形时重做。'};
    state.plans.push({id:'demoA',entry:'agent',origin:'Agent 对话',status:'draft',spec,created:t,rev:1,started:0,events:[],last:0,messages:[
      {role:'user',text:seedText,at:t-12},{role:'assistant',text:'我会全天排队生成，不设每日上限。每条先检查画面和音轨，疑点送到你的验收台，其他任务继续跑。',at:t}]})
    seedLoopDemo();
  }
 }
 if(!thread&&page==='chat')thread=state.plans[0]?.id||''
}
function countPlan(p,t=seconds(),rows=jobsOf(p)){
 const used=rows.filter(j=>j.day===dayKey(t)).length,ok=rows.filter(j=>j.status==='ok').length,r=rows.filter(j=>j.status==='review').length;
 return {used,ok,r,total:rows.length,active:rows.find(j=>j.status==='run'),tries:rows.reduce((n,j)=>n+Math.max(0,j.attempts-1),0)}
}
function reason(p,s=state,t=seconds()){
 const c=p.spec,m=c.mode;if(p.status!=='running')return phases[p.status][0];
 const js=s.rows.filter(j=>j.plan===p.id),{active,used}=countPlan(p,t,js);
 if(m==='loop'){
   if(active)return '正在生成';
   return p.watch?.reason||'等待首次检查'
 }
 if(active)return '正在生成';
 if(m==='day'&&t>=p.started+86400)return '到达 24 小时终点';
 const hm=clock(t),a=c.start,b=c.end;
 if(m==='night'&&!(a<b?hm>=a&&hm<b:hm>=a||hm<b)||m==='daily'&&hm<a)return '等待时段';
 if(m==='timed'&&cnTime(t).slice(0,16)<c.at)return '等待开始时间';
 if(js.some(j=>j.status==='wait'))return '等待执行';
 if(['once','timed'].includes(m)){
   if(js.some(j=>j.status==='pause'))return '有暂停条目';
   if(js.length>=c.limit)return '批次已派完'
 }else if(c.limit&&used>=c.limit)return '今日额度已用完';
 if(m==='stock'){
  const items=s.rows.filter(j=>j.project===sceneProject(c.scene)),good=items.filter(j=>j.status==='ok'&&!j.claimed).length,held=items.filter(j=>!['ok','discard'].includes(j.status)).length;
  if(offline)p.filling=good+held>=c.high?false:good<c.low||!!p.filling;
  if(good+held>=c.high||good>=c.low&&!p.filling)return '库存已覆盖'
 }
 return '等待执行'
}
function logEvent(p,text,t=seconds()){p.events.unshift({text,at:t});p.events.length=Math.min(p.events.length,60)}
function buildLocalPlan(spec,messages,origin){
 const t=seconds(),p={id:freshId(),spec,status:origin?'running':'draft',messages:messages.map(x=>({...x,at:t})),created:t,started:origin?t:0,events:[],last:0,rev:1,origin};
 state.plans.unshift(p);if(origin)logEvent(p,origin+' · 已加入队列');return p
}
function insertLocal(v,count,source){
 const proj=v.project,n=scoped(proj).length,h=v.schedule,mode=h.startsWith('每天')?'daily':h==='立即'?'once':'timed';
 const c={...baseSpec(v.scene),mode,limit:count,title:v.title,aspect:v.aspect,prompt:v.prompt,max_tries:v.max_tries,start:mode==='daily'?h.slice(-5):'22:00',at:mode==='timed'?h.replace(' ','T'):''};
 const p=buildLocalPlan(c,[],source);
 for(let i=0;i<count;i++)state.rows.push({...v,id:freshId(),number:n+i+1,status:'wait',source,attempts:0,claimed:false,plan:p.id,order:i+1,created:seconds(),history:[]})
}
let lastOwner=1;
function localTick(t=seconds()){
 let changed=false,busy=false;
 for(const s of window.samples){
  s.plans??=[];
  const j=s.rows.find(j=>j.plan&&j.status==='run');
  if(!j)continue;
  if(j.due>t){busy=true;continue}
  const p=s.plans.find(v=>v.id===j.plan),flag=j.order%4;
  let text;
  if(isLoop(p))text=finishLocalLoop(p,j,t);else{
  j.status=p.spec.gate==='manual'?'review':flag===3&&j.attempts===1&&j.max_tries>1?'wait':[2,3].includes(flag)&&j.attempts===1?'review':'ok';
  if(j.status==='wait'&&p.status!=='running'){j.status='pause';j.byPlan=true}
  text={ok:'质检通过，已入库',review:'等待本人复核',wait:'运镜不稳，缩小幅度重试',pause:'暂停重试'}[j.status]}
  j.finished=t;j.history.push({at:t,text});logEvent(p,'第 '+j.order+' 条 · '+text,t);changed=true
 }
 for(const s of window.samples)for(const p of s.plans){
  if(isLoop(p)&&inspectLocal(p,s,t))changed=true
 }
 if(busy)return changed;
 for(const index of [1-lastOwner,lastOwner]){
  const s=window.samples[index],opts=[];
  for(const p of s.plans.filter(x=>x.status==='running')){
    const why=reason(p,s,t);
    if(['批次已派完','到达 24 小时终点'].includes(why)){p.status='done';logEvent(p,why);changed=true}
    if(['等待执行','可派单','继续重做'].includes(why))opts.push(p)
  }
  if(!opts.length)continue;
  lastOwner=index;const p=opts.sort((a,b)=>a.last-b.last)[0],c=p.spec,proj=sceneProject(c.scene);
  let j=s.rows.find(j=>j.plan===p.id&&j.status==='wait');
  if(!j){
   j={id:freshId(),project:proj,number:1+s.rows.filter(j=>j.project===proj).length,order:1+s.rows.filter(j=>j.plan===p.id).length,
   plan:p.id,scene:c.scene,title:c.title,prompt:c.prompt,aspect:c.aspect,max_tries:c.max_tries,attempts:0,claimed:false,history:[],created:t,source:p.origin||'Agent 对话',entry:p.entry||'agent',schedule:stampText(t)};
   s.rows.push(j)
  }
  if(isLoop(p))beginLocalLoop(p,j);
  j.day??=dayKey(t);
  Object.assign(j,{status:'run',attempts:j.attempts+1,begin:t,due:t+18,byPlan:false});
  const text='第 '+j.order+' 条 · 开始第 '+j.attempts+' 次生成';
  j.history.push({at:t,text});logEvent(p,text,t);p.last=t;return true
 }
 return changed
}
async function savePlan(op,p,spec=null,messages=[],entry='agent',request_id=freshId()){
 if(!offline){
  const res=await api(op==='new'?'plans':'plans/'+p.id+'/'+op,{rev:p?.rev||0,spec,messages,entry,request_id:op==='new'?request_id:''});
  await sync();return getPlan(res.id)
 }
 if(op==='new'){const v=buildLocalPlan(spec,messages);v.entry=entry;v.origin=entry==='human'?'人工创建':'Agent 对话';return v}
 if(spec)p.spec=spec;
 p.rev++;p.messages=p.messages.concat(messages.map(m=>({...m,at:seconds()}))).slice(-60);
 if(op==='check'&&isLoop(p)){p.watch.next_at=0;inspectLocal(p,state,seconds());logEvent(p,'立即检查 · '+p.watch.reason)}
 if(op==='start'){if(isLoop(p))p.watch=watchState();p.status='running';p.started=seconds();logEvent(p,'计划已启动，等待调度');reserveFinite(p)}
 if(['pause','stop','resume'].includes(op)){
   if(p.watch)p.watch.next_at=0;
   p.status={pause:'paused',stop:'stopped',resume:'running'}[op];
   logEvent(p,{pause:'暂停派单，当前条继续',resume:'已恢复调度',stop:'结束派单，保留已有记录'}[op]);
   for(const j of jobsOf(p)){
    if(op==='resume'&&j.byPlan){j.status='wait';j.byPlan=false}
    if(op!=='resume'&&j.status==='wait'){j.byPlan=true;j.status='pause'}
   }
 }
 if(op==='start'||op==='resume')localTick();
 return p
}
function act(id,op){
 const note=$('#opinion')?.value.trim()||'';
 change(async()=>{
  if(offline){
    const j=lookup(id),p=getPlan(j.plan);
    if(isLoop(p)){
      if(['done','stopped'].includes(p.status)&&['redo','resume'].includes(op))return tell('该 Loop 已结束，请新建计划');
      localFeedback(p,j,op,note)
    }
    if(op==='claim')j.claimed=true;else j.status={pass:'ok',discard:'discard',redo:'wait',pause:'pause',resume:'wait'}[op];
    if(op==='redo'){j.requeued=true;j.repair=note}
    let text={pass:'人工验收通过',discard:'已舍弃本条',redo:'退回重做',pause:'暂停单条',resume:'重新排队',claim:'已领用'}[op]+(note?' · '+note:'');
    j.history??=[];j.history.push({at:seconds(),text});
    if(p)logEvent(p,'第 '+j.order+' 条 · '+text);
    if(j.status==='wait'&&p?.status==='paused'){j.status='pause';j.byPlan=true}
    if(j.status==='wait'&&(!p||['done','stopped'].includes(p.status))){
     const again=buildLocalPlan({...baseSpec(j.scene),title:j.title,prompt:j.prompt,mode:'once',limit:1,aspect:j.aspect,max_tries:j.max_tries},[],'单条重排');
     Object.assign(j,{plan:again.id,order:1,byPlan:false})
    }
  }else await api('tasks/'+id,{op,note});
  await sync();closePanel();selected='';paint();tell({pass:'通过验收，已入库',discard:'已舍弃，不计入成片',redo:'已保存退回意见',pause:'已暂停',resume:'已恢复排队',claim:'已领用，可用库存减 1'}[op])
 })
}
function toggleProjects(){showProjects=!showProjects;$('#subprojects').classList.toggle('hidden',!showProjects)}
function afterPaint(){loopCadence();if(page==='manual')formPreview();
 $('#subprojects')?.classList.toggle('hidden',!showProjects);
 const flow=$('#stream');if(flow)flow.scrollTop=flow.scrollHeight
}
let polling=false,needsRepaint=false;
async function refresh(auto=false){
 if(!state||submitting||polling)return;
 const guard=syncGuard,old=state,mark=state.plans.map(p=>p.rev+'/'+p.status+p.last+'/'+p.events[0]?.at+'/'+p.watch?.checks+'/'+p.watch?.next_at).join('|')+state.rows.length;
 polling=true;
 try{
  const changed=offline?localTick():false;
  const next=offline?state:await api('state');
  if(old!==state||guard!==syncGuard||submitting)return;
  if(next.name!==state.name){resetView();state=next;go('home');return}
  const now=next.plans.map(p=>p.rev+'/'+p.status+p.last+'/'+p.events[0]?.at+'/'+p.watch?.checks+'/'+p.watch?.next_at).join('|')+next.rows.length;
  if(auto&&!changed&&!needsRepaint&&now===mark)return;
  if(auto&&($('#panel').open||(['auto','budget','manual'].includes(page))||document.activeElement?.matches('input,select,textarea')&&page!=='chat')){needsRepaint=true;return}
  needsRepaint=false;
  state=next;
  const focus=document.activeElement?.id==='chatInput',before=focus?document.activeElement.selectionStart:0,
        reading=$('#stream'),oldScroll=reading?.scrollTop,keep=reading&&reading.scrollHeight-reading.clientHeight-oldScroll>44;
  paint();
  if(keep&&$('#stream'))$('#stream').scrollTop=oldScroll;
  if(focus&&$('#chatInput')){$('#chatInput').focus({preventScroll:true});$('#chatInput').setSelectionRange(before,before)}
 }catch(e){if(!auto)tell(e.message)}
 finally{polling=false}
}
function heartbeat(){
 if(!state)return;loopCadence();
 const t=seconds();
 $$('[data-pct]').forEach(el=>{const j=lookup(el.dataset.pct);if(j)el.style.width=stage(j,t)+'%'});
 $$('[data-stage]').forEach(el=>{const j=lookup(el.dataset.stage);if(j){let n=stage(j,t);el.textContent=(n<33?'准备首帧':n<67?'生成镜头':'验收画面')+' · '+n+'%'}})
}

