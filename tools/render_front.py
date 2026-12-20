"""Blender 4.5 (bpy) & Pillow. python tools/render_front.py [wristcase|spool|grotto|surveybook|manifolds]
Use BLEND_OUT to also keep the editable Cycles scenes. No external textures.
"""
import os
import bpy
from mathutils import noise
from render_menu import (scene, Vector, sys, out, Image, tempfile, Path, random,
                         U, sin, cos, pi, tau, material, finish, slab, disk, ring,
                         line, plate, label, black, steel, rubber, gun, gold, amber, ivory)

def camera(pos, target, width=0):
    bpy.ops.object.camera_add(location=pos)
    scene.camera = cam = bpy.context.object
    cam.rotation_euler = (Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    if width:
        cam.data.type='ORTHO'
        cam.data.ortho_scale=width
    return cam.data


def panel(pos, target, watts, size, tint, height=None):
    bpy.ops.object.light_add(type='AREA',location=pos)
    o=bpy.context.object
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
    o.data.energy,o.data.size,o.data.color=watts,size,tint
    if height:
        o.data.shape='RECTANGLE'
        o.data.size_y=height


def mesh(name,m,verts,faces):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    for poly in data.polygons:
        poly.use_smooth=True
    o=bpy.data.objects.new(name,data)
    scene.collection.objects.link(o)
    return finish(o,m)


def rounded(w,h,r):
    return [(i*(w/2-r)+r*cos(a), j*(h/2-r)+r*sin(a))
            for k,(i,j) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)])
            for a in [(k+n/12)*pi/2 for n in range(13)]]


def wristcase():
    camera((0,0,27),(0,0,0),18)
    scene.world.color=(.04,.09,.12)
    panel((0,6,3),(0,0,0),730,10,(.61,.89,1),1.3)
    panel((-8,-3,4),(0,0,0),290,4,(.46,.76,1),1)
    panel((7,1,5),(1,0,0),430,2,(.9,.88,.73),6)
    panel((0,-6,1),(0,0,0),130,6,(.2,.6,.87),.4)
    graphite=material('30383d',.62,.32,.36)
    seal=material('090e12',0,.48,.37)
    glass=material('020c10',.2,.11)
    knit=material('172129',.04,.72,.85)
    stitch=material('43515a',.06,.64,.72)
    # Neoprene cuff: tapered forearm, overlocked seams and woven strap.
    verts,faces=[],[]
    for n in range(181):
        x=(n-90)*.126
        r=2.82-.067*x+.035*sin(3*x)+.024*sin(8*x)
        for i in range(80):
            t=i*tau/80
            verts.append((x,r*cos(t)+.106*x,r*.69*sin(t)-2.65))
            a=n*80+i
            b=n*80+(i+1)%80
            if n: faces.append((a-80,b-80,b,a))
    mesh('Neoprene',knit,verts,faces)
    for s in [-1,1]:
        for dx in [-.1,.1]:
            x=s*7.2+dx
            r=2.86-.067*x
            line(seal,[(x,r*cos(t)+.106*x,r*.69*sin(t)-2.65) for t in [i*tau/128 for i in range(128)]],.072,True)
            line(stitch,[(x+.048*sin(i*pi*.5),r*cos(i*.009)+.106*x,r*.69*sin(i*.009)-2.58) for i in range(350)],.016)
    slab(seal,0,0,-.64,4.97,12,.52,.18)
    for i in range(-30,31):
        line(knit,[(i*.076+.014*sin(j*.8),j*.028,-.361+.012*cos(j*.8+i*pi)) for j in range(-190,191)],.038)
    for s in [-1,1]:
        slab(graphite,0,s*3.33,-.12,5.44,.51,.63,.14)
        for x in [-2.32,2.32]:
            slab(rubber,x,s*3.47,-.05,.38,.96,.6,.13)
    # Milled perimeter, shock bumper, retaining ring, recessed glass.
    for m,w,h,r,z,d,b in [
        (seal,11.43,6.93,1.12,-.65,.68,.17),
        (rubber,11.29,7.13,1.04,-.34,.68,.16),
        (graphite,11.17,6.97,1.02,.26,.28,.089),
        (seal,10.96,6.76,.91,.47,.13,.034),
        (graphite,10.88,6.69,.89,.54,.19,.054),
        (black,9.73,6.15,.76,.70,.12,.045),
        (steel,9.46,5.97,.72,.77,.059,.021),
        (seal,9.43,5.94,.70,.796,.078,.024),
        (glass,9.18,5.71,.61,.837,.069,.032)]:
        plate(m,rounded(w,h,r),z,d,b)
    for s in [-1,1]:
        for t in [-1,1]:
            x,y=4.916*s,2.8*t
            disk(seal,x,y,.73,.335,.11)
            ring(gun,x,y,.793,.293,.028)
            disk(steel,x,y,.78,.253,.084,bevel=.023)
            disk(black,x,y,.825,.144,.018,6,x*y,.006)
            disk(gun,x,y,.836,.111,.006,6,x*y,0)
            slab(black,s*5.46,t*2.11,.36,.31,.58,.47,.075)
        slab(black,-5.69,s*1.06,.001,.91,1.64,.88,.19)
        for j in range(-2,3):
            slab(rubber,-5.81,s*1.06+j*.23,.45,.48,.12,.088,.044)
    for y,r,h,m in [(0,.55,2.5,black),(0,.585,1.84,gold),(0,.597,1.6,amber)]:
        disk(m,5.47,y,.014,r,h).rotation_euler.x=pi/2
    for i in range(34):
        for s in [-1,1]:
            line(gold,[(5.47+.604*cos(t),-.763+j*.076,.014+.604*sin(t)) for j in range(21)
                       for t in [i*tau/34+s*j*.083]],.018)
    label('K A R S T     /     D I V E',steel,0,3.187,.745,.17)
    for j in range(12):
        slab(amber if j<3 else gun,(j-5.5)*.138,-3.19,.743,.078,.119,.018,.005,-.32)


