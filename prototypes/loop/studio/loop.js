'use strict';
const isLoop=p=>p?.spec.mode==='loop', loopPlans=()=>state.plans.filter(isLoop);
const loopAxes=['主体一致性','运镜稳定性','曝光稳定性'];
const loopFixes=[['锁定主体轮廓与比例','固定主体朝向，避免遮挡和轮廓拉伸'],['减小运镜幅度，保持匀速','锁定机位，去除快速横移与抖动'],['柔化侧光，锁定曝光','使用恒定柔光，避免高光闪烁']];
const loopDefaults={on_review:'hold',score_target:85,check_seconds:30,goal:0};
const exampleLoop='用随行杯做 15 秒竖屏视频，启动 Loop 持续迭代，每 30 秒检查一次。三项都到 85 分再入库，每条最多尝试 3 次，不设每日上限。待复核时继续下一条。';
const explainLoop=c=>'每 '+intervalLabel(c.check_seconds)+'检查一次，出片后立即验收。最低项达到 '+c.score_target+' 分'+(c.gate==='manual'?'也由你逐条确认':'自动入库，低分时调整镜头要求重做')+'。每条最多 '+c.max_tries+' 次，'+(c.goal?'累计入库 '+c.goal+' 条后结束':'持续到你叫停')+'。'+(c.limit?'每天最多新增 '+c.limit+' 条。':'不设每日上限。')+(c.on_review==='continue'?'待复核时有空余名额就继续派单。':'待复核时先等你确认。');
const intervalLabel=n=>n%3600===0?n/3600+' 小时':n%60===0?n/60+' 分钟':n+' 秒';
const exactClock=t=>t?cnTime(t).slice(11,19):'—';
const loopLabel=c=>c.goal?'入库 '+c.goal+' 条后结束':'持续运行';
const watchState=()=>({checks:0,checked:0,next_at:0,reason:'等待首次检查',baseline:[0,0,0],inherited:0,versions:0});
let loopId='',loopTab='history',loopOffset=0;
function resetLoop(){loopId='';loopTab='history';loopOffset=0}
function openLoop(id){resetLoop();loopId=id;go('loops')}
function newLoop(){
 editingId='';manualKey=freshId();
 manualState={...baseSpec(),...loopDefaults,mode:'loop',limit:0,title:'随行杯 · 镜头优化'};
 go('manual')
}
function parseLoop(c,base,s,initial,quantity){
 const explicit=/loop|迭代|持续检查|自动优化|持续优化|闭环|循环优化/i.test(s);
 if(!explicit&&(base.mode!=='loop'||/改成(一次|一批|全天|夜间|补片)|改为(一次|一批|全天|夜间|补片)|取消迭代/.test(s)))return;
 c.mode='loop';
 c.on_review=/不等(待)?(我|人工|复核)|不中断|继续(生产|下[一1]条|跑|派单)|不停产|不要停/.test(s)?'continue':/等待(我|人工|复核)|停下来|先等我|先暂停/.test(s)?'hold':base.on_review||'hold';
 const delay=s.match(/每(?:隔)?\s*(\d+)\s*(秒|分钟|分(?!数)|小时)/);
 const score=s.replace(/每(?:隔)?\s*\d+\s*分(?:钟)?/g,'').match(/(\d+)\s*分(?!钟)/);
 const goal=s.replace(/(?:每天|每日|一天)[^，。\d]{0,6}\d+\s*条/g,'').match(/(?:入库|合格|通过|达标|目标|产出|攒够|交付|做满|做够|收集|累计|生成|做)\s*(\d+)\s*条/);
 const cap=s.match(/(?:每日|每天|日上限|一天|每日上限)[^\d，。]{0,9}(\d+)\s*(?:条|$)/);
 c.check_seconds=delay?+delay[1]*({'秒':1,'分钟':60,'分':60,'小时':3600}[delay[2]]):(base.check_seconds??30);
 c.score_target=score?+score[1]:(base.score_target??85);
 const daily=cap||/每天|每日|日上限/.test(s);
 c.goal=goal?+goal[1]:quantity&&!daily&&initial?+quantity[1]:/持续到|不设总量|一直跑|取消目标|取消总量/.test(s)?0:(base.goal??0);
 c.limit=/不限|无上限|不设.{0,3}上限|取消上限|没有上限/.test(s)?0:cap?+cap[1]:daily&&quantity?+quantity[1]:base.mode==='loop'?base.limit:0;
 if(initial||base.mode!=='loop'||c.scene!==base.scene)c.title=pName(c.scene)+' · 镜头优化';
}
function loopReply(p){
 const w=p.watch,c=p.spec,r=loopRecords(p)[0],n=countPlan(p);
 if(!w)return '这份 Loop 尚未启动。'+explainLoop(c);
 return reason(p)+'。已检查 '+w.checks+' 次，累计验收 '+w.versions+' 版，已入库 '+n.ok+' 条。'+(r?'最近一次为第 '+r.j.order+' 条 V'+r.v.attempt+'，最低 '+r.v.score+' 分。'+r.v.reason+'。'+(r.v.attempt>1?'本版已按上轮反馈调整。'+r.j.versions[r.v.attempt-2].suggestion+'。':'')+renderAction(r.v)+'。':'目前还没有验收结果。')
}
// In-browser mirror of loop_policy.py. A connected client always reads the server's decisions.
function inspectLocal(p,s,t){
 const w=p.watch,c=p.spec;if(p.status!=='running'||w.next_at>t)return false;
 const js=s.rows.filter(j=>j.plan===p.id),n=countPlan(p,t,js);
 const why=c.goal&&n.ok>=c.goal?'已达到入库目标':n.active?'正在生成':js.some(j=>j.status==='pause')?'等待恢复单条':js.some(j=>j.status==='wait')?'继续重做':n.r&&(c.on_review!=='continue'||c.goal&&n.ok+n.r>=c.goal)?'等待人工复核':c.limit&&n.used>=c.limit?'今日额度已用完':'可派单';
 if(why==='已达到入库目标'){p.status='done';p.rev++}
 if(why!==w.reason)logEvent(p,'Loop 检查 · '+why,t);
 Object.assign(w,{checks:w.checks+1,checked:t,next_at:p.status==='running'?t+c.check_seconds:0,reason:why});
 return true
}
function beginLocalLoop(p,j){
 const w=p.watch,c=p.spec,v=j.versions?.at(-1);
 if(!j.versions)Object.assign(j,{versions:[],inherited:w.inherited,adjustments:[...w.baseline]});
 if(v&&v.score<c.score_target)j.adjustments[v.weak]=Math.min(2,j.adjustments[v.weak]+1);
 const parts=j.adjustments.map((n,i)=>loopFixes[i][n-1]).filter(Boolean);
 j.prompt=c.prompt+(parts.length?' 镜头约束 · '+parts.join('。')+'。':'')+(j.repair?' 人工意见 · '+j.repair:'');
 w.reason='正在生成'
}
function learnFromApproval(p,j){if(j.order<p.watch.inherited)return;Object.assign(p.watch,{baseline:[...j.adjustments],inherited:j.order})}
function finishLocalLoop(p,j,t){
 const c=p.spec,w=p.watch,base=[[81,72,94],[89,84,79],[70,85,84],[83,69,78]][(j.order-1)%4];
 const metrics=base.map((x,i)=>Math.min(97,x+j.adjustments[i]*14)),score=Math.min(...metrics),weak=metrics.indexOf(score),below=score<c.score_target;
 const outcome=c.gate==='manual'||below&&j.attempts>=j.max_tries?'review':below?'wait':'ok';
 const action=outcome==='review'?(c.gate==='manual'?'等待逐条复核':'次数用完，转人工'):below?'调整后重做':'通过并入库';
 const suggestion=below?loopFixes[weak][Math.min(1,j.adjustments[weak])]:(outcome==='review'?'复核通过后沿用镜头约束':'下一条沿用本版镜头约束');
 const why=below?loopAxes[weak]+'低于目标':'三项均达标';
 if(outcome==='ok')learnFromApproval(p,j);
 w.versions++;w.next_at=0;
 j.versions.push({at:t,attempt:j.attempts,score,metrics,weak,reason:why,suggestion,action,outcome,prompt:j.prompt});
 j.status=outcome;if(j.status==='wait'&&p.status!=='running'){j.status='pause';j.byPlan=true}
 return 'V'+j.attempts+' · '+score+' 分 · '+why+' · '+action
}
function localFeedback(p,j,op,note){
 if(['pass','redo','discard'].includes(op))Object.assign(j.versions.at(-1),{human:op,note,human_at:seconds()});
 if(op==='pass')learnFromApproval(p,j);
 p.watch.next_at=0
}
function checkNow(id){
 const p=getPlan(id);if(p?.status!=='running')return;
 change(async()=>{
   const q=await savePlan('check',p);paint();
   tell('已检查 · '+q.watch.reason)
 })
}
const renderAction=v=>({pass:'人工通过',discard:'人工舍弃',redo:'人工退回重做'}[v.human]||v.action);
const loopRecords=p=>jobsOf(p).flatMap(j=>(j.versions||[]).map(v=>({j,v}))).reverse().sort((a,b)=>b.v.at-a.v.at);
const loopState=p=>p.status==='running'?(p.watch.reason==='可派单'?'等待空闲':p.watch.reason):phases[p.status][0];
function loopCadence(){
 if(page!=='loops')return;
 for(const el of $$('[data-next]')){
  const w=getPlan(el.dataset.next)?.watch;
  if(!w)continue;
  const d=w.next_at-seconds();
  el.textContent=d>0?d+' 秒后':d< -6&&w.next_at?'等待后台同步':'即将检查'
 }
}

