import sys; sys.path.insert(0,'/home/claude/render'); from comun import *
def luces():
    mundo((.10,.14,.2),.5); luz((-3,3.4,5),520,2.4,(.72,.88,1)); luz((3.6,-2.8,2.6),330,1.2,(.30,.62,1)); luz((2.5,4.2,2.4),190,1,(1,.80,.58)); luz((-4,-3,2.2),140,1.4,(.45,.7,1))
def aro(nombre,grande,px):
    s=limpiar(); luces(); ac=mat('ac',(.46,.52,.58),1,.24,rayado=True); osc=mat('osc',(.03,.045,.07),.9,.30,coat=.7); cl=mat('cl',(.75,.82,.9),1,.16)
    # canto exterior, canal oscuro donde va la luz de la Vida, y labio interior que cae hacia el retrato
    torno(ac,[(1.0,-.06),(1.0,.10),(.985,.135),(.955,.145),(.935,.12),(.935,-.06)]); torno(osc,[(.935,-.06),(.935,.035),(.845,.035),(.845,-.06)]); torno(cl,[(.845,-.06),(.845,.10),(.832,.115),(.818,.105),(.790,-.03),(.790,-.06)])
    if grande:
        for k in range(60):
            t=2*math.pi*k/60; l=.035 if k%5 else .06
            if k%5==0: caja(osc,((.968)*math.sin(t),(.968)*math.cos(t),.142),(.010,.034,.012),.002,(0,0,-t))
        for q in(45,135,225,315):
            t=math.radians(q); caja(ac,(.985*math.sin(t),.985*math.cos(t),.10),(.20,.075,.13),.02,(0,0,-t)); cil(mat('pl%d'%q,(0,0,0),0,.5,CIAN,2.2),(.985*math.sin(t),.985*math.cos(t),.168),.016,.02,.004)
    camara((0,0,6),orto=2.12); sacar(f'/home/claude/render/pz/{nombre}.png',px)
def recurso(n):
    s=limpiar(); mundo((.12,.15,.2),.8); luz((-2.6,3,4),420,2,(1,1,1)); luz((3,-2.4,2.4),170,1.2,(.5,.75,1)); luz((0,4,1.5),120,1,(1,.9,.8))
    P={}
    P['vida']=[(16*math.sin(t)**3/17,(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t)+2.5)/17) for t in [2*math.pi*k/72 for k in range(72)]]
    P['estres']=[(.22,.95),(-.62,-.12),(-.08,-.12),(-.26,-.95),(.62,.20),(.08,.20)]
    P['esperanza']=[((.98 if k%2==0 else .34)*math.sin(math.pi*k/4),(.98 if k%2==0 else .34)*math.cos(math.pi*k/4)) for k in range(8)]
    P['armadura']=[(0,.95),(.72,.68),(.76,.05)]+[(.76*math.cos(t)*1.0,-.0-.95*math.sin(t)) for t in [math.pi*k/24 for k in range(2,12)]]+[(0,-.96)]
    e=P['armadura']; P['armadura']=e+[(-x,y) for x,y in e[-2:0:-1]]
    col={'vida':((.75,.02,.05),(1,.05,.08)),'estres':((.02,.22,.75),(.05,.45,1)),'esperanza':((.85,.33,.02),(1,.45,.03)),'armadura':((.55,.63,.72),None)}[n]
    m=mat('c',col[0],1 if n=='armadura' else .35,.2,col[1],.55 if col[1] else 0,coat=1); forma(m,P[n],.34,(0,0,0),.15,6)
    if n=='armadura': forma(mat('o',(.10,.14,.2),.9,.3,coat=1),[(x*.62,y*.62+.01) for x,y in P[n]],.10,(0,0,.17),.05,4)
    camara((0,-.5,6),orto=2.15); sacar(f'/home/claude/render/pz/r-{n}.png',96)
def remache():
    s=limpiar(); luces(); torno(mat('a',(.5,.56,.62),1,.22),[(1,-.1),(1,.12),(.9,.22),(.66,.22),(.58,.08),(.58,-.1)]); cil(mat('l',(0,0,0),0,.4,CIAN,2.6,coat=1),(0,0,.05),.58,.12,.05); camara((0,0,6),orto=2.2); sacar('/home/claude/render/pz/remache.png',64)
import os; os.makedirs('/home/claude/render/pz',exist_ok=True)
aro('aro',False,320); aro('aro-grande',True,640); remache()
for n in('vida','estres','esperanza','armadura'): recurso(n)
