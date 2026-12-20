"""Dive station props, Blender 4.5 / Cycles. Run from repository root:
python tools/render_station.py [tags trunk board ...]
Optional BLEND_OUT saves editable scenes. STATION_OUT overrides the game asset directory.
"""
import os
import sys
from pathlib import Path
import bpy
import render_front as front
from render_menu import (scene, tau, pi, sin, cos, random, U, slab, plate, ring, disk, screw,
                         material, line, label, gun, black, rubber, amber, jade, brass, gold,
                         steel, ivory, card, paper, rust, cloth, lining, compass, pencil,
                         journal, cabinet, insignia, expedition)

alloy = material('82949a', .87,.28,.17)
shell = material('243136', .66,.32,.34)
seal = material('10171b', .11,.46,.33)
wax = material('283f41', .27,.45,.37)
foam = material('1c2a30', 0,.87,.93)
screen = material('0d282d', .25,.34,.17)
bronze = material('af7640', .84,.32,.2)
ochre = material('e29129', .64,.34,.25)
teal = material('207875', .52,.33,.31)
linen = material('f3e7cd', .02,.75,.15)
walnut = material('674335',.03,.48,.33,True)
ink = material('173b3f',.13,.52,.27)
mint = material('9fdbcb',.16,.39,.1)


def studio(w, height, warm=False):
    front.camera((0,0,25),(0,0,0),max(w,height))
    scene.world.color=(.18,.22,.23)
    # Broad blue softbox, amber bounce and two narrow edge lights.
    front.panel((-4.6,4.3,7),(0,0,0),870,6,(.88,.96,1) if warm else (.65,.91,1),3)
    front.panel((5.7,-2,5),(0,0,0),560,4,(1,.72,.43),1.2)
    front.panel((-6,-3,2),(0,0,.2),225,2,(.23,.74,1),.5)
    front.panel((3,5,2),(0,0,0),350,4,(1,.86,.65) if warm else (.45,.82,1),.7)
    front.panel((1.5,1,9),(0,0,0),205 if warm else 90,4,(1,.92,.78),2)


def chamfer(m,x,y,z,w,h,d,r=.16,b=.024):
    a,c=w/2,h/2
    return plate(m,[(x+vx,y+vy) for vx,vy in [(a-r,c),(-a+r,c),(-a,c-r),(-a,r-c),
                (r-a,-c),(a-r,-c),(a,r-c),(a,c-r)]],z,d,b)


def cut(obj,holes):
    """Boolean drill before edge bevel so bore walls also catch the light."""
    for x,y,r in holes:
        bpy.ops.mesh.primitive_cylinder_add(vertices=64,radius=r,depth=4,location=(x,y,0))
        tool=bpy.context.object
        mod=obj.modifiers.new('Drill','BOOLEAN')
        mod.operation='DIFFERENCE'
        mod.object=tool
        bpy.context.view_layer.objects.active=obj
        bpy.ops.object.modifier_move_to_index(modifier=mod.name,index=0)
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(tool,do_unlink=True)


def knurl(m,x,y,z,r,h,n=48):
    ridge=slab(m,0,0,0,.021,min(.033,3*r/n),h,.005)
    for i in range(n):
        a=i*tau/n
        part=ridge if not i else ridge.copy()
        if i: scene.collection.objects.link(part)
        part.location=(x+r*cos(a),y+r*sin(a),z)
        part.rotation_euler.z=a


def hinge(x,y,z,size=1):
    for i in range(-3,4):
        barrel=disk(alloy if i%2 else gun,x+i*.187*size,y,z,.113*size,.18*size,64,bevel=.01)
        barrel.rotation_euler.y=pi/2
    for s in [-1,1]:
        disk(brass,x+s*.67*size,y,z,.082*size,.06).rotation_euler.y=pi/2
        slab(shell,x+s*.403*size,y-.118*size,z-.05,.285*size,.28*size,.078,.022)
        screw(x+s*.403*size,y-.195*size,z,.04*size)


