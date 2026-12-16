import sys; sys.path.insert(0,'.'); from comun import *
def base(on,color=CIAN):
    s=limpiar(); mundo((.10,.14,.2),.55)
    luz((-3,3.4,5),470,2.4,(.72,.88,1)); luz((3.6,-2.6,3),210,1.6,(.35,.65,1)); luz((.5,4.5,2.2),170,1,(1,.82,.62)); luz((-4,-3,2.5),60,2,(.5,.7,1))
    ac=mat('acero',(.42,.47,.53),1,.26,rayado=True); osc=mat('osc',(.035,.05,.075),.85,.34,coat=.6)
    torno(ac,[(1.0,-.05),(1.0,.10),(.965,.15),(.90,.15),(.87,.10),(.87,-.05)]); torno(osc,[(.87,-.05),(.87,.05),(.80,.03),(.80,-.05)])
    torno(mat('led',(0,0,0),0,.5,color,5 if on else 1.3),[(.845,.045),(.845,.07),(.825,.07),(.825,.045)])
    cil(mat('fondo',((.012,.028,.05) if not on else (.015,.07,.12)) if color[2]<.99 or color[0]<.2 else ((.018,.016,.045) if not on else (.075,.035,.20)),.5,.28,color if on else None,.07 if on else 0,coat=1),(0,0,-.02),.82,.08)
    camara((0,-1.05,6),(0,0,0.02),orto=2.1); return s
G=lambda:(mat('claro',(.80,.86,.92),1,.22),mat('medio',(.36,.45,.55),.9,.30,coat=.5),mat('negro',(.02,.03,.05),.6,.35,coat=.8))
def dado(L,C):
    a,m,n=G(); p=(1+5**.5)/2; bm=bmesh.new(); V=[(x,y,z) for x in(-1,1) for y in(-1,1) for z in(-1,1)]+[(0,y/p,z*p) for y in(-1,1) for z in(-1,1)]+[(x/p,y*p,0) for x in(-1,1) for y in(-1,1)]+[(x*p,0,z/p) for x in(-1,1) for z in(-1,1)]
    for v in V: bm.verts.new(v)
    bmesh.ops.convex_hull(bm,input=bm.verts); bmesh.ops.dissolve_limit(bm,angle_limit=.02,verts=bm.verts,edges=bm.edges); me=bpy.data.meshes.new('d'); bm.to_mesh(me); bm.free()
    for mt,esc,wire in((m,.285,False),(L,.292,True)):
        o=bpy.data.objects.new('d',me.copy()); o.scale=(esc,)*3; o.location=(0,.02,.48); o.rotation_euler=(.55,.12,.2); bpy.context.collection.objects.link(o); obj(o,mt,0 if wire else .05,3,suave=not wire)
        if wire: w=o.modifiers.new('w','WIREFRAME'); w.thickness=.055
def ficha(L,C):
    a,m,n=G(); r=(.1,0,-.13); caja(a,(0,0,.22),(.92,1.14,.10),.07,r); caja(n,(0,-.01,.275),(.80,1.0,.05),.05,r); caja(a,(.06,.53,.30),(.30,.07,.10),.03,r)
    cil(L,(.02,.20,.33),.135,.07,.02,r); pts=[(.27*math.cos(t),.24*math.sin(t)) for t in [math.pi*k/24 for k in range(25)]]; forma(L,pts,.07,(-.02,-.16,.34),.02,3,r)
    for k,w in((0,.50),(1,.34)): caja(a,(-.06-(0.50-w)*.45,-.27-k*.13,.335),(w,.055,.05),.015,r)
def mochila(L,C):
    a,m,n=G(); r=(-.25,0,0); caja(m,(0,-.04,.32),(.82,.98,.42),.17,r,6); caja(n,(0,-.24,.55),(.62,.42,.14),.07,r); caja(a,(0,.20,.57),(.70,.10,.07),.03,r); caja(L,(0,-.10,.64),(.48,.045,.04),.015,r)
    for x in(-.45,.45): caja(n,(x,-.14,.34),(.16,.50,.28),.07,r)
    toro(a,(0,.49,.30),.15,.042); caja(a,(0,-.12,.645),(.10,.12,.05),.02,r)
def mapa(L,C):
    a,m,n=G()
    for i,x in enumerate((-.42,0,.42)): caja(a if i%2 else m,(x*.86,-.18,.13),(.37,.62,.06),.02,(0,.20*(-1)**i,0))
    for p in(((-.44,-.34),(-.02,-.16)),((.02,-.16),(.44,-.34))): 
        (x0,y0),(x1,y1)=p; caja(L,((x0+x1)/2,(y0+y1)/2,.235),(math.hypot(x1-x0,y1-y0),.045,.03),.01,(0,0,math.atan2(y1-y0,x1-x0)))
    t=[(.31*math.cos(q),.31*math.sin(q)) for q in [math.radians(-32+k*244/40) for k in range(41)]]+[(0,-.62)]; forma(a,t,.17,(0,.26,.52),.06,5,(.12,0,0)); cil(L,(0,.25,.61),.135,.06,.02,(.12,0,0))
def notas(L,C):
    a,m,n=G(); r=(.05,0,.10); caja(n,(0,0,.18),(.88,1.1,.12),.05,r); caja(a,(.03,0,.26),(.78,1.0,.06),.03,r); caja(m,(.03,.0,.30),(.74,.96,.03),.02,r)
    for k in range(4): caja(L if k==0 else a,(.08-(.06 if k==3 else 0),.28-k*.17,.33),(.46 if k!=3 else .32,.045,.03),.012,r)
    for k in range(6): toro(a,(-.385-.04*(k-2.5)*.35,.40-k*.16,.28),.062,.017,(math.pi/2,0,0))
    e=(1.15,.0,-.62); cil(a,(.40,-.16,.56),.058,.80,.02,e); cil(L,(.40+.0,-.16,.56),.061,.10,.01,e)
def caja_b(L,C):
    a,m,n=G(); caja(m,(0,-.16,.26),(1.0,.62,.50),.06); caja(n,(0,-.10,.50),(.84,.44,.10),.03); caja(L,(0,-.10,.545),(.72,.32,.03),.02); caja(a,(0,-.49,.30),(.24,.06,.16),.03)
    for x in(-.40,.40): caja(a,(x,-.17,.27),(.10,.66,.53),.03)
    caja(m,(0,.34,.62),(1.0,.12,.58),.06,(-.35,0,0)); caja(a,(0,.30,.62),(.72,.06,.06),.02,(-.35,0,0))
T={'acciones':dado,'ficha':ficha,'inventario':mochila,'mapa':mapa,'notas':notas,'botin':caja_b}
if __name__=='__main__':
    import os; sel=sys.argv[1].split(',') if len(sys.argv)>1 and sys.argv[1] else T; px=int(sys.argv[2]) if len(sys.argv)>2 else 192; os.makedirs('ic',exist_ok=True)
    for n in sel:
        for on in (0,1):
            c=AMBAR if n=='botin' else CIAN; s=base(on,c); L=mat('L',(0,0,0),0,.5,c,3.4 if on else 1.9); T[n](L,c); sacar(f'./ic/{n}-{"on" if on else "off"}.png',px)