def bake_front(model,w,h,transparent=False):
    if len(sys.argv)>1 and model.__name__ not in sys.argv[1:]:
        return
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    random.seed(216)
    noise.seed_set(216)
    scene.render.film_transparent=transparent
    scene.render.resolution_x=w
    scene.render.resolution_y=h
    scene.cycles.samples=int(os.getenv('SAMPLES','32'))
    scene.cycles.max_bounces=6
    model()
    if os.getenv('BLEND_OUT'):
        scene.render.filepath='//'+model.__name__+'.png'
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(os.environ['BLEND_OUT'])/(model.__name__+'.blend')),compress=True)
    with tempfile.TemporaryDirectory() as tmp:
        scene.render.filepath=str(Path(tmp)/'frame.png')
        bpy.ops.render.render(write_still=True)
        with Image.open(scene.render.filepath) as img:
            img.save(out/(model.__name__+'.webp'),quality=92 if transparent else 89,method=6)




def finger_spool(graphite,cord,edge):
    # Local spool axis = Z. Cut both faces through with the same drilling template.
    root=bpy.data.objects.new('Finger spool',None)
    scene.collection.objects.link(root)
    root.location=(2.87,.3,2.14)
    root.rotation_euler=(pi/2,0,.79)
    holes=[]
    for i in range(15):
        a=tau*i/15
        holes.append(disk(black,1.643*cos(a),1.643*sin(a),0,.228,4,48,0,0))
    holes.append(disk(black,0,0,0,.907,4,128,0,0))
    bpy.ops.object.select_all(action='DESELECT')
    for o in holes: o.select_set(True)
    bpy.ops.object.join()
    cut=bpy.context.object
    cut.hide_render=True
    cut.hide_set(True)
    for z,r,d,m in [(0,1.136,2.22,black),(-1.07,2.14,.157,graphite),(1.07,2.14,.157,graphite)]:
        o=disk(m,0,0,z,r,d,192,0,0)
        o.parent=root
        mod=o.modifiers.new('Perforations','BOOLEAN')
        mod.object=cut
        mod.operation='DIFFERENCE'
        bevel=o.modifiers.new('Worn chamfer','BEVEL')
        bevel.width=.029
        bevel.segments=4
        o.modifiers.new('Normals','WEIGHTED_NORMAL')
    cut.parent=root
    for s in [-1,1]:
        for r,m in [(2.035,edge),(1.265,black),(1.259,gun),(.962,edge)]:
            ring(m,0,0,s*1.148,r,.014).parent=root
    # Helical winding with three distinct twisted yarns and crossover at the back.
    for j in range(17):
        for k in range(3):
            points=[]
            for i in range(961):
                a=i*tau/960
                f=62*a+k*tau/3
                r=1.857+.032*cos(f)+.018*sin(3*a+j*.52)
                points.append((r*cos(a),r*sin(a),-.932+j*.116+.032*sin(f)+.012*sin(2*a)))
            o=line(cord,points,.032)
            o.data.bevel_resolution=1
            o.parent=root
    return root


