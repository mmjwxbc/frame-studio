"""Fictional data for each new account. All job IDs are assigned during insertion."""
projects=[
    ['松绿随行杯',1,'#7059db'], ['山野咖啡',4,'#dd884c'],
    ['暮光香氛',5,'#357feb'], ['声场耳机',6,'#21966b'],['远行背包',7,'#db5e74']
]
subjects=['杯身细节','窗边倒影','光影变化','林间远景','山涧环绕','窗边推近','晨光特写','山间横移','溪畔倒影','桌面定格']
def sample(kind):
    if kind==1:
        profile=[(0,6,1,0,3),(1,4,0,0,0),(2,1,1,0,1),(3,0,0,0,3)]
    elif kind==2:
        profile=[(4,2,1,0,2),(1,1,0,0,2)]
    else:
        profile=[]
    rows=[]
    for project,passed,review,run,wait in profile:
        states=['ok']*passed+['review']*review+['run']*run+['wait']*wait
        for j,status in enumerate(states):
            title=subjects[j] if not project else ['正面展示','侧光特写','镜头推近','材质细节','全景定格'][j]
            rows.append(dict(title=title,project=project,number=j+1,status=status,scene=[1,2,1,2,2,1,1,2,1,2][j] if not project else projects[project][1],
                  claimed=project==0 and j<2,attempts=0 if status=='wait' else 2 if status=='review' else 1,max_tries=3,
                  source='人工排期' if project in (0,3) else 'Agent 补片',schedule='今天',aspect='9:16',prompt='平稳运镜，保持主体外观与原图一致，保留自然环境声。'))
    return dict(rows=rows,rule=dict(project=4 if kind==2 else 0,low=6,high=12,limit=8,enabled=True,used=0))
