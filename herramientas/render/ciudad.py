import sys,random; sys.path.insert(0,'/home/claude/render'); from comun import *
W=int(sys.argv[1]); SP=int(sys.argv[2]); out=sys.argv[3]; R=random.Random(11)
s=limpiar(); s.cycles.samples=SP; s.cycles.max_bounces=5; s.view_settings.look='AgX - High Contrast'
NT=lambda m:(m.node_tree.nodes,m.node_tree.links)
def M(n,op,a,b=None,c=None):
    x=n.new('ShaderNodeMath'); x.operation=op
    for i,v in enumerate((a,b,c)):
        if v is None: continue
        if isinstance(v,(int,float)): x.inputs[i].default_value=v
        else: n.id_data.links.new(v,x.inputs[i])
    return x.outputs[0]
def niebla(m,k):
    n,l=NT(m); o=n['Material Output']; sur=o.inputs[0].links[0].from_socket; cd=n.new('ShaderNodeCameraData'); g=n.new('ShaderNodeNewGeometry'); p=n.new('ShaderNodeSeparateXYZ'); l.new(g.outputs['Position'],p.inputs[0])
    dens=M(n,'EXPONENT',M(n,'DIVIDE',M(n,'MULTIPLY',p.outputs['Z'],-1),75)); f=M(n,'SUBTRACT',1,M(n,'EXPONENT',M(n,'MULTIPLY',M(n,'DIVIDE',cd.outputs['View Distance'],-k),M(n,'ADD',M(n,'MULTIPLY',dens,.8),.25))))
    lado=M(n,'MULTIPLY_ADD',M(n,'DIVIDE',p.outputs['X'],cd.outputs['View Distance']),-.95,.36); cr=n.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color=(.035,.095,.165,1); cr.color_ramp.elements[0].position=.15; cr.color_ramp.elements[1].color=(.27,.150,.105,1); cr.color_ramp.elements[1].position=1
    l.new(lado,cr.inputs[0]); e=n.new('ShaderNodeEmission'); l.new(cr.outputs[0],e.inputs[0]); l.new(M(n,'MULTIPLY_ADD',dens,.75,.35),e.inputs[1]); mx=n.new('ShaderNodeMixShader'); l.new(f,mx.inputs[0]); l.new(sur,mx.inputs[1]); l.new(e.outputs[0],mx.inputs[2]); l.new(mx.outputs[0],o.inputs[0]); return m
