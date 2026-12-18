
'use strict';
const offline=!!window.samples, $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s)),projects=[['松绿随行杯',1,'#7559df'],['山野咖啡',4,'#ea8f45'],['暮光香氛',5,'#4686ec'],['声场耳机',6,'#21966b'],['远行背包',7,'#dc5d70']];
const names=['松绿标准图','晨光窗边','山涧岩台','暖色拱廊','山野咖啡','暮光香氛','声场耳机','远行背包'];
const S={wait:['排队中','blue'],run:['生成中','vio'],review:['待复核','gold'],ok:['已入库','green'],pause:['已暂停','']};
const pages={home:['layout-dashboard','我的工作台'],review:['inbox','验收台'],tasks:['list-checks','我的任务'],board:['columns-3','任务看板'],assets:['images','素材库'],auto:['workflow','自动补片'],output:['film','成片库'],plan:['calendar-days','生产排期'],budget:['calculator','月租估算']};
let state=null,actor=0,page='home',scope=-1,query='',filter='',period=0,noticeTimer,ruleDraft={},selected='',submitting=false;
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const icon=k=>`<i data-lucide="${k}" aria-hidden="true"></i>`;
const btn=(text,fn,i='',c='')=>`<button type="button" class="btn ${c}" onclick="${fn}">${i?icon(i):''}${text}</button>`;
const round=(k,fn,l)=>`<button type="button" class="round" aria-label="${l}" title="${l}" onclick="${fn}">${icon(k)}</button>`;
const link=(t,fn)=>`<button class="textbtn" onclick="${fn}">${t}${icon('chevron-right')}</button>`;
const sq=(i,c='')=>`<span class="sq ${c}">${icon(i)}</span>`;
const chip=(t,c='')=>`<span class="chip ${c}"><i></i>${t}</span>`;
const photo=(s,c='thumb',x='')=>`<span role="img" aria-label="${names[s]}" class="picture p${s%4} ${s>3?'new':''} ${c}">${x}</span>`;
const label=(t,val)=>`<label><span>${t}</span>${val}</label>`;
const projectTitle=j=>projects[j.project][0],no=j=>String(j.number).padStart(2,'0');
const mark=()=>`<div class="brand"><span class="sq">${icon('clapperboard')}</span><div><b>Frame Studio</b><small>视频生产工作台</small></div></div>`;
const status=j=>chip(...S[j.status]),reviews=()=>state.rows.filter(j=>j.status==='review'),ok=()=>state.rows.filter(j=>j.status==='ok');
const scoped=(idx)=>state.rows.filter(j=>j.project===idx);
const lookup=id=>state.rows.find(j=>j.id===id);
const avatar=()=>`<div class="avatar ${state.name==='陆川'?'b':''}">${esc(Array.from(state.name)[0])}</div>`;
const line=()=>'<div class="thin"></div>',empty=t=>`<div class="empty">${icon('layers')}<p>${t}</p></div>`;
function icons(){lucide.createIcons({attrs:{'stroke-width':1.8}})}
function tell(t){clearTimeout(noticeTimer);$('#toast').textContent=t;$('#toast').className='on';noticeTimer=setTimeout(()=>$('#toast').className='',3000)}
function modal(body,w=520){const d=$('#panel');d.style.width=w+'px';d.innerHTML=body;if(!d.open)d.showModal();icons()}
const closePanel=()=>{$('#panel').close();$('#panel').innerHTML=''};
const heading=(t,sub)=>`<div class="between mb"><div><h2>${t}</h2><small>${sub}</small></div>${round('x','closePanel()','关闭')}</div>`;
const title=(h,d,act='')=>`<div class="between hero"><div><h1>${h}</h1><p>${d}</p></div>${act}</div>`;
const newTask=()=>btn('新建任务','create()','plus','primary');
async function api(url,data){
 let res=await fetch('/api/'+url,data===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json','X-Studio':'1'},body:JSON.stringify(data)});
 let j=await res.json();if(!res.ok){if(res.status===401&&!url.startsWith('auth')){state=null;authPage(false)}throw new Error(typeof j.detail==='string'?j.detail:'请检查输入内容')}return j
}
async function sync(){state=offline?window.samples[actor]:await api('state')}
async function change(fn){if(submitting)return;submitting=true;try{await fn()}catch(e){tell(e.message)}finally{submitting=false}}
function authPage(reg){
 closePanel();document.body.className='';
 $('#app').innerHTML=`<section class="access"><div class="login card">${mark()}<h1>${reg?'创建独立账号':'登录工作台'}</h1><p class="muted">任务、验收和成片仅对当前账号可见。</p><form class="stack mt" onsubmit="entry(event,${reg})">${label('账号名称','<input required maxlength="30" name="name" autocomplete="username" placeholder="请输入名称">')}${label('密码','<input required type="password" minlength="8" maxlength="128" name="password" autocomplete="'+(reg?'new-password':'current-password')+'" placeholder="至少 8 位">')}${reg?label('起始数据','<select name="sample"><option value="0">空白工作台</option><option value="1">示例 A · 随行杯等 20 条</option><option value="2">示例 B · 背包等 8 条</option></select>'):''}<button class="btn primary">${reg?'创建并进入':'登录'}</button></form><div class="mt">${link(reg?'已有账号，登录':'首次使用，创建账号','authPage('+(!reg)+')')}</div><small class="footnote">本地演示 · 请用测试账号，视频生成为模拟流程。</small></div></section>`;icons()
}
function entry(e,reg){e.preventDefault();const d=new FormData(e.target);change(async()=>{await api('auth/'+(reg?'register':'login'),{name:d.get('name'),password:d.get('password'),example:+d.get('sample')||0});await sync();go('home')})}
async function exitUser(){await api('logout',{});state=null;selected='';authPage(false)}
function profile(){modal(heading(offline?'切换演示账号':'我的账号',offline?'离线示例仅演示视图切换。真实账号请使用服务端版。':'当前账号的任务和验收记录仅本人可见。')+(offline?window.samples.map((s,i)=>`<button class="record" onclick="swap(${i})"><div class="avatar ${i?'b':''}">${s.name[0]}</div><div class="grow"><b>${s.name}</b><p>示例账号 ${i?'B':'A'}</p></div>${i===actor?chip('当前账号','green'):icon('arrow-right')}</button>`).join(''):`<div class="record">${avatar()}<b class="grow">${esc(state.name)}</b>${btn('退出登录','exitUser()','log-out')}</div>`),405)}
function swap(i){if(!offline)return;actor=i;state=window.samples[i];period=0;selected='';go('home');tell('已切换至 '+state.name)}
function go(p='home',idx=-1,f='',q=''){closePanel();page=p;scope=idx;filter=f;query=q;document.body.classList.remove('showmenu');paint();window.scrollTo(0,0)}
function fold(){document.body.classList.toggle(innerWidth<920?'showmenu':'fold')}
function nav(k){let n=reviews().length;return `<button class="nav ${page===k&&scope<0?'selected':''}" onclick="go('${k}')">${icon(pages[k][0])}${pages[k][1]}${k==='review'&&n?'<em>'+n+'</em>':''}</button>`}
function sidebar(){
 const n=ok().length,total=state.rows.length,frac=n/Math.max(total,1)
 return `<aside><div class="between">${mark()}${round('search','searchBox()','搜索任务')}\n${round('square-pen','create()','创建任务')}</div>
 <div>${nav('home')}${nav('review')}</div>
 <div><div class="section">工作空间${round('plus','create()','添加任务')}</div>${['tasks','board','plan','assets','auto','output'].map(nav).join('')}</div>
 <div><div class="section">我的项目 ${icon('chevron-down')}</div>${projects.map(([t,m,c],i)=>{const num=scoped(i).length;return num?`<button class="nav ${scope===i?'selected':''}" onclick="go('tasks',${i})"><i class="dot" style="background:${c}"></i>${t}<small>${num}</small></button>`:''}).join('')||'<small>　暂无项目</small>'}</div>
 <div>${nav('budget')}</div>
 <div class="sidefoot"><button class="quota wide" onclick="go('board')"><div class="between"><b>我的交付进度</b><small>${Math.round(frac*100)}%</small></div><div class="bar">${Array.from({length:20},(_,i)=>'<i class="'+(i<Math.round(20*frac)?'purple':'')+'"></i>').join('')}</div><small>已入库 ${n} 条，共 ${total} 条</small></button><button class="account wide row" onclick="profile()">${avatar()}<div class="grow"><b>${esc(state.name)}</b><small>${offline?'切换演示账号':'个人空间'}</small></div>${icon('chevrons-up-down')}</button></div></aside>`
}
function paint(){
 const name=scope<0?pages[page][1]:projects[scope][0]
 $('#app').innerHTML=`<div class="layout">${sidebar()}<div class="main"><header class="top between"><div class="row">${round('panel-left','fold()','切换侧栏')}<span class="crumb">${name}</span></div><div class="row"><small class="row hide">${icon('lock-keyhole')}仅本人可见</small>${btn(offline?'切换账号':'我的账号','profile()','user-round','primary')}${round('bell',"go('review')",'验收通知')}<button onclick="profile()" aria-label="打开账号菜单">${avatar()}</button></div></header>
 <main class="page">${({home,review,assets,auto,output,budget,tasks,board,plan})[page]()}</main>
 <div class="footnote between"><span>${offline?'离线原型':'本地 Demo'} · 模拟生成</span><span>MiniMax H3　/　RTX 4090 24 GB　/　单卡</span></div></div></div>`;
 if(page==='auto')recalc();if(page==='budget')estimate();icons()
}
function home(){
 const items=state.rows,n=reviews().length,y=ok().length,x=items.filter(j=>j.status==='run').length,wait=items.length-x-y-n;
 const quick=[['square-pen','创建视频','填写需求与交付时间','create()',''],['calendar-clock','安排生产','查看今日排期',"go('plan')",'blue'],['images','从素材库开始','选取授权首帧',"go('assets')",'gold'],['bot','Agent 自动补片','配置库存与上限',"go('auto')",'green']];
 const counters=[['layers','全部任务',items.length,'个人空间',projects.filter((p,i)=>scoped(i).length).length+' 个项目',"go('tasks')"],['loader','待交付',wait+x,'排队与生成',x+' 生成中 · '+wait+' 等候',"go('board')"],['scan-eye','待我复核',n,'人工验收',n?'有疑点需确认':'已全部处理',"go('review')"],['circle-check','已入库',y,'合格成片',items.length?'完成 '+Math.round(y/items.length*100)+'%':'暂无任务',"go('output')"]];
 return title('你好，'+esc(state.name),n?'你有 '+link(n+' 条视频待复核',"go('review')")+'，其他任务继续执行。':'从素材库选择商品，安排下一条视频。',newTask())+
 `<div class="stack"><section class="quad">${quick.map(([i,t,d,f,c])=>`<button class="action" onclick="${f}">${sq(i,c)}<div class="grow"><b>${t}</b><small>${d}</small></div></button>`).join('')}</section>
 <section class="quad metrics">${counters.map(([i,t,num,h,d,f])=>`<button class="metric" onclick="${f}"><div class="row">${sq(i)}<div><small>${h}</small><b>${t}</b></div></div><div class="row"><span class="num">${num}</span><small>${d}</small></div></button>`).join('')}</section>
 <div class="cards2">${timeline()}${progress()}</div>
 <div class="cards2"><section class="card pad"><div class="between heading"><h2>最近入库</h2>${link('全部成片',"go('output')")}</div>${recent()}</section><section class="card pad"><div class="between heading"><h2>我的待办</h2>${link('验收台',"go('review')")}</div>${reviews().slice(0,3).map(j=>`<button class="record" onclick="inspect('${j.id}')">${photo(j.scene)}<div class="grow"><b>${projectTitle(j)} · ${esc(j.title)}</b><p>${issue(j)[0]}</p></div>${icon('chevron-right')}</button>`).join('')||empty('暂无待办')}</section></div></div>`
}


function timeline(){
 const list=[1,0,2,3,4].filter(i=>scoped(i).length)
 const names=period?['周一','周二','周三','周四','周五','周六','周日']:['08:00','10:00','12:00','14:00','16:00','18:00']
 return `<section class="card pad"><div class="between heading"><div><h2>我的生产排期</h2><small>${period?'本周':'今日'} · 项目交付窗口示意</small></div><div class="seg">${['今天','本周'].map((x,i)=>`<button class="${period===i?'on':''}" onclick="period=${i};paint()">${x}</button>`).join('')}</div></div>
 <div class="schedule">${list.map((i,k)=>{let [t,img,c]=projects[i],group=scoped(i),done=group.filter(j=>j.status==='ok').length;
 let [start,w]=period?[[2,34],[20,35],[43,40],[53,41],[10,45]][k]:[[1,31],[20,43],[46,37],[63,37],[9,35]][k];
 return `<div class="track"><div class="trackname">${t}</div><div class="rail"><button class="slot" title="${t} · ${done} / ${group.length}" onclick="go('tasks',${i})" style="left:${start}%;width:${w}%;background:${c}27">${photo(img,'tiny')}<span class="grow name">${['晨间展示','新品短片','质感特写','新品预热','户外系列'][k]}</span><small>${done}/${group.length}</small></button></div></div>`}).join('')||empty('添加任务后显示排期')}
 ${list.length?`<div class="axis"><span></span><div>${names.map(t=>'<span>'+t+'</span>').join('')}</div></div><div class="now" style="left:${period?'calc(33% + 67px)':'calc(55% + 45px)'}"></div>`:''}</div></section>`
}
function progress(){
 let total=state.rows.length,n=ok().length,r=reviews().length,b=total-r-n;
 let offset=0;const group=[['已入库',n,'#7359e8'],['待复核',r,'#f0ac44'],['待交付',b,'#dfe3ee']]
 return `<section class="card pad"><div class="between heading"><div><h2>交付进度</h2><small>已入库 ${n} / ${total} 条</small></div>${link('看板',"go('board')")}</div>
 <div class="ring"><svg viewBox="0 0 168 168"><circle cx="84" cy="84" r="72" fill="none" stroke="#f4f4f6" style="stroke-width:15"/>${group.map(([t,num,c])=>{let v=100*num/(total||1),s=`<circle cx="84" cy="84" r="72" pathLength="100" transform="rotate(-90 84 84)" fill="none" stroke="${c}" stroke-dasharray="${Math.max(v-(v===100?0:0.7),0)} 100" stroke-dashoffset="${-offset}" style="stroke-width:15"/>`;offset+=v;return s}).join('')}</svg><div class="ringtext"><div class="num">${Math.round(n*100/(total||1))}%</div><small>已完成交付</small></div></div>
 <div class="legend">${group.map(([t,num,c])=>`<span><i class="dot" style="color:${c}"></i>${t} <b>${num}</b></span>`).join('')}</div></section>`
}
function issue(j){return j.project===0?['6.2 秒 · 杯盖疑似变色','杯盖右侧有一条亮边。请确认是自然反光还是颜色偏移。','减弱侧光，缩小运镜幅度，保持杯盖和杯身同色。']:['8.4 秒 · 主体轮廓变化','镜头移动时主体边缘短暂变形。请对照原素材检查产品外观。','保持商品轮廓，改用固定机位后缓慢推近。']}
function cover(j){return `<button class="grow" onclick="details('${j.id}')">${photo(j.scene,'','<span class="duration">00:15</span>')}<div class="cap">${esc(j.title)}</div><small>${projectTitle(j)} · ${no(j)}</small></button>`}
function recent(){
 let v=ok().reverse(),arr=[];for(let j of v)if(!arr.some(i=>i.scene===j.scene))arr.push(j)
 return v.length?'<div class="recent">'+arr.concat(v.filter(i=>!arr.includes(i))).slice(0,4).map(cover).join('')+'</div>':empty('暂无合格成片')
}
const fields=()=>`<div class="row tools"><div class="finder row">${icon('search')}<input placeholder="搜索我的任务" aria-label="搜索我的任务" value="${esc(query)}" oninput="query=this.value;applyQuery()"></div>
 <select aria-label="按状态筛选" onchange="filter=this.value;applyQuery()"><option value="">所有状态</option>${Object.entries(S).map(([s,[t]])=>`<option value="${s}" ${filter===s?'selected':''}>${t}</option>`).join('')}</select></div>`;
function filtered(){let q=query.toLowerCase().trim();return state.rows.filter(j=>(scope<0||scope===j.project)&&(!filter||j.status===filter)&&[projectTitle(j),j.title,j.source,no(j)].join(' ').toLowerCase().includes(q)).reverse()}
function applyQuery(){$('#table').innerHTML=table();icons()}
function table(){
 const rows=filtered()
 return rows.length?`<div class="tablewrap"><table><thead><tr><th>任务名称</th><th>所属项目</th><th>状态</th><th>任务来源</th><th>生成次数</th><th>排期</th><th></th></tr></thead><tbody>${rows.map(j=>`<tr><td><button class="row celltitle" onclick="details('${j.id}')">${photo(j.scene)}<div><b>${esc(j.title)}</b><small>第 ${no(j)} 条 · 15 秒 · ${j.aspect}</small></div></button></td><td>${projectTitle(j)}</td><td>${status(j)}</td><td>${j.source}</td><td>${j.attempts} / ${j.max_tries}</td><td>${esc(j.schedule)}</td><td>${link(j.status==='review'?'去复核':'详情',"details('"+j.id+"')")}</td></tr>`).join('')}</tbody></table></div>`:empty('没有匹配的任务')
}
function tasks(){return title(scope<0?'我的任务':projects[scope][0],'只显示当前账号的任务、排期和验收结果。',newTask())+`<section class="card pad"><div class="between mb">${fields()}${link('看板视图',"go('board')")}</div><div id="table">${table()}</div></section>`}
function board(){
 return title('任务看板','按处理阶段查看我的任务，点击卡片查看详情。',btn('列表视图',"go('tasks')",'list'))+`<div class="kanban">${['wait','run','review','ok'].map(s=>{let g=state.rows.filter(j=>j.status===s||s==='wait'&&j.status==='pause').reverse()
 return `<div class="lane"><div class="row mb">${chip(s==='wait'?'等候与暂停':S[s][0],S[s][1])}<small>${g.length}</small></div>${g.map(j=>`<button class="card wide laneitem" onclick="details('${j.id}')"><div class="row">${photo(j.scene)}<div class="grow"><b>${esc(j.title)}</b><p class="muted small">${projectTitle(j)} · ${no(j)}</p></div></div><div class="between mt"><small>${j.status==='pause'?'已暂停':j.source}</small><small>${j.attempts}/${j.max_tries} 次</small></div></button>`).join('')||empty('暂无任务')}</div>`}).join('')}</div>`
}
function plan(){return title('生产排期','展示个人项目的计划窗口。实际出片时间由单卡队列决定。',newTask())+timeline()+'<div class="card pad mt"><h2 class="mb">任务明细</h2>'+table()+'</div>'}
function output(){return title('成片库','仅展示本人通过验收的成片。领用后会从可用库存中扣除。')+`<section class="card pad grids">${ok().reverse().map(cover).join('')||empty('还没有合格成片')}</section>`}
function assets(){return title('素材库','演示团队授权的素材可以复用。生成结果仅归创建者所有。',newTask())+`<section class="card pad"><div class="between mb"><h2>团队素材</h2>${chip('7 份可用 · 1 份已过期','vio')}</div><div class="grids">${names.map((t,i)=>`<button class="tile" onclick="${i===3?"tell('该素材授权已过期')":'create('+i+')'}">${photo(i,'')}<div class="between mt"><b>${t}</b>${i===3?chip('已过期','gold'):icon('arrow-up-right')}</div><small>${i===3?'暂停引用':'已授权 · 用作首帧'}</small></button>`).join('')}</div></section>`}
function searchBox(){modal(heading('搜索个人空间','按项目、任务名称或来源搜索')+'<form onsubmit="event.preventDefault();go(\'tasks\',-1,\'\',this.q.value)"><input autofocus name="q" placeholder="搜索我的任务"><button class="btn primary mt">搜索</button></form>')}


function inspect(id){selected=id;go('review')}
function review(){
 const list=reviews(),j=list.find(q=>q.id===selected)||list[0];
 const head=title('验收台','逐条核对个人任务。待复核不会阻塞后续生成。',chip(list.length+' 条待复核',list.length?'gold':'green'));
 if(!j)return head+empty('已处理所有待复核任务')
 const [problem,detail,fix]=issue(j)
 return head+`<div class="reviewLayout"><div class="card pad"><h2 class="mb">待处理</h2>${list.map(x=>`<button class="record ${x===j?'active':''}" onclick="inspect('${x.id}')">${photo(x.scene)}<div class="grow"><b>${esc(x.title)}</b><p>${projectTitle(x)} · ${no(x)}</p></div></button>`).join('')}</div>
 <div class="card pad"><div class="between mb"><h2>${projectTitle(j)} · ${esc(j.title)}</h2>${chip('第 '+j.attempts+' 版','vio')}</div>
 <div class="duo">${[j.project===0?0:j.scene,j.scene].map((s,i)=>`<div>${photo(s,i?'inspectpic zoom':'inspectpic')}<p class="mt">${i?'候选片关键帧 · 局部示意':'商品参考图'}</p></div>`).join('')}</div>
 <div class="timeline" style="--at:${j.project===0?'41.33':'56'}%"></div><div class="between small muted"><span>00:00</span><b class="focus">${problem.split(' · ')[0]}</b><span>00:15</span></div><div class="notice mt"><b>${problem}</b><p>${detail}</p></div>
 </div><section class="card pad"><h2 class="mb">验收记录</h2>${pairs([['视频规格','竖屏 · 15 秒'],['音画完整性','通过'],['相似度检查','通过'],['主体一致性','待确认'],['剩余尝试',j.max_tries-j.attempts+' 次']])}
 <div class="thin"></div><h3>Agent 重做建议</h3><p class="muted mt">${fix}</p><div class="stack mt">${btn('通过入库',"act('"+j.id+"','pass')",'check','primary wide')}${btn('退回重做',"act('"+j.id+"','redo')",'rotate-ccw','wide')}</div><small class="footnote">此处为静帧演示，操作更新本人任务状态。</small></section></div>`
}
const pairs=rows=>`<div class="pairs">${rows.map(([k,v])=>`<div class="between"><span class="muted">${k}</span><b>${v}</b></div>`).join('')}</div>`;
function details(id){
 const j=lookup(id);if(!j)return;if(j.status==='review')return inspect(id)
 const actBtn=(t,op,i)=>btn(t,"act('"+id+"','"+op+"')",i,'primary')
 modal(heading(esc(j.title),projectTitle(j)+' · 第 '+no(j)+' 条')+`<div class="row mb">${photo(j.scene,'cover')}<div class="grow">${status(j)}<p class="mt">${esc(j.prompt)}</p></div></div>
 ${pairs([['生成规格',j.aspect+' · 15 秒'],['排期',esc(j.schedule)],['任务来源',j.source],['已尝试',j.attempts+' / '+j.max_tries]])}
 <div class="row mt end">${btn('导出任务记录',"exportTask('"+id+"')",'download')}${j.status==='pause'?actBtn('继续排队','resume','play'):j.status==='wait'?actBtn('暂停此条','pause','pause'):j.status==='ok'?(j.claimed?chip('已领用','green'):actBtn('领用成片','claim','circle-check')):''}</div>`)
}
function exportTask(id){
 if(!offline){location.assign('/api/tasks/'+id+'/report');return}
 const item=lookup(id);if(!item)return;
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(item,null,2)],{type:'application/json'}));a.download='任务记录-'+item.number+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function act(id,op){change(async()=>{
 if(offline){const j=lookup(id);if(!j)return;if(op==='claim')j.claimed=true;else j.status={pass:'ok',redo:'wait',pause:'pause',resume:'wait'}[op];if(op==='redo')j.source='复核退回'}
 else await api('tasks/'+id,{op})
 await sync();closePanel();selected='';paint();tell({pass:'通过验收，已入库',redo:'该条已重新排队',claim:'已领用，可用库存减 1',pause:'已暂停',resume:'已恢复排队'}[op])
})}
function create(scene=scope>=0?projects[scope][1]:1){
 modal(heading('新建视频任务','任务默认仅本人可见，使用团队授权素材')+
 `<form class="stack" onsubmit="add(event)">${label('任务名称','<input name="title" required maxlength="48" value="'+names[scene]+' · 展示短片">')}
 <div class="duo">${label('首帧素材',`<select onchange="$('#selectedpic').innerHTML=photo(+this.value)" name="scene">${names.map((x,i)=>i===3?'':`<option value="${i}" ${i===scene?'selected':''}>${x}</option>`).join('')}</select>`)}<div class="row preview"><span id="selectedpic">${photo(scene)}</span><small>团队已授权 · 只读引用</small></div></div>
 ${label('镜头与验收要求','<textarea required name="prompt" rows="3" maxlength="800">镜头缓慢推近，保持主体外形和色彩一致。保留环境声，无字幕、无旁白。</textarea>')}
 <div class="trio">${label('成片数量','<input name="count" type="number" required min="1" max="30" value="3">')}${label('画幅','<select name="aspect"><option>9:16</option><option>16:9</option><option>1:1</option></select>')}${label('每条最多尝试','<input type="number" required name="max_tries" min="1" max="5" value="3">')}</div>
 <div class="duo">${label('启动方式','<select name="mode" id="mode" onchange="clockField()"><option>立即</option><option selected>定时一次</option><option>每天</option></select>')}<div id="when"></div></div>
 <div class="notice neutral row">${icon('lock-keyhole')}每条 15 秒 · 疑点转人工 · 演示只保存排期</div>
 <div class="row end">${btn('取消','closePanel()')}<button class="btn primary">${icon('plus')}加入我的任务</button></div></form>`,580);clockField()
}
function clockField(){const mode=$('#mode').value;$('#when').innerHTML=mode==='立即'?'':label('开始时间 · 上海',mode==='每天'?'<input type="time" name="when" required value="22:00">':'<input type="datetime-local" name="when" required value="'+new Date(Date.now()+32*3600000).toISOString().slice(0,10)+'T22:00">')}
function insertLocal(v,count,source){let n=scoped(v.project).length;for(let i=0;i<count;i++)state.rows.push({...v,id:'local'+actor+'x'+state.rows.length,number:n+i+1,status:'wait',source,attempts:0,claimed:false})}
function add(e){e.preventDefault();const d=Object.fromEntries(new FormData(e.target)),scene=+d.scene;
 const job={scene,title:d.title.trim(),project:scene<4?0:scene-3,prompt:d.prompt.trim(),count:+d.count,aspect:d.aspect,max_tries:+d.max_tries,schedule:d.mode==='定时一次'?d.when.replace('T',' '):d.mode+(d.when?' '+d.when:'' )};
 if(!job.title||!job.prompt)return tell('请填写任务名称和画面要求')
 change(async()=>{if(offline)insertLocal(job,job.count,'人工排期');else await api('tasks',job);await sync();go('tasks');tell('已添加 '+job.count+' 条个人任务')})
}
function auto(){
 ruleDraft={...state.rule};const r=ruleDraft
 const field=(t,key,max)=>label(t,`<input type="number" id="${key}" required min="1" max="${max}" oninput="recalc()" value="${r[key]}">`)
 return title('Agent 自动补片','按当前账号的可用库存和在途任务计算，其他用户独立计数。',chip(r.enabled?'规则已启用':'规则已暂停',r.enabled?'green':''))+
 `<div class="duo"><section class="card pad stack"><h2>个人补片规则</h2>
 ${label('目标项目',`<select id="proj" onchange="recalc()">${projects.map(([p],i)=>`<option value="${i}" ${i===r.project?'selected':''}>${p}</option>`).join('')}</select>`)}
 <div class="duo">${field('库存低于多少条时触发','low',98)}${field('补到多少条','high',99)}</div>
 ${field('今天最多新增条数 · 本人所有项目合计','limit',50)}
 <label class="row"><input type="checkbox" id="enabled" onchange="recalc()" ${r.enabled?'checked':''}>启用自动补片</label>
 <div class="notice neutral">生产方案每 15 分钟检查一次。演示版点击右侧按钮，手动模拟一轮。</div>
 <div class="row end">${btn('保存规则',"dispatch('save')",'save')}</div></section>
 <section class="card pad"><div class="between"><h2>本轮派单测算</h2>${chip('仅本人','vio')}</div><div id="calc"></div><button class="btn primary wide mt" id="push" onclick="dispatch('dispatch')">${icon('play')}模拟派单</button></section></div>
 <section class="card pad mt"><h2 class="mb">自动生产流程</h2><div class="steps">${['查库存','扣除在途','派发任务','生成与验收','合格入库','再次检查'].map((x,i)=>`<div class="row"><b class="sq">${i+1}</b>${x}</div>`).join(icon('arrow-right'))}</div></section>`
}
function recalc(){
 const v=k=>+$('#'+k).value,rule={project:v('proj'),low:v('low'),high:v('high'),limit:v('limit'),enabled:$('#enabled').checked};
 const list=scoped(rule.project),good=list.filter(j=>j.status==='ok'&&!j.claimed).length,held=list.filter(j=>j.status!=='ok').length,remain=Math.max(0,rule.limit-state.rule.used);
 const valid=['low','high','limit'].every(k=>$('#'+k).validity.valid)&&rule.high>rule.low
 const n=valid&&rule.enabled&&good<rule.low?Math.max(0,Math.min(remain,rule.high-good-held)):0;
 $('#calc').innerHTML=`<div class="record mt">${photo(projects[rule.project][1])}<b>${projects[rule.project][0]}</b></div>${pairs([['可用成片',good+' 条'],['在途（含暂停与复核）',held+' 条'],['今日剩余额度',remain+' 条']])}<div class="notice neutral mt"><div class="between"><b>本轮新增</b><div class="num focus">${n} 条</div></div><p>${!valid?'请检查数量，目标需要高于触发值。':!rule.enabled?'规则已暂停。':good>=rule.low?'可用库存充足。':!remain?'今日额度已用完。':n?'目标 '+rule.high+' − 可用 '+good+' − 在途 '+held+'，最多新增 '+remain+' 条。':'在途任务已覆盖缺口。'}</p></div>`
 $('#push').disabled=!n;return {rule,n,valid}
}
function dispatch(op){const {rule,n,valid}=recalc();if(!valid)return tell('请检查规则参数');change(async()=>{
 let added=n;
 if(offline){state.rule={...rule,used:state.rule.used};if(op==='dispatch'){insertLocal({project:rule.project,scene:projects[rule.project][1],title:'库存补片',prompt:'保持商品一致，采用不同镜头。',max_tries:3,schedule:'立即',aspect:'9:16'},n,'Agent 补片');state.rule.used+=n}}
 else added=(await api('rules/'+op,rule)).added;
 await sync();paint();tell(op==='save'?'已保存个人规则':'本轮新增 '+added+' 条，已计入在途')
})}