def spool():
    cam=camera((0,-14,8),(0,0,1.22))
    cam.lens=40
    cam.dof.use_dof=True
    cam.dof.focus_distance=15.3
    cam.dof.aperture_fstop=.5
    scene.world.color=(.003,.01,.014)
    graphite=material('25292b',.78,.28,.32)
    plank=material('342922',.1,.24,.87,True)
    cord=material('ebd5ad',.04,.38,.55)
    edge=material('777e80',.94,.19,.22)
    for i in range(-6,21):
        slab(plank,0,i*1.36,-.14,25,1.35,.28,.046)
    panel((2,5,5),(2,0,1),1420,4,(.23,.77,1),1.5)
    for x in [1.8,3.2,4.6]:
        disk(gun,x,8,2,.61,4.1)
        for y in [.48,1.1,2.84]: disk(black,x,8,y,.65,.16)
    panel((6,12,2),(3,7,0),2550,4,(.13,.67,.85),1.8)
    panel((7.5,1.2,3),(3,0,2),630,.64,(1,.48,.16),5)
    panel((0,-4,7),(3,0,1),540,2,(.78,.9,1),5)
    panel((3,-6,1),(3,0,1),180,3,(.44,.63,.74),.37)
    finger_spool(graphite,cord,edge)
    # Double ender and gate.
    def clip(x,y,z,angle):
        def pt(u,v,h=0):
            return x+u*cos(angle)-v*sin(angle),y+u*sin(angle)+v*cos(angle),z+h
        for s in [-1,1]:
            points=[pt(s*(1.04+.46*cos(t)),.36*sin(t)) for t in [i*.046 for i in range(-66,50)]]
            line(steel,points,.095)
            line(edge,[pt(s*.51,.04),pt(s*.78,.27)],.062)
            line(steel,[pt(s*.37,.01),pt(s*.37,.27)],.066)
            line(steel,[pt(s*.26,.27),pt(s*.48,.27)],.065)
            line(gun,[pt(s*.14,0,.147),pt(s*.49,0,.147)],.036)
        line(steel,[pt(-.61,0),pt(.61,0)],.158)
        line(gun,[pt(-.06,0),pt(.06,0)],.174)
    clip(3.38,-2.55,.17,-.34)
    # Loose tail and injection-moulded direction marker.
    path=bpy.data.curves.new('Slack','CURVE')
    path.dimensions='3D'
    path.bevel_depth=.064
    path.bevel_resolution=5
    spline=path.splines.new('BEZIER')
    pts=[(2.8,-.16,.25),(1.3,-1.74,.086),(.36,-3.19,.09),(.77,-3.76,.1),(1.8,-4.12,.11), (2.8,-5.3,.092)]
    spline.bezier_points.add(len(pts)-1)
    for b,v in zip(spline.bezier_points,pts):
        b.co=v
        b.handle_left_type=b.handle_right_type='AUTO'
    o=bpy.data.objects.new('Line',path)
    scene.collection.objects.link(o)
    finish(o,cord)
    arrow=[(.47,-.52),(1.93,0),(.47,.52),(.69,0)]
    for m,z,s in [(amber,.141,1),(gold,.245,.91),(amber,.264,.83)]:
        plate(m,[(1+(x-1)*s,-3.88+y*s-.31*(x-1)) for x,y in arrow],z,.11 if s==1 else .023,.021 if s==1 else .008)
    for x in [.86,1.53]:
        ring(black,x,-3.88-.31*(x-1),.2,.121,.027).rotation_euler.y=pi/2
    # Small wet specular highlights, batched as a single droplet mesh.
    verts,faces=[],[]
    wet=material('536369',.36,.085)
    for _ in range(1050):
        x,y=U(-5,7),U(-5,6)
        r=.005+.039*random.random()**4
        for i in range(5):
            for j in range(10):
                a=j*tau/10
                t=i*pi/8
                verts.append((x+r*sin(t)*cos(a),y+r*sin(t)*sin(a),r*.69*cos(t)))
                k=len(verts)-1
                l=k+1 if j<9 else k-9
                if i: faces.append((k-10,k,l,l-10))
    mesh('Dew',wet,verts,faces)




