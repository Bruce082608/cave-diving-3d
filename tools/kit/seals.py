"""图鉴与成就浮雕章。node tools/kit/seal_art.cjs、python tools/kit/seal_height.py 之后：
python tools/kit/seals.py bio geo ach sec blank"""
import os, sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
Hs=np.load(OUT+'/relief/h.npz')
BIO='silver bream pike blind bluefin sponge hydroid shark cat giant'.split()
GEO='tite mite col drape rock crystal fluorite pool fossil bones whale pillars arches bridge'.split()
ACH='homeWater firstLight reelReturn expedition crossing grottoReturn deepReturn cartographer'.split()
SEC='catfishHunter sharkDance strata needle navigator abyssEmissary whaleLight daylight'.split()
# base, polished high, cavity patina, roughness
MET={'bronze':('8a5a26','f2c67c','12302c',.34),'pewter':('5d6a6c','dfe6df','0c1a1e',.36),'iron':('20282a','4e5856','070c0d',.55),
 'copper':('8f4a2b','f0b28e','1b2b28',.33),'silver':('7f8c92','f3f8f8','101a20',.30),'gold':('a3742a','ffe09a','2a1a0a',.28),'platinum':('6f8f96','e8ffff','0a2028',.26),'dark':('2a2320','e0a85c','08070a',.36)}
def metal(name):
    b_,h_,c_,r_=MET[name]; m=bpy.data.materials.new(name); m.use_nodes=True; t=m.node_tree; nd=t.nodes; L=t.links; b=nd['Principled BSDF']
    a=nd.new('ShaderNodeAttribute'); a.attribute_name='cav'; sp=nd.new('ShaderNodeSeparateXYZ'); L.new(a.outputs['Vector'],sp.inputs[0])
    n=nd.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=5; n.inputs['Detail'].default_value=8; tc=nd.new('ShaderNodeTexCoord'); L.new(tc.outputs['Object'],n.inputs['Vector'])
    m0=nd.new('ShaderNodeMixRGB'); m0.blend_type='MULTIPLY'; m0.inputs[0].default_value=.55; m0.inputs[1].default_value=rgb(b_); L.new(n.outputs[0],m0.inputs[2])
    m1=nd.new('ShaderNodeMixRGB'); m1.inputs[2].default_value=rgb(h_); L.new(m0.outputs[0],m1.inputs[1]); L.new(sp.outputs[1],m1.inputs[0])
    m2=nd.new('ShaderNodeMixRGB'); m2.inputs[2].default_value=rgb(c_); L.new(m1.outputs[0],m2.inputs[1]); L.new(sp.outputs[0],m2.inputs[0]); L.new(m2.outputs[0],b.inputs['Base Color'])
    r=nd.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value=r_; r.inputs['To Max'].default_value=.85; L.new(sp.outputs[0],r.inputs[0]); L.new(r.outputs[0],b.inputs['Roughness'])
    k=nd.new('ShaderNodeMapRange'); k.inputs['To Min'].default_value=.95; k.inputs['To Max'].default_value=.25; L.new(sp.outputs[0],k.inputs[0]); L.new(k.outputs[0],b.inputs['Metallic'])
    f=nd.new('ShaderNodeTexNoise'); f.inputs['Scale'].default_value=70; f.inputs['Detail'].default_value=3; L.new(tc.outputs['Object'],f.inputs['Vector'])
    bp=nd.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.16; bp.inputs['Distance'].default_value=.012; L.new(f.outputs[0],bp.inputs['Height']); L.new(bp.outputs[0],b.inputs['Normal'])
    return m
