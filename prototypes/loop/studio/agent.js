'use strict';
const ideas=[
 ['repeat-2','Loop 迭代',exampleLoop],
 ['infinity','全天持续',seedText],
 ['moon','夜间生产','给山野咖啡做 15 秒竖屏视频，每晚 22:00 到次日 07:00，最多 8 条，缓慢推近咖啡豆。'],
 ['package-plus','库存补片','随行杯可用成片低于 6 条时补到 12 条，每天最多新增 8 条。'],
 ['timer','只跑一天','用香氛素材，只跑接下来 24 小时，每天 16 条，横屏，保持瓶身轮廓。']
];
const agentIcon=()=>`<span class="botMark">${icon('bot')}</span>`;
const statusP=p=>chip(...phases[p.status]);
function specTime(c,p){
 if(c.mode==='loop')return '每 '+intervalLabel(c.check_seconds)+'检查';
 if(c.mode==='night')return c.start+' – '+(c.end<c.start?'次日 ':'')+c.end;
 if(c.mode==='daily')return '每天 '+c.start;
 if(c.mode==='timed')return c.at.replace('T',' ');
 if(c.mode==='day')return p?.started?'至 '+stampText(p.started+86400):'从启动起 24 小时';
 if(c.mode==='stock')return '低于 '+c.low+' 补到 '+c.high+' 条';
 return c.mode==='always'?'24 小时循环':'本批完成即止'
}
function showThread(id){thread=id;draftInput='';attached=null;go('chat')}
function startNew(scene=null,text=''){
 closePanel();thread='new';draftInput=text;attached=scene;go('chat');$('#chatInput')?.focus()
}
function launchDraft(text,spec){
 change(async()=>{
  const plan=await savePlan('new',null,spec,[{role:'user',text},{role:'assistant',text:reply(spec)}]);
  showThread(plan.id)
 })
}
function stockChat(){
 const {rule,valid}=recalc();if(!valid)return tell('目标库存需要高于触发值');
 const spec={...baseSpec(projects[rule.project][1]),mode:'stock',low:rule.low,high:rule.high,limit:rule.limit,title:projects[rule.project][0]+' · 库存补片'};
 launchDraft('持续检查'+pName(spec.scene)+'，低于 '+spec.low+' 条就补到 '+spec.high+' 条，每天最多新增 '+spec.limit+' 条。',spec)
}
function parseLocal(text,base,initial){
 const c={...base},s=text.replaceAll('：',':').replaceAll('两','2').replace(/[零一二三四五六七八九十]+(?=\s*[条次张])/g,k=>{
  const digits='零一二三四五六七八九',num=x=>Math.max(0,digits.indexOf(x));return k.includes('十')?(num(k.split('十')[0])||1)*10+num(k.split('十')[1]):num(k)
 });
 const detect=[[/晨光|窗边/,1],[/山涧|岩台/,2],[/咖啡/,4],[/香氛|香水/,5],[/耳机/,6],[/背包/,7],[/随行杯|水杯|杯子/,1]];
 const found=detect.find(([r])=>r.test(s));
 if(attached!==null)c.scene=attached;else if(found)c.scene=found[1];
 const low=s.match(/(?:低于|少于|不足)\s*(\d+)/),high=s.match(/(?:补到|达到|至|补足|补齐到)\s*(\d+)\s*条/);
 const stock=low||high||/库存|补片/.test(s);
 const matches=[...s.matchAll(/(\d+)\s*条/g)].filter(m=>!/(低于|不足|少于|补到|达到|补齐到|补足|至|下|上|每)\s*$/.test(s.slice(0,m.index)));
 const quantity=matches.at(-1);
 if(stock)c.mode='stock';
 else if(/只跑|只执行|仅跑|仅运行|接下来|未来|限时|跑满|运行一天|一天后停|持续24小时后/.test(s)&&/24\s*(个)?小时|一天/.test(s))c.mode='day';
 else if(/夜间|每晚|晚上|夜里|凌晨|时段/.test(s))c.mode='night';
 else if(/全天|持续|循环|不停|不间断|长期|24\s*(个)?小时|一直/.test(s)||/每天|每日/.test(s)&&(initial||['once','timed'].includes(c.mode)))c.mode='always';
 else if(/一次性|一批|只做|做完就停|单次/.test(s)||initial&&quantity)c.mode='once';
 const times=[...s.matchAll(/(\d{1,2})[:点时](\d\d)?/g)].filter(x=>+x[1]<24&&+(x[2]||0)<60).map(x=>x[1].padStart(2,'0')+':'+(x[2]||'00'));
 if(times.length>=2){c.mode='night';c.start=times[0];c.end=times[1]}
 else if(times.length===1){c.start=times[0];if(c.mode!=='night')c.mode='daily'}
 if(low)c.low=+low[1];if(high)c.high=+high[1];
 if(/不限|无上限|不设.{0,3}上限|取消上限|没有上限/.test(s))c.limit=0;
 else if(quantity)c.limit=+quantity[1];
 else if(initial&&c.mode==='always'&&/一直|不停|不间断/.test(s))c.limit=0;
 if(/横屏|16:9/.test(s))c.aspect='16:9';else if(/方形|1:1/.test(s))c.aspect='1:1';else if(/竖屏|9:16/.test(s))c.aspect='9:16';
 if(/全部人工|全[部都]复核|每条(?:视频|短片|都|由|让|需要|交给|给|请|必须|先|\s)*(?:人工|我|复核)|逐条/.test(s))c.gate='manual';
 if(/自动验收|疑点|拿不准|有问题/.test(s))c.gate='auto';
 const tries=s.match(/(重做|重试|尝试|生成)\s*(?:最多)?\s*(\d+)\s*次/);if(tries)c.max_tries=+tries[2]+(/重/.test(tries[1])?1:0);
 if(c.scene!==base.scene)c.prompt=baseSpec(c.scene).prompt;
 if(initial||c.scene!==base.scene)c.title=pName(c.scene)+' · '+(c.mode==='stock'?'自动补片':c.scene===1?'晨光系列':'商品短片');
 const art=s.split(/[。！；，,\n]/).filter(k=>/镜头|色|光线|运镜|主体|平稳|推进|特写|音乐|旁白|背景|环境声|形变|色差|旋转|变形|拍摄|画面|字幕|聚焦|环绕|风格|自然|横移|慢动作/.test(k));
 parseLoop(c,base,s,initial,quantity);
 if(art.length)c.prompt=(initial?'':c.prompt+' ')+art.join('，')+'。';
 else if(c.mode!=='loop'&&!initial&&JSON.stringify(base)===JSON.stringify(c)&&!/修改|计划|任务|谢谢/.test(s))c.prompt+=' '+s;
 return c
}
function invalidSpec(c){
 if(c.mode==='loop'){
   if(!Number.isInteger(c.check_seconds)||c.check_seconds<5||c.check_seconds>86400)return '检查间隔为 5 到 86400 秒。';
   if(!Number.isInteger(c.score_target)||c.score_target<1||c.score_target>100)return '目标分数为 1 到 100 的整数。';
   if(!Number.isInteger(c.goal)||c.goal<0||c.goal>5000)return '目标为 0 至 5000 条，填 0 可持续执行。'
 }
 if(!c.title.trim()||!c.prompt.trim())return '请补充计划名称和画面要求。';
 if(c.prompt.length>800)return '画面描述过长，请缩短到 800 字以内。';
 if(c.limit<0||c.limit>500||(['once','daily','timed'].includes(c.mode)&&!c.limit))return '请填写 1 至 500 条。全天、时段和补片模式可用 0 表示不限。';
 if(c.low<1||c.low>98||c.high>99||c.low>=c.high)return '触发值需小于目标，库存范围为 1 至 99 条。';
 if(c.max_tries<1||c.max_tries>5)return '最多尝试 5 次，包含首次生成。';
 if(c.mode==='night'&&c.start===c.end)return '开始、结束时间需不同。全天运行可以选择“全天持续”。';
 if(c.mode==='timed'&&(!c.at||c.at<=cnTime(seconds()).slice(0,16)))return '请选择未来的启动时间。';
 return ''
}
function reply(c){
 if(c.mode==='loop')return explainLoop(c);
 const freq={always:'我会全天轮流派单',night:'我会在每天 '+specTime(c)+' 期间派单',day:'我会在启动后运行 24 小时，到点停止新增',stock:'我会在可用库存低于 '+c.low+' 条时补到 '+c.high+' 条，并扣除在途任务',daily:'我会每天 '+c.start+' 开始派单',once:'我会按批次安排生成',timed:'我会在 '+specTime(c)+' 启动'}[c.mode];
 return freq+'，'+(c.limit?(['once','timed'].includes(c.mode)?'共生成 ':'每天最多新增 ')+c.limit+' 条':'不设当日条数上限')+'。'+(c.gate==='manual'?'每条都交给你复核。':'通过的自动入库，有疑点的交给你复核。')
}
function sendMessage(e){
 e?.preventDefault();const text=$('#chatInput').value.trim();if(!text||submitting)return;
 const p=getPlan(thread),msg={role:'user',text},s=text.replace(/[。！\s]/g,'');
 if(isLoop(p)&&/^(立即检查|检查一次|现在检查)$/.test(s)&&p.status==='running')return checkNow(p.id);
 if(p&&/^(结束|停止|终止)(计划|生产|派单|运行|任务)?$/.test(s)&&['running','paused'].includes(p.status))return stopDialog(p.id);
 if(p&&/^(确认|开始|执行|启动|确定执行|确认启动|开始运行|开始执行)(计划|任务)?$/.test(s)&&p.status==='draft')return controlPlan(p.id,'start',text);
 if(p&&/^(暂停|先暂停)(任务|计划|派单|运行)?$/.test(s)&&p.status==='running')return controlPlan(p.id,'pause',text);
 if(p&&/^(继续|恢复|重启)(运行|任务|计划|派单|生成)?$/.test(s)&&p.status==='paused')return controlPlan(p.id,'resume',text);
 change(async()=>{
   chatBusy=true;$('#submitChat').disabled=true;$('#chatInput').disabled=true;$('#chatState').textContent='正在整理计划…';
   try{
    let answer='',c=null,editing=p?.status==='draft',op=p?'talk':'new';
    if(/进度|多少条了|执行情况|状态如何|到哪|运行情况|今天完成|查看状态|迭代记录|最新一版|改了什么|迭代情况|最近一版/.test(s)){
      if(!p){tell('先从历史记录选择计划，再查询进度');return}
      const n=countPlan(p);answer=isLoop(p)?loopReply(p):reason(p)+'。累计派发 '+n.total+' 条，已入库 '+n.ok+' 条，待你复核 '+n.r+' 条，重做 '+n.tries+' 次。'
    }else if(/^(你好|您好|帮助|你能做什么|可以做什么|怎么用|谢谢|在吗)/.test(s)||/暖色拱廊|(?:^|\D)([2-9]\d|[1-9]\d{2,}|[1-9]|1[0-46-9])秒(钟)?(的)?(视频|短片|成片)/.test(s)){
      answer=s.includes('暖色拱廊')?'这张图授权已过期，请换一张首帧。':'我能安排 15 秒商品短片。请告诉我商品、时段、条数和验收要求。可以直接编辑下方草稿。';
      if(!p)c=baseSpec(attached??1)
    }else{
      let base=p?.spec||baseSpec(attached??1),warn='';
      if(state.llm&&!offline){
        try{c=await api('agent/interpret',{message:text,spec:base});if(attached!==null)c.scene=attached}
        catch{warn='语言模型暂不可用，已切换到本地规则。'}
      }
      c??=parseLocal(text,base,!p);
      const problem=invalidSpec(c);if(problem){tell(problem);return}
      if(editing)op='edit';else op='new';
      answer=warn+(p&&!editing?'我会保留原计划。以下是新的独立草稿，确认后才会派单。':'')+reply(c)
    }
    const res=await savePlan(op,p,c,[msg,{role:'assistant',text:answer}]);
    if(page==='chat'&&(!p||p.id===thread)){thread=res.id;draftInput='';attached=null;paint()}
   }finally{chatBusy=false;if($('#submitChat')){$('#submitChat').disabled=false;$('#chatInput').disabled=false;$('#chatState').textContent=state?.llm?'已连接模型':'本地规则'}}
 })
}
function controlPlan(id,op,text=''){
 const p=getPlan(id);if(!p)return;
 if(op==='start'&&invalidSpec(p.spec))return tell(invalidSpec(p.spec));
 const answer={start:'计划已启动。你可以随时询问进度、暂停或结束派单。',pause:'已暂停新增，当前正在生成的一条会继续完成。',resume:'计划已恢复，下一轮会核对时段和剩余额度。',stop:'已结束派单，已有记录和成片会保留。'}[op];
 change(async()=>{
  const res=await savePlan(op,p,null,[{role:'user',text:text||{start:'确认启动',pause:'暂停计划',resume:'恢复计划',stop:'结束计划'}[op]},{role:'assistant',text:answer}]);
  draftInput='';closePanel();if(page==='chat')thread=res.id;paint();tell(answer)
 })
}
function stopDialog(id){
 const p=getPlan(id);
 modal(heading('结束这项计划？',esc(p.spec.title))+`<p class="muted mt">结束后不再派单，当前条继续完成。历史记录、验收和成片将保留。想晚一点继续时可以选择暂停。</p><div class="row end mt">${btn('返回','closePanel()','arrow-left')}${btn('确认结束',"controlPlan('"+id+"','stop')",'square','danger')}</div>`,440)
}
function planControls(p,compact=false){
 const call=op=>"controlPlan('"+p.id+"','"+op+"')";
 if(p.status==='draft')return btn('修改计划',"editPlan('"+p.id+"')",'sliders-horizontal')+btn('确认启动',call('start'),'play','primary');
 if(['paused','running'].includes(p.status))return btn('结束',"stopDialog('"+p.id+"')",'square')+(p.status==='paused'?btn('恢复计划',call('resume'),'play','primary'):btn('暂停计划',call('pause'),'pause','primary'));
 return btn('复制为新计划',"clonePlan('"+p.id+"')",'copy','primary')
}
function clonePlan(id){let c={...getPlan(id).spec};if(c.mode==='timed')c.mode='once';launchDraft('沿用上次计划的素材和参数，再建一份草稿。',c)}
function editPlan(id){
 const p=getPlan(id);
 if(p?.status!=='draft')return tell('已启动的计划请复制后修改');
 manualState={...p.spec};manualKey=freshId();editingId=id;go('manual')
}
function editFields(){
 const mode=$('[name=mode]').value,batch=['once','timed','daily'].includes(mode);
 $('#timeZone').classList.toggle('hidden',!['night','daily'].includes(mode));$('[name=end]').parentElement.classList.toggle('hidden',mode==='daily');
 $('#loopConfig').classList.toggle('hidden',mode!=='loop');
 $('#loopConfig').querySelectorAll('input,select').forEach(el=>el.disabled=mode!=='loop');
 $('#threshold').classList.toggle('hidden',mode!=='stock');$('#onceTime').classList.toggle('hidden',mode!=='timed');
 $('#limitLabel').textContent=['once','timed'].includes(mode)?'批次数量':'每日上限';
 $('#specHint').textContent=(batch?'本批数量至少为 1 条。':'每日上限填 0 表示不限制新增数量。')+'尝试次数包含首次，最多 5 次。';
}
function command(text){draftInput=text;$('#chatInput').value=text;$('#chatInput').focus()}
function composer(p){
 const draft=!p||p.status==='draft';
 const qs=draft?ideas.map(([ic,n,t])=>[ic,n,t]):[['activity','查询进度','查看进度'],['messages-square','新建对话',''],['folder-open','查看任务','view']];
 return `<div class="compose">
 <div class="suggest">${qs.map(([ic,k,t],i)=>btn(k,t==='view'?"forPlan('"+p.id+"')":t===''?"startNew()":draft?'command(ideas['+i+'][2])':"command('查看进度')",ic,'ghost')).join('')}</div>
 <form class="writeBox" onsubmit="sendMessage(event)">
 ${attached==null?'':`<div class="row attach">${photo(attached,'tiny')}${names[attached]}${round('x',"attached=null;paint()",'移除引用')}</div>`}
 <textarea id="chatInput" maxlength="800" rows="2" aria-label="给 Agent 发消息" oninput="draftInput=this.value" placeholder="${draft?'描述任务，或继续调整，例如「每天改成 12 条」':'询问进度、暂停或恢复，也可以描述一项新任务'}" onkeydown="if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();sendMessage()}">${esc(draftInput)}</textarea>
 <div class="between"><div class="row">${btn('选素材','picker()','paperclip','ghost')}<span class="muted small row" id="chatState">${icon('cpu')}${state.llm?'语言模型已配置':'本地规则'}</span></div><div class="row"><small class="hide">Enter 发送</small><button id="submitChat" aria-label="发送消息" class="send">${icon('arrow-up')}</button></div></div>
 </form></div>`
}
function picker(){
 modal(heading('引用首帧素材','选择后随下一条消息发给 Agent')+`<div class="grids mt">${Object.entries(sceneMap).map(([key,v])=>`<button class="tile" onclick="attachScene(${key})">${photo(+key,'')}<p class="cap">${v}</p></button>`).join('')}</div>`,720)
}
function attachScene(i){attached=i;closePanel();paint();$('#chatInput').focus()}
function historyPanel(){
 modal(heading('我的对话与计划','每项计划有独立的对话和运行记录')+`<div class="between mt"><h3>${state.plans.length} 项计划</h3>${btn('新建对话','startNew()','plus','primary')}</div><div class="mt scrollList">${state.plans.map(p=>`<button class="record" onclick="showThread('${p.id}')">${photo(p.spec.scene)}<div class="grow"><b>${esc(p.spec.title)}</b><p>${stampText(p.created)} · ${modes[p.spec.mode]}</p></div>${statusP(p)}</button>`).join('')||empty('暂时没有计划')}</div>`,500)
}
function chatCard(p){
 const c=p.spec,n=countPlan(p),draft=p.status==='draft';
 const fields=[['clock-3','执行周期',specTime(c,p)],['layers','新增数量',planLimit(c)],['ratio','成片规格','15 秒 · '+c.aspect],['scan-eye','验收方式',c.gate==='auto'?'疑点转人工':'每条人工复核']];
 if(isLoop(p)){
   fields[0]=['repeat-2','Loop 检查',specTime(c,p)];
   fields[2]=['target','目标',loopLabel(c)];
   fields[3]=['scan-eye','验收条件',c.score_target+' 分 · '+c.max_tries+' 次 / 条'];
 }
 return `<section class="planBubble card">
 <div class="between"><div class="row">${photo(c.scene,'planThumb')}<div class="grow"><h2>${esc(c.title)}</h2><small>${names[c.scene]} · 图生视频</small></div></div>${statusP(p)}</div>
 <div class="specGrid">${fields.map(([ic,k,v])=>`<div class="row">${icon(ic)}<div><small>${k}</small><b>${v}</b></div></div>`).join('')}</div>
 ${draft?'':`<div class="between miniStrip"><span>${reason(p)}</span><span>新增 ${n.total}　入库 ${n.ok}　复核 ${n.r}</span></div>`}
 <div class="row planActions"><button type="button" class="textbtn grow" onclick="${isLoop(p)&&!draft?'openLoop':'inspectPlan'}('${p.id}')">${icon('list-checks')}${draft?'全部参数':isLoop(p)?'迭代记录':'运行记录'}</button>${planControls(p)}</div>
 </section>`
}
function chat(){
 const p=getPlan(thread),c=p?.spec,isDraft=p?.status==='draft';
 const messages=p?.messages.length?p.messages:p?[{role:'assistant',text:'这是从'+(p.origin||'任务表单')+'创建的计划。你可以查看执行记录或在这里修改运行状态。',at:p.created}]:[];
 const renderRow=(m,n)=>m.role==='user'?`<div class="userTalk"><div class="txt">${esc(m.text)}</div>${avatar()}</div>`:`<div class="agentTalk">${agentIcon()}<div class="grow"><div class="row"><b>Frame Agent</b><small>${clock(m.at)}</small></div><p>${esc(m.text)}</p>${n===messages.length-1?chatCard(p):''}</div></div>`;
 return `<div class="chatShell"><div class="between chatHeading"><div class="row"><h1>Agent 对话</h1>${chip(offline?'离线模拟':'后台模拟','vio')}</div><div class="row">${btn('历史对话','historyPanel()','history')}${btn('新建对话','startNew()','plus','primary')}</div></div>
 <div class="chatGrid"><div class="chatBox card"><div class="chatTop between"><div class="row grow">${icon('messages-square')}<b class="clip">${p?esc(c.title):'新的生产任务'}</b></div><div class="row muted small">${icon('lock-keyhole')}仅本人可见</div></div>
 <div id="stream" class="stream">${p?messages.map(renderRow).join(''):`<div class="welcome">${agentIcon()}<h1>今天要做什么视频？</h1><p>告诉我用哪份素材、做多少条、什么时候开始。</p><div class="duo">${ideas.map(([ic,n,t],k)=>`<button onclick="command(ideas[${k}][2])" class="idea"><b class="row">${icon(ic)}${n}</b><p>${esc(t)}</p></button>`).join('')}</div></div>`}</div>
 ${composer(p)}</div><div class="sideChat">${p&&!isDraft?monitor(p):preflight(p)}</div></div></div>`
}
function preflight(p){
 const c=p?.spec||baseSpec(attached??1),images=[c.scene,...[0,2,1,4,5].filter(k=>k!==c.scene&&sceneProject(k)===sceneProject(c.scene))].slice(0,3);
 const items=[['calendar-clock','检查时段与额度',c.mode==='always'?'全天可运行，按账号轮流执行。':specTime(c,p)],['clapperboard','生成并验收','每条最多尝试 '+c.max_tries+' 次，包含首次。'],['folder-check','归入个人成片库',c.gate==='auto'?'存疑片段转入你的验收台。':'人工确认通过后入库。']];
 if(c.mode==='loop')items.splice(0,3,['repeat-2','定时与出片检查',specTime(c,p)+'，成片返回立即评估。'],['scan-eye','针对最低分调整','每项至少 '+c.score_target+' 分，每条最多 '+c.max_tries+' 次。'],['folder-check','沿用已通过的镜头约束',loopLabel(c)+(c.on_review==='continue'?'，复核时保留名额。':'，复核期间本 Loop 等待。')]);
 return `<section class="card pad refCard"><div class="between"><h2>${p?'参考素材':'团队素材'}</h2>${link(p?'更换':'选择',p?"editPlan('"+p.id+"')":"picker()")}</div>
 <button class="refHero" onclick="assetDetail(${c.scene},true)">${photo(c.scene,'')}<span>${icon('expand')}</span></button>
 <div class="between"><div><b>${names[c.scene]}</b><small class="block">${pName(c.scene)} · 首帧</small></div>${chip('已授权','green')}</div>
 </section>
 <section class="card pad flowCard"><div class="between mb"><h2>执行流程</h2><small>单卡串行</small></div>${items.map(([k,t,d],n)=>`<div class="flowStep">${sq(k,['','blue','green'][n])}<div><b>${t}</b><p>${d}</p></div></div>`).join('')}
 <div class="tipNote row">${icon('info')}<span>${offline?'离线演示需保持页面打开。服务端版关闭网页后可继续调度。':'服务进程在线时，关闭网页仍可调度。视频生成与质检为模拟。'}</span></div></section>`
}
function progressBar(j){
 return `<div class="miniProgress"><div class="between"><span data-stage="${j.id}">生成进度 · ${stage(j)}%</span><small>第 ${j.attempts} 次</small></div><div class="meter"><i data-pct="${j.id}" style="width:${stage(j)}%"></i></div></div>`
}
function logView(events,n=60){
 return `<div class="log">${events.slice(0,n).map(x=>`<div><i></i><small>${stampText(x.at)}</small><p>${esc(x.text)}</p></div>`).join('')||'<p class="muted">启动后显示调度记录</p>'}</div>`
}
function monitor(p){
 const n=countPlan(p),j=n.active,c=p.spec;
 return `<section class="card pad"><div class="between mb"><h2>实时执行</h2>${chip(reason(p),j?'green':'vio')}</div>
 <div class="row">${photo(c.scene,'planThumb')}<div class="grow"><b>${j?'第 '+j.order+' 条 · '+names[c.scene]:esc(c.title)}</b><small class="block">今日新增 ${n.used} / ${c.limit||'不限'}</small></div></div>
 ${j?progressBar(j):''}
 <div class="totals">${[['已派单',n.total],['已入库',n.ok],['待复核',n.r]].map(([k,v])=>`<div><strong>${v}</strong><small>${k}</small></div>`).join('')}</div>
 <div class="between">${link('查看任务',"forPlan('"+p.id+"')")}${n.r?link('去复核',"inspect('"+jobsOf(p).find(j=>j.status==='review').id+"')"):link('运行计划',"go('runs')")}</div></section>
 <section class="card pad"><div class="between mb"><h2>最近活动</h2>${link('全部记录',"inspectPlan('"+p.id+"')")}</div>${logView(p.events,5)}
 <div class="tipNote row">${icon('info')}<span>${offline?'当前为离线模拟，关闭或刷新将重置。':'服务端自动调度中，视频与验收为模拟。'}</span></div></section>`
}
function inspectPlan(id){
 const p=getPlan(id),c=p.spec,n=countPlan(p);
 modal(heading(esc(c.title),'个人计划 · '+stampText(p.created)+' 创建')+`<div class="between mt"><div class="row">${photo(c.scene)}<b>${names[c.scene]}</b></div>${statusP(p)}</div>
 ${pairs([['运行方式',modes[c.mode]+' · '+specTime(c,p)],['新增上限',planLimit(c)],...(isLoop(p)?[['最低分 / 目标',c.score_target+' 分 · '+loopLabel(c)],['待复核时',c.on_review==='continue'?'有余量就继续':'等本人确认']]:[]),['生成规格','H3 W6A8 · '+c.aspect+' · 15 秒'],['验收与重做',(c.gate==='auto'?'自动验收':'逐条复核')+' · 最多尝试 '+c.max_tries+' 次'],['累计派单',n.total+' 条 · 重做 '+n.tries+' 次']])}
 <div class="notice neutral mt">${esc(c.prompt)}</div>
 <div class="between mt"><h3>执行记录</h3>${link('导出计划',"savePlanFile('"+id+"')")}</div>
 <div class="scrollLog mt">${logView(p.events)}</div><div class="row end mt">${btn('回到对话',"showThread('"+id+"')",'messages-square')}${planControls(p)}</div>`,576)
}
function savePlanFile(id){downloadRecord('计划记录-'+id,{...getPlan(id),items:jobsOf(getPlan(id))})}
function forPlan(id){taskPlan=id;go('tasks');taskPlan=id;listPage=0;paint()}
function runs(){
 const list=state.plans.filter(p=>runFilter==='all'||p.status===runFilter);
 return title('运行计划','独立管理每次派单。暂停或结束后，正在生成的当前条会完成。',btn('新建对话','startNew()','plus','primary'))+
 `<div class="between mb wrap"><div class="seg flexScroll">${[['all','全部'],...Object.entries(phases).map(([k,[t]])=>[k,t])].map(([key,t])=>`<button class="${runFilter===key?'on':''}" onclick="runFilter='${key}';paint()">${t} ${state.plans.filter(p=>key==='all'||p.status===key).length}</button>`).join('')}</div>${btn('刷新','refresh()','refresh-cw')}</div>
 <div class="notice neutral mb row">${icon('info')}${offline?'离线模拟仅在网页打开时推进。':'进程在线时可在后台执行，生成与质检均为模拟。'} 按北京时间 00:00 重置每日额度。重做不重复扣除新增名额。</div>
 <div class="runGrid">${list.map(p=>runCard(p)).join('')||empty('暂无匹配计划，去 Agent 对话创建')}</div>`
}
function runCard(p){
 const n=countPlan(p),c=p.spec;
 return `<section class="card pad"><div class="between row"><div class="row grow">${photo(c.scene,'planThumb')}<div class="grow"><h2>${esc(c.title)}</h2><small>${modes[c.mode]}　·　${planLimit(c)}</small></div></div>${statusP(p)}</div>
 <div class="between mt"><small>${specTime(c,p)}</small><b class="focus small">${reason(p)}</b></div>
 ${n.active?progressBar(n.active):''}
 <div class="totals">${[['今日新增',n.used],['累计入库',n.ok],['待复核',n.r],['已重试',n.tries]].map(([k,v])=>`<div><strong>${v}</strong><small>${k}</small></div>`).join('')}</div>
 <div class="between wrap"><div class="row">${link('进入对话',"showThread('"+p.id+"')")}${isLoop(p)?link('查看 Loop',"openLoop('"+p.id+"')"):link('详情',"inspectPlan('"+p.id+"')")}</div><div class="row">${planControls(p,true)}</div></div></section>`
}
function homeRuns(){
 const p=activePlans()[0]||loopPlans()[0]||state.plans[0];
 return `<section class="card homeAgent"><div class="row grow">${agentIcon()}<div class="grow"><b>${p?esc(p.spec.title):'让 Agent 安排全天生产'}</b><p class="muted small">${p?reason(p)+' · '+specTime(p.spec,p)+' · '+planLimit(p.spec):'从一句话生成可调整的执行计划'}</p></div></div><div class="row wrap">${btn('Loop 任务',"go('loops')",'repeat-2','ghost')}${p?btn('打开对话',"showThread('"+p.id+"')",'messages-square'):btn('新建对话','startNew()','plus')}${link('运行计划',"go('runs')")}</div></section>`
}

