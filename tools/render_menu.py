"""Build the overhead props for the dive station. From repo root, run
python tools/render_menu.py [prop ...] with bpy 4.5 and Pillow, then node build.js.
No Blender installation or external files are needed to play the game.
"""
import random
import sys
import tempfile
from pathlib import Path
from math import sin, cos, pi, tau
import bpy
from mathutils import Vector
from PIL import Image

out = Path('assets/menu')
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for backend in ['OPTIX', 'CUDA', 'HIP', 'METAL']:
    try:
        prefs.compute_device_type = backend
        prefs.refresh_devices()
    except TypeError:
        continue
    if any(d.type == backend for d in prefs.devices):
        scene.cycles.device = 'GPU'
        for d in prefs.devices:
            d.use = d.type == backend
        break
scene.cycles.samples = 24
scene.cycles.max_bounces = 5
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = bpy.data.worlds.new('Skylight')
scene.world.color = (.32, .42, .52)
U = random.uniform


def rgb(hexcode):
    return [pow(i / 255, 2.2) for i in bytes.fromhex(hexcode)] + [1]


def material(color, metal=0, rough=.55, grain=0, wood=False):
    m = bpy.data.materials.new(color)
    m.use_nodes = True
    tree = m.node_tree
    bs = tree.nodes.get('Principled BSDF').inputs
    bs['Base Color'].default_value = rgb(color)
    bs['Metallic'].default_value = metal
    bs['Roughness'].default_value = rough
    if grain:
        def node(name, **kwargs):
            n = tree.nodes.new('ShaderNode' + name)
            for k, v in kwargs.items():
                if isinstance(v, bpy.types.NodeSocket):
                    tree.links.new(v, n.inputs[k])
                else:
                    n.inputs[k].default_value = v
            return n.outputs[0]
        coords = tree.nodes.new('ShaderNodeTexCoord').outputs['Object']
        if wood:
            coords = node('VectorMath', Vector=coords)
            coords.node.operation = 'MULTIPLY'
            coords.node.inputs[1].default_value = (.4, 12, 6)
        cloud = node('TexNoise', Vector=coords, Scale=3, Detail=7, Distortion=1.6 if wood else .4)
        ramp = node('ValToRGB', Fac=cloud)
        low, high = ramp.node.color_ramp.elements
        low.position, high.position = .21, .8
        low.color = [x*(.22 if wood else .62) for x in rgb(color)]
        high.color = [x*1.24 for x in rgb(color)]
        tree.links.new(ramp, bs['Base Color'])
        fine = node('TexNoise', Vector=coords, Scale=16 if wood else 158, Detail=3)
        bump = node('Bump', Height=fine, Strength=grain, Distance=.006)
        tree.links.new(bump, bs['Normal'])
    return m


black = material('101518', 0, .47, .25)
rubber = material('283235', 0, .51, .5)
gun = material('485357', .76, .32, .19)
steel = material('c4ced1', .93, .24, .12)
gold = material('e8aa51', .85, .28, .14)
brass = material('96632e', .85, .37, .27)
oak = material('774530', .05, .4, .25, True)
plank = material('56392c', .03, .64, .53, True)
cloth = material('15585b', 0, .68, .64)
lining = material('0d3437', 0, .88, .8)
paper = material('ffeaca', 0, .84, .15)
ivory = material('fff3d2')
card = material('ceb58b', 0, .82, .22)
rust = material('c53e16', .14, .46, .22)
amber = material('f5a11e', .13, .41, .26)
blue = material('205272', .14, .6, .51)
jade = material('229e97', .28, .28, .22)


def finish(o, m, bevel=0, angle=0):
    o.data.materials.append(m)
    o.rotation_euler.z = angle
    if bevel:
        b = o.modifiers.new('Machined edges', 'BEVEL')
        b.width, b.segments, b.use_clamp_overlap = bevel, 5, False
        o.modifiers.new('Normals', 'WEIGHTED_NORMAL')
    return o


def slab(m, x, y, z, w, h, d, r=.02, a=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x,y,z))
    o = bpy.context.object
    for v in o.data.vertices:
        v.co.x *= w
        v.co.y *= h
        v.co.z *= d
    return finish(o, m, min(r, w*.48, h*.48, d*.48), a)


def disk(m, x, y, z, r, h, n=80, a=0, bevel=.008):
    bpy.ops.mesh.primitive_cylinder_add(vertices=n, radius=r, depth=h, location=(x,y,z))
    return finish(bpy.context.object, m, min(bevel, h*.46, r*.3), a)


def ring(m,x,y,z,r,t):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=t, major_segments=96,
                                    minor_segments=14, location=(x,y,z))
    return finish(bpy.context.object,m)


def line(m, points, r=.012, closed=False):
    curve = bpy.data.curves.new('Wire', 'CURVE')
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = '3D', r, 3
    s = curve.splines.new('POLY')
    s.points.add(len(points)-1)
    for p, xyz in zip(s.points,points):
        p.co = (*xyz,1)
    s.use_cyclic_u = closed
    o = bpy.data.objects.new('Wire',curve)
    scene.collection.objects.link(o)
    return finish(o,m)


def label(txt,m,x,y,z,size,a=0):
    bpy.ops.object.text_add(location=(x,y,z))
    o = bpy.context.object
    o.data.body, o.data.size = txt, size
    o.data.align_x = o.data.align_y = 'CENTER'
    o.data.extrude = .0007
    o.data.space_character = 1.18
    return finish(o,m,0,a)


def screw(x,y,z,r=.063):
    disk(black,x,y,z,r*1.25,.022)
    disk(steel,x,y,z+.012,r,.043,48)
    disk(gun,x,y,z+.034,r*.49,.003,6,U(0,1),0)


def pencil(x,y,z,angle):
    def part(m,dy,r,l,n=48,end=None):
        loc = (x-sin(angle)*dy,y+cos(angle)*dy,z)
        bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r, radius2=r if end is None else end,
                                       depth=l,location=loc, rotation=(-pi/2,0,angle))
        return finish(bpy.context.object,m,.002,angle)
    part(amber,0,.084,3.45,6)
    part(card,-1.86,.019,.27,24,.08)
    part(black,-2.035,.002,.09,16,.019)
    part(steel,1.82,.084,.2)
    for i in range(4):
        part(gun,1.75+i*.046,.085,.012)
    part(rust,1.98,.078,.12)
    label('H  B     •     2    /    S U R V E Y',black,x,y,z+.074,.054,pi/2+angle)


def compass(x,y,z,r):
    disk(black,x,y,z,r,.18,96,bevel=.05)
    ring(brass,x,y,z+.09,r*.92,r*.07)
    disk(lining,x,y,z+.1,r*.87,.022)
    ring(gold,x,y,z+.12,r*.62,r*.009)
    for i in range(72):
        a=i*tau/72
        slab(ivory,x-sin(a)*r*.788,y+cos(a)*r*.788,z+.116,r*.014,r*(.14 if i%3==0 else .06),.007,0,a)
    for i,c in enumerate('NWSE'):
        a=i*pi/2
        label(c,ivory,x-sin(a)*r*.49,y+cos(a)*r*.49,z+.12,r*.17)
    for a,m in ((-.49,rust),(pi-.49,steel)):
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=r*.124, radius2=0, depth=r*.79,
                                       location=(x-sin(a)*r*.395,y+cos(a)*r*.395,z+.19),
                                       rotation=(-pi/2,0,a))
        finish(bpy.context.object,m,0,a)
    disk(gold,x,y,z+.25,r*.085,.05)


