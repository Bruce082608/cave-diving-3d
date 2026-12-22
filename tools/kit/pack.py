"""把 data/kit 里的渲染图压成游戏素材。
python tools/kit/pack.py && node tools/build_gear.cjs --station && node build.js
侧挂瓶在人物身上的位置写在 data/kit/figure.css，改过机位后抄回 src/kit.css。"""
import os
import numpy as np
from PIL import Image
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')
SRC=os.getenv('KIT_OUT') or os.path.join(ROOT,'data/kit')
MENU, GEAR=ROOT+'/assets/menu/kit-', ROOT+'/assets/gear/'
load=lambda n:Image.open(f'{SRC}/{n}.png').convert('RGBA')
def save(im,path,q=88): im.save(path+'.webp',quality=q,method=6)
def fit(im,w,h=None): return im.resize((w,h or round(im.height*w/im.width)),Image.LANCZOS)
for k,size in dict(plate=(576,384),strip=(480,160),slot=(300,300),sloton=(300,300),cell=(200,200),btn=(330,165),btnhot=(330,165),
                   step=(132,132),case=(1960,),lid=(1440,),cradle=(230,506),clamp=(230,71),plaque=(840,288)).items():
    im=load(k)
    if k in ('plate','strip'):            # 仪表玻璃略微透出水色
        a=np.array(im); m=round(im.width/6*.16); a[m:-m,m:-m,3]=(a[m:-m,m:-m,3]*(.975 if k=='plate' else .90)).astype('u1'); im=Image.fromarray(a)
    save(fit(im,*size),MENU+k,90 if k=='case' else 88)
for k in ('oc','ccr'): save(fit(load('diver_'+k),760),MENU+'diver-'+k,86)
css=[]
for k in ('l1','r1','l2','r2','t'):       # 每只瓶按包围盒裁开，记下百分比位置
    t,b=load('dt_'+k),load('db_'+k); W,H=t.size
    x0,y0,x1,y1=t.getchannel('A').point(lambda v:255*(v>8)).getbbox(); c=t.crop((x0,y0,x1,y1)); z=(round(c.width*760/W),round(c.height*760/W))
    save(c.resize(z,Image.LANCZOS),MENU+'side-'+k,86)
    g=Image.new('RGBA',z,(255,255,255,0)); g.putalpha(b.getchannel('A').crop((x0,y0,x1,y1)).resize(z,Image.LANCZOS)); save(g,MENU+'band-'+k,70)
    css.append(f'.figTank.{k}{{left:{x0/W*100:.2f}%;top:{y0/H*100:.2f}%;width:{(x1-x0)/W*100:.2f}%;height:{(y1-y0)/H*100:.2f}%}}')
open(SRC+'/figure.css','w').write('\n'.join(css))
for k in ('bio','geo','ach','sec','blank'): im=load('med_'+k); save(fit(im,round(im.width*.75)),MENU+'seal-'+k,86)
def icon(src,name,h):
    im=load(src); im=im.crop(im.getchannel('A').point(lambda v:255*(v>10)).getbbox()); save(im.resize((round(im.width*h/im.height),h),Image.LANCZOS),GEAR+name)
for name,g in dict(stage='air',stageTx='tx',stageDeep='deep',stageEAN='ean',stageO2='o2',stageMix='mix').items(): icon('tank_'+g,name,400)
icon('icon_ccr','ccr',360); icon('icon_sign','sign',300)
