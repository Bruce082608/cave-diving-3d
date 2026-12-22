"""潜水员与侧挂瓶。先运行 node tools/kit/export_diver.cjs 取出游戏里的人物网格，再：
python tools/kit/diver.py layers|sprites|ccr|test"""
import os, sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
import json, numpy as np
HERE=OUT
MODE=sys.argv[1] if len(sys.argv)>1 else 'layers'
info=json.load(open(HERE+'/diver.json'))
rd=lambda k,t,n:np.fromfile(HERE+'/diver_%s.bin'%k,dtype=t).reshape(-1,n)
P,N,C,S,UV=rd('pos','f4',3),rd('nor','f4',3),rd('col','f4',3),rd('sur','f4',3),rd('uv','f4',2)
IDX=rd('idx','u4',3)
clear()
def suitmat():
    m=bpy.data.materials.new('Diver'); m.use_nodes=True; t=m.node_tree; L=t.links; nd=t.nodes
    b=nd['Principled BSDF']
    def attr(n):
        a=nd.new('ShaderNodeAttribute'); a.attribute_name=n; return a
    col=attr('Col'); sur=attr('Sur')
    sep=nd.new('ShaderNodeSeparateXYZ'); L.new(sur.outputs['Vector'],sep.inputs[0])
    L.new(sep.outputs[0],b.inputs['Roughness']); L.new(sep.outputs[1],b.inputs['Metallic'])
    g=nd.new('ShaderNodeHueSaturation'); g.inputs['Saturation'].default_value=.92; g.inputs['Value'].default_value=1.05
    L.new(col.outputs['Color'],g.inputs['Color'])
    # Salt and silt settled into the garment, plus worn lighter edges.
    tc=nd.new('ShaderNodeTexCoord')
    n1=nd.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value=9; n1.inputs['Detail'].default_value=9; n1.inputs['Roughness'].default_value=.7
    L.new(tc.outputs['Object'],n1.inputs['Vector'])
    r=nd.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value=.38; r.inputs['From Max'].default_value=.72; r.inputs['To Min'].default_value=.62; r.inputs['To Max'].default_value=1.42
    L.new(n1.outputs[0],r.inputs[0])
    mul=nd.new('ShaderNodeVectorMath'); mul.operation='SCALE'; L.new(g.outputs[0],mul.inputs[0]); L.new(r.outputs[0],mul.inputs['Scale'])
    L.new(mul.outputs[0],b.inputs['Base Color'])
    # fabric micro weave
    w1=nd.new('ShaderNodeTexNoise'); w1.inputs['Scale'].default_value=620; w1.inputs['Detail'].default_value=2
    L.new(tc.outputs['Object'],w1.inputs['Vector'])
    bump=nd.new('ShaderNodeBump'); bump.inputs['Strength'].default_value=.32; bump.inputs['Distance'].default_value=.0016
    L.new(w1.outputs[0],bump.inputs['Height']); L.new(bump.outputs[0],b.inputs['Normal'])
    b.inputs['Sheen Weight'].default_value=.12; b.inputs['Sheen Roughness'].default_value=.45
    return m
