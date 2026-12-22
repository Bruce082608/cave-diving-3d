"""防水箱、切割海绵装备槽、阳极氧化窄边、硅胶键和侧挂卡座。
python tools/kit/frames.py [plate slot case lid sign ...]"""
import os, sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
want=set(sys.argv[1:]); SC=float(os.getenv('SC','1'))
def mat(name,color,metal=0,rough=.5,grain=0,scale=60,coat=0,aniso=None):
    m=principled(name,color,metal,rough); t=m.node_tree; nd=t.nodes; L=t.links; b=nd['Principled BSDF']
    if coat: b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.12
    tc=nd.new('ShaderNodeTexCoord')
    if grain:
        n=nd.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=3; n.inputs['Roughness'].default_value=.55
        L.new(tc.outputs['Object'],n.inputs['Vector']); bp=nd.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=grain; bp.inputs['Distance'].default_value=.012
        L.new(n.outputs[0],bp.inputs['Height']); L.new(bp.outputs[0],b.inputs['Normal'])
    return m
def web(name,color):                       # flat woven nylon
    m=principled(name,color,0,.78); t=m.node_tree; nd=t.nodes; L=t.links; tc=nd.new('ShaderNodeTexCoord'); hs=[]
    for d,s in (('X',46),('Y',30)):
        w=nd.new('ShaderNodeTexWave'); w.bands_direction=d; w.inputs['Scale'].default_value=s; L.new(tc.outputs['Object'],w.inputs['Vector']); hs.append(w)
    a=nd.new('ShaderNodeMath'); a.operation='MULTIPLY'; L.new(hs[0].outputs['Fac'],a.inputs[0]); L.new(hs[1].outputs['Fac'],a.inputs[1])
    bp=nd.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.5; bp.inputs['Distance'].default_value=.01; L.new(a.outputs[0],bp.inputs['Height']); L.new(bp.outputs[0],nd['Principled BSDF'].inputs['Normal']); return m
shell=mat('shell','23282b',0,.52,.30,95)
shell2=mat('shell2','191d20',0,.56,.26,95)
over=mat('over','0e1113',0,.66,.22,120)                                                                                 # rubber over-mould
foam=mat('foam','1c2124',0,.94,.45,150); foamlow=mat('foamlow','0c0f11',0,.95,.4,150)
line_=mat('line','56676d',0,.6); accent=mat('accent','f2600f',0,.45)
ss=mat('ss','c3cacd',.96,.22); ssd=mat('ssd','7d868a',.95,.3); alloy=mat('alloy','5d676c',.85,.34); edge=mat('edge','9aa5aa',.95,.24)
glass=mat('glass','10171b',0,.34); key=mat('key','2c3337',0,.44,.10,130); keyhot=mat('keyhot','ff6d12',0,.38,.06,130)
nylon=web('nylon','15191b'); tag=mat('tag','d9dfe0',0,.5)
glow=bpy.data.materials.new('glow2'); glow.use_nodes=True; _g=glow.node_tree.nodes['Principled BSDF'].inputs; _g['Base Color'].default_value=(1,.35,.05,1); _g['Emission Color'].default_value=(1,.36,.06,1); _g['Emission Strength'].default_value=2.4

def rr(w,h,r): return front.rounded(w,h,r)
def pl(m,w,h,r,z,d,b=.02,x=0,y=0,a=0):
    o=plate(m,[(px,py) for px,py in rr(w,h,r)],z,d,b); o.location.x+=x; o.location.y+=y; o.rotation_euler.z=a
    for p in o.data.polygons: p.use_smooth=False
    return o
def ringf(m,w,h,r,rim,z,d,b=.02,x=0):
    o=plate(m,[(px+x,py) for px,py in rr(w,h,r)],z,d,b); t=plate(m,[(px+x,py) for px,py in rr(w-2*rim,h-2*rim,max(.03,r-rim))],z-1,d+2,0)
    md=o.modifiers.new('Hole','BOOLEAN'); md.object=t; md.operation='DIFFERENCE'; md.solver='EXACT'
    bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_move_to_index(modifier='Hole',index=0); t.hide_render=True; t.hide_set(True); return o
def allen(x,y,z,r):
    disk(over,x,y,z-.01,r*1.22,.03,64,0,.004); disk(ss,x,y,z+r*.18,r,r*.42,64,0,r*.10); disk(over,x,y,z+r*.40,r*.50,.012,6,.26,0)
def lamps(k=1.0,s=1.0):
    scene.world.color=(.050,.056,.062)
    front.panel((-3.6*s,5.6*s,6.6*s),(0,0,0),760*k*s*s,6*s,(1,.98,.95),2.2*s)
    front.panel((5.8*s,1.5*s,5*s),(0,0,0),300*k*s*s,2.2*s,(.80,.92,1),6*s)
    front.panel((0,-6.4*s,3.2*s),(0,0,0),150*k*s*s,9*s,(.72,.88,1),.7*s)