def tags():
    for i,m in enumerate([teal,ochre,material('bf4226',.52,.3,.29)]):
        x=(i-1)*10/3
        for mat,z,w,h,d,b in [(seal,-.18,3.128,5.02,.177,.035),(alloy,-.004,3.11,5.01,.059,.014),
                               (m,.054,3.085,4.98,.115,.033)]:
            cut(chamfer(mat,x,-.175,z,w,h,d,.31,b),[(x,2.045,.138)])
        chamfer(seal,x,-.33,.17,2.932,4.51,.047,.22,.015)
        chamfer(shell,x,-.33,.218,2.874,4.448,.044,.20,.013)
        chamfer(material('152327',.47,.43,.22),x,-.33,.26,2.845,4.423,.024,.185,.008)
        ring(steel,x,2.045,.184,.138,.024)
        ring(gun,x,2.045,.18,.171,.012)
        # Split-ring dips through the machined hole.
        for turn in [-1,1]:
            line(steel,[(x+.284*sin(t),2.375-.315*cos(t),
                        .192+.063*sin(t)+turn*.033-.3*max(0,cos(t))**24)
                        for t in (tau*j/144 for j in range(144))],.031,True)
        for s in [-1,1]:
            screw(x+s*1.237,-2.36,.294,.068)
            for j in range(7):
                slab(seal,x+s*(1.143-j*.101),2.076,.171,.055,.163,.016,.006,-.41)
            for j in range(3):
                slab(alloy,x+s*1.511,-.25-j*.14,.158,.064,.052,.045,.012)
        label('0'+str(i+1),ivory,x-1.13,1.59,.291,.176)
        label('C A V E    /    '+['C','N','R'][i],m,x,-2.37,.294,.10)
        for s in [-1,1]:
            slab(m,x+s*.81,-2.369,.291,.486,.015,.011,.002)


def trunk():
    # Inner tray coordinates match the live pack grid. Corners and handle stay outside it.
    chamfer(black,0,.06,-.4,11.94,7.76,.46,.32,.077)
    chamfer(ochre,0,.06,.04,11.88,7.72,.14,.31,.04)
    chamfer(shell,0,.06,.18,11.85,7.66,.20,.31,.07)
    chamfer(alloy,0,.06,.38,11.32,7.39,.055,.18,.017)
    chamfer(seal,0,.06,.43,11.23,7.32,.066,.15,.017)
    chamfer(foam,0,.06,.5,11.05,7.16,.025,.13,.009)
    for s in [-1,1]:
        x=s*5.736
        for t in [-1,1]:
            chamfer(black,x,t*3.49+.055,.37,.48,.59,.215,.092,.035)
            screw(x,t*3.49+.055,.605,.119)
            for j in range(9):
                y=t*(1.1+j*.238)+.055
                slab(gun if j!=4 else ochre,x,y,.414,.324,.142,.141,.045)
            for j in range(6):
                slab(ochre,s*(4.1+j*.151),t*3.717+.06,.409,.081,.173,.048,.012,-.43)
        for j in range(5):
            slab(black,x,.76-j*.348,.397,.275,.217,.082,.027)
        hinge(s*3.17,3.897,.604,1.27)
        # Over-centre latches.
        x=s*3.10
        chamfer(black,x,-3.663,.386,1.28,.624,.21,.084,.031)
        slab(alloy,x,-3.633,.64,1.019,.438,.114,.039)
        slab(seal,x,-3.653,.717,.922,.389,.15,.064)
        for j in range(4):
            slab(gun,x,-3.55-j*.074,.796,.776,.037,.044,.014)
        for t in [-1,1]:
            screw(x+t*.562,-3.661,.61,.042)
        slab(ochre,x,-3.84,.789,.4,.053,.036,.014)
        slab(rubber,s*1.32,-3.763,.25,.42,.55,.35,.098)
    disk(black,0,-3.897,.32,.165,2.6).rotation_euler.y=pi/2
    for i in range(29):
        disk(rubber,(i-14)*.083,-3.897,.32,.176,.051,48).rotation_euler.y=pi/2
    label('K A R S T     /     E X P E D I T I O N      0 5',ivory,0,3.786,.39,.103)
    for s in [-1,1]:
        disk(gun,s*5.737,.077,.5,.19,.1)
        disk(seal,s*5.737,.077,.59,.155,.1)
        knurl(steel,s*5.737,.077,.601,.151,.068,28)
        slab(ochre,s*5.737,.077,.642,.142,.023,.012,.003,-.5)


