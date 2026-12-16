import bpy,math,bmesh
from mathutils import Vector
CIAN=(0.06,0.55,1.0); AMBAR=(1.0,0.42,0.06)
def limpiar():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=96; s.cycles.use_denoising=True; s.render.film_transparent=True
    s.view_settings.view_transform='AgX'; s.view_settings.look='AgX - Medium High Contrast'; s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'
    return s
def mat(n,color,metal=0,rug=.4,emi=None,fuerza=0,coat=0,trans=0,ior=1.45,aniso=0,rayado=False):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; i=b.inputs
    i['Base Color'].default_value=(*color,1); i['Metallic'].default_value=metal; i['Roughness'].default_value=rug; i['Coat Weight'].default_value=coat; i['Coat Roughness'].default_value=.06
    i['Transmission Weight'].default_value=trans; i['IOR'].default_value=ior; i['Anisotropic'].default_value=aniso
    if emi: i['Emission Color'].default_value=(*emi,1); i['Emission Strength'].default_value=fuerza
    if rayado:
        nt=m.node_tree; t=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(3,90,3); ns=nt.nodes.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value=4; ns.inputs['Detail'].default_value=6
        r=nt.nodes.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value=rug*.6; r.inputs['To Max'].default_value=rug*1.6
        nt.links.new(t.outputs['Object'],mp.inputs[0]); nt.links.new(mp.outputs[0],ns.inputs['Vector']); nt.links.new(ns.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],i['Roughness'])
    return m
def obj(o,m,bisel=0,seg=4,suave=True):
    o.data.materials.clear(); o.data.materials.append(m)
    if bisel: x=o.modifiers.new('b','BEVEL'); x.width=bisel; x.segments=seg; x.limit_method='ANGLE'; x.angle_limit=math.radians(35)
    if suave:
        for p in o.data.polygons: p.use_smooth=True
        bpy.context.view_layer.objects.active=o; o.select_set(True)
        try: bpy.ops.object.shade_auto_smooth(angle=math.radians(40))
        except Exception: pass
        o.select_set(False)
    return o
def caja(m,loc,dim,bisel=.05,rot=(0,0,0),seg=4):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc,rotation=rot); o=bpy.context.object; o.scale=dim; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); return obj(o,m,bisel,seg)
def cil(m,loc,r,h,bisel=.02,rot=(0,0,0),v=96):
    bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=h,location=loc,rotation=rot,vertices=v); return obj(bpy.context.object,m,bisel)
def toro(m,loc,R,r,rot=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,location=loc,rotation=rot,major_segments=160,minor_segments=24); return obj(bpy.context.object,m)
def forma(m,pts,h,loc=(0,0,0),bisel=.05,seg=5,rot=(0,0,0)):
    me=bpy.data.meshes.new('f'); bm=bmesh.new(); f=bm.faces.new([bm.verts.new((x,y,-h/2)) for x,y in pts]); e=bmesh.ops.extrude_face_region(bm,geom=[f]); bmesh.ops.translate(bm,verts=[v for v in e['geom'] if isinstance(v,bmesh.types.BMVert)],vec=(0,0,h)); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    o=bpy.data.objects.new('f',me); o.location=loc; o.rotation_euler=rot; bpy.context.collection.objects.link(o); return obj(o,m,bisel,seg)
def torno(m,perfil,v=256):
    me=bpy.data.meshes.new('t'); bm=bmesh.new(); n=len(perfil); R=[[bm.verts.new((r*math.cos(a),r*math.sin(a),z)) for r,z in perfil] for a in [2*math.pi*k/v for k in range(v)]]
    for k in range(v):
        for j in range(n): bm.faces.new((R[k][j],R[(k+1)%v][j],R[(k+1)%v][(j+1)%n],R[k][(j+1)%n]))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new('t',me); bpy.context.collection.objects.link(o); return obj(o,m)
def luz(loc,e,tam,color,objetivo=(0,0,0)):
    d=bpy.data.lights.new('l','AREA'); d.energy=e; d.size=tam; d.color=color; o=bpy.data.objects.new('l',d); o.location=loc; o.rotation_euler=(Vector(objetivo)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.collection.objects.link(o); return o
def mundo(c,f=1):
    w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; b=w.node_tree.nodes['Background']; b.inputs[0].default_value=(*c,1); b.inputs[1].default_value=f
def camara(loc,objetivo=(0,0,0),orto=None,lente=60):
    d=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',d); o.location=loc; o.rotation_euler=(Vector(objetivo)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.collection.objects.link(o); bpy.context.scene.camera=o
    if orto: d.type='ORTHO'; d.ortho_scale=orto
    else: d.lens=lente
    return o
def sacar(f,w,h=None):
    s=bpy.context.scene; s.render.resolution_x=w; s.render.resolution_y=h or w; s.render.filepath=f; bpy.ops.render.render(write_still=True)