def journal():
    slab(lining,0,0,0,10.34,6.36,.2,.09)
    for sign in [-1,1]:
        x=sign*2.58
        slab(cloth,x,0,.11,5.12,6.31,.13,.06)
        # Stacked signatures underneath each leaf.
        for i in range(12):
            slab(card if i%3==0 else paper,sign*(2.52-i*.004),U(-.018,.018),.18+i*.015,
                 4.89,6.02,.015,.006,U(-.004,.004))
        slab(paper,sign*2.47,0,.37,4.86,6,.024,.01)
        for i in range(15):
            y=(i-7)*.39
            disk(lining,sign*.19,y,.383,.059,.004)
            ring(card,sign*.19,y,.387,.062,.008)
        for y in [-3.04,3.04]:
            slab(brass,sign*4.95,y,.17,.37,.21,.065)
    for i in range(15):
        for dy in [-.036,.036]:
            line(steel,[(.194*cos(a*pi/24),(i-7)*.39+dy,.356+.198*sin(a*pi/24)) for a in range(25)],.022)
    for i,m in enumerate([rust,amber,jade,blue,brass]):
        slab(m,4.99,2.15-i*.91,.324,.49,.72,.034,.015)
    slab(rust,-4.18,3.02,.397,.31,.52,.022,.006)
    label('V',ivory,-4.18,3.1,.412,.14)
    pencil(5.47,-.19,.2,-.07)


def desk():
    for i in range(-4,5):
        y=i*1.62
        slab(plank,U(-.5,.5),y,-.26,27,1.61,.5,.032)
        for x in (-9.5,-6.55,6.55,9.5):
            disk(gun,x,y+U(-.52,.52),-.012,.043,.02)
    # Folded survey chart with contour lines, grid and brass compass.
    slab(card,-7,4.5,.018,6,5,.045,.01,.31)
    for j in range(30):
        a=.31
        dx=(j-15)*.19
        line(brass,[(-7+dx*cos(a)-dy*sin(a),4.5+dx*sin(a)+dy*cos(a),.042) for dy in (-2.4,2.4)],.003)
    for j in range(16):
        pts=[]
        for i in range(300):
            a=i*tau/300
            r=.28+.102*j+.16*sin(a*3+j*.09)+.13*sin(a*7)+.034*sin(a*19+j*.31)
            pts.append((-7.55+r*cos(a),4.28+r*sin(a),.043))
        line(lining,pts,.006,True)
    compass(-7.34,3.37,.18,1.06)
    pencil(-6.37,4.58,.142,-.48)
    # Wound cave line on its perforated finger spool.
    x,y=7.6,-3.35
    disk(black,x,y,.22,1.32,.4)
    for i in range(29):
        ring(amber,x,y,.449,.5+i*.027,.015)
    for r in [.47,1.14,1.29]:
        ring(gun,x,y,.49,r,.058)
    for i in range(18):
        a=i*pi/9
        slab(gun,x-.814*sin(a),y+.814*cos(a),.5,.094,.69,.058,.02,a)
    for dy in [0,.36]:
        line(amber,[(7.9+3.55*cos(i*.02),-3+dy+1.63*sin(i*.02)+.3*sin(i*.08),.078) for i in range(320)],.032)
    # Braided lanyard on the other side of the table.
    for j in range(3):
        line([cloth,ivory,lining][j],[(-8.1+1.07*sin(i*.009)+.052*cos(i*.35+j*tau/3),
             -7+i*.014,.13+.052*sin(i*.35+j*tau/3)) for i in range(620)],.051)
    # A lamp, turned sideways.
    for y,r,d,m in [(3.9,.47,4,black),(2,.52,.27,gun),(1.45,.68,.95,black),(.98,.69,.08,gold),
                    (1.96,.53,.07,rust)]+[(2.33+i*.085,.487,.04,rubber) for i in range(27)]:
        obj = disk(m,7.06+(y-3)*.52,y,.73,r,d*1.13)
        obj.rotation_euler=(-pi/2,0,-.48)
    for i in range(5):
        obj=disk(gun,6.17+i*.049,1.28+i*.094,.73,.711,.055)
        obj.rotation_euler=(-pi/2,0,-.48)


def render(name, model, width, height, pixels):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    random.seed(71)
    model()
    for x,y,z,power,size,color in [
        (-4,5,7,1200,4,(1,.83,.63)),(6,-2,5,540,4,(.61,.82,1)),
        (-6,-4,2,190,2,(1,.74,.44)),(3,7,3,450,3,(.62,.86,1))]:
        bpy.ops.object.light_add(type='AREA',location=(x,y,z))
        lamp=bpy.context.object
        lamp.rotation_euler=Vector((-x,-y,-z)).to_track_quat('-Z','Y').to_euler()
        lamp.data.energy, lamp.data.size, lamp.data.color=power,size,color
    bpy.ops.object.camera_add(location=(0,0,25))
    scene.camera=bpy.context.object
    scene.camera.data.type='ORTHO'
    scene.camera.data.ortho_scale=max(width,height)
    scene.render.resolution_x=pixels
    scene.render.resolution_y=round(pixels*height/width)
    with tempfile.TemporaryDirectory() as tmp:
        scene.render.filepath=str(Path(tmp)/'frame.png')
        bpy.ops.render.render(write_still=True)
        with Image.open(scene.render.filepath) as img:
            img.save(out/(name+'.webp'),quality=91 if name!='desk' else 82,method=6)


def bake(model,w,h,px):
    name=model.__name__
    if __name__ == '__main__' and (len(sys.argv)==1 or name in sys.argv[1:]):
        render(name,model,w,h,px)


def cabinet():
    slab(oak,0,0,0,10.6,6.95,.32,.13)
    slab(brass,0,0,.11,10.52,6.87,.17,.08)
    slab(lining,0,0,.19,10.38,6.73,.16,.07)
    for sign in (-1,1):
        slab(oak,0,sign*3.32,.22,10.42,.23,.26,.04)
        slab(oak,sign*5.16,0,.22,.22,6.5,.26,.04)
        slab(gold,0,sign*3.18,.284,10.07,.018,.022)
        slab(gold,sign*5.03,0,.284,.018,6.34,.022)
        slab(brass,sign*2.86,3.41,.349,1.27,.34,.046)
        for i in range(5):
            slab(gold,sign*2.86+i*.24-.48,3.528,.394,.228,.158,.147,.066)
        for t in (-1,1):
            for w,h in [(.22,.83),(.83,.22)]:
                slab(gold,t*(5.26-w/2),sign*(3.42-h/2),.36,w,h,.041)
                screw(t*(5.17-w*.78),sign*(3.33-h*.78),.394,.041)
    slab(brass,0,-3.4,.365,1.4,.32,.1)
    slab(gold,0,-3.4,.427,.66,.36,.08)
    disk(black,0,-3.4,.47,.078,.012)
    slab(black,0,-3.47,.47,.062,.091,.012)