def board(extra=0):
    chamfer(walnut,0,0,-.26,5.49+2*extra,7.13,.291,.14,.062)
    chamfer(bronze,0,0,.033,5.428+2*extra,7.066,.058,.13,.018)
    chamfer(ink,0,0,.095,5.371+2*extra,7.01,.114,.117,.029)
    for i in range(14):
        slab(linen if i==13 or i%3 else card,U(-.04,.04),-.137,.218+i*.016,
             4.97+2*extra,6.282,.016,.006,U(-.018,.018) if i<13 else 0)
    for s in [-1,1]:
        screw(s*(2.54+extra),-3.34,.223,.057)
        slab(brass,s*(2.44+extra),3.327,.23,.243,.089,.045,.018)
    chamfer(gun,-.13,3.116,.419,2.58,.699,.155,.099,.035)
    chamfer(alloy,-.13,3.105,.572,2.467,.58,.073,.091,.022)
    for s in [-1,1]:
        x=-.13+s*.886
        screw(x,3.215,.648,.082)
        # Torsion spring and ears.
        for j in range(8):
            ring(steel,x+s*(j*.045-.18),2.942,.747,.105,.021).rotation_euler.y=pi/2
    disk(brass,-.13,2.942,.747,.078,2.42).rotation_euler.y=pi/2
    line(steel,[(-1.22,2.96,.743),(-1.387,2.658,.629),(-1.33,2.569,.535),
                (1.07,2.569,.535),(1.13,2.658,.629),(.96,2.96,.743)],.049)
    slab(seal,-.13,2.575,.516,2.11,.155,.156,.068)
    label('K A R S T    /    0 1',black,-.13,3.17,.65,.103)
    x,y=1.858+extra,2.746
    disk(black,x,y,.529,.67,.188,128,bevel=.034)
    knurl(bronze,x,y,.603,.671,.125,108)
    compass(x,y,.701,.644)
    ring(gold,x,y,.844,.606,.019)
    for s in [-1,1]:
        for j in range(20):
            slab(ink,s*(2.378+extra),1.971-j*.226,.436,.074 if j%5 else .13,.008,.003,.001)


def report():
    board(3)


def bake(model,w,h,px,warm=False,solid=False):
    def build():
        studio(w,h,warm)
        model()
    build.__name__={'terminal':'expedition','atlasbook':'journal',
                    'collection':'cabinet'}.get(model.__name__,model.__name__)
    if len(sys.argv)>1 and build.__name__ not in sys.argv[1:]: return
    gear = model.__name__ in ('reel','stage','dpv')
    front.out=Path(os.getenv('STATION_OUT','assets/gear' if gear else 'assets/menu'))
    front.out.mkdir(parents=True,exist_ok=True)
    front.bake_front(build,px,round(px*h/w),not solid)


bake(tags,10,5.6,2250)
bake(trunk,12,8.2,2304)
bake(board,5.7,7.3,1368,True)
bake(report,11.7,7.3,1404,True)


def archive():
    # A rack with five slide-out aluminium card carriers and a paper manifest.
    chamfer(seal,0,0,-.39,11.49,6.66,.42,.24,.075)
    chamfer(bronze,0,0,.03,11.41,6.56,.115,.24,.028)
    chamfer(shell,0,0,.14,11.35,6.49,.18,.224,.043)
    chamfer(black,-2.887,0,.324,5.09,5.98,.064,.132,.018)
    chamfer(wax,-2.887,2.098,.39,4.991,1.652,.085,.108,.023)
    for i in range(5):
        y=1.126-i*.827
        x=-2.895
        chamfer(gun,x,y,.452,4.949,.785,.099,.073,.021)
        chamfer(ink,x,y,.55,4.876,.72,.098,.045,.016)
        chamfer(bronze,x-.114,y,.65,3.914,.659,.067,.049,.014)
        slab(linen,x-.114,y,.72,3.81,.568,.012,.005)
        for s in [-1,1]:
            screw(x+s*2.266,y,.664,.067)
        slab(gun,-.704,y,.68,.266,.493,.126,.058)
        for j in range(4):
            slab(alloy,-.704,y+.117-j*.078,.757,.2,.038,.046,.013)
    for s in [-1,1]:
        hinge(0,s*1.817,.634,.76)
        for t in [-1,1]:
            screw(s*5.489,t*3.022,.337,.095)
    chamfer(walnut,2.569,0,.339,4.887,6.045,.097,.072,.017)
    for i,m in enumerate([rust,teal,bronze,cloth,gun]):
        y=2.17-i*.882
        chamfer(m,5.063,y,.472+i*.02,.819,.738,.084,.103,.022)
        screw(5.335,y+.239,.58+i*.02,.033)
    for j in range(12):
        slab(linen if j==11 or j%3 else card,2.534+U(-.024,.024),0,.674+j*.018,
             4.62,5.79,.018,.007,U(-.008,.008) if j!=11 else 0)
    slab(bronze,2.56,2.862,.921,1.483,.271,.116,.042)
    slab(gun,2.56,2.843,1,1.226,.204,.066,.031)
    for s in [-1,1]: screw(2.56+s*.539,2.834,1.04,.044)


