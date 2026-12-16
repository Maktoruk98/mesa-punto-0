import sys; sys.path.insert(0,'/home/claude/render'); from comun import *
def meta(els,m):
    mb=bpy.data.metaballs.new('m'); mb.resolution=.035; mb.render_resolution=.035; mb.threshold=.35; o=bpy.data.objects.new('m',mb); bpy.context.collection.objects.link(o)
    for (x,y,z),r,(sx,sy,sz) in els:
        e=mb.elements.new(type='ELLIPSOID'); e.co=(x,y,z); e.radius=r*1.6; e.size_x,e.size_y,e.size_z=sx,sy,sz
    bpy.context.view_layer.update(); bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o=bpy.context.object; o.select_set(False); o.data.materials.clear(); o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth=True
    sm=o.modifiers.new('s','SMOOTH'); sm.iterations=6; return o
def busto(tipo):
    s=limpiar(); s.cycles.samples=110; mundo((.05,.08,.13),.5)
    luz((-2.6,1.6,2.0),420,1.3,(.28,.66,1),(0,0,.5)); luz((2.5,1.9,1.2),240,1.2,(1,.56,.28),(0,0,.4)); luz((-1.8,-3.2,1.5),26 if tipo=='agente' else 5,2,(.55,.75,1),(0,0,.4)); luz((0,1.4,3.4),130,1,(.5,.8,1),(0,0,.6))
    piel=mat('piel',(.20,.115,.08),0,.48,coat=.12); pelo=mat('pelo',(.012,.011,.013),0,.38,coat=.25); tela=mat('tela',(.022,.027,.036),.1,.55); cuero=mat('cuero',(.018,.022,.03),.2,.32,coat=.4)
    hombros=[((0,.06,-.80),.62,(1.0,.62,.55)),((-.55,.06,-.86),.46,(.85,.75,.62)),((.55,.06,-.86),.46,(.85,.75,.62)),((-.92,.06,-1.15),.36,(.7,.8,1.1)),((.92,.06,-1.15),.36,(.7,.8,1.1)),((0,.05,-1.3),.8,(1.2,.7,.8))]
    if tipo=='persona':
        negro=mat('negro',(.018,.020,.026),0,.62)
        meta([((0,.04,.50),.46,(.80,.95,.95)),((0,-.04,.18),.31,(.80,.90,.95)),((0,.06,-.16),.27,(.86,.86,1.5)),((-.40,.08,.30),.085,(.35,.8,1.2)),((.40,.08,.30),.085,(.35,.8,1.2))],negro)
        meta([((0,.12,.60),.50,(.83,.92,.84)),((-.16,.0,.82),.22,(1.1,1,.55)),((.14,-.02,.83),.22,(1.1,1,.5))],pelo)
        meta(hombros+[((0,.10,-.48),.40,(1.15,.9,.55))],tela)
        o=toro(cuero,(0,.08,-.40),.30,.085,(.30,0,0)); o.scale=(1.1,.95,1.5)
    else:
        n=mat('casco',(.03,.036,.046),.6,.28,coat=1); meta([((0,.05,.50),.62,(.86,1.0,.98)),((0,-.10,.18),.44,(.88,.9,.8))],n)
        v=mat('visor',(.01,.012,.016),.4,.05,(1,.10,.05),.05,coat=1); meta([((0,-.22,.46),.50,(.82,.82,.42))],v); caja(mat('led',(0,0,0),0,.5,(1,.10,.05),6),(0,-.66,.29),(.34,.03,.018),.005)
        meta(hombros,tela); 
        for x in(-.74,.74): caja(n,(x,.0,-.66),(.52,.62,.14),.06,(0,.35 if x>0 else -.35,0))
        o=toro(n,(0,.06,-.36),.36,.11,(.15,0,0)); caja(cuero,(0,-.42,-1.0),(.84,.16,.60),.06)
    camara((.35,-6,.42),(0,0,.08),lente=92); sacar(f'/home/claude/render/pz/b-{tipo}.png',384)
for t in('persona',): busto(t)