function loopChart(records,target){
 const rs=records.slice(0,8).reverse();
 if(!rs.length)return '<div class="plotEmpty">'+icon('chart-no-axes-combined')+'首次验收后显示版本分数</div>';
 const floor=Math.min(70,Math.floor((Math.min(target,...rs.map(x=>x.v.score))-4)/10)*10);
 const x=i=>40+(rs.length===1?252:501*i/(rs.length-1)),y=v=>127-(v-floor)*100/(100-floor);
 const pts=rs.map(({v},i)=>[x(i),y(v.score)]),path=pts.map(([a,b],i)=>(i?'L':'M')+a+' '+b).join(' ');
 const axis=[100,Math.round((100+floor)/2),floor];
 return `<svg class="loopChart" viewBox="0 0 570 164" role="img" aria-label="最近 ${rs.length} 个版本的最低分为 ${rs.map(r=>r.v.score).join('、')}">
 <defs><linearGradient id="chartTint" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#9073ff" stop-opacity=".22"/><stop offset="1" stop-color="#9272ff" stop-opacity=".02"/></linearGradient></defs>
 ${axis.map(k=>`<path d="M28 ${y(k)} H551" stroke="#edeef4" stroke-width="1"/><text x="18" y="${y(k)+4}" text-anchor="end">${k}</text>`).join('')}
 <path d="${path} L${pts.at(-1)[0]} 128 L${pts[0][0]} 128 Z" fill="url(#chartTint)" stroke="none"/>
 <path d="M28 ${y(target)} H551" stroke="#3aaf88" stroke-dasharray="4 5" stroke-width="1.5" fill="none"/>
 <path d="${path}" fill="none" stroke="#7557df" stroke-width="2.5" stroke-linejoin="round"/>
 ${rs.map(({j,v},i)=>`<g><circle cx="${x(i)}" cy="${y(v.score)}" r="4.5" fill="#fff" stroke="#7557df" stroke-width="2.6"/><text class="value" x="${x(i)}" y="${y(v.score)-11}" text-anchor="middle">${v.score}</text><text text-anchor="middle" x="${x(i)}" y="151">${j.order} · V${v.attempt}</text></g>`).join('')}</svg>`
}
function metricRows(v,t){
 return `<div class="loopMetrics">${loopAxes.map((name,i)=>`<div class="row"><span>${name}</span><div class="meter grow"><i class="${v.metrics[i]<t?'low':'good'}" style="width:${v.metrics[i]}%"></i></div><b>${v.metrics[i]}</b></div>`).join('')}</div>`
}
function loopSummary(p){
 const c=p.spec,w=p.watch,n=countPlan(p),r=loopRecords(p),last=r[0],j=n.active,review=jobsOf(p).find(x=>x.status==='review'),live=p.status==='running';
 const why=loopState(p),runLabel=j?'第 '+j.order+' 条 · V'+j.attempts+' 生成中':review?'第 '+review.order+' 条待你确认':p.status==='paused'?'已暂停检查与派单':why;
 const data=[['scan-line','后台检查',w.checks,'次',''],['layers','已验收',w.versions,'版','blue'],['rotate-cw','已重做',n.tries,'次','gold'],['circle-check','已入库',n.ok,c.goal?'/ '+c.goal+' 条':'条','green']];
 let action=review?btn('去人工复核',"inspect('"+review.id+"')",'scan-eye'):j?btn('查看当前条',"details('"+j.id+"')",'clapperboard'):btn('查看任务',"forPlan('"+p.id+"')",'list-checks');
 if(p.status==='done'||p.status==='stopped')action=btn('查看记录',"inspectPlan('"+p.id+"')",'history');
 const text=last?last.v.human==='discard'?'本条已舍弃，下次生成沿用已通过的参数。':last.v.human==='pass'?'已采用人工确认的版本，下次沿用其镜头约束。':last.v.human==='redo'?'按照复核意见重做。'+esc(last.v.note):esc(last.v.advice||last.v.suggestion):'先按你的原始要求生成第 1 版。';
 return `<section class="card loopOverview">
 <div class="between wrap"><div class="row grow loopIdentity">${photo(c.scene,'planThumb')}<div class="grow"><div class="row wrap"><h2 class="break">${esc(c.title)}</h2>${statusP(p)}</div><div class="muted small mt5">${p.origin}　·　${names[c.scene]}　·　15 秒　·　${c.aspect}</div></div></div>
 <div class="row wrap loopControls">${live?btn('立即检查',"checkNow('"+p.id+"')",'scan-line'):''}${planControls(p)}</div></div>
 <div class="loopKPIs">${data.map(([ic,l,v,u,t])=>`<div class="row">${sq(ic,t)}<div><small>${l}</small><div><strong>${v}</strong><span>${u}</span></div></div></div>`).join('')}</div>
 <div class="between wrap loopClock"><div class="row wrap"><span class="row loopPulse ${live?'on':''}"><i></i>${runLabel}</span><span>上次检查 ${exactClock(w.checked)}</span>${live?`<span>下次定时检查 <b data-next="${p.id}">即将检查</b></span>`:''}</div><div class="row">${link('查看对话',"showThread('"+p.id+"')")}${link('执行设置',"inspectPlan('"+p.id+"')")}</div></div>
 </section>
 <div class="loopPanels">
 <section class="card pad loopTrend"><div class="between wrap"><h2>验收分数</h2><div class="plotLegend"><span>最低分</span><span>目标 ${c.score_target} 分</span></div></div>
 <p class="muted small mt5">每版取三项最低值，展示最近 8 版</p>
 ${loopChart(r,c.score_target)}
 </section>
 <section class="card pad loopNext"><div class="between"><h2 class="row">${icon('bot')} Agent 决策</h2>${last?chip('第 '+last.j.order+' 条 · V'+last.v.attempt,'vio'):''}</div>
 ${last?metricRows(last.v,c.score_target):'<p class="muted mt">依次核对主体一致性、运镜和曝光。</p>'}
 <div class="decision"><b>${last?renderAction(last.v):'等待首版'} </b>${text}</div>
 <div class="between"><small>${live&&n.r?(why==='等待人工复核'?'等待复核，暂停新增':n.r+' 条待复核，按剩余名额派单'):loopLabel(c)+' · 最多 '+c.max_tries+' 次 / 条'}</small>${action}</div>
 </section></div>`
}
function iterationHistory(p){
 const rs=loopRecords(p),events=loopTab==='events',list=events?p.events:rs,per=6,pages=Math.max(1,Math.ceil(list.length/per));
 loopOffset=Math.min(loopOffset,pages-1);
 const lines=list.slice(loopOffset*per,loopOffset*per+per);
 return `<section class="card loopHistory"><div class="between wrap"><div class="seg">${[['history','迭代记录'],['events','检查与调度']].map(([k,n])=>`<button class="${loopTab===k?'on':''}" onclick="loopTab='${k}';loopOffset=0;paint()">${n}</button>`).join('')}</div><div class="row">${link('全部任务',"forPlan('"+p.id+"')")}${btn('导出记录',"savePlanFile('"+p.id+"')",'download','ghost')}</div></div>
 ${events?'<small class="block mt">定时检查累计计数，状态变化和手动检查写入日志。最多保留 60 条。</small>'+logView(lines):lines.length?`<div class="iterLine iterLabels"><span>条目 / 版本</span><span>最低分</span><span>检查结果</span><span>Agent 动作与复核</span><span>验收时间</span><span></span></div>
 ${lines.map(({j,v})=>`<button class="iterLine" onclick="versionDialog('${j.id}',${v.attempt})"><b>第 ${j.order} 条　<span class="vTag">V${v.attempt}</span></b><b class="${v.score>=p.spec.score_target?'passScore':'lowScore'}">${v.score} 分</b><span>${v.reason}</span><span class="clip">${v.human?renderAction(v)+(v.note?' · '+esc(v.note):''):v.outcome==='wait'?v.suggestion:v.action}</span><small>${stampText(v.at)}</small>${icon('chevron-right')}</button>`).join('')}`:empty('等待第一版验收结果')}
 ${pages>1?`<div class="between mt"><small>第 ${loopOffset+1} / ${pages} 页</small><div class="row"><button class="btn" onclick="loopOffset--;paint()" ${loopOffset===0?'disabled':''}>上一页</button><button class="btn" onclick="loopOffset++;paint()" ${loopOffset===pages-1?'disabled':''}>下一页</button></div></div>`:''}</section>`
}
function versionDialog(id,attempt){
 const j=lookup(id),p=getPlan(j.plan),v=j.versions[attempt-1],prev=j.versions[attempt-2],c=p.spec;
 const compare=prev?v.score-prev.score:0;
 modal(heading('第 '+j.order+' 条 · V'+attempt+' 验收详情',esc(c.title)+'　·　'+stampText(v.at)+'　·　模拟质检')+
 `<div class="between mb"><div class="row">${photo(c.scene,'planThumb')}<div><h2>${v.score} 分　${prev?'<small>较上版 '+(compare>0?'+':'')+compare+' 分</small>':''}</h2><small>通过目标 ≥ ${c.score_target} 分</small></div></div>${chip(renderAction(v),v.human==='pass'||v.outcome==='ok'?'green':'gold')}</div>
 ${metricRows(v,c.score_target)}
 <div class="decision"><b>${v.reason}</b>${v.suggestion}${v.advice?'<div>模型补充 · '+esc(v.advice)+'</div>':''}</div>
 ${prev?'<h3>上一版提示词</h3><p class="muted mt5 break">'+esc(prev.prompt)+'</p>':''}
 <h3 class="mt">本版实际提示词</h3><p class="mt5 break">${esc(v.prompt)}</p>
 ${v.human?'<div class="notice neutral mt">'+renderAction(v)+' · '+esc(v.note||'未留备注')+'</div>':''}
 <div class="between wrap mt"><div class="seg">${j.versions.map(item=>`<button onclick="versionDialog('${id}',${item.attempt})" class="${item===v?'on':''}">V${item.attempt}</button>`).join('')}</div>
 <div class="row wrap">${btn('导出本版工作流',"exportFlow('"+j.id+"',"+attempt+")",'workflow')}${j.status==='review'?btn('去复核',"inspect('"+id+"')",'scan-eye','primary'):btn('任务详情',"details('"+id+"')",'list-checks','primary')}</div></div>`,610)
}
function loops(){
 const ps=loopPlans(),p=ps.find(x=>x.id===loopId)||ps.find(x=>x.status==='running')||ps[0];
 if(p)loopId=p.id;
 const top=title('Loop 任务','Agent 定时检查，出片后立即验收。未达标时调整下一版的镜头要求。',`<div class="row wrap">${btn('对话指派','startNew(null,exampleLoop)','messages-square') }${btn('新建 Loop','newLoop()','plus','primary')}</div>`);
 const nav=`<div class="between wrap loopTools"><div class="row grow">${ps.length>1?`<select aria-label="选择 Loop" onchange="openLoop(this.value)">${selectOpts(Object.fromEntries(ps.map((q,i)=>[q.id,(i+1)+' · '+q.spec.title+' · '+phases[q.status][0]])),p.id)}</select>`:chip('仅本人可见','vio')}<small>${offline?'离线模拟 · 保持页面打开':state.advisor?'后台调度 · 模型辅助重做 · 模拟质检':'后台调度 · 规则迭代 · 模拟质检'}</small></div>
 ${p?`<small>每 ${intervalLabel(p.spec.check_seconds)}检查 · ${planLimit(p.spec)} · ${p.spec.gate==='manual'?'逐条人工复核':'低分自动重做'}</small>`:''}</div>`;
 if(!p)return top+nav+`<section class="card pad loopIntro">${agentIcon()}<h2>从一个可检查的目标开始</h2><p>“${exampleLoop}”</p><div class="row wrap">${btn('在表单中设置','newLoop()','sliders-horizontal') }${btn('带入对话','startNew(null,exampleLoop)','messages-square','primary')}</div></section>`;
 return top+nav+`<div class="stack loopStack">${p.status==='draft'?runCard(p):loopSummary(p)+iterationHistory(p)}</div>`
}