def dial(x,y,z,r,mark=amber):
    disk(black,x,y,z,r,.077,96)
    ring(alloy,x,y,z+.051,r*.952,r*.044)
    for j in range(27):
        a=j*.184-.82
        slab(ivory if j%3 else mark,x+r*.852*cos(a),y+r*.852*sin(a),z+.048,
             r*(.121 if j%3==0 else .065),r*.026,.011,.003,a)
    disk(gun,x,y,z+.067,r*.71,.12,96)
    knurl(alloy,x,y,z+.11,r*.69,.118)
    disk(black,x,y,z+.14,r*.625,.123,96,bevel=.019)
    disk(shell,x,y,z+.204,r*.49,.017,96)
    ring(gun,x,y,z+.216,r*.413,.007)
    slab(mark,x+.25*r,y+.307*r,z+.226,r*.362,r*.09,.014,.004,.886)


def console():
    chamfer(seal,0,0,-.46,11.11,7.24,.47,.29,.1)
    chamfer(alloy,0,0,.02,11,7.105,.196,.264,.055)
    chamfer(shell,0,0,.22,10.89,7.006,.122,.231,.036)
    for m,w,h,z in [(black,9.58,6.588,.35),(gun,9.485,6.467,.428),
                    (teal,9.316,6.392,.51),(seal,9.26,6.324,.56),(screen,9.154,6.243,.622)]:
        chamfer(m,0,0,z,w,h,.079,.108,.018)
    for s in [-1,1]:
        x=s*5.09
        for t in [-1,1]:
            chamfer(seal,x,t*3.058,.357,.91,.936,.258,.144,.055)
            chamfer(gun,x,t*3.058,.61,.565,.708,.09,.106,.028)
            screw(x,t*3.058,.718,.147)
            for j in range(11):
                slab(seal,s*(2.22+j*.145),t*3.374,.356,.083,.169,.037,.015,-.418)
        dial(x,1.986,.386,.334)
        dial(x,-1.904,.386,.334,mint)
        label('GAIN' if s<0 else 'MIX',ivory,x,1.529,.351,.1)
        label('MODE' if s<0 else 'TRIM',ivory,x,-2.365,.351,.1)
        for i,m in enumerate([mint,amber]):
            y=1.046-i*.944
            chamfer(black,x,y,.367,.435,.722,.089,.091,.024)
            slab(m,x,y+.215,.457,.184,.037,.019,.009)
            slab(gun,x,y-.073,.532,.374,.419,.166,.054)
            for j in range(4):
                slab(alloy,x,y-.2+j*.066,.625,.291,.028,.031,.01)
        for j in range(8):
            slab(seal,x,-.569-j*.101,.347,.477,.064,.042,.016)
    label('K A R S T    /    D I V E   C O N T R O L     0 3',ivory,0,3.39,.35,.105)
    label('S E A L E D     •     3 0 0   M',steel,0,-3.386,.35,.099)