def insignia():
    enamel=[jade,blue,cloth,rust,blue,cloth,blue,lining]
    for k in range(8):
        x,y=(k%4-1.5)*2.4,1.2 if k<4 else -1.2
        disk(brass,x,y,.1,1.04,.19,96,bevel=.044)
        disk(gold,x,y,.19,1,.11,96,bevel=.041)
        disk(enamel[k],x,y,.25,.89,.053)
        for rad,t in [(.96,.024),(.866,.018),(.716,.018)]:
            ring(gold,x,y,.285,rad,t)
        for i in range(48):
            a=i*tau/48
            slab(gold,x-.79*sin(a),y+.79*cos(a),.284,.019,.078 if i%3==0 else .04,.026,.009,a)
        def stroke(pts,r=.035,m=gold):
            line(m,[(x+u,y+v,.315) for u,v in pts],r)
        def circle(u,v,r):
            ring(gold,x+u,y+v,.32,r,.034)
        def waves(v):
            stroke([(i*.01,v+.027*sin(.18*i)) for i in range(-39,40)],.017,ivory)
        if k==0:
            for s in [-1,1]:
                stroke([(0,.18),(s*.38,.21),(s*.47,.1),(s*.45,-.13),(s*.34,-.23),
                        (s*.18,-.22),(0,-.04)],.052)
                stroke([(s*.23,.08),(s*.34,-.04)],.022,ivory)
                stroke([(s*.18,.04),(s*.24,-.02)],.012,ivory)
            circle(-.19,.39,.065)
            circle(.016,.476,.036)
            waves(-.39)
        if k==1:
            circle(0,.38,.123)
            stroke([(0,.265),(0,-.48)],.048)
            stroke([(-.26,.15),(.26,.15)])
            for s in [-1,1]:
                stroke([(0,-.45),(s*.24,-.39),(s*.44,-.15),(s*.44,-.03),(s*.29,-.123)],.042)
        if k==2:
            disk(gold,x,y+.17,.312,.22,.066)
            for i in range(9):
                a=i*pi/8
                stroke([(.29*cos(a),.17+.29*sin(a)),(.415*cos(a),.17+.415*sin(a))],.018)
            stroke([(-.53,-.27),(-.28,.115),(.04,-.21),(.315,.044),(.53,-.26)],.046)
            waves(-.36)
        if k==3:
            circle(-.08,.09,.364)
            circle(-.08,.09,.121)
            for i in range(7):
                a=i*tau/7
                stroke([(-.08+j*cos(a),.09+j*sin(a)) for j in (.12,.35)],.023)
            stroke([(-.08,-.27),(.34,-.27),(.43,-.19),(.43,.18)])
            stroke([(.33,.1),(.43,.24),(.53,.1)])
        if k==4:
            for s in [-1,1]:
                u=x+s*.17
                slab(gold,u,y-.026,.337,.27,.767,.21,.102)
                slab(gold,u,y+.398,.34,.091,.179,.082)
                slab(gold,u,y+.472,.345,.22,.075,.08)
                for j in (-.28,.188):
                    slab(black,u,y+j,.445,.245,.089,.028)
        if k==5:
            stroke([(-.48,-.32),(-.205,.05),(-.072,-.14),(.12,.21),(.48,-.32),(-.48,-.32)])
            stroke([(.12,.21),(.12,.53),(-.19,.426),(.12,.33)])
            waves(-.418)
        if k==6:
            label('100',gold,x,y+.05,.326,.416)
            for i in range(2):
                stroke([(-.19,-.19-i*.16),(0,-.3-i*.16),(.19,-.19-i*.16)])
            waves(.346)
        if k==7:
            for s in [-1,1]:
                stroke([(i*.011,s*.28*cos(i*pi/100)) for i in range(-50,51)])
            circle(0,0,.191)
            disk(black,x,y,.321,.14,.088)
            disk(ivory,x-.04,y+.06,.366,.038,.018)
            for i in range(-2,3):
                stroke([(i*.158,.36-abs(i)*.03),(i*.193,.55-abs(i)*.069)],.02)
            waves(-.391)


def console():
    slab(rubber,0,0,.05,10.7,6.95,.46,.215)
    slab(gun,0,0,.26,10.4,6.82,.32,.13)
    slab(steel,0,0,.4,9.37,6.43,.144,.066)
    slab(black,0,0,.458,9.31,6.37,.145,.069)
    slab(lining,0,0,.526,9.12,6.18,.045)
    label('D  /  C     •     D I V E    C O N T R O L     0 3',steel,0,3.258,.426,.089)
    for s in (-1,1):
        x=5.04*s
        for t in (-1,1):
            slab(rubber,s*5.14,t*3.16,.283,.72,.88,.55,.166)
            screw(s*5.075,t*3.159,.564,.107)
            screw(s*4.47,t*3.251,.437)
            for i in range(8):
                slab(black,i*.16- .56+s*2.21,t*3.255,.418,.076,.162,.04,.016,-.33)
        for i in range(10):
            slab(black,x,2.38-i*.089,.437,.38,.056,.036)
        for i,m in enumerate([jade,amber,rust]):
            disk(black,x,.99-i*.866,.436,.25,.139)
            disk(m,x,.99-i*.866,.52,.212,.096,bevel=.036)
            disk(rubber,x,.99-i*.866,.563,.165,.069,bevel=.023)
            slab(ivory,x,.99-i*.866,.599,.155,.021,.005)
            if i==0:
                slab(ivory,x,.99-i*.866,.599,.021,.155,.005)
        disk(steel,x,-1.98,.437,.302,.123)
        disk(black,x,-1.98,.527,.28,.123)
        disk(gun,x,-1.98,.595,.216,.06)
        for i in range(28):
            a=i*tau/28
            slab(rubber,x+.253*cos(a),-1.98+.253*sin(a),.575,.055,.022,.075,.009,a)
        slab(amber,x+.07,-1.86,.631,.03,.131,.016,.004,-.54)