function budget(){
 return title('月租估算','AutoDL 普通容器 · 1 张 RTX 4090 24 GB · 公开价按量测算',chip('预算工具','vio'))+`<div class="duo">
 <section class="card pad stack"><h2>计费参数</h2>
 ${label('计费口径','<select id="billing" onchange="estimate()"><option value="hour">按时价折算</option><option value="gpu">已知纯 GPU 包月价</option><option value="all">已知含盘包月总价</option></select>')}
 <div id="charge"></div><div class="duo">${label('连续开机天数','<input type="number" oninput="estimate()" id="days" min="1" max="365" value="30">')}${label('数据盘总量 GB','<input type="number" oninput="estimate()" id="disk" value="200" min="50" max="20000">')}</div>
 ${label('扩容单价（元 / GB / 天）','<input id="diskprice" type="number" oninput="estimate()" value="0.0066" min="0" step="0.0001">')}
 <div class="notice neutral">普通容器默认有 30 GB 系统盘、50 GB 数据盘。数据盘总量设为 200 GB 时，在购买页填写扩容 150 GB。</div></section>
 <section class="card pad"><h2>费用预估</h2><div id="money"></div><div class="thin"></div><p class="muted">扩容单价沿用会员参考值，具体随主机而变。包月订单已含扩容费时只取订单总额。未计入其他服务、备份、外部模型与授权成本。</p><div class="mt row"><a href="https://www.autodl.com/home" target="_blank" rel="noreferrer">GPU 公价</a><a href="https://www.autodl.com/docs/local_disk/" target="_blank" rel="noreferrer">数据盘计费</a><a href="https://www.autodl.com/docs/price/" target="_blank" rel="noreferrer">包月规则</a></div></section></div>`
}
function estimate(){
 const mode=$('#billing').value,r=$('#charge');
 if(mode!==r.dataset.mode){r.dataset.mode=mode;
 r.innerHTML=mode==='hour'?label('每小时 GPU 价','<select onchange="estimate()" id="price"><option value="1.88">会员 · 1.88 元 / 时</option><option value="1.98">普通用户 · 1.98 元 / 时</option></select>'):label(mode==='gpu'?'单卡包月价，不含数据盘（元）':'含数据盘的订单总价（元）','<input required id="price" oninput="estimate()" placeholder="填写订单报价" type="number" min="0" step="0.01">')
 }
 for(let k of ['disk','diskprice','days'])$('#'+k).disabled=mode==='all';
 const val=k=>+$('#'+k).value,fmt=n=>'¥ '+n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
 if(['disk','diskprice','days','price'].some(k=>!$('#'+k).disabled&&(!$('#'+k).value||!$('#'+k).checkValidity()))){$('#money').innerHTML=empty('请填写有效的计费参数');return}
 const base=val('price')*(mode==='hour'?val('days')*24:1),extra=val('disk')-50,cost=mode==='all'?0:extra*val('days')*val('diskprice')
 $('#money').innerHTML=`<div class="notice neutral mt"><div class="num focus">${fmt(base+cost)}</div><p>${mode==='hour'?val('days')+' 天连续运行 · 非预付包月报价':mode==='gpu'?'单卡包月费与预估扩容费合计':'订单已包含数据盘，未重复相加'}</p></div>${mode==='all'?'':pairs([['GPU 费用',fmt(base)],['付费扩容量',extra+' GB'],['数据盘费用',fmt(cost)]])}`
}
document.addEventListener('keydown',e=>{if(!state||$('#panel').open||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
 if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();searchBox()}else if(!e.ctrlKey&&!e.metaKey&&e.key==='c')create()})
window.addEventListener('pageshow',e=>{if(e.persisted&&!offline)location.reload()});
async function init(){await sync();paint()}
init().catch(e=>{if(!state)authPage(false);else tell(e.message)})

document.addEventListener('pointerdown',e=>{if(!e.target.closest('aside')&&document.body.classList.contains('showmenu'))document.body.classList.remove('showmenu')})