def relay():
    # A smaller equipment face for warnings, transfers, emergency actions.
    for m,w,h,z,b in [(seal,9.78,5.091,0,.25),(bronze,9.681,5,.22,.22),
                      (shell,9.594,4.903,.29,.207),(gun,8.962,4.493,.388,.135),
                      (black,8.881,4.388,.47,.122),(screen,8.78,4.264,.561,.105)]:
        chamfer(m,0,0,z,w,h,.079 if z else .22,b,.021)
    for s in [-1,1]:
        for t in [-1,1]:
            screw(4.584*s,2.189*t,.51,.104)
            for i in range(6):
                slab(gun,4.638*s,t*(.96+i*.139),.411,.204,.07,.088,.018)
        for i in range(3):
            slab(ochre,s*(3.26+i*.132),2.35,.402,.07,.157,.043,.009,-.42)
    label('K A R S T     /     D I V E',ivory,0,2.353,.389,.118)


def crown():
    dial(0,0,.01,.47)


def collection():
    cabinet()
    for s in [-1,1]:
        hinge(s*2.856,3.497,.508,.891)
        for t in [-1,1]:
            for j in range(21):
                slab(gold,t*(.177+j*.222),s*3.063,.295,.115,.018,.018,.006)
    label('K A R S T    /    H O N O U R S',gold,0,3.329,.36,.12)


def atlasbook():
    journal()
    for s in [-1,1]:
        for j in range(39):
            slab(card,s*5.071,-2.81+j*.149,.211,.011,.081,.013,.004)
        for t in [-1,1]:
            for i in range(2):
                slab(bronze,s*(4.852 if i else 4.662),t*(2.771 if not i else 2.62),.402,
                     .096 if i else .47,.411 if i else .097,.032,.009)
    for i in range(3):
        x=-4.644+i*.376
        disk(brass,x,-2.81,.422,.12,.055)
        screw(x,-2.81,.454,.061)


def terminal():
    expedition()
    for s in [-1,1]:
        for j in range(3):
            slab(steel,s*(1.27+j*.122),-3.48,.541,.074,.138,.029,.006,-.33)
        # Rubberized accessory port covers.
        for t in [-1,1]:
            x=s*3.814
            chamfer(seal,x,t*3.515,.628,.836,.298,.105,.043,.012)
            for i in range(7):
                slab(alloy,x+(i-3)*.095,t*3.515,.745,.037,.202,.043,.014)
    for y in [1.205,-1.016]:
        knurl(alloy,5.55,y,.798,.196,.071,46)


bake(archive,11.6,6.8,2320,True)
bake(console,11.4,7.5,2280)
bake(relay,10,5.3,1440)
bake(crown,1,1,160)
bake(collection,11,7.4,2200,True)
bake(atlasbook,11.6,6.8,2320,True)
bake(terminal,12,7.6,2400)
bake(insignia,9.6,4.8,1792,True)


def reel():
    root=front.finger_spool(ochre,linen,steel)
    root.location=(0,0,0)
    root.rotation_euler=(.69,.388,-.47)
    front.panel((0,0,6),(0,0,0),235,3,(1,.81,.61))


def stage():
    # Manifold, first stage, rubber valve handwheel, stage rigging and bolt snaps.
    tank=material('ccd5da',.67,.3,.2)
    x=-.073
    disk(tank,x,0,-.383,.63,3.73,128,bevel=.104)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=112,ring_count=56,radius=.63,location=(x,0,1.48))
    bpy.context.object.data.materials.append(tank)
    for z,r,h,m in [(-2.203,.633,.238,gun),(-1.725,.65,.236,black),(-1.71,.66,.045,alloy),
                    (.97,.648,.207,black),(1.081,.649,.063,alloy),
                    (1.427,.636,.399,alloy),(1.632,.611,.053,mint),
                    (2.02,.263,.192,steel),(2.116,.261,.048,black),(2.286,.2,.321,alloy)]:
        disk(m,x,0,z,r,h,104,bevel=.02)
    for i in range(7): ring(steel,x,0,2.14+i*.031,.205,.012)
    for dx,r,w,m in [(.094,.173,1.132,steel),(.345,.207,.091,bronze),
                     (.623,.232,.369,black),(-.581,.217,.379,gun),(-.756,.246,.163,steel)]:
        disk(m,x+dx,0,2.379,r,w).rotation_euler.y=pi/2
    for i in range(18):
        a=i*tau/18
        line(rubber,[(x+u,.231*cos(a),2.379+.231*sin(a)) for u in [.45,.79]],.026)
    line(black,[(x-.648-.342*sin(a),-.18,1.82+.54*cos(a)) for a in
                [i*pi/49 for i in range(50)]]+[(x-.63,-.18,-1.69)],.063)
    line(ivory,[(.54,-.213,z) for z in [2,1.1,-1.65,-2.12]],.039)
    for z in [1.638,-1.512]:
        ring(steel,.624,-.24,z,.113,.031).rotation_euler.x=pi/2
        disk(brass,.639,-.26,z-.246,.067,.319)
        ring(steel,.635,-.254,z-.493,.123,.036).rotation_euler.x=pi/2
    for i in range(3): ring(steel,x,0,1.31+i*.073,.639,.012)
    front.camera((1.02,-10,1.62),(-.106,0,.16),5.43)
    front.panel((2,-5,2),(0,0,0),493,1,(.88,.94,1),6)