def trunk():
    slab(black,0,0,0,11.58,7.26,.41,.2)
    slab(amber,0,0,.2,11.46,7.14,.36,.168)
    slab(rubber,0,0,.32,11,6.8,.221,.095)
    slab(black,0,0,.397,10.84,6.66,.135,.06)
    for s in [-1,1]:
        for t in [-1,1]:
            slab(black,s*5.38,t*3.277,.24,.955,.773,.49,.165)
            slab(rubber,s*5.415,t*3.27,.489,.68,.41,.082)
            screw(s*5.51,t*3.27,.534,.096)
            slab(gun,s*3.33,t*3.47,.33,1.09,.57,.21,.079)
            slab(black,s*3.33,t*3.49,.44,.944,.48,.176,.068)
            for i in range(5):
                slab(rubber,s*3.33,t*(3.33+i*.078),.531,.826,.044,.04)
            for i in range(6):
                slab(amber,s*5.7,t*(1.03+i*.301),.359,.303,.17,.185,.069)
        slab(black,s*5.664,0,.326,.36,1.5,.267,.086)
        for i in range(11):
            slab(gun,s*5.664,.58-i*.116,.452,.19,.057,.045)
        slab(gun,s*1.29,-3.606,.16,.36,.552,.31,.057)
    slab(rubber,0,-3.86,.117,2.98,.323,.34,.126)
    for i in range(25):
        slab(black,i*.085-1.02,-3.86,.143,.034,.298,.3,.012)
    slab(black,0,3.47,.428,2.48,.245,.066)
    label('W A T E R P R O O F    /    0 5',ivory,0,3.47,.466,.105)


def manual():
    slab(blue,0,0,0,10.8,7.16,.182,.077)
    for i in range(11):
        slab([paper,card][i%2],U(-.02,.02),U(-.02,.02),.105+i*.019,10.52,6.93,.018,.006,U(-.005,.005))
    slab(blue,0,0,.328,10.52,6.952,.085,.037)
    for y in (3.31,-3.31):
        slab(ivory,.24,y,.373,9.74,.015,.007)
    for i in range(19):
        y=i*.35-3.15
        disk(black,-4.913,y,.383,.072,.021)
        ring(steel,-4.913,y,.388,.076,.009)
        for dy in [-.04,.04]:
            line(steel,[(-5.196+.28*cos(a*pi/23),y+dy,.262+.308*sin(a*pi/23)) for a in range(44)],.021)
    for i in range(96):
        slab(ivory,-4.41+i*.1,-3.232,.373,.008,.127 if i%5==0 else .071,.005)
    slab(rust,4.435,3.35,.385,.42,.726,.024)
    label('II',ivory,4.435,3.21,.41,.178)


def board():
    slab(oak,0,0,.05,5.36,6.91,.21,.088)
    for i in range(6):
        slab(paper if i==5 else card,U(-.034,.034),-.1,.174+i*.021,5,6.34,.021,.008,U(-.012,.012) if i<5 else 0)
    slab(gun,0,3.124,.362,2.39,.562,.128,.059)
    slab(steel,0,3.17,.444,2.17,.352,.112,.045)
    for x in [-.84,.84]:
        screw(x,3.163,.512,.058)
    line(steel,[(-.96,3.15,.515),(-1.22,2.793,.493),(-1.19,2.68,.465),
                (1.19,2.68,.465),(1.22,2.793,.493),(.96,3.15,.515)],.047)
    slab(black,0,2.68,.462,2.27,.128,.11,.042)
    compass(1.906,2.675,.44,.575)


def tags():
    for i,m in enumerate([jade,amber,rust]):
        x=(i-1)*3.35
        slab(gun,x,0,0,3.161,4.99,.249,.12)
        slab(m,x,0,.086,3.115,4.94,.176,.079)
        slab(black,x,-.122,.174,3,4.55,.074,.032)
        slab(rubber,x,-.122,.206,2.926,4.49,.04)
        for s in [-1,1]:
            screw(x+s*1.34,-2.215,.24)
            for j in range(5):
                slab(black,x+s*(1.358-.119*j),2.3,.185,.066,.14,.022,.008,-.42)
        disk(black,x,2.293,.18,.111,.027)
        ring(steel,x,2.293,.201,.126,.021)
        ring(steel,x,2.509,.229,.227,.033)
        label('0'+str(i+1),m,x-1.159,1.854,.234,.202)


def tape():
    # C60 field recording with visible hubs and tape window.
    slab(black,0,0,0,5.56,3.55,.28,.12)
    slab(gun,0,0,.138,5.45,3.46,.115,.052)
    slab(black,0,0,.187,5.33,3.38,.112,.049)
    slab(paper,0,.29,.253,5.019,2.385,.017)
    for y,m in [(-.185,rust),(-.368,amber),(-.551,cloth)]:
        slab(m,0,y,.266,5.019,.182,.007)
    slab(black,0,.156,.277,4.07,1.131,.099,.047)
    slab(gun,0,.156,.329,1.574,.624,.041)
    for s in (-1,1):
        x=s*1.391
        for dy in [-1.435,1.49]:
            screw(s*2.574,dy,.255,.075)
        disk(rubber,x,.154,.347,.516,.076)
        ring(steel,x,.154,.392,.476,.012)
        disk(ivory,x,.154,.404,.356,.038)
        disk(black,x,.154,.425,.261,.017)
        for j in range(6):
            a=j*tau/6
            slab(ivory,x+.226*cos(a),.154+.226*sin(a),.438,.107,.102,.037,.012,a)
        for j in range(10):
            slab(steel,s*(.071+j*.069),-.201,.33,.014,.14 if j%4==0 else .063,.008)
    slab(rubber,0,-1.397,.243,3.757,.781,.163,.063)
    for x in [-1.427,-.869,.869,1.427]:
        disk(black,x,-1.498,.327,.135,.059)
    screw(0,-1.193,.334,.076)
    for i in range(9):
        slab(gun,0,-1.398-.036*i,.331,1.08,.017,.01)
    label('A',lining,-2.179,1.045,.272,.433)
    label('F I E L D   R E C O R D I N G S',lining,0,1.096,.272,.158)
    label('C60',rust,2.08,1.06,.272,.218)
    slab(lining,0,.896,.27,3.377,.015,.009)
    label('S T E R E O     /     N O R M A L    P O S I T I O N',gun,0,-.778,.27,.094)


def liner():
    slab(cloth,0,0,0,5.75,7.253,.122,.05,-.044)
    for j in range(4):
        slab(card if j<3 else paper,0,0,.09+j*.03,5.571,7,.026,.009,-.011*(3-j))
    # Paperclip
    pts=[(2.19,3.022,.209),(2.19,3.49,.209)]
    for i in range(32):
        a=i*pi/31
        pts.append((2.295-.105*cos(a),3.47+.105*sin(a),.209))
    pts.extend([(2.4,2.918,.209),(2.365,2.873,.209),(2.27,2.881,.209),
                (2.245,2.921,.209),(2.245,3.37,.209)])
    line(steel,pts,.022)




def plate(m, points, z, height, bevel):
    """Extrude an outline with a milled bevel."""
    n = len(points)
    verts = [(x, y, z+dz) for dz in (0, height) for x, y in points]
    faces = [tuple(reversed(range(n))), tuple(range(n, n*2))]
    for i in range(n):
        j = (i+1) % n
        faces.append((i, j, j+n, i+n))
    mesh = bpy.data.meshes.new('Plate')
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new('Plate', mesh)
    scene.collection.objects.link(obj)
    return finish(obj, m, bevel)


