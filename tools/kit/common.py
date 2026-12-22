"""装备箱、边框、人物和浮雕章共用的 Blender 设置。需要 bpy 4.5、Pillow、numpy。
渲染结果先放在 data/kit（可用 KIT_OUT 改），确认后由 pack.py 压成游戏素材。"""
import os, sys
ROOT=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT=os.getenv('KIT_OUT') or os.path.join(ROOT,'data','kit')
os.makedirs(OUT,exist_ok=True)
_argv=sys.argv[:]
sys.argv=['x','__none__']          # 导入时不触发旧脚本里的渲染
sys.path.insert(0,os.path.join(ROOT,'tools'))
os.chdir(ROOT)
import render_front as front
import render_station as st
from render_menu import *
sys.argv=_argv
import bpy
from mathutils import Vector

def clear():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
    random.seed(216); front.noise.seed_set(216)

def shoot(name,w,h,samples=48,transparent=True,bounces=6):
    scene.render.film_transparent=transparent
    scene.render.resolution_x,scene.render.resolution_y=w,h
    scene.render.resolution_percentage=100
    scene.cycles.samples=int(os.getenv('SAMPLES',samples)); scene.cycles.max_bounces=bounces
    scene.render.image_settings.file_format='PNG'; scene.render.image_settings.color_mode='RGBA'
    scene.render.filepath=os.path.join(OUT,name+'.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED',name,w,h,scene.cycles.device,flush=True)

def principled(name,color,metal=0,rough=.5,**kw):
    """color: linear rgb or hex"""
    m=bpy.data.materials.new(name); m.use_nodes=True
    b=m.node_tree.nodes['Principled BSDF'].inputs
    b['Base Color'].default_value=rgb(color) if isinstance(color,str) else (*color,1)
    b['Metallic'].default_value=metal; b['Roughness'].default_value=rough
    for k,v in kw.items(): b[k.replace('_',' ')].default_value=v
    return m