function seedLoopDemo(){
 // Replay a paused example through the same local evaluator, without background activity.
 const t=seconds()-138,c={...baseSpec(4),...loopDefaults,mode:'loop',limit:0,on_review:'continue',title:'山野咖啡 · 晨间特写',prompt:'晨光下缓慢推近咖啡袋，保留环境声和包装细节，不加字幕。'};
 const p={id:'loopSample',origin:'Agent 对话',entry:'agent',spec:c,status:'running',created:t,started:t,last:0,rev:2,watch:watchState(),events:[],messages:[
 {role:'user',text:'用山野咖啡做 15 秒竖屏特写，全天 Loop，每 30 秒检查，三项 85 分通过，每条最多 3 次，不设日上限，待复核时继续下一条。',at:t-15},
 {role:'assistant',text:explainLoop(c),at:t-11},{role:'user',text:'确认启动',at:t},
 {role:'assistant',text:'已启动。可以随时问我「最近一版改了什么」。',at:t}]};
 state.plans.push(p);
 for(let n=0;n<6;n++)localTick(t+18*n);
 p.status='paused';p.rev++;
 localTick(t+108);
 logEvent(p,'示例已暂停，恢复后继续第 3 条的迭代。',t+108);
 p.messages.push({role:'user',text:'暂停',at:t+106},{role:'assistant',text:'已暂停派单，已完成的版本和调整记录会保留。',at:t+108});
}