def computer():
    # The active glass is 8.5 x 5 units in a 10 x 6.2 frame.
    def shell(m, x, y, cut, z, h, r):
        plate(m, [(x-cut,y), (-x+cut,y), (-x,y-cut), (-x,cut-y),
                  (cut-x,-y), (x-cut,-y), (x,cut-y), (x,y-cut)], z,h,r)
    graphite = material('232d32',.48,.41,.15)
    nickel = material('819397',.87,.34,.18)
    switch = material('f87915',.21,.36,.23)
    shell(black,4.82,3.045,.54,-.42,.66,.128)
    shell(switch,4.794,3.011,.526,.21,.112,.031)
    shell(rubber,4.784,2.968,.52,.31,.294,.084)
    shell(nickel,4.674,2.913,.45,.58,.18,.065)
    shell(graphite,4.635,2.88,.447,.68,.151,.06)
    shell(black,4.421,2.643,.264,.8,.097,.035)
    shell(nickel,4.341,2.579,.218,.851,.095,.031)
    shell(black,4.298,2.536,.19,.908,.094,.026)
    shell(lining,4.25,2.5,.175,.968,.044,.012)
    # Knurled side buttons, stepped rubber guards and exposed countersunk fasteners.
    for s in [-1,1]:
        for t in [-1,1]:
            x,y=s*4.58,t*2.55
            slab(black,x,y*.785,.41,.58,.78,.74,.135)
            for i in range(3):
                slab(rubber,s*4.68,t*(1.847+i*.167),.76,.297,.074,.084,.03)
            disk(gun,s*4.298,t*2.587,.822,.238,.153,8,pi/8,.046)
            ring(black,s*4.298,t*2.587,.901,.162,.031)
            screw(s*4.298,t*2.587,.919,.119)
            y=t*.97
            slab(black,s*4.738,y,.38,.46,1.113,.82,.106)
            slab(switch if s*t==1 else gun,s*4.787,y,.729,.343,.897,.275,.082)
            for j in range(-3,4):
                slab(brass if s*t==1 else nickel,s*4.814,y+j*.099,.866,.21,.036,.027,.013)
            for j in range(9):
                slab(black,s*(2.14+j*.209),t*2.764,.841,.107,.155,.032,.012,-.41*s*t)
        for i in range(-2,3):
            slab(nickel,s*4.539,i*.104,.844,.119,.035,.028)
        for j in range(4):
            slab(switch,s*(1.06+.18*j),-2.755,.843,.091,.125,.024,.009,-.46)
    label('K A R S T    /    D I V E',ivory,0,2.748,.84,.182)
    label('D C   -   0 3',ivory,0,-2.75,.84,.159)
    for s in [-1,1]:
        slab(nickel,s*1.564,2.756,.85,.62,.028,.015)


# One three-strand line. Each ply also twists around its own centreline.
def braid(path, turns, steps):
    flax = material('e5d6ab',0,.83,.66)
    for strand in range(3):
        for yarn in range(7):
            pts=[]
            for i in range(steps+1):
                f = i/steps
                theta = turns*tau*f
                a = theta+strand*tau/3
                b = -theta*2+yarn*tau/6
                x,y,dx,dy = path(f)
                r = .147*cos(a) + (.076*cos(b) if yarn else 0)
                z = .147*sin(a) + (.076*sin(b) if yarn else 0)
                pts.append((x+dx*r,y+dy*r,z))
            m = cloth if strand==1 and yarn in [4,5] else [ivory,flax,card][strand]
            line(m,pts,.049)


def braided():
    # Three periods inside the frame, plus an overrun at each end for tiling.
    braid(lambda t:(0, 3.5-7*t, 1,0), 5, 330)