def dpv():
    # Ducted propulsor in three-quarter view. Swept blades inside the shroud.
    for z,r,h,m in [(0,.81,2.91,shell),(-1.47,.825,.21,gun),(-1.171,.827,.18,amber),
                    (-.952,.832,.143,rubber),(.83,.841,.18,gun),(1.02,.848,.078,ochre),
                    (1.21,.857,.289,black),(1.58,.426,.546,alloy),(1.98,.291,.69,gun)]:
        disk(m,0,0,z,r,h,112,bevel=.028)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96,ring_count=48,radius=.81,location=(0,0,-1.45))
    bpy.context.object.data.materials.append(gun)
    for j in range(7): ring(black,0,0,-1.81+j*.074,.74+.083*sin(j*.41),.036)
    for i in range(8):
        a=i*tau/8
        line(gun,[(.806*cos(a),.806*sin(a),z) for z in [-.89,.863]],.036)
        line(steel,[(.793*cos(a),.793*sin(a),1.111),(1.264*cos(a),1.264*sin(a),1.73)],.057)
        blade=plate(alloy,[(.178,-.082),(.843,-.235),(1.14,-.081),(1.156,.233),
                           (.81,.181),(.343,.192)],-.053,.1,.026)
        blade.location.z=1.996
        blade.rotation_euler=(.478,0,a)
    for z,r,t,m in [(1.72,1.304,.088,alloy),(1.776,1.31,.062,black),
                    (1.974,1.31,.187,gun),(2.169,1.308,.072,amber),(2.218,1.31,.046,steel)]:
        ring(m,0,0,z,r,t)
    for i in range(5):
        ring(gun,0,0,2.264,.341+.211*i,.022)
    for j in range(6):
        a=j*tau/6
        line(black,[(r*cos(a),r*sin(a),2.281) for r in [.244,1.32]],.031)
    disk(black,0,0,2.27,.311,.18,96)
    disk(ochre,0,0,2.378,.187,.05,64)
    screw(0,0,2.41,.101)
    line(gun,[(0,.698,-.87),(0,1.19,-.644),(0,1.196,.37),(0,.785,.677)],.113)
    disk(black,0,1.194,-.127,.16,.814)
    for i in range(9): ring(rubber,0,1.194,-.43+i*.076,.158,.014)
    slab(amber,0,1.139,.353,.262,.356,.164,.03)
    cam=front.camera((5.3,-9,8.8),(0,0,.25),5.74)
    cam.ortho_scale=6.38
    scene.camera.rotation_euler.rotate_axis('Z',-1.08)
    front.panel((-2,-6,3),(0,0,0),650,4,(.69,.94,1))


