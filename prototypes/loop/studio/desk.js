'use strict';
let manualState=null,editingId='',manualKey='';
function entries(){
 return `<section class="duo entrances">
 <button class="entrance human" onclick="create()"><div class="row">${sq('square-pen','blue')}<div><h2>人工创建</h2><p>选择素材，设置镜头、数量和排期</p></div></div><span>${icon('arrow-up-right')}</span></button>
 <button class="entrance ai" onclick="go('chat')"><div class="row">${sq('bot')}<div><h2>Agent 对话</h2><p>描述目标，委托 Agent 全天生成与验收</p></div></div><span>${icon('arrow-up-right')}</span></button>
 </section>`
}
function chooseEntry(){modal(heading('新建任务','两种方式使用同一份素材库和个人生产队列')+'<div class="mt">'+entries()+'</div>',775)}
function reserveFinite(p){
 const c=p.spec;if(!['once','timed'].includes(c.mode))return;
 const proj=sceneProject(c.scene),n=scoped(proj).length;
 for(let i=1;i<=c.limit;i++)state.rows.push({id:freshId(),plan:p.id,order:i,number:n+i,project:proj,scene:c.scene,title:c.title,prompt:c.prompt,aspect:c.aspect,max_tries:c.max_tries,attempts:0,claimed:false,status:'wait',created:seconds(),history:[],entry:p.entry,source:p.origin,schedule:c.mode==='timed'?c.at.replace('T',' '):'立即'})
}
function create(scene=scope>=0?projects[scope][1]:1,copyId=''){
 const j=lookup(copyId);
 editingId='';manualKey=freshId();
 manualState={...baseSpec(scene),mode:'once',limit:3,title:names[scene]+' · 展示短片'};
 if(j)Object.assign(manualState,{title:j.title,scene:j.scene,prompt:j.prompt,aspect:j.aspect,limit:1,max_tries:j.max_tries});
 go('manual')
}
function manual(){
 if(!manualState){manualState={...baseSpec(),title:'晨光窗边 · 展示短片',limit:3,mode:'once'};manualKey=freshId();editingId=''}
 const c={...loopDefaults,...manualState};
 const number=(key,min,max)=>`<input type="number" required name="${key}" min="${min}" max="${max}" value="${c[key]}">`;
 return title(editingId?'编辑执行计划':'人工创建','填写镜头与验收要求。人工和 Agent 提交的任务使用同一条生产队列。',editingId?btn('回到对话',"showThread('"+editingId+"')",'messages-square'):btn('交给 Agent 调整','manualToAgent()','bot'))+
 `<form id="specForm" class="manualLayout" onsubmit="sendManualForm(event)" oninput="formPreview()" onchange="formPreview()">
 <div class="stack"><section class="card pad stack"><h2 class="row"><span class="indexNo">01</span>素材与画面</h2>
 <div class="duo">${label('任务名称','<input name="title" required maxlength="48" value="'+esc(c.title)+'">')}${label('首帧素材','<select name="scene">'+selectOpts(sceneMap,c.scene)+'</select>')}</div>
 <div class="thumbStrip">${Object.entries(sceneMap).map(([k,n])=>`<button type="button" data-sel="${k}" title="${n}" onclick="setField('scene','${k}')">${photo(+k,'')}<small>${n}</small></button>`).join('')}</div>
 ${label('镜头与验收要求','<textarea rows="3" name="prompt" required maxlength="800">'+esc(c.prompt)+'</textarea>')}
 <div class="row wrap promptButtons">${['缓慢推近','固定机位','自然侧光','保持主体一致','无字幕'].map(k=>btn(k,"addPhrase('"+k+"')",'plus','ghost')).join('')}</div>
 </section>
 <section class="card pad stack"><h2 class="row"><span class="indexNo">02</span>执行与验收</h2>
 <div class="duo">${label('执行方式','<select name="mode">'+selectOpts(modes,c.mode)+'</select>')}${label('<span id="limitLabel">每日上限</span>',number('limit',0,500))}</div>
 <div class="duo" id="timeZone">${label('开始 · 北京时间','<input name="start" type="time" required value="'+c.start+'">')}${label('结束时间','<input name="end" type="time" required value="'+c.end+'">')}</div>
 <div id="onceTime">${label('启动日期与时间 · 北京时间','<input type="datetime-local" name="at" value="'+c.at+'">')}</div>
 <div class="duo" id="threshold">${label('可用库存低于',number('low',1,98))}${label('补充至',number('high',2,99))}</div>
 <div id="loopConfig">
 <div class="row between wrap mb"><b class="row">${icon('repeat-2')} Loop 条件</b><small>出片后立即验收</small></div>
 <div class="trio">${label('定时检查间隔（秒）',number('check_seconds',5,86400))}${label('每项最低分',number('score_target',1,100))}${label('入库目标（条）',number('goal',0,5000))}</div>
 <div class="mt">${label('转人工复核时','<select name="on_review">'+selectOpts({hold:'等待本条复核后再派单',continue:'保留复核名额，继续下一条'},c.on_review)+'</select>')}</div>
 <p>目标填 0 可持续运行。自动验收时调整最低分项，次数用完转人工。只有通过的镜头约束会带入下一条。</p></div>
 <div class="trio">${label('画幅','<select name="aspect">'+selectOpts({'9:16':'9:16 竖屏','16:9':'16:9 横屏','1:1':'1:1 方形'},c.aspect)+'</select>')}${label('每条最多尝试',number('max_tries',1,5))}${label('验收方式','<select name="gate">'+selectOpts({auto:'疑点转人工',manual:'每条人工复核'},c.gate)+'</select>')}</div>
 <small id="specHint"></small></section></div>
 <div class="card pad stickyPreview"><h2 class="between mb">提交预览${chip('仅本人可见','vio')}</h2><div id="previewSpec"></div>
 <button id="submitManual" class="btn wide primary mt">${icon(editingId?'check':'play')}${editingId?'保存并回到对话':'提交并启动'}</button>
 <button type="button" class="btn wide mt" onclick="manualToAgent()">${icon('bot')}${editingId?'保存并继续讨论':'带入 Agent 对话'}</button>
 <div class="tipNote row">${icon('info')}<span>生成和质检为模拟。一次性任务先加入队列，长期计划按时段和额度逐条派发。</span></div></div></form>`
}
function setField(name,value){$('#specForm').elements[name].value=value;formPreview()}
function addPhrase(t){const e=$('[name=prompt]');if(!e.value.includes(t))setField('prompt',(e.value+' '+t+'。').slice(0,800))}
function formPreview(){
 if(!$('#specForm'))return;
 editFields();
 const c=Object.fromEntries(new FormData($('#specForm')));
 for(const k of ['scene','limit','max_tries','low','high','goal','score_target','check_seconds'])c[k]=+c[k];
 if(manualState.scene!==c.scene&&/ · 展示短片$/.test(c.title)&&names.some(n=>c.title===n+' · 展示短片')){
   c.title=names[c.scene]+' · 展示短片';$('#specForm').elements.title.value=c.title
 }
 if(c.mode!=='loop')for(const k of Object.keys(loopDefaults))delete c[k];
 manualState=c;
 $$('[data-sel]').forEach(x=>x.classList.toggle('chosen',+x.dataset.sel===c.scene));
 const error=invalidSpec(c);
 $('#submitManual').disabled=!!error;
 $('#previewSpec').innerHTML=`<div class="refHero">${photo(c.scene,'')}<small class="duration">00:15</small></div>
 <h3 class="break">${esc(c.title)||'任务名称'}</h3><small>${pName(c.scene)} · ${names[c.scene]}</small>
 ${pairs([['运行方式',modes[c.mode]],['排期',specTime(c)],...(c.mode==='loop'?[['最低分 / 目标',c.score_target+' 分 · '+loopLabel(c)],['待复核时',c.on_review==='continue'?'有余量就继续':'等本人确认']]:[]),['计划数量',planLimit(c)],['画幅 / 时长',c.aspect+' · 15 秒'],['生成次数上限',c.mode==='loop'?'每条 '+c.max_tries+' 次':c.limit?c.limit*c.max_tries+' 次'+(['once','timed'].includes(c.mode)?' / 批':' / 天'):'每条 '+c.max_tries+' 次']])}
 ${error?'<p class="notice">'+esc(error)+'</p>':''}`
}
async function manualDraft(){
 const c=manualState,old=getPlan(editingId);
 return savePlan(old?'edit':'new',old,c,[{role:'user',text:'根据表单安排「'+c.title+'」，'+specTime(c)+'。'},{role:'assistant',text:reply(c)}],'human',manualKey)
}
function manualToAgent(){
 const error=invalidSpec(manualState);if(error)return tell(error);
 change(async()=>{const p=await manualDraft();manualState=null;editingId='';showThread(p.id)})
}
function sendManualForm(e){
 e.preventDefault();
 const error=invalidSpec(manualState);if(error)return tell(error);
 if(editingId)return manualToAgent();
 change(async()=>{
    const draft=await manualDraft();
    const p=draft.status==='draft'?await savePlan('start',draft,null,[{role:'assistant',text:'已从表单提交，接下来可以在对话里查看进度。'}]):draft;
    manualState=null;editingId='';thread=p.id;
    if(isLoop(p))openLoop(p.id);else if(['once','timed'].includes(p.spec.mode))forPlan(p.id);else{runFilter='all';go('runs')}
    tell('已提交到个人生产队列')
 })
}
function getSource(j){return j.entry||(j.source.includes('Agent')?'agent':'human')}
function listRows(){return filtered().filter(j=>(!taskPlan||j.plan===taskPlan)&&(!sourceFilter||getSource(j)===sourceFilter))}
function selectPage(v){for(const j of listRows().slice(10*listPage,10*listPage+10))selectJob(j.id,v);redrawList()}
function selectJob(id,v){if(v)selectedSet.add(id);else selectedSet.delete(id);if($('#bulk'))$('#bulk').innerHTML=bulkPanel();icons()}
function bulkPanel(){return selectedSet.size?`<div class="row wrap mb"><b>已选 ${selectedSet.size} 条</b>${btn('暂停等候项',"bulk('pause')",'pause')}${btn('恢复暂停项',"bulk('resume')",'play')}${btn('导出记录',"bulk('export')",'download')}${link('清空',"selectedSet.clear();redrawList()")}</div>`:''}
function bulk(op){
 let rows=[...selectedSet].map(lookup).filter(Boolean);if(op==='export')return downloadRecord('任务清单',rows);
 change(async()=>{
  let count=0;
  for(let j of rows){
    if(j.status!==(op==='pause'?'wait':'pause')||getPlan(j.plan)?.status==='paused')continue;
    if(offline){const plan=getPlan(j.plan);if(isLoop(plan)){if(['stopped','done'].includes(plan.status))continue;plan.watch.next_at=0}j.status=op==='pause'?'pause':'wait'}
    else try{await api('tasks/'+j.id,{op})}catch{continue}
    count++
  }
  selectedSet.clear();await sync();paint();tell('成功处理 '+count+' 条，跳过 '+(rows.length-count)+' 条')
 })
}
function redrawList(){$('#table').innerHTML=tableWrapper();icons()}
function moveList(d){listPage+=d;redrawList()}
function tableWrapper(){
 const n=listRows().length,max=Math.max(1,Math.ceil(n/10));listPage=Math.max(0,Math.min(listPage,max-1));
 return `<div id="bulk">${bulkPanel()}</div>${table()}<div class="between mt"><small>共 ${n} 条 · 第 ${listPage+1} / ${max} 页</small><div class="row"><button class="btn" ${listPage===0?'disabled':''} onclick="moveList(-1)">上一页</button><button class="btn" ${listPage+1>=max?'disabled':''} onclick="moveList(1)">下一页</button></div></div>`
}
function tasks(){
 const p=getPlan(taskPlan);
 return title(scope<0?'我的任务':projects[scope][0],'人工与 Agent 的任务统一排队、验收和入库。勾选任务可批量操作。',newTask())+
 `<section class="card pad">${p?`<div class="between mt mb wrap"><b>计划 · ${esc(p.spec.title)}</b><div class="row">${link('回到对话',"showThread('"+p.id+"')")}${link('清除计划筛选',"go('tasks')")}</div></div>`:''}
 <div class="between mb wrap"><div class="row wrap">${fields()}<select class="shortSelect" aria-label="按来源筛选" onchange="sourceFilter=this.value;applyQuery()">${selectOpts({'':'全部来源',human:'人工创建',agent:'Agent'},sourceFilter)}</select></div>${link('看板视图',"go('board')")}</div><div id="table">${tableWrapper()}</div></section>`
}
function board(){
 return title('任务看板','按来源或项目查看同一队列中的任务，点击卡片处理。',btn('列表视图',"go('tasks')",'list'))+
 `<div class="between mb wrap">${projectSelect()}<div class="seg">${[['','全部'],['human','人工创建'],['agent','Agent']].map(([k,v])=>`<button class="${k===sourceFilter?'on':''}" onclick="sourceFilter='${k}';paint()">${v}</button>`).join('')}</div></div>
 <div class="kanban">${['wait','run','review','ok'].map(s=>{
 const g=state.rows.filter(j=>(!sourceFilter||getSource(j)===sourceFilter)&&(projectFilter<0||j.project===projectFilter)&&(j.status===s||s==='wait'&&j.status==='pause')).reverse();
 return `<div class="lane"><div class="between mb">${chip(s==='wait'?'排队与暂停':S[s][0],S[s][1])}<small>${g.length} 条</small></div>${g.slice(0,12).map(j=>`<button class="card wide laneitem" onclick="details('${j.id}')"><div class="row">${photo(j.scene)}<div class="grow"><b>${esc(j.title)}</b><p class="muted small">${projectTitle(j)} · ${no(j)}</p></div></div>${s==='run'&&j.plan?progressBar(j):''}<div class="between mt"><small class="row">${icon(getSource(j)==='agent'?'bot':'user-round')}${j.status==='pause'?'已暂停':j.source}</small><small>${j.attempts}/${j.max_tries} 次</small></div></button>`).join('')||empty('暂无任务')}${g.length>12?link('查看全部',"go('tasks',"+projectFilter+",'"+s+"')"):''}</div>`
 }).join('')}</div>`
}
function plan(){
 return title('生产排期','北京时间 · 查看实际委托时段、额度和下一步操作。',newTask())+
 `<section class="card pad mb"><div class="between mb"><h2>已安排的计划</h2>${link('管理计划',"go('runs')")}</div>
 ${state.plans.filter(p=>['running','paused'].includes(p.status)).map(p=>`<button class="record" onclick="inspectPlan('${p.id}')">${photo(p.spec.scene)}<div class="grow"><b>${esc(p.spec.title)}</b><p>${p.origin} · ${specTime(p.spec,p)} · ${planLimit(p.spec)}</p></div>${chip(reason(p),'vio')}${icon('chevron-right')}</button>`).join('')||'<div class="notice neutral">尚无执行中的计划。提交人工任务或启动 Agent 后，会在这里显示执行时段。</div>'}</section>`+timeline()+`<section class="card pad mt"><div class="between mb"><h2>排期明细</h2>${fields()}</div><div id="table">${tableWrapper()}</div></section>`
}