def grotto():
    # Optical axis +Y. Match 36 mm sensor / 25.7 mm lens in the title scene.
    camera((0,0,0),(0,1,0)).lens=25.7
    scene.world.color=(.003,.041,.055)
    stone=material('514e3c',.05,.43,.7)
    dark=material('312a21',.04,.43,.69)
    calcite=material('857e67',0,.36,.65)
    wood=material('493022',.08,.43,.64,True)
    for m in [stone,dark,calcite]:
        tree=m.node_tree
        nodes=tree.nodes
        fine=next(n for n in nodes if n.type=='TEX_NOISE' and n.inputs['Scale'].default_value>30)
        fine.inputs['Scale'].default_value=17
        fine.inputs['Detail'].default_value=6
        bump=next(n for n in nodes if n.type=='BUMP')
        bump.inputs['Distance'].default_value=.095
        ramp=next(n for n in nodes if n.type=='VALTORGB')
        ramp.color_ramp.elements[0].position=.385
        ramp.color_ramp.elements[0].color=(.004,.006,.002,1)
        ramp.color_ramp.elements[1].position=.61
    # Displaced karst outcrops. Anisotropic noise hollows out pockets at each scale.
    def rock(pos,scale,m=stone,detail=6):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail,radius=1,location=pos)
        o=bpy.context.object
        o.name='Dissolution pockets'
        for v in o.data.vertices:
            d=v.co.copy()
            p=Vector((d.x*scale[0],d.y*scale[1],d.z*scale[2]))
            q=(p+o.location)*1.89
            q.z*=1.78
            a=noise.noise(q*.61)
            b=noise.noise(q*2.6)
            c=noise.noise(q*9.5)
            p+=d*(.41*a+.138*b+.086*c-.19*max(0,1-abs(b+.26)*3.9)**2)*min(1,min(scale)*1.2)
            v.co=p
        for f in o.data.polygons: f.use_smooth=True
        finish(o,m)
    rock((-5.3,7,1.3),(5.05,5.1,4),dark,7)
    rock((-.31,4.1,2.46),(2.07,2.4,1.36),dark)
    rock((3.96,4.22,-1.01),(.84,2.37,2.55),stone,7)
    rock((1.55,3.07,-1.61),(1.57,1.55,.52),stone,7)
    for pos,sz in [((-2.1,8,-2.55),(3.27,3.72,2.1)),((-1.11,10,-2.58),(3.3,3.36,2.15)),
                   ((-1.82,12,-1.4),(2.65,4.09,1.94)),((8,15,-3.62),(3.94,5.53,2.53)),
                   ((2.7,20,-5.3),(7,5.45,3.1)),((-1.6,18,1.6),(2.4,4.3,3.9))]:
        rock(pos,sz)
    # Tapered flowstone fringes, sharing one mesh.
    verts,faces=[],[]
    for x,y,z,w,l in [(-.12,4.55,1.79,1.09,1.07),(-1.53,6.7,-.54,1.2,1.61),
                      (-1.15,8.1,-.62,1.17,1.15),(3.04,4.20,1.86,.16,.98)]:
        for _ in range(52):
            dx=U(-w,w)
            dy=U(-.46,.46)
            length=l*U(.18,1.24)
            r=U(.043,.174)
            for j in range(21):
                f=j/20
                rad=r*((1-f)**1.9+.19*(1-f)**.44)*(.96+.075*sin(f*32))
                for k in range(12):
                    a=tau*k/12
                    v=rad*U(.86,1.15)
                    verts.append((x+dx+v*cos(a)+f*.04*sin(dx*12),y+dy+v*sin(a),z-length*f))
                    i=len(verts)-1
                    h=i+1 if k<11 else i-11
                    if j: faces.append((i-12,i,h,h-12))
    mesh('Soda straws',calcite,verts,faces)
    # Wave surface from below, with a bright skylight and foliage beyond it.
    water=material('68b8a6',.4,.17,.06)
    bs=water.node_tree.nodes.get('Principled BSDF').inputs
    bs['Transmission Weight'].default_value=.37
    bs['IOR'].default_value=1.33
    verts,faces=[],[]
    for j in range(321):
        for i in range(361):
            x,y=i*.044-3,j*.044+5.3
            z=2.92+.022*sin(6*x+3*y)+.076*noise.noise(Vector((4*x,6*y,0)))+.063*noise.noise(Vector((1*x,2*y,0)))
            verts.append((x,y,z))
            k=len(verts)-1
            if i and j: faces.append((k-362,k-361,k,k-1))
    mesh('Surface',water,verts,faces)
    # Sky reflected between broken patches of canopy.
    sky=material('cefff4')
    bs=sky.node_tree.nodes.get('Principled BSDF').inputs
    bs['Emission Color'].default_value=(.62,1,.89,1)
    bs['Emission Strength'].default_value=6.8
    slab(sky,6,18,6.4,11,22,.05)
    leaf=material('5c982f')
    bs=leaf.node_tree.nodes.get('Principled BSDF').inputs
    bs['Emission Color'].default_value=(.32,.67,.023,1)
    bs['Emission Strength'].default_value=2.4
    verts,faces=[],[]
    for n in range(2500):
        x,y,z=U(1,12),U(9,22),U(3.78,5.8)
        if abs(x-.33*y)<1 and random.random()<.88: continue
        k=len(verts)
        verts.extend([(x-.26,y,z),(x,y+.41,z-.16),(x+.13,y,z),(x,y-.4,z+.09)])
        faces.append((k,k+1,k+2,k+3))
    mesh('Canopy',leaf,verts,faces)
    for j in range(21):
        slab(wood,6.02,8.01+j*.26,3.1,3,.24,.135,.018)
    for x in [5.11,6.04,7.27]:
        slab(wood,x,10.6,2.93,.16,5.57,.23)
        for y in [8.58,12]:
            disk(wood,x,y,2.24,.126,1.68)
            for z in [2.11,2.18,2.25]: ring(gun,x,y,z,.123,.017)
    for x in [4.20,4.79]:
        line(steel,[(x,8.08,.14),(x,8.08,3.15)]+[(x,8.09-.26*cos(i*pi/20),3.15+.26*sin(i*pi/20)) for i in range(21)],.048)
        for j in range(8):
            ring(gun,x,8.08,.34+.356*j,.05,.009)
    for j in range(8):
        line(steel,[(4.20,8.08,.34+.356*j),(4.79,8.08,.34+.356*j)],.037)
    panel((3.88,7.9,2.64),(.15,7.4,-1.43),460,2.3,(.12,.88,.95))
    panel((4.3,9.72,2.47),(6,14,-3),710,2.5,(.04,.85,.93))
    panel((2.31,5.12,1.36),(2,3,-1.7),85,1.22,(.74,.94,1))
    panel((4.9,6.57,1.74),(4.64,8,1.3),125,.61,(.69,.93,1))
    panel((3.46,11.53,2.44),(4,11,3),135,4.22,(.47,.92,.76))
    panel((-.61,7.5,-.04),(.15,4,1.49),185,1.55,(.1,.61,.6))