def eyelet():
    # Doubled, whipped eye with a stainless thimble inside the rope.
    def bend(f):
        a = f*tau
        x,y = -.68*sin(a), -1.035+1.14*cos(a)
        v = Vector((1.14*sin(a),-.68*cos(a))).normalized()
        return x,y,*v
    braid(bend,6,450)
    line(steel,[(-.438*sin(i*tau/120),-1.035+.926*cos(i*tau/120),.053)
                for i in range(120)],.087,True)
    braid(lambda t:(0,3.1-3.15*t,1,0),2.25,144)
    braid(lambda t:(-.372,1.58-1.64*t,1,0),1.17,96)
    line(rubber,[(-.37,1.71,0),(-.37,1.55,0)],.253)
    for i in range(13):
        coil = ring([cloth,amber,cloth][i//5],-.174,.179+i*.1,0,.362,.078)
        coil.rotation_euler.x=pi/2
        coil.scale.x=1.36


def marker():
    # Offset slotted directional line marker, mounted at the vertical centre.
    plate(amber,[(1.31,0),(-.72,1),(-.86,.93),(-.47,.19),(-.47,-.19),
                 (-.86,-.93),(-.72,-1)],0,.25,.057)
    for sign in [-1,1]:
        y=.354*sign
        slab(brass,-.115,y,.253,.55,.162,.065,.028)
        for i in range(3):
            slab(black,-.2+i*.096,y,.302,.082,.212,.117,.03)
    disk(black,.327,0,.248,.105,.042)
    ring(brass,.327,0,.272,.105,.02)


def cookie():
    disk(rubber,0,0,0,.698,.22,64,bevel=.08)
    disk(card,0,0,.138,.619,.182,64,bevel=.055)
    ring(ivory,0,0,.237,.532,.038)
    disk(black,0,0,.217,.303,.064)
    ring(brass,0,0,.25,.312,.028)
    for i in [-1,1]:
        slab(rubber,0,i*.515,.243,.236,.252,.057)
        slab(steel,0,i*.506,.28,.325,.061,.045)



def restcase():
    # Cast enamel chassis with a rubber shock boot and replaceable corner guards.
    enamel = material('214347', .48, .39, .44)
    slab(black,0,0,0,9.98,5.58,.46,.22)
    slab(gun,0,0,.13,9.88,5.48,.36,.17)
    slab(brass,0,0,.22,9.78,5.38,.25,.11)
    slab(black,0,0,.255,9.72,5.32,.23,.10)
    slab(enamel,0,0,.31,9.68,5.28,.21,.095)
    for s in (-1,1):
        for t in (-1,1):
            x,y = s*4.64,t*2.44
            disk(black,x,y,.414,.124,.025)
            ring(brass,x,y,.433,.104,.014)
            screw(x,y,.438,.084)
            for k in range(4):
                slab(rubber,s*4.91,t*(1.74+k*.19),.22,.17,.136,.32,.06)
            for k in range(6):
                slab(black,s*4.73,t*(1.45+k*.117),.415,.105,.054,.027)
        for k in range(3):
            x = (k-1)*2.64
            slab(gun,x,s*2.685,.325,1.26,.19,.14,.064)
            for i in range(8):
                slab(rubber,x+(i-3.5)*.143,s*2.7,.38,.109,.162,.092,.036)
        for y in (-1,0,1):
            screw(s*4.728,y,.421,.053)
        slab(brass,0,s*2.428,.421,1.55,.16,.044)
        label('SURFACE   /   SI - 24' if s>0 else 'WATER RESISTANT',black,0,s*2.428,.446,.098)
        for x in (-.698,.698):
            disk(steel,x,s*2.428,.449,.028,.016)


def restbezel():
    # Keep the crystal concentric with the live SVG. Inner radius: 2.055 of 2.5.
    face = material('0b2024', .17, .48, .14)
    disk(black,0,0,0,2.49,.25,192,bevel=.10)
    disk(gun,0,0,.11,2.445,.22,192,bevel=.075)
    ring(steel,0,0,.216,2.397,.019)
    disk(brass,0,0,.194,2.36,.128,192,bevel=.048)
    disk(gun,0,0,.231,2.31,.107,192,bevel=.04)
    for k in range(120):
        a = k*tau/120
        slab(gun,2.422*sin(a),2.422*cos(a),.204,.076,.114,.075,.024,-a)
    for k in range(8):
        a = (k+.5)*tau/8
        x,y = 2.214*sin(a),2.214*cos(a)
        disk(black,x,y,.283,.089,.015)
        screw(x,y,.298,.065)
    for k in range(24):
        a = k*tau/24
        slab(amber if k==0 else ivory if k%6==0 else brass,2.23*sin(a),2.23*cos(a),.286,
             .095 if k%6==0 else .028,.112 if k%6==0 else .063,.018,.007,-a)
    ring(gold,0,0,.279,2.119,.034)
    ring(black,0,0,.281,2.066,.032)
    disk(face,0,0,.289,2.047,.018,192)
    ring(brass,0,0,.3,2.037,.012)
    for r in (1.038,1.017,.38,.36,.34):
        ring(gun,0,0,.298,r,.004)


def fieldnotes():
    """The expedition's update binder, framed at 12 x 7.6. Keep the live type off the rings."""
    from math import exp
    hide = material('125052', .05, .62, .76)
    piping = material('092c2c', 0, .58, .52)
    wax = material('c6ac73', 0, .71, .32)
    parchment = material('f4e3be', 0, .86, .24)
    ribbon = material('b33418', 0, .62, .52)
    edge = material('baa47c', 0, .68, .28)

    def corners(x, y, w, h, r):
        return [(x+(w/2-r)*sx+r*cos(a), y+(h/2-r)*sy+r*sin(a))
                for k,(sx,sy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1)))
                for a in [(k+j/12)*pi/2 for j in range(13)]]

    plate(piping, corners(0,0,11.03,7.17,.25), -.16,.22,.055)
    plate(hide, corners(0,0,10.97,7.11,.23), .034,.1,.032)
    slab(lining,0,0,.148,.96,7.04,.09,.044)
    slab(gun,0,0,.211,.77,6.89,.09,.04)
    for y in (-3.33,3.33):
        screw(0,y,.261,.064)
    # Waxed saddle stitching follows the cover, including the rolled corners.
    for sign in (-1,1):
        line(piping,[(x,y,.138) for x,y in corners(2.906*sign,0,4.99,6.95,.17)],.014,True)
        for j in range(55):
            y=(j-27)*.118
            for t in (-1,1):
                if j<42:
                    x=sign*(.55+j*.114)
                    line(wax,[(x-.035,t*3.46,.15),(x+.035,t*3.47,.15)],.009)
            line(wax,[(sign*5.39,y-.04,.15),(sign*5.4,y+.04,.15)],.009)
        for t in (-1,1):
            x,y=sign*5.245,t*3.318
            plate(brass,corners(x,y,.506,.436,.105),.148,.06,.019)
            disk(gold,sign*5.39,t*3.414,.22,.055,.022)
            disk(brass,sign*5.39,t*3.414,.235,.024,.009)
        for i in range(22):
            plate((edge,card,ivory,parchment)[i%4],
                  corners(sign*(2.705-.0028*i),U(-.024,.024),5.116-i*.003,6.69-.004*i,.095),
                  .213+i*.011,.011,.003).rotation_euler.z=U(-.006,.006)

        # A tessellated sheet lifts over the hinge, with a slightly curled free edge.
        nx,ny=112,80
        verts,faces=[],[]
        for j in range(ny+1):
            y=6.52*(j/ny-.5)
            for i in range(nx+1):
                u=i/nx
                x=.094+5.04*u
                z=.471+.094*exp(-((u-.086)/.095)**2)+.018*sin(y+u*5)*u**4
                z+=.044*exp(-((1-u)*14)**2)*(.74+.26*sin(2*y))+.062*(u*abs(y/3.26))**9
                verts.append((sign*x,y,z))
                if i and j:
                    k=len(verts)-1
                    face=(k-nx-2,k-nx-1,k,k-1)
                    faces.append(face if sign==1 else face[::-1])
        sheet=bpy.data.meshes.new('Bent uncoated paper')
        sheet.from_pydata(verts,[],faces)
        sheet.update()
        for poly in sheet.polygons:
            poly.use_smooth=True
        leaf=bpy.data.objects.new('Field sheet',sheet)
        scene.collection.objects.link(leaf)
        finish(leaf,parchment)
        leaf.modifiers.new('Paper thickness','SOLIDIFY').thickness=.009
    # Paired brass loops, reinforced punched holes and a split in each clasp.
    for y in (-2.77,-2.39,-1.105,-.725,.725,1.105,2.39,2.77):
        for s in (-1,1):
            disk(edge,s*.279,y,.548,.106,.014)
            disk(lining,s*.279,y,.559,.078,.012)
            ring(brass,s*.279,y,.566,.08,.014)
            line(gold,[(s*.279*cos(a),y+.018*sin(a),.561+.31*sin(a))
                       for a in [i*pi/144 for i in range(73)]],.038)
        clasp=disk(brass,0,y+.018,.871,.043,.049,48)
        clasp.rotation_euler.y=pi/2
    # A woven marker and three shielded index tabs between the signatures.
    plate(ribbon,[(-4.5,-3.759),(-4.334,-3.62),(-4.17,-3.759),(-4.17,-3.02),(-4.5,-3.02)],.397,.018,.004)
    for y,m in ((2.33,rust),(1.39,amber),(.45,cloth)):
        plate(m,corners(5.267,y,.744,.79,.087),.389,.043,.012)
        for x in (5.373,5.422,5.471):
            slab(ivory,x,y,.414,.016,.32,.007,.003)
    # Hexagonal survey pencil captured in two stitched pen loops.
    pencil(-5.58,-.31,.31,.017)
    for y in (-1.21,.72):
        slab(lining,-5.545,y,.191,.53,.395,.171,.074)
        slab(hide,-5.548,y,.398,.44,.389,.095,.043)
        for t in (-1,1):
            line(wax,[(-5.715,y+t*.145,.45),(-5.375,y+t*.145,.45)],.008)
    # A bent wire clip over the left margin, not a painted icon.
    clip=[(-4.61,3.32,.425),(-4.61,3.36,.58),(-4.61,2.79,.58)]
    clip.extend([(-4.505-.105*cos(i*pi/40),2.79-.105*sin(i*pi/40),.58) for i in range(41)])
    clip.extend([(-4.4,3.31,.58),(-4.4,3.31,.44),(-4.55,3.31,.44),(-4.55,3.31,.57),(-4.55,2.86,.57)])
    line(gold,clip,.017)