def desk():
    plank=material('49362a',.08,.37,.55,True)
    for i in range(-4,5):
        y=i*1.864
        slab(plank,U(-.4,.4),y,-.18,23,1.85,.36,.053)
        for x in [-9.23,-6.42,6.42,9.23]: screw(x,y+U(-.44,.44),-.037,.058)
    for j in range(3):
        slab(linen if j==2 else card,-8.54,4.428,.032+j*.033,5.46,5.25,.031,.011,-.212+U(-.034,.034))
    for j in range(21):
        points=[]
        for i in range(176):
            a=tau*i/176
            r=.25+.09*j+.177*sin(a*3+j*.15)+.131*sin(a*7)+.042*sin(a*15+j*.327)
            points.append((-8.4+r*cos(a),4.66+r*sin(a),.12))
        line(ink,points,.012 if j%4==0 else .005,True)
    compass(-8.22,2.786,.235,1.17)
    knurl(bronze,-8.22,2.786,.22,1.171,.126,132)
    pencil(-6.801,4.81,.246,-.41)
    spool=front.finger_spool(shell,ivory,steel)
    spool.location=(8.541,-3.657,1.01)
    spool.rotation_euler=(0,0,.3)
    spool.scale=(.84,)*3
    for j in range(3):
        points=[]
        for i in range(1040):
            a=i*.005
            b=i*.37+j*tau/3
            points.append((8.423+2.51*sin(a)+.034*cos(b),-3.05+2.38*cos(a)+.418*sin(3*a),.101+.035*sin(b)))
        line(linen,points,.035)
    for j in range(3):
        line([cloth,ivory,lining][j],[(-8.52+.94*sin(i*.009)+.061*cos(i*.36+j*tau/3),
            -7+i*.014,.132+.063*sin(i*.36+j*tau/3)) for i in range(666)],.054)
    # Grooved aluminium torch with an anodised collar.
    for i,(y,r,l,m) in enumerate([(3.754,.438,3.12,gun),(5.301,.494,.228,black),(2.1,.568,.241,gun),
                  (1.55,.691,.927,black),(.988,.716,.176,ochre),(.849,.72,.135,steel)]+
                  [(2.341+j*.079,.461,.039,rubber) for j in range(35)]+
                  [(1.251+j*.12,.737,.071,gun) for j in range(6)]):
        disk(m,7.404+(y-3)*.45,y,.754,r,l*1.1).rotation_euler=(-pi/2,0,-.423)
    front.panel((-6.91,6.2,5.42),(-8,3,0),830,5,(.27,.86,1))
    front.panel((9.1,-4.66,5.4),(7.8,-3,0),642,4,(1,.54,.28))
    for x,y in [(-8,-3),(8,.164),(6,4),(-7,-4.61)]:
        for j in range(24):
            r=U(.022,.103)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=10,radius=r,location=(x+U(-1,1),y+U(-.75,.75),.002))
            drop=bpy.context.object
            drop.scale.z=.48
            drop.data.materials.append(gun)


bake(reel,5.19,5.19,400)
bake(stage,2.39,5.43,176)
bake(dpv,5.74,4.64,512)
bake(desk,21,13,2170,True,True)


def lid():
    # Same hinges, seal and outer latches as the open case.
    trunk()
    chamfer(shell,0,.06,.54,11.12,7.19,.29,.18,.066)
    chamfer(rubber,0,.06,.805,10.76,6.86,.074,.24,.026)
    chamfer(gun,0,.06,.878,10.66,6.76,.086,.23,.03)
    for s in [-1,1]:
        for i in range(4):
            x=s*(2.67+.715*i)
            chamfer(shell,x,.06,.946,.59,6.25,.205,.16,.069)
            chamfer(black,x,.06,1.134,.315,5.83,.038,.11,.013)
        for t in [-1,1]:
            chamfer(rubber,s*4.61,.06+t*2.96,1.174,1.27,.32,.15,.071,.036)
            for j in range(7):
                slab(ochre,s*(4.14+j*.155),.06+t*2.96,1.323,.079,.204,.023,.009,-.46)
        for i in range(3):
            chamfer(shell,0,.06+s*(1.94+.496*i),.952,4.15,.372,.132,.117,.038)
    chamfer(black,0,.06,.965,4.21,3.06,.102,.265,.046)
    chamfer(bronze,0,.06,1.068,3.98,2.84,.048,.21,.015)
    chamfer(seal,0,.06,1.116,3.91,2.766,.032,.21,.01)
    for s in [-1,1]:
        for t in [-1,1]:
            screw(s*1.67,.06+t*1.105,1.173,.067)
    ring(ochre,0,.47,1.179,.62,.026)
    for s in [-1,1]:
        line(ivory,[(s*.39,.235,1.18),(0,.852,1.18),(-s*.39,.235,1.18),(0,.425,1.18)],.03)
    label('K A R S T',ivory,0,-.53,1.17,.41)
    label('D I V E    E Q U I P M E N T     /     0 5',ochre,0,-.96,1.17,.115)


bake(lid,12,8.2,1440)
