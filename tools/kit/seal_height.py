"""把矢量底稿变成高度图：距离场鼓起，再叠上章边、珠圈。需要 numpy、scipy、Pillow。"""
import json,numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as gf
import os
OUT=os.getenv('KIT_OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../data/kit')
D=OUT+'/relief/'; man=json.load(open(D+'man.json')); N=480
yy,xx=np.mgrid[0:N,0:N]; X=(xx+.5-N/2)/(N/2); Y=(yy+.5-N/2)/(N/2); R=np.hypot(X,Y); TH=np.arctan2(Y,X)
def layer(H,mode,r,h,m):
    if mode=='raw':
        return np.where(m>.05,np.maximum(H,gf(m,1)*h),H)
    if mode=='carve':
        d=edt(m>.4); s=np.clip(d/max(r,1),0,1); return H-h*.55*gf(s,.9)*(H>.02)
    d=edt(m>.5)
    t=np.clip(d/r,0,1)
    p=t if mode=='roof' else np.sqrt(1-(1-t)**2)
    q=gf(p*h,1.1)
    return np.where(m>.5,np.maximum(H*.55+q*.75,q),H)
def ammonite():
    r0,b=.05,.165; r=np.maximum(R,1e-3); ph=(np.log(r/r0)/b-TH)/(2*np.pi); k=np.floor(ph); f=ph-k
    turn=k*2*np.pi+TH
    H=np.sqrt(np.clip(1-(2*f-1)**2,0,1))*(.35+.95*np.clip(r/.68,0,1))
    ribs=.5+.5*np.sin(turn*17+2.4*(f-.5)**2*4)
    H*=.80+.24*ribs*np.clip(r/.2,0,1)
    out=k>=3
    mask=(~out|((k==3)&(TH<-.2)))&(r<.80)
    lim=r0*np.exp(b*(2*np.pi*3.42+0)); H=np.where((np.log(r/r0)/b<2*np.pi*3.35+ .0)&(turn<2*np.pi*3.15),H,0)
    return gf(H,1.0)*1.1
res={}
for k,ls in man.items():
    H=np.zeros((N,N))
    for i,(mode,r,h) in enumerate(ls):
        m=np.asarray(Image.open(D+f'{k}_{i}.png').convert('L'),dtype=float)/255
        H=layer(H,mode,r,h,m)
    from scipy.ndimage import zoom
    z=1.0 if k.startswith('m_') else 1.1
    if z>1:
        q=zoom(H,z,order=1); o=(q.shape[0]-N)//2; H=q[o:o+N,o:o+N]
    res[k]=gf(H,.7)
res['fossil']=ammonite()
def disc(H,medal=False):
    # struck planchet: raised rim, bead ring, slightly dished field
    base=.16*np.clip((R/.86),0,1)**2
    rim=np.clip(1-np.abs(R-.915)/.070,0,1); rim=np.sqrt(1-(1-rim)**2)*.95
    a=(TH/(2*np.pi)*96)%1; bead=np.sqrt(np.clip(1-((a-.5)*2)**2-((R-.812)/.026)**2,0,1))*.34
    ring=np.clip(1-np.abs(R-.772)/.010,0,1)*.20
    Z=np.maximum(base+rim,0)+bead+ring+H*np.clip((.80-R)/.05,0,1)
    return Z
from scipy.ndimage import zoom
def prep(H,M=300):
    Z=zoom(H,M/N,order=1)[:M,:M]; g=np.linspace(-1,1,M); X_,Y_=np.meshgrid(g,-g); R_=np.hypot(X_,Y_)
    cav=np.clip((gf(Z,M*.017)-Z)*4.2,0,1); hi=np.clip((Z-gf(Z,M*.03))*2.6+.12*(R_>.86),0,1)
    return np.stack([Z,cav,hi]).astype('f4')
np.savez_compressed(D+'h.npz',**{k:prep(disc(v)) for k,v in res.items()},blank=prep(disc(np.zeros((N,N)))))