def go(name,fn,w,h,px,samples=56,k=1.0,s=1.0):
    if want and name not in want: return
    clear(); front.camera((0,0,25),(0,0,0),max(w,h)); fn(); lamps(k,s); p=round(px*SC); shoot(name,p,round(p*h/w),samples)

def plate_():      # thin anodised bezel around dark glass
    pl(over,5.94,3.94,.34,-.05,.07,.01); ringf(alloy,5.92,3.92,.33,.105,0,.17,.035); ringf(edge,5.735,3.735,.25,.018,.10,.075,.006)
    pl(glass,5.72,3.72,.24,-.02,.05,0)
def strip_():
    pl(over,5.95,1.95,.32,-.05,.07,.01); ringf(alloy,5.93,1.93,.31,.085,0,.14,.028); ringf(edge,5.775,1.775,.24,.015,.08,.065,.005); pl(glass,5.76,1.76,.23,-.02,.05,0)
def slot_(on=False):   # laser-cut foam pocket, lower layer showing at the edge
    def f():
        ringf(foam,2.96,2.96,.30,.15,0,.30,.045); ringf(accent if on else line_,2.68,2.68,.21,.045,0,.17,.010)
        if on: ringf(glow,2.60,2.60,.18,.022,.02,.10,.0)
        pl(foamlow,2.64,2.64,.19,-.10,.10,.01)
    return f
def cell_():
    ringf(foam,2.94,2.94,.28,.12,0,.20,.04); ringf(foamlow,2.72,2.72,.20,.03,0,.11,.008); pl(foamlow,2.70,2.70,.19,-.10,.10,.01)
    for a in (0,pi/2): slab(foam,0,0,.0,.30,.035,.012,.005,a)
def btn_(m):
    def f():
        pl(over,3.94,1.94,.42,-.04,.12,.03); pl(m,3.66,1.66,.34,.04,.26,.085); pl(m,3.30,1.30,.24,.285,.012,.005)
    return f
def step_(): pl(over,1.94,1.94,.40,-.04,.12,.03); pl(key,1.68,1.68,.32,.04,.28,.09)
def cradle_():
    pl(over,1.96,4.36,.26,-.12,.14,.02); ringf(shell,1.94,4.34,.25,.115,0,.30,.05); ringf(line_,1.72,4.12,.17,.022,0,.15,.006); pl(foamlow,1.70,4.10,.16,-.14,.10,.01)
    for y in (.92,-1.0):
        pl(shell2,1.40,.44,.10,-.08,.14,.035,0,y)
        for s in (-1,1): pl(over,.30,.36,.08,.04,.16,.05,s*.47,y)
    pl(over,1.0,.20,.08,-.06,.12,.03,0,-1.80)
def clamp_():      # nylon cam band with a stainless buckle
    pl(nylon,1.74,.26,.03,.05,.08,.02)
    for s in (-1,1): pl(shell,.20,.40,.06,.02,.22,.04,s*.83,0)
    ringf(ss,.56,.40,.06,.055,.10,.12,.018); pl(ssd,.30,.27,.04,.13,.07,.02,.04,0); disk(ss,-.17,0,.18,.028,.30,24).rotation_euler.x=pi/2
    pl(accent,.05,.20,.01,.132,.012,.002,.40,0)
def plaque_():     # gauge port with knurled stainless bezel, dark glass read-out
    x=-2.36
    pl(over,6.80,1.66,.38,-.05,.07,.01,.08); ringf(alloy,6.76,1.62,.36,.10,0,.22,.035,.08)
    pl(glass,6.62,1.48,.28,-.02,.06,0,.08); ringf(edge,6.58,1.44,.27,.016,.10,.08,.005,.08)
    disk(shell,x,0,.20,1.16,.50,160,bevel=.07)
    st.knurl(ssd,x,0,.40,1.075,.17,150); disk(ss,x,0,.42,1.065,.20,160,bevel=.03); disk(over,x,0,.50,.965,.10,160,bevel=.02); ring(accent,x,0,.545,.945,.016)
    disk(foamlow,x,0,.52,.925,.08,160,bevel=.01)

