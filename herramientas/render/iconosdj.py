import sys; sys.path.insert(0,'.'); from comun import *; import iconos as I
VIO=(0.30,0.10,1.0); G=I.G
def enemigos(L,C):
    a,m,n=G(); bpy.ops.mesh.primitive_uv_sphere_add(radius=.46,location=(0,.06,.38),segments=64,ring_count=32); o=bpy.context.object; o.scale=(1,1.08,.92); obj(o,m)
    forma(n,[(-.36,.14),(.36,.14),(.30,-.16),(.10,-.22),(-.10,-.22),(-.30,-.16)],.16,(0,-.02,.78),.05,4); caja(L,(0,.03,.88),(.52,.055,.03),.015); caja(a,(0,-.36,.62),(.34,.16,.22),.05)
    for x in(-.46,.46): cil(a,(x,.02,.40),.12,.10,.03,(0,math.pi/2,0))
def escena(L,C):
    a,m,n=G(); caja(m,(0,-.14,.24),(1.0,.70,.16),.06); caja(n,(0,-.16,.33),(.86,.52,.04),.02); caja(L,(-.12,-.06,.36),(.52,.05,.03),.01); caja(a,(-.20,-.20,.36),(.36,.05,.03),.01)
    r=(0,0,.22); caja(n,(.02,.40,.30),(1.02,.17,.14),.04,r)
    for k in range(4):
        x=-.36+k*.25; caja(a if k%2 else L,(.02+x*math.cos(.22),.40+x*math.sin(.22),.385),(.11,.17,.02),.01,(0,0,.22))
    cil(a,(-.44,.27,.36),.06,.10,.02)
def sonido(L,C):
    a,m,n=G(); caja(m,(-.05,0,.26),(.66,1.08,.34),.10); cil(n,(-.05,-.17,.44),.265,.05,.02); toro(a,(-.05,-.17,.465),.26,.03); cil(a,(-.05,-.17,.48),.10,.07,.03); cil(n,(-.05,.30,.44),.14,.05,.02); cil(L,(-.05,.30,.47),.085,.04,.015)
    for k,R in enumerate((.50,.66)):
        pts=[(R*math.cos(t),R*math.sin(t)) for t in [math.radians(-34+68*j/24) for j in range(25)]]; pi=[((R-.06)*math.cos(t),(R-.06)*math.sin(t)) for t in [math.radians(34-68*j/24) for j in range(25)]]; forma(L,pts+pi,.06,(.02,.02,.30),.012,2)
def guion(L,C):
    a,m,n=G(); r=(.05,0,-.06); caja(m,(0,-.02,.20),(.86,1.12,.10),.06,r); caja(a,(0,.50,.30),(.40,.14,.12),.04,r); caja(n,(0,-.06,.265),(.74,.90,.03),.02,r)
    for k in range(3):
        y=.22-k*.28; caja(L if k==0 else a,(-.22,y,.31),(.15,.15,.05),.03,r); caja(a if k else L,(.12,y,.30),(.36,.055,.04),.015,r)
def jugadores(L,C):
    a,m,n=G()
    for x,y,e,mt in((-.30,.10,.82,n),(.30,.10,.82,n),(0,-.10,1.0,m)):
        z=.22 if mt is n else .42; cil(a if mt is m else m,(x,y+.28*e,z),.19*e,.16,.07); pts=[(.36*e*math.cos(t),.40*e*math.sin(t)) for t in [math.pi*k/28 for k in range(29)]]; forma(mt,pts,.16,(x,y-.34*e,z),.05,4)
    caja(L,(0,-.36,.53),(.44,.05,.03),.012)
def gema():
    s=limpiar(); s.cycles.samples=260; s.cycles.transmission_bounces=10; mundo((.05,.03,.12),.5); luz((-2.6,2.6,3.4),300,1.0,(.75,.68,1)); luz((3,-2.0,2.2),190,.8,(.55,.30,1)); luz((.2,3.4,.6),420,1.6,(.45,.22,1)); luz((-2.4,2.4,-1.6),160,1,(.25,.35,1))
    m=mat('g',(.22,.07,.62),0,.04,VIO,.035,coat=1,trans=.72,ior=1.75); bm=bmesh.new(); N=6; top=bm.verts.new((0,0,1.0)); 
    R=[[bm.verts.new((r*math.cos(a+o),r*math.sin(a+o)*.8,z)) for a in [2*math.pi*k/N for k in range(N)]] for r,z,o in((.30,.80,0),(.60,.34,math.pi/N),(.66,.0,0),(.44,-.55,math.pi/N))]; bot=bm.verts.new((0,0,-1.12)); bmesh.ops.convex_hull(bm,input=bm.verts); me=bpy.data.meshes.new('g'); bm.to_mesh(me); bm.free()
    o=bpy.data.objects.new('g',me); bpy.context.collection.objects.link(o); obj(o,m,.012,2,suave=False); o.rotation_euler=(.10,.16,.35)
    for a,d,e in((-.85,.30,.42),(.80,-.10,.34),(.62,.35,.22)): q=bpy.data.objects.new('g2',me.copy()); q.location=(a,d,-.62 if e>.3 else .55); q.scale=(e,)*3; q.rotation_euler=(.2,a*.5,a*2); bpy.context.collection.objects.link(q)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.10,location=(0,.02,.02)); q=bpy.context.object; q.scale=(.7,.7,3); q.data.materials.append(mat('nuc',(0,0,0),0,.5,(.55,.28,1),9))
    camara((0,-7,.7),(0,0,-.05),lente=92); sacar('./pz/gema.png',384)
T={'enemigos':enemigos,'escena':escena,'sonido':sonido,'guion':guion,'jugadoresDJ':jugadores,'mapa':I.mapa,'botinDJ':I.caja_b}
import os; os.makedirs('icd',exist_ok=True)
if len(sys.argv)<2:
    for n in T:
        for on in(0,1): s=I.base(on,VIO); L=mat('L',(0,0,0),0,.5,(.42,.22,1.0),4.6 if on else 2.8); T[n](L,VIO); sacar(f'./icd/{n}-{"on" if on else "off"}.png',192)
gema()