function projectSelect(){
 return `<select aria-label="选择项目" class="shortSelect" onchange="projectFilter=+this.value;paint()"><option value="-1">全部项目</option>${selectOpts(Object.fromEntries(projects.map(([n],i)=>[i,n])),projectFilter)}</select>`
}
function mediaToggle(options){
 return `<div class="seg">${options.map(([key,label])=>`<button class="${key===mediaFilter?'on':''}" onclick="mediaFilter='${key}';paint()">${label}</button>`).join('')}</div>`
}
function output(){
 const rows=ok().filter(j=>(projectFilter<0||projectFilter===j.project)&&(mediaFilter==='all'||(mediaFilter==='used')===j.claimed)).reverse();
 return title('成片库','通过后进入个人库存。领用会触发已启动的库存计划重新计算缺口。',btn('管理补片',"go('auto')",'package-plus'))+
 `<section class="card pad"><div class="between mb wrap">${mediaToggle([['all','全部 '+ok().length],['free','可用 '+ok().filter(j=>!j.claimed).length],['used','已领用 '+ok().filter(j=>j.claimed).length]])}${projectSelect()}</div>
 <div class="grids">${rows.map(j=>`<div class="product">${cover(j)}<div class="between mt wrap">${chip(j.claimed?'已领用':'可领用',j.claimed?'':'green')}${j.claimed?link('再做一条',"create("+j.scene+",'"+j.id+"')"):link('领用成片',"act('"+j.id+"','claim')")}</div></div>`).join('')||empty('暂无匹配成片')}</div></section>`
}
function assets(){
 return title('素材库','选择团队已授权首帧，直接创建任务或引用到 Agent 对话。',chip('7 份可用 · 1 份已过期','vio'))+
 `<section class="card pad"><div class="between mb wrap"><div class="row wrap">${mediaToggle([['all','全部'],['ok','已授权'],['expired','已过期']])}${projectSelect()}</div><div class="finder row">${icon('search')}<input placeholder="搜索素材" aria-label="搜索素材" value="${esc(assetQ)}" oninput="assetQ=this.value;$('#assetResults').innerHTML=assetResults();icons()"></div></div>
 <div class="grids" id="assetResults">${assetResults()}</div></section>`
}
function assetResults(){
 return names.map((t,i)=>[t,i]).filter(([t,i])=>(projectFilter<0||projectFilter===sceneProject(i))&&(mediaFilter==='all'||(mediaFilter==='expired')===(i===3))&&(t+pName(i)).includes(assetQ.trim())).map(([t,i])=>`<div><button class="tile wide" onclick="assetDetail(${i})">${photo(i,'')}<div class="between mt"><b>${t}</b>${i===3?chip('已过期','gold'):icon('expand')}</div><small>${pName(i)} · 引用 ${state.rows.filter(j=>j.scene===i).length} 次</small></button>
 ${i===3?'<small class="block mt">暂停引用</small>':`<div class="row mt wrap">${btn('人工创建','create('+i+')','square-pen','ghost')}${btn('给 Agent','startNew('+i+')','bot','ghost')}</div>`}</div>`).join('')||empty('没有找到这份素材')
}
function assetDetail(i,fromChat=false){
 const used=state.rows.filter(j=>j.scene===i);
 modal(heading(names[i],pName(i)+' · 团队素材')+`<div class="assetDetail mt">${photo(i,'')}<div>${pairs([['使用范围','团队只读'],['素材状态',i===3?'已过期':'已授权'],['我的引用',used.length+' 次'],['已入库',used.filter(j=>j.status==='ok').length+' 条']])}<div class="notice neutral mt">素材可共享，引用后的任务和成片仅本人可见。</div></div></div>
 <div class="row end mt">${i===3?btn('返回','closePanel()'):btn('人工创建','create('+i+')','square-pen')+btn(fromChat?'随下一条消息引用':'带入 Agent',fromChat?'attachScene('+i+')':'startNew('+i+')','bot','primary')}</div>`,660)
}
function evidence(j){
 const p=getPlan(j.plan);
 return `<div class="thin"></div><div class="between mb"><h3>任务依据</h3>${p?link('回到对话',"showThread('"+p.id+"')"):chip('示例任务')}</div><p class="muted break">${esc(j.prompt)}</p>
 <div class="row wrap mt">${btn('查看记录',"recordDialog('"+j.id+"')",'file-clock')}${btn('导出工作流',"exportFlow('"+j.id+"')",'workflow')}</div>`
}
function downloadRecord(n,data){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download=n+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function exportFlow(id,attempt=0){
 const j=lookup(id),flow=structuredClone(workflowTemplate),wh={'9:16':[480,864],'16:9':[864,480],'1:1':[640,640]}[j.aspect];
 Object.assign(flow['6'].inputs,{width:wh[0],height:wh[1],length:362,prompt:attempt?j.versions[attempt-1].prompt:j.prompt+(!j.versions&&j.repair?' 修正要求 '+j.repair:'')});
 flow['5'].inputs.image='asset-'+j.scene+'.png';flow['7'].inputs.noise_seed=crypto.getRandomValues(new Uint32Array(1))[0];
 flow['15'].inputs.filename_prefix='video/studio_'+j.id+'_v'+(attempt||j.attempts||1);
 downloadRecord('H3-'+j.id+(attempt?'-v'+attempt:'')+'-API',flow);tell('已导出 API 工作流，请在 ComfyUI 的 input 目录准备 asset-'+j.scene+'.png')
}
function recordDialog(id){
 const j=lookup(id);
 modal(heading('任务记录',esc(j.title)+' · '+no(j))+`<div class="mt scrollLog">${logView(j.history?.slice().reverse()||[])}</div><div class="row end mt">${btn('导出任务记录',"exportTask('"+id+"')",'download')}</div>`)
}
function details(id){
 const j=lookup(id);if(!j)return;
 if(j.status==='review')return inspect(id);
 const p=getPlan(j.plan),action=(t,op,i)=>btn(t,"act('"+id+"','"+op+"')",i,'primary');
 modal(heading(esc(j.title),projectTitle(j)+' · 第 '+no(j)+' 条')+`<div class="row mt">${photo(j.scene,'cover')}<div class="grow">${status(j)}<p class="muted mt break">${esc(j.prompt)}</p></div></div>
 ${j.status==='run'&&j.plan?progressBar(j):''}
 ${pairs([['来源与排期',j.source+' · '+esc(j.schedule)],['素材',names[j.scene]],['视频规格',j.aspect+' · 15 秒 · 24 fps'],['生成次数',j.attempts+' / '+j.max_tries],['所属计划',p?link(esc(p.spec.title),"showThread('"+p.id+"')"):'示例任务']])}
 ${j.versions?.length?`<div class="between mt">${link('查看 Loop',"openLoop('"+p.id+"')")}${btn('查看版本',"versionDialog('"+j.id+"',"+j.versions.length+")",'history')}</div>`:''}
 ${j.history?.length?'<h3 class="mt mb">最近记录</h3>'+logView(j.history.slice().reverse(),3):''}
 <div class="row wrap mt">${btn('导出记录',"exportTask('"+id+"')",'download')}${btn('导出工作流',"exportFlow('"+id+"')",'workflow')}${btn('做同款',"create("+j.scene+",'"+id+"')",'copy')}
 ${isLoop(p)&&p.status==='stopped'&&j.status==='pause'?chip('Loop 已结束'):j.status==='pause'?p?.status==='paused'?btn('所属计划已暂停',"inspectPlan('"+p.id+"')",'pause'):action('继续排队','resume','play'):j.status==='wait'?action('暂停此条','pause','pause'):j.status==='ok'?(j.claimed?chip('已领用','green'):action('领用成片','claim','circle-check')):''}</div>`,590)
}
function notifications(){
 modal(heading('我的提醒','只显示当前账号的待办与最近事件')+`<div class="mt scrollList">${reviews().map(j=>`<button class="record" onclick="inspect('${j.id}')">${photo(j.scene)}<div class="grow"><b>${esc(j.title)}</b><p>${issue(j)[0]}</p></div>${chip('待复核','gold')}</button>`).join('')||empty('没有待处理的复核')}
 ${state.plans.filter(p=>p.events.length).sort((a,b)=>b.events[0].at-a.events[0].at).slice(0,6).map(p=>`<button class="record" onclick="showThread('${p.id}')">${sq('activity','blue')}<div class="grow"><b>${esc(p.spec.title)}</b><p>${stampText(p.events[0].at)} · ${esc(p.events[0].text)}</p></div>${icon('chevron-right')}</button>`).join('')}</div>`)
}
let rent=0;
function costPanel(){
 return `<section class="card pad mt"><h2>测算每条合格视频的算力成本</h2><p class="muted small mb mt">模拟参数可更改。用实测的单次耗时与通过率替换示意值，包含重做消耗。</p>
 <div class="trio">${[['mins','单次生成与质检（分钟）',15,1440],['util','机器利用率（%）',85,100],['passRate','每次尝试通过率（%）',70,100]].map(([k,t,v,m])=>label(t,`<input id="${k}" value="${v}" type="number" min="1" max="${m}" oninput="costStats(rent)">`)).join('')}</div><div class="notice neutral mt" id="costHints"></div></section>`
}
function costStats(total){
 rent=total;let [minutes,util,rate]=['mins','util','passRate'].map(k=>+$('#'+k).value);
 const count=Math.floor((+$('#days').value||30)*24*60*util*rate/(minutes*10000));
 $('#costHints').textContent=['mins','util','passRate'].every(k=>$('#'+k).checkValidity()&&$('#'+k).value)&&count?'预计本周期合格 '+count+' 条，每条约 ¥ '+(total/count).toFixed(2)+'。此处仅估算实例费用，不代表实测产能。':'请检查耗时和百分比范围。'
}
async function init(){await sync();if(offline&&(location.hash==='#loop'||!location.hash)){go('loops');return}if(offline&&location.hash==='#agent'){showThread('demoA');return}paint()}
init().catch(e=>{if(!state)authPage(false);else tell(e.message)});
setInterval(()=>refresh(true),offline?1000:2500);
setInterval(heartbeat,900);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state)refresh(true)})