def fachada(nombre,enc,frio,fu,ph,pu):
    m=mat(nombre,(.028,.034,.045),.1,.42); n,l=NT(m); b=n['Principled BSDF']; g=n.new('ShaderNodeNewGeometry'); p=n.new('ShaderNodeSeparateXYZ'); l.new(g.outputs['Position'],p.inputs[0]); nn=n.new('ShaderNodeSeparateXYZ'); l.new(g.outputs['Normal'],nn.inputs[0]); oi=n.new('ShaderNodeObjectInfo')
    ax=M(n,'GREATER_THAN',M(n,'ABSOLUTE',nn.outputs['X']),.5); u=M(n,'ADD',M(n,'MULTIPLY',ax,p.outputs['Y']),M(n,'MULTIPLY',M(n,'SUBTRACT',1,ax),p.outputs['X'])); vert=M(n,'LESS_THAN',M(n,'ABSOLUTE',nn.outputs['Z']),.5)
    cu=M(n,'DIVIDE',u,pu); cv=M(n,'DIVIDE',p.outputs['Z'],ph); fu_=M(n,'FRACT',cu); fv=M(n,'FRACT',cv)
    mk=M(n,'MULTIPLY',M(n,'MULTIPLY',M(n,'GREATER_THAN',fu_,.16),M(n,'LESS_THAN',fu_,.84)),M(n,'MULTIPLY',M(n,'GREATER_THAN',fv,.28),M(n,'LESS_THAN',fv,.82)))
    cb=n.new('ShaderNodeCombineXYZ'); l.new(M(n,'FLOOR',cu),cb.inputs[0]); l.new(M(n,'FLOOR',cv),cb.inputs[1]); l.new(M(n,'ADD',M(n,'MULTIPLY',oi.outputs['Random'],97),ax),cb.inputs[2]); wn=n.new('ShaderNodeTexWhiteNoise'); l.new(cb.outputs[0],wn.inputs[0]); wc=n.new('ShaderNodeSeparateColor'); l.new(wn.outputs['Color'],wc.inputs[0])
    # plantas enteras encendidas de vez en cuando
    cf=n.new('ShaderNodeCombineXYZ'); l.new(M(n,'FLOOR',cv),cf.inputs[0]); l.new(M(n,'MULTIPLY',oi.outputs['Random'],31),cf.inputs[1]); wf=n.new('ShaderNodeTexWhiteNoise'); l.new(cf.outputs[0],wf.inputs[0])
    luzv=M(n,'LESS_THAN',wc.outputs[0],M(n,'MULTIPLY_ADD',M(n,'GREATER_THAN',wf.outputs[0],.86),.5,enc))
    cr=n.new('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].color=(1,.50,.16,1); e[1].color=(1,.72,.42,1); e[1].position=.5; x=cr.color_ramp.elements.new(1-frio); x.color=(1,.80,.60,1); y=cr.color_ramp.elements.new(min(.999,1-frio+.01)); y.color=(.25,.62,1,1); cr.color_ramp.interpolation='LINEAR'; l.new(wc.outputs[1],cr.inputs[0]); l.new(cr.outputs[0],b.inputs['Emission Color'])
    l.new(M(n,'MULTIPLY',M(n,'MULTIPLY',M(n,'MULTIPLY',mk,luzv),vert),M(n,'MULTIPLY_ADD',M(n,'POWER',wc.outputs[2],2),fu,fu*.18)),b.inputs['Emission Strength'])
    l.new(M(n,'MULTIPLY_ADD',M(n,'MULTIPLY',mk,vert),-.32,.45),b.inputs['Roughness']); return niebla(m,290)
F=[fachada('a',.22,.20,5,2.2,1.25),fachada('b',.13,.35,6,2.4,1.8),fachada('c',.32,.12,4,2.0,1.1),fachada('d',.17,.60,5,2.3,2.2)]
rojo=niebla(mat('rojo',(0,0,0),0,.5,(1,.04,.02),60),700); cian=niebla(mat('cian',(0,0,0),0,.5,CIAN,16),900); met=niebla(mat('met',(.05,.06,.075),.8,.4),400); farol=niebla(mat('farol',(0,0,0),0,.5,(1,.55,.20),170),900)
CUBOS={}
def bloque(x,y,w,d,h,m):
    if m.name not in CUBOS:
        bpy.ops.mesh.primitive_cube_add(size=1); q=bpy.context.object; q.data.materials.append(m); CUBOS[m.name]=q.data; bpy.data.objects.remove(q)
    o=bpy.data.objects.new('e',CUBOS[m.name]); o.location=(x,y,h/2); o.scale=(w,d,h); bpy.context.collection.objects.link(o)
def torre(x,y,esc):
    m=R.choice(F); w=R.uniform(12,24); d=R.uniform(12,24); h=R.uniform(18,62)*esc
    bloque(x,y,w,d,h,m)
    if h>52: 
        w2,d2=w*.72,d*.72; h2=h*R.uniform(1.15,1.45); bloque(x,y,w2,d2,h2,m); h=h2
        if R.random()<.55: w3=w*.4; h3=h*1.15; bloque(x,y,w3,w3,h3,m); h=h3
        cil(met,(x,y,h+7),.28,16,0,v=8); bpy.ops.mesh.primitive_uv_sphere_add(radius=.55,location=(x,y,h+15),segments=10,ring_count=6); bpy.context.object.data.materials.append(rojo)
    elif R.random()<.7: bloque(x+R.uniform(-3,3),y,w*.3,d*.3,h+3.5,met)
for fila in range(13):
    y=250+fila*38; n=int((y*1.35)/25)+2
    for k in range(-n,n+1):
        x=k*25+R.uniform(-5,5); 
        if abs(x)<14 and y<330: continue
        if R.random()<.10: continue
        c1=math.exp(-((x/y-.22)/.17)**2); c2=.55*math.exp(-((x/y+.42)/.12)**2); torre(x,y,(.40+1.62*max(c1,c2)*(.40+.60*min(1,fila/5))))
# la torre de comunicaciones: el único azul fuerte del paisaje
tx,ty=40,470
for h,w in((165,15),(195,10),(220,6)): bloque(tx,ty,w,w,h,F[3])
cil(met,(tx,ty,245),.9,50,0,v=10)
for h,rr in((166,12),(196,8.5),(221,5)): toro(cian,(tx,ty,h),rr,.8)
cil(cian,(tx,ty,252),.7,34,0,v=10)
# autopista mojada
asf=mat('asf',(.016,.018,.022),0,.2); n,l=NT(asf); b=n['Principled BSDF']; tc=n.new('ShaderNodeNewGeometry'); ns=n.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value=.16; ns.inputs['Detail'].default_value=5; l.new(tc.outputs['Position'],ns.inputs['Vector']); cr=n.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position=.42; cr.color_ramp.elements[0].color=(.035,)*3+(1,); cr.color_ramp.elements[1].position=.62; cr.color_ramp.elements[1].color=(.42,)*3+(1,); l.new(ns.outputs[0],cr.inputs[0]); l.new(cr.outputs[0],b.inputs['Roughness'])
gr=n.new('ShaderNodeTexNoise'); gr.inputs['Scale'].default_value=9; gr.inputs['Detail'].default_value=8; l.new(tc.outputs['Position'],gr.inputs['Vector']); bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.10; bp.inputs['Distance'].default_value=.05; l.new(gr.outputs[0],bp.inputs['Height']); l.new(bp.outputs[0],b.inputs['Normal']); niebla(asf,500)
bpy.ops.mesh.primitive_plane_add(size=1,location=(0,200,0)); o=bpy.context.object; o.scale=(1600,900,1); o.data.materials.append(asf)
lin=niebla(mat('lin',(.55,.55,.5),0,.35),400); amb=niebla(mat('lina',(.6,.36,.05),0,.35),400)
for x in(-10.6,10.6): bpy.ops.mesh.primitive_plane_add(size=1,location=(x,180,.012)); o=bpy.context.object; o.scale=(.22,420,1); o.data.materials.append(lin)
for x in(-5.2,5.2):
    for k in range(40): bpy.ops.mesh.primitive_plane_add(size=1,location=(x,-14+k*9,.012)); o=bpy.context.object; o.scale=(.17,3.6,1); o.data.materials.append(lin)
for x in(-.25,.25): bpy.ops.mesh.primitive_plane_add(size=1,location=(x,180,.012)); o=bpy.context.object; o.scale=(.13,420,1); o.data.materials.append(amb)
for lado in(-1,1):
    for z in(.55,.85): caja(met,(lado*12.6,180,z),(.09,420,.2),0)
    for k in range(60): caja(met,(lado*12.7,-12+k*7,.45),(.12,.14,.9),0)
    for k in range(13):
        y=6+k*27; x=lado*13.6; cil(met,(x,y,5),.11,10,0,v=10); caja(met,(x-lado*1.6,y,10),(3.4,.14,.12),0); caja(farol,(x-lado*3.0,y,9.9),(1.0,.28,.07),0)
        d=bpy.data.lights.new('f','SPOT'); d.energy=5200; d.color=(1,.60,.28); d.spot_size=2.3; d.spot_blend=.8; d.shadow_soft_size=.3; q=bpy.data.objects.new('f',d); q.location=(x-lado*3.0,y,9.7); bpy.context.collection.objects.link(q)
faro=niebla(mat('faro',(0,0,0),0,.5,(1,.86,.66),220),900); piloto=niebla(mat('piloto',(0,0,0),0,.5,(1,.03,.02),90),900); car=niebla(mat('car',(.02,.024,.03),.5,.22,coat=1),400)
for y,x,ida in((46,7.9,1),(88,2.8,1),(122,7.7,1),(70,-7.8,0),(112,-2.8,0),(168,-7.7,0),(205,2.9,1),(150,-2.7,0)):
    caja(car,(x,y,.72),(1.85,4.3,.75),.2); caja(car,(x,y+.1,1.25),(1.6,2.2,.6),.22)
    for q in(-.66,.66): caja(piloto if ida else faro,(x+q,y-2.17,.80),(.36,.05,.14),0)
mundo((.06,.10,.18),.8)
d=bpy.data.lights.new('sol','SUN'); d.energy=.35; d.color=(1,.55,.30); d.angle=.2; q=bpy.data.objects.new('sol',d); q.rotation_euler=(math.radians(78),0,math.radians(-70)); bpy.context.collection.objects.link(q)
camara((-1.6,-13,3.6),(4.5,60,9.4),lente=31)
s.render.film_transparent=True; sacar(out,W,int(W*9/16))