def mailbox():
    """Station post box. Left reading screen, paper pad under the posting slot."""
    enamel = material('126565', .36, .32, .35)
    rim = material('388682', .53, .3, .32)
    glass = material('08282b', .14, .6, .11)
    bronze = material('c38c47', .77, .34, .29)
    stock = material('ffebc3', 0, .91, .29)
    red = material('ad321d', .34, .3, .3)
    # Cast shell with a compressed rubber gasket and raised perimeter lip.
    for mat, z, w, h, d, b in [
        (gun, -.36, 11.58, 7.35, .75, .3), (rubber, .02, 11.54, 7.3, .22, .1),
        (rim, .16, 11.53, 7.24, .32, .15), (enamel, .24, 11.38, 7.08, .32, .15),
        (lining, .387, 10.88, 6.75, .08, .04), (enamel, .4, 10.8, 6.68, .1, .048)]:
        slab(mat, 0, 0, z, w, h, d, b)

    def latch(x, y):
        slab(rubber, x, y, .43, .54, 1.45, .15, .06)
        slab(gun, x, y, .51, .49, 1.41, .13, .06)
        for s in (-1, 1):
            screw(x, y+s*.56, .58, .069)
            slab(steel, x, y+s*.318, .62, .62, .15, .16, .052)
            slab(brass, x, y+s*.318, .66, .34, .17, .16, .058)
        slab(bronze, x, y, .66, .34, .63, .13, .05)
        for i in range(-3, 4):
            slab(gold, x, y+i*.063, .728, .22, .021, .02, .009)
    for s in (-1, 1):
        for y in (-2.35, 2.35):
            latch(5.58*s, y)
        for y in (-1.3, 0, 1.3):
            screw(5.55*s, y, .419, .064)
        for i in range(7):
            slab(black, s*(3.57+i*.148), -3.177, .45, .07, .163, .032, .014, -.29)
        for x in (1.42, 2.94, 5.08):
            screw(x*s, -3.17, .45, .046)
    # Recessed instrument glass with a brass trim strip and countersunk bezel.
    for mat,z,w,h,d in [(black,.45,6.98,5.35,.15),(bronze,.524,6.91,5.29,.09),
                        (gun,.55,6.84,5.22,.12),(rubber,.593,6.68,5.07,.06),
                        (glass,.614,6.59,4.98,.026)]:
        slab(mat, -1.79, -.43, z, w, h, d, .07)
    for x in (-5.16, 1.58):
        for y in (-2.94, -.43, 2.08):
            screw(x, y, .612, .035)
    label('DIVE   POST    /    032', gold, 0, -3.17, .456, .132)
    # Offset paper edges and spring clip.
    slab(brass, 3.51, -.42, .476, 3.51, 5.3, .15, .06)
    slab(oak, 3.51, -.42, .56, 3.42, 5.22, .14, .053)
    for i, mat in enumerate([card, paper, card, stock]):
        slab(mat, 3.51+U(-.02,.02), -.42, .65+i*.022, 3.23, 5.04, .022, .008, .013-i*.0045)
    for x in (2.86, 4.16):
        slab(gun, x, 2.105, .75, .19, .34, .15, .042)
        screw(x, 2.15, .84, .047)
    slab(bronze, 3.51, 2.045, .809, 1.82, .17, .137, .05)
    slab(gold, 3.51, 1.968, .861, 1.73, .044, .055, .02)
    # Collection chute, rolled metal lip and raised POST lettering.
    slab(brass, 2.49, 2.8, .51, 3.86, .88, .16, .068)
    slab(bronze, 2.49, 2.8, .571, 3.79, .8, .12, .055)
    slab(gun, 2.49, 2.725, .634, 3.33, .331, .042, .018)
    slab(black, 2.49, 2.725, .655, 3.25, .26, .018, .008)
    slab(gold, 2.49, 2.898, .73, 3.42, .104, .246, .044)
    label('P O S T', black, 2.49, 3.073, .637, .164)
    for x in (.7, 4.28):
        screw(x, 2.77, .636, .047)
    # Raised enamel medallion, folded envelope and circular stop button.
    for x,mat in ((-4.77, enamel), (4.9, red)):
        for m,r,z,h in [(black,.443,.475,.115),(bronze,.42,.55,.105),(mat,.349,.622,.119)]:
            disk(m,x,2.79,z,r,h,128)
        ring(gold,x,2.79,.673,.363,.017)
    slab(ivory, -4.77, 2.79, .69, .493, .317, .028, .012)
    line(brass,[(-5,2.923,.706),(-4.77,2.746,.706),(-4.54,2.923,.706)],.012)
    for s in (-1, 1):
        line(brass,[(-4.77+s*.23,2.65,.706),(-4.77+s*.073,2.795,.706)],.009)
    for i in range(3):
        x = -.29+i*.255
        disk(gun,x,2.79,.49,.103,.094)
        ring(bronze,x,2.79,.55,.086,.011)
        disk([jade, amber, red][i],x,2.79,.567,.074,.073)
    label('RX    TX    PWR', ivory, -.035, 2.546, .46, .079)