def case_():
    W,H=12.35,8.5
    pl(over,W+.12,H+.12,.86,-.42,.36,.08); ringf(shell,W,H,.80,.56,0,.50,.10)
    ringf(shell2,W-1.02,H-1.02,.42,.20,0,.36,.045); ringf(over,W-1.40,H-1.40,.30,.05,0,.26,.02)
    # O-ring seated in its groove
    line(accent,[(px,py,.375) for px,py in rr(W-1.22,H-1.22,.34)],.030,True)
    pl(foam,W-1.42,H-1.42,.28,-.16,.12,.01)
    for sx in (-1,1):
        for sy in (-1,1):   # over-moulded bumpers
            cx,cy=sx*(W/2-.80),sy*(H/2-.80); R,r=.86,.40; L=.62; n=14
            arc=[(cx+sx*R*cos(t*pi/2/n),cy+sy*R*sin(t*pi/2/n)) for t in range(n+1)]; inn=[(cx+sx*r*cos(t*pi/2/n),cy+sy*r*sin(t*pi/2/n)) for t in range(n+1)]
            pts=[(cx+sx*R,cy-sy*L)]+arc+[(cx-sx*L,cy+sy*R),(cx-sx*L,cy+sy*r)]+inn[::-1]+[(cx+sx*r,cy-sy*L)]
            if sx*sy<0: pts=pts[::-1]
            plate(over,pts,.30,.34,.09); allen(cx+sx*.445,cy+sy*.445,.65,.105)
        x=sx*(W/2-.28)      # moulded ribs
        for t in (-1,1):
            for i in range(6): pl(shell,.40,.095,.04,.46,.09,.03,x,t*(1.05+i*.24))
        hx=sx*3.3           # hinge
        pl(shell2,2.0,.42,.10,.46,.16,.05,hx,H/2-.27)
        for i in range(-2,3): disk(shell if i%2==0 else over,hx+i*.36,H/2-.08,.66,.15,.345,48,bevel=.03).rotation_euler.y=pi/2
        for t in (-1,1): disk(ss,hx+t*.95,H/2-.08,.66,.06,.08,32).rotation_euler.y=pi/2
        y=-H/2+.26          # double-throw latch
        pl(over,1.62,.58,.12,.44,.14,.05,hx,y); pl(shell,1.46,.46,.10,.56,.20,.07,hx,y-.02); pl(shell2,1.10,.13,.05,.755,.02,.008,hx,y-.10)
        pl(accent,.44,.12,.04,.755,.035,.012,hx,y+.10)
        for t in (-1,1): disk(ss,hx+t*.77,y+.12,.62,.05,.10,32).rotation_euler.y=pi/2
    b=pl(over,2.5,.34,.16,.50,.26,.10,0,-H/2+.20)       # folding handle
    for i in range(13): pl(shell2,.05,.30,.02,.752,.02,.008,(i-6)*.15,-H/2+.20)
    for s in (-1,1): pl(shell,.34,.50,.10,.44,.30,.06,s*1.38,-H/2+.23); allen(s*1.38,-H/2+.23,.755,.062)
    # purge valve and spec plate
    px=W/2-.28; disk(over,px,0,.52,.22,.14,64,bevel=.03); disk(shell2,px,0,.60,.17,.14,64,bevel=.03); st.knurl(shell,px,0,.60,.168,.12,30); pl(accent,.20,.045,.02,.675,.012,.004,px,0)
    pl(alloy,1.75,.24,.05,.47,.05,.015,0,H/2-.28); label('KARST   IP68   100 m',tag,0,H/2-.285,.525,.115)
def lid_():        # the same case, shut: ribbed polymer lid with a recessed name plate
    case_(); W,H=12.35,8.5
    pl(shell,W-1.02,H-1.02,.42,.40,.42,.11); ringf(shell2,W-1.9,H-1.9,.34,.10,.80,.05,.012)
    for sx in (-1,1):
        for i in range(4): pl(shell,.52,5.5,.16,.80,.17,.06,sx*(2.55+i*.80),0); pl(shell2,.26,5.1,.10,.955,.025,.008,sx*(2.55+i*.80),0)
    pl(shell2,3.7,2.2,.22,.80,.06,.02); pl(over,3.5,2.0,.18,.845,.03,.01); label('KARST',tag,0,.22,.88,.62); label('DIVE EQUIPMENT',tag,0,-.42,.88,.17); pl(accent,.62,.055,.02,.872,.02,.006,0,-.70)
go('plate',plate_,6,4,768); go('strip',strip_,6,2,640); go('slot',slot_(),3,3,400); go('sloton',slot_(True),3,3,400); go('cell',cell_,3,3,320)
go('btn',btn_(key),4,2,440); go('btnhot',btn_(keyhot),4,2,440); go('step',step_,2,2,200); go('cradle',cradle_,2,4.4,300); go('clamp',clamp_,2,.62,300); go('plaque',plaque_,7,2.4,980); go('case',case_,12.6,8.75,2300,48,1.0,1.25)
go('lid',lid_,12.6,8.75,1440,44,1.0,1.25)

def sign_():      # 告示牌：短桩上的写字板
    st.chamfer(shell2,0,-1.02,-.10,.24,1.5,.16,.05,.05); st.chamfer(shell2,0,-1.62,-.08,.12,.5,.10,.05,.03)
    e=mat('enamel','d6d0b6',0,.42,.08,60); st.chamfer(shell,0,.42,.06,3.1,1.98,.16,.20,.06); st.chamfer(e,0,.42,.20,2.84,1.72,.08,.14,.035)
    ink_=principled('ink2',(.015,.03,.032),0,.5)
    for y,w in ((.86,2.0),(.48,1.75),(.10,1.2)): slab(ink_,-(2.0-w)/2-.12,y,.29,w,.15,.02,.02)
    for sx in (-1,1):
        for sy in (-1,1): allen(sx*1.27,.42+sy*.71,.28,.075)
if not want or 'sign' in want:
    clear(); front.camera((-1.4,-3.2,12),(0,-.05,0),3.7); sign_(); lamps(1.6); shoot('icon_sign',300,300,64)