# A second angle for saved surveys and the shared map. The pencil marks are
# freehand contours on a folded chart, never the playable seed's unexplored paths.
def surveybook():
    from render_menu import journal, compass, brass
    cam=camera((0,-8,14),(0,0,.28))
    cam.lens=32
    scene.world.color=(.012,.033,.045)
    panel((8,3,6),(5,0,0),860,4,(.28,.88,1),1.2)
    panel((3,-4,4),(4,2,0),420,2,(1,.62,.32),3)
    plank=material('342922',.13,.29,.59,True)
    for i in range(-10,14):
        slab(plank,0,i*1.36,-.28,39,1.35,.27,.04)
    root=bpy.data.objects.new('Survey notebook',None)
    scene.collection.objects.link(root)
    before=set(scene.objects)
    journal()
    graphite=material('675946')
    ink=material('25484a')
    for j in range(16):
        for x in [-2.52,2.52]:
            line(brass,[(x-2.12,2.47-.32*j,.39),(x+2.12,2.47-.32*j,.39)],.003)
    for j in range(14):
        r=.19+.125*j
        line(graphite,[(2.39+r*(1+.22*sin(3*t))*cos(t),.02+1.2*r*(1+.28*sin(4*t))*sin(t),.395)
                       for t in [i*tau/140 for i in range(140)]],.009,True)
    for j in range(2):
        line(ink,[(.57+i*.042,1.8-i*.036+.19*sin(i*.17)+j*(.18+.08*cos(i*.22)),.4)
                  for i in range(92)],.02)
    label('CAVE    /    SURVEY',ink,-2.54,2.68,.392,.24)
    compass(-1.14,-1.6,.57,1.28)
    for ob in set(scene.objects)-before:
        ob.parent=root
    root.location=(5.3,.22,0)
    root.rotation_euler.z=-.28