def expedition():
    """Four-channel dive station radio. Active display 10.16 x 6.38."""
    case = material('26343e', .58, .36, .31)
    rail = material('5a747b', .77, .32, .27)
    orange = material('ea5916', .31, .38, .3)
    screen = material('0a393b', .12, .55, .12)
    lamps = [amber, jade, material('eb795c',.22,.25), material('9885e5',.25,.2)]

    def chassis(mat, x, y, cut, z, h, bevel):
        plate(mat, [(x-cut,y),(-x+cut,y),(-x,y-cut),(-x,cut-y),
                    (cut-x,-y),(x-cut,-y),(x,cut-y),(x,y-cut)],z,h,bevel)
    chassis(rubber,5.84,3.73,.44,-.5,.7,.124)
    chassis(orange,5.83,3.702,.44,.17,.1,.029)
    chassis(case,5.804,3.664,.44,.26,.26,.067)
    chassis(rail,5.307,3.376,.13,.51,.143,.044)
    chassis(black,5.24,3.31,.09,.618,.11,.033)
    chassis(gun,5.177,3.264,.068,.669,.076,.027)
    chassis(screen,5.08,3.19,.04,.726,.016,.005)

    def dial(x,y,mark):
        for mat,r,z,h in [(black,.254,.564,.113),(rail,.226,.639,.087),
                          (rubber,.197,.728,.146),(gun,.155,.806,.039)]:
            disk(mat,x,y,z,r,h,96)
        for i in range(32):
            a=tau*i/32
            slab(rail,x+.193*cos(a),y+.193*sin(a),.76,.023,.015,.086,.006,a)
        for i in range(13):
            a=pi*(i/8-.25)
            slab(ivory,x+.236*cos(a),y+.236*sin(a),.632,.026,.011,.008,.002,a)
        angle=pi*.71 if y>0 else pi*.31
        slab(amber,x+.102*cos(angle),y+.102*sin(angle),.832,.116,.027,.014,.004,angle)
        label(mark,ivory,x,y-.357,.53,.099)
    for s in (-1,1):
        # Cast corner pads with twin guard rails, lock nuts and high visibility inserts.
        for t in (-1,1):
            x,y=s*5.604,t*2.595
            slab(black,x,y,.511,.643,1.36,.32,.11)
            slab(orange,x,y,.638,.572,1.256,.306,.1)
            slab(case,x,y,.749,.47,1.047,.215,.087)
            for i in range(-2,3):
                slab(rubber,x,y+i*.103,.862,.406,.048,.054,.017,-.28*s*t)
            for dy in (-.397,.397):
                screw(x,y+dy,.853,.062)
            for i in range(3):
                slab(orange,s*(4.193+i*.124),t*3.506,.53,.07,.172,.017,.005,-.42*t*s)
            for dx in (1.79,3.78,4.88):
                screw(s*dx,t*3.51,.524,.057)
            for i in range(11):
                slab(black,s*(1.997+i*.15),t*3.505,.531,.072,.148,.032,.012,-.35*s*t)
        for y in (-1.66,1.66):
            screw(s*5.555,y,.533,.062)
    # Left four independent channel lamps with coloured collars.
    for i, lens in enumerate(lamps):
        x,y=-5.556,1.16-i*.727
        disk(black,x,y,.575,.203,.139,8,pi/8)
        ring(rail,x,y,.661,.157,.029)
        disk(lens,x,y,.68,.121,.117)
        ring(lens,x,y,.704,.13,.011)
        label('CH 0'+str(i+1),ivory,x,y-.311,.529,.106)
    dial(5.55,1.205,'VOL')
    dial(5.55,-1.016,'SQL')
    # Radio speaker with a woven mesh behind the guard bars.
    slab(black,5.55,.015,.546,.413,1.094,.096,.043)
    for i in range(-4,5):
        slab(gun,5.55+i*.037,.015,.601,.012,.978,.012,.003)
    for i in range(-6,7):
        slab(rail,5.55,.015+i*.077,.631,.42,.034,.061,.014)
    label('D I V E    L I N K     /     0 4',ivory,0,3.507,.528,.147)
    for s in (-1,1):
        slab(rail,s*1.381,3.507,.534,.365,.019,.012,.003)
        slab(rail,s*1.255,-3.504,.538,.736,.018,.013,.003)
    label('S U R F A C E    C O M M S',ivory,0,-3.5,.531,.114)


def envelope():
    """An airmail envelope from the dive station, with a pressed anchor seal."""
    kraft = material('d6ab6d',0,.79,.4)
    fibre = material('fce5b1',0,.78,.4)
    ink = material('254455',0,.8,.25)
    vermilion = material('ba281c',.08,.56,.22)
    wax = material('ac190f',.15,.32,.33)
    slab(kraft,0,0,0,5.86,3.56,.115,.046)
    slab(fibre,0,0,.064,5.84,3.53,.037,.016)
    for s in (-1,1):
        plate(card,[(s*2.89,-1.7),(s*2.89,1.68),(s*.14,-.17)][::s],.087,.037,.012)
    plate(fibre,[(-2.9,-1.73),(2.9,-1.73),(2.9,-1.59),(.19,.16),(-.19,.16),(-2.9,-1.59)],.125,.054,.021)
    plate(kraft,[(-2.9,1.5),(-.16,-.67),(.16,-.67),(2.9,1.5),(2.9,1.71),(-2.9,1.71)],.18,.03,.012)
    plate(paper,[(-2.9,1.53),(-.16,-.58),(.16,-.58),(2.9,1.53),(2.9,1.73),(-2.9,1.73)],.21,.04,.016)
    for s,z in ((-1,.181),(1,.252)):
        for i in range(16):
            x=-2.72+i*.35
            plate(ink if i%2 else vermilion,[(x-.13,s*1.63-.084),(x+.062,s*1.63-.084),
                  (x+.155,s*1.63+.084),(x-.037,s*1.63+.084)],z,.008,.002)
    # Perforated diver-down stamp and cancellation.
    x,y=2.19,1.04
    slab(ivory,x,y,.276,1.04,.8,.038,.014)
    for s in (-1,1):
        for j in range(-5,6):
            disk(ivory,x+j*.095,y+s*.394,.277,.037,.032,16)
        for j in range(-4,5):
            disk(ivory,x+s*.517,y+j*.089,.277,.032,.032,16)
    slab(vermilion,x,y,.304,.888,.68,.016,.004)
    plate(ivory,[(1.75,1.22),(2.45,.70),(2.63,.70),(2.63,.84),(1.92,1.38),(1.75,1.38)],.315,.008,.002)
    for radius in (.32,.392):
        ring(ink,1.275,.989,.329,radius,.016)
    label('04',ink,1.275,.98,.333,.257)
    for j in range(3):
        line(ink,[(1.54+i*.031,.787+j*.113+.041*sin(i*.36),.33) for i in range(27)],.017)
    # Slightly irregular poured edge, stamped centre, raised brass anchor.
    pts=[]
    for i in range(96):
        a=i*tau/96
        r=.566+.021*sin(7*a)+.013*cos(3*a)+U(-.006,.006)
        pts.append((r*cos(a),-.258+r*sin(a)))
    plate(wax,pts,.253,.106,.023)
    disk(vermilion,0,-.258,.354,.483,.054)
    ring(wax,0,-.258,.388,.45,.042)
    ring(gold,0,-.258,.4,.392,.014)
    ring(gold,0,-.044,.411,.071,.031)
    line(gold,[(0,-.106,.409),(0,-.538,.409)],.039)
    line(gold,[(-.163,-.21,.409),(.163,-.21,.409)],.032)
    line(gold,[(.292*sin(i*.065),-.239-.296*cos(i*.065),.41) for i in range(-20,21)],.038)
    for s in (-1,1):
        line(gold,[(s*.165,-.362,.415),(s*.286,-.282,.415),(s*.31,-.41,.415)],.032)


bake(envelope,6.16,3.84,984)
bake(expedition,12,7.6,3072)
bake(mailbox,12,7.6,3072)
bake(fieldnotes,12,7.6,3072)
bake(restcase,10,5.6,2400)
bake(restbezel,5,5,1440)
bake(computer,10,6.2,1600)
bake(braided,.8,4.2,96)
bake(eyelet,2.4,4.96,264)
bake(marker,2.8,2.24,336)
bake(cookie,1.6,1.6,192)
bake(journal,11.6,6.8,2320)
bake(desk,21,13,2310)
bake(cabinet,11,7.4,2200)
bake(insignia,9.6,4.8,1440)
bake(console,11.4,7.5,2280)
bake(trunk,12,8.2,2400)
bake(manual,11.2,7.6,2240)
bake(board,5.7,7.3,1140)
bake(tags,10,5.6,2000)
bake(tape,5.8,3.8,1160)
bake(liner,6.2,7.7,1240)