mat=suitmat(); glass=principled('Lens',(.012,.05,.062),.35,.08,Coat_Weight=1.0)
objs={}
def piece(name,start,end):
    tri=IDX[start//3:end//3]; used,inv=np.unique(tri,return_inverse=True); f=inv.reshape(-1,3)[:,::-1]
    me=bpy.data.meshes.new(name)
    p=P[used]; q=np.stack([p[:,0],p[:,2],p[:,1]],1)
    me.from_pydata(q.tolist(),[],f.tolist())
    a=me.attributes.new('Col','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.concatenate([C[used],np.ones((len(used),1),'f4')],1).ravel())
    a=me.attributes.new('Sur','FLOAT_VECTOR','POINT'); a.data.foreach_set('vector',S[used].ravel())
    me.materials.append(mat); me.materials.append(glass)
    lens=(S[used][:,2]>1.5)&(S[used][:,2]<2.5)
    me.polygons.foreach_set('material_index',lens[f[:,0]].astype('i4'))
    me.polygons.foreach_set('use_smooth',np.ones(len(f),bool))
    n=N[used]; me.normals_split_custom_set_from_vertices(np.stack([n[:,0],n[:,2],n[:,1]],1).tolist())
    me.update(); o=bpy.data.objects.new(name,me); scene.collection.objects.link(o)
    objs.setdefault(name,[]).append(o)
for name,a,b in info['pieces']:
    if name in ('Scooter','Propeller','HandLamp','LeftLamp'): continue
    piece(name,a,b)
def show(ccr):
    for n,os_ in objs.items():
        off=(n in ('ClosedKit','LoopHoses')) and not ccr or (n in ('OpenKit','OpenHose')) and ccr
        for o in os_: o.hide_render=off
# ---- side-mounted cylinder: heavier, worn, steel boot, stainless bands, bolt snaps ----
alu=material('8b979b',.80,.33,.05); cast=material('3a4448',.8,.42,.05); rub=material('0d1113',0,.6,.05); ss=material('c9d2d3',.95,.2,.12); brs=material('aab3b7',.95,.18,.03); band=principled('Band',(.40,.40,.385),0,.46)
rope=material('d8571a',0,.6,.2)
def tank(root):
    """local axis Z, valve up. radius .09 m, total ~.70 m"""
    made=[]
    before=set(bpy.data.objects)
    R=.088
    disk(alu,0,0,-.30,R,.50,128,bevel=.012)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96,ring_count=48,radius=R,location=(0,0,-.05)); o=bpy.context.object; o.data.materials.append(alu)
    for p in o.data.polygons: p.use_smooth=True
    o.scale.z=.92
    disk(rub,0,0,-.565,R*1.04,.075,96,bevel=.014)
    for z in (-.545,-.565,-.585): ring(rub,0,0,z,R*1.045,.0042)
    b=disk(band,0,0,-.165,R*1.006,.115,128,bevel=.002); b.name='GASBAND'
    for z in (-.255,-.47):
        disk(rub,0,0,z,R*1.028,.034,96,bevel=.004); disk(ss,0,0,z,R*1.04,.018,96,bevel=.003)
        slab(cast,0,-R*1.07,z,.044,.022,.036,.005); disk(brs,0,-R*1.21,z,.008,.012,24).rotation_euler.x=pi/2
    disk(ss,0,0,.045,.030,.05,64); disk(brs,0,0,.075,.024,.045,64)
    for i in range(3): ring(ss,0,0,.028+i*.012,.031,.0022)
    v=disk(brs,0,0,.098,.021,.13,48); v.rotation_euler.y=pi/2
    k=disk(rub,.083,0,.098,.031,.046,48); k.rotation_euler.y=pi/2
    for i in range(12):
        a=i*tau/12; s=slab(cast,.083,.031*cos(a),.098+.031*sin(a),.040,.007,.007,.002); s.rotation_euler.x=a
    # first stage & hose
    f=disk(ss,-.03,-.035,.10,.026,.055,64); f.rotation_euler.x=pi/2
    ring(brs,-.03,-.064,.10,.021,.003).rotation_euler.x=pi/2
    disk(rub,-.03,-.067,.10,.017,.008,48).rotation_euler.x=pi/2
    line(rub,[(-.05-.052*sin(t*pi/20),-.05-.045*sin(t*pi/20),.10-.030*t*.5) for t in range(0,21)]+[(-.055,-.098,-.26),(-.052,-.098,-.40),(-.03,-.097,-.455)],.0085)
    # pressure gauge on a short hose lying against the neck
    line(rub,[(-.01,-.06,.09),(.03,-.085,.05),(.045,-.098,-.02)],.0055)
    g=disk(rub,.045,-.106,-.045,.028,.018,64); g.rotation_euler.x=pi/2
    g=disk(ivory,.045,-.1165,-.045,.022,.002,64,0,0); g.rotation_euler.x=pi/2
    n=slab(principled('needle',(.6,.05,.02),0,.4),.049,-.1185,-.040,.003,.002,.024,.0005); n.rotation_euler.y=.6
    # rigging line and two bolt snaps
    line(rope,[(.032,-.094,.012),(.034,-.096,-.12),(.034,-.098,-.255),(.034,-.098,-.47)],.0062)
    for z in (.03,-.50):
        r=ring(ss,.034,-.104,z,.017,.0045); r.rotation_euler.x=pi/2
        q=disk(ss,.034,-.104,z-.034,.0085,.036,32)
        r=ring(ss,.034,-.104,z-.068,.019,.0052); r.rotation_euler.x=pi/2
    for o in set(bpy.data.objects)-before:
        m=o.matrix_basis.copy(); o.parent=root; made.append(o)
    return made
SPOTS={ # x, y(front), z(neck), tilt about view axis, forward lean
 'l1':(-.315,-.045,-.20,-.085,.03),'r1':(.315,-.045,-.20,.085,.03),
 'l2':(-.176,-.235,-.40,-.075,.05),'r2':(.176,-.235,-.40,.075,.05),
 't':(0,-.17,-.735,0,.06)}
tanks={}
for k,(x,y,z,a,l) in SPOTS.items():
    root=bpy.data.objects.new('tank_'+k,None); scene.collection.objects.link(root)
    tanks[k]=tank(root)
    root.location=(x,y,z-.10); root.rotation_euler=(l,a,0)
    if x>0: root.scale.x=-1
    for o in tanks[k]: o.hide_render=True
# ---- camera & lamps ----
CZ=-.405; H=1.27; W=1.12
cam=front.camera((0,-6,CZ+.28),(0,0,CZ),max(W,H))
scene.world.color=(.012,.020,.026)
front.panel((-1.5,-2.6,1.6),(0,0,-.3),52,1.1,(1,.80,.55),.7)          # warm lamp key, upper left
front.panel((1.9,-1.9,.5),(0,0,-.4),16,1.6,(.45,.80,.95),1.6)           # cold fill
front.panel((-1.5,1.5,.9),(0,0,-.35),95,.7,(.42,.86,1),2.0)            # cold rims
front.panel((1.6,1.4,.7),(0,0,-.35),105,.7,(.50,.88,1),2.0)
front.panel((0,.9,2.0),(0,0,-.1),30,.9,(.75,.95,1),.5)
front.panel((0,-1.6,-1.9),(0,0,-.6),7,1.4,(1,.62,.32),.5)
def px(s): return round(W*s),round(H*s)
def only(ks,dv=True,ccr=False):
    show(ccr)
    if not dv:
        for os_ in objs.values():
            for o in os_: o.hide_render=True
    for k in tanks:
        for o in tanks[k]: o.hide_render=k not in ks
if MODE=='ccr':
    show(True)
    for n_,os_ in objs.items():
        for o in os_: o.hide_render=n_ not in ('ClosedKit','LoopHoses')
    for o in list(bpy.data.objects):
        if o.type=='LIGHT': bpy.data.objects.remove(o)
    front.camera((1.0,5,.35),(0,.22,-.385),.70)
    front.panel((1.4,2.6,1.0),(0,.2,-.35),42,1.0,(1,.86,.66),.7); front.panel((-1.6,1.9,.2),(0,.2,-.4),30,.8,(.5,.85,1),1.6); front.panel((1.5,.2,-.2),(0,.2,-.4),40,.6,(.5,.88,1),1.8); front.panel((0,1.6,-1.7),(0,.2,-.5),14,1,(1,.7,.4),.5)
    shoot('icon_ccr',380,380,72)
elif MODE=='sprites':
    # upright cylinder per gas for the cradle and the grid
    for os_ in objs.values():
        for o in os_: o.hide_render=True
    for k in tanks:
        for o in tanks[k]: o.hide_render=True
    root=bpy.data.objects.new('hero',None); scene.collection.objects.link(root); hero=tank(root); root.location=(0,0,CZ+.235); root.rotation_euler=(.05,0,0)
    cam.ortho_scale=.80
    for i,(g,txt,c) in enumerate([('air','AIR','b9c4c6'),('tx','TX','e0a91c'),('deep','TX','d0581f'),('ean','EAN','2fa866'),('o2','O2','3d9fd0'),('mix','MIX','8766c4')]):
        paint=principled('paint_'+g,c,0,.42)
        for o in hero:
            if o.name.startswith('GASBAND'): o.data.materials[0]=paint
        bpy.ops.object.text_add(location=(-.022,-.0893,CZ+.235-.170),rotation=(pi/2+.05,0,0)); t=bpy.context.object
        t.data.body=txt; t.data.size=.040; t.visible_shadow=False; t.data.align_x=t.data.align_y='CENTER'; t.data.extrude=.0004; t.data.offset=.0012; t.data.materials.append(principled('ink',(.01,.014,.016),0,.5))
        shoot('tank_'+g,190,506,56)
        t.hide_render=True
elif MODE=='test':
    only(['l1','r1','l2','r2','t']); shoot('diver_test',*px(620),24)
    only([]); shoot('diver_test0',*px(620),24)
else:
    s=860
    only([]); shoot('diver_oc',*px(s),72)
    only([],True,True); shoot('diver_ccr',*px(s),72)
    for k in tanks: only([k],False); shoot('dt_'+k,*px(s),56)
    # gas band mask: band white, rest of the same tank holds out
    em=bpy.data.materials.new('E'); em.use_nodes=True; nt=em.node_tree; e=nt.nodes.new('ShaderNodeEmission'); e.inputs[1].default_value=4; nt.links.new(e.outputs[0],nt.nodes['Material Output'].inputs[0])
    for k in tanks:
        only([k],False)
        for o in tanks[k]:
            if o.name.startswith('GASBAND'): o.data.materials[0]=em
            else: o.is_holdout=True
        shoot('db_'+k,*px(s),8)
        for o in tanks[k]: o.is_holdout=False
if os.getenv('BLEND_OUT'): bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.environ['BLEND_OUT'],'diver.blend'),compress=True)