def coin(key,mat,cx,cy,M=300):
    Z,cav,hi=Hs[key]; g=np.linspace(-1,1,M); X,Y=np.meshgrid(g,-g); R=np.hypot(X,Y)
    ok=R<=.992; idx=-np.ones(M*M,int); idx[ok.ravel()]=np.arange(ok.sum())
    v=np.stack([X[ok]+cx,Y[ok]+cy,Z[ok]*.17],1)
    a=np.arange(M*M).reshape(M,M); q=np.stack([a[:-1,:-1],a[1:,:-1],a[1:,1:],a[:-1,1:]],-1).reshape(-1,4); q=idx[q]; q=q[(q>=0).all(1)]
    me=bpy.data.meshes.new(key); me.vertices.add(len(v)); me.vertices.foreach_set('co',v.ravel())
    me.loops.add(q.size); me.loops.foreach_set('vertex_index',q.ravel()); me.polygons.add(len(q)); me.polygons.foreach_set('loop_start',np.arange(0,q.size,4)); me.polygons.foreach_set('use_smooth',np.ones(len(q),bool))
    at=me.attributes.new('cav','FLOAT_VECTOR','POINT'); at.data.foreach_set('vector',np.stack([cav[ok],hi[ok],0*hi[ok]],1).astype('f4').ravel())
    me.update(calc_edges=True); me.materials.append(mat); o=bpy.data.objects.new(key,me); scene.collection.objects.link(o)
    bpy.ops.mesh.primitive_cylinder_add(vertices=128,radius=.992,depth=.3,location=(cx,cy,-.151)); bpy.context.object.data.materials.append(mat)
def world():
    w=scene.world; w.use_nodes=True; t=w.node_tree; t.nodes.clear(); L=t.links
    tc=t.nodes.new('ShaderNodeTexCoord'); tot=None
    def box(d,lo,hi_,col,k):
        nonlocal tot
        v=t.nodes.new('ShaderNodeVectorMath'); v.operation='DOT_PRODUCT'; v.inputs[1].default_value=Vector(d).normalized(); L.new(tc.outputs['Generated'],v.inputs[0])
        r=t.nodes.new('ShaderNodeMapRange'); r.interpolation_type='SMOOTHSTEP'; r.inputs['From Min'].default_value=lo; r.inputs['From Max'].default_value=hi_; L.new(v.outputs['Value'],r.inputs[0])
        b=t.nodes.new('ShaderNodeBackground'); b.inputs[0].default_value=(*col,1); s=t.nodes.new('ShaderNodeMath'); s.operation='MULTIPLY'; s.inputs[1].default_value=k; L.new(r.outputs[0],s.inputs[0]); L.new(s.outputs[0],b.inputs[1])
        if tot is None: tot=b
        else: a=t.nodes.new('ShaderNodeAddShader'); L.new(tot.outputs[0],a.inputs[0]); L.new(b.outputs[0],a.inputs[1]); tot=a
    box((0,0,1),-1,1,(.10,.15,.17),.55); box((-.55,.62,.62),.72,.95,(1,.86,.62),6.5); box((.8,.25,.45),.80,.95,(.42,.80,1),2.6); box((0,-.85,.35),.75,.95,(1,.58,.28),.9)
    out_=t.nodes.new('ShaderNodeOutputWorld'); L.new(tot.outputs[0],out_.inputs[0])
SETS={'bio':([(k,'bronze') for k in BIO],5),'geo':([(k,'pewter') for k in GEO],5),'ach':([('m_'+k,('copper','silver','gold','platinum')[i//2]) for i,k in enumerate(ACH)],4),'sec':([('cat' if k=='catfishHunter' else 'm_'+k,'dark') for k in SEC],4),'blank':([('blank','iron')],1)}
clear(); world(); mats={k:metal(k) for k in MET}
PX=int(os.getenv('PX','256'))
for name in sys.argv[1:]:
    items,cols=SETS[name]
    for o in list(bpy.data.objects): bpy.data.objects.remove(o,do_unlink=True)
    rows=-(-len(items)//cols)
    for i,(k,m) in enumerate(items): coin(k,mats[m],(i%cols)*2.04-(cols-1)*1.02,-(i//cols)*2.04+(rows-1)*1.02)
    front.camera((0,0,20),(0,0,0),max(cols,rows)*2.04)
    bpy.ops.object.light_add(type='SUN',location=(0,0,9)); s=bpy.context.object; s.rotation_euler=(Vector((0,0,0))-Vector((-5,5.6,5.2))).to_track_quat('-Z','Y').to_euler(); s.data.energy=2.6; s.data.angle=.16; s.data.color=(1,.90,.74)
    shoot('med_'+name,cols*PX,rows*PX,48)
    import json; json.dump([k for k,_ in items],open(OUT+'/med_'+name+'.json','w'))