def manifolds():
    cam=camera((0,-10,5.2),(0,0,2.25))
    cam.lens=37
    cam.dof.use_dof=True
    cam.dof.focus_distance=10
    cam.dof.aperture_fstop=.31
    scene.world.color=(.014,.026,.037)
    panel((3.1,3,4.4),(2,0,2),1150,4,(.29,.75,1),1)
    panel((6,-2,5),(2,0,2.6),570,1,(1,.65,.31),5)
    panel((-.5,-4,4),(2,0,2),250,1,(.53,.78,.99),5)
    alloy=material('92a1a8',.86,.4,.35)
    for i,m in enumerate([amber,material('32ad98'),material('cd4629'),ivory]):
        x,y,z=1.6+(i%2)*1.5,(i//2)*2.32+(i%2)*.44,2.55
        disk(alloy,x,y,z-2.1,.706,4.2,96,bevel=.04)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=96,ring_count=48,radius=.705,location=(x,y,z))
        finish(bpy.context.object,alloy)
        for zz,rad,h,mat in [(-.21,.71,.35,m),(-.57,.716,.22,black),(-1.47,.718,.2,black),
                              (.61,.267,.27,alloy),(.77,.29,.07,black),(.84,.237,.16,steel),
                              (1.2,.218,.35,steel),(1.41,.177,.073,gun)]:
            disk(mat,x,y,z+zz,rad,h,80,bevel=.019)
        for j in range(5):
            ring(steel,x,y,z+.73+.039*j,.256,.012)
        for dx,r,w,mat in [(0,.164,.9,steel),(.39,.135,.28,gold),(.64,.243,.37,black)]:
            disk(mat,x+dx,y,z+1.1,r,w).rotation_euler.y=pi/2
        for j in range(18):
            a=tau*j/18
            line(rubber,[(x+d,y+.23*sin(a),z+1.1+.23*cos(a)) for d in [.47,.8]],.03)
        for radius,yoff,l,mat in [(.21,-.25,.4,gun),(.23,-.46,.07,steel),(.162,-.49,.06,black)]:
            disk(mat,x,y+yoff,z+1.1,radius,l).rotation_euler.x=pi/2
        line(black,[(x-.36-.54*sin(a),y-.36+.37*cos(a),z+.44+.78*cos(a)) for a in
                    [j*.026 for j in range(95)]]+[(x-.72,y-.75,-1)],.063)
        for zz in [-.47,-1.58]:
            ring(gun,x,y,z+zz,.716,.011)
        label('0'+str(i+1),black,x,y-.711,z-.22,.22).rotation_euler.x=pi/2


if __name__ == "__main__":
    bake_front(wristcase,2160,1080,True)
    bake_front(spool,1920,1080)
    bake_front(grotto,2048,1152)
    bake_front(surveybook,1600,900)
    bake_front(manifolds,1600,900)
