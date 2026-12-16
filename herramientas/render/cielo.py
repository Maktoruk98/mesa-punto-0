import numpy as np,sys
from PIL import Image,ImageFilter
from scipy.ndimage import zoom,gaussian_filter
a=Image.open(sys.argv[1]).convert('RGBA'); W,H=a.size; r=np.random.default_rng(5)
def nub(ex,ey,o=6):
    t=np.zeros((H,W))
    for k in range(o):
        gy,gx=max(3,int(ey*2**k)),max(3,int(ex*2**k)); t+=zoom(r.random((gy,gx)),(H/gy,W/gx),order=3)[:H,:W]*.55**k
    return (t-t.min())/(t.max()-t.min())
y,x=np.mgrid[0:H,0:W]; y=y/H; x=x/W
arr=np.array(a).astype(float)/255; al=arr[...,3:]
hz=.56; alto=np.clip((hz-y)/hz,0,1)[...,None]
azul=np.array([.045,.085,.16]); med=np.array([.12,.21,.33]); cal=np.array([.78,.40,.20])
sky=med*(1-alto)**1.6+azul*(1-(1-alto)**1.6)
sky=sky+cal*(np.exp(-((x-.16)/.30)**2)*np.exp(-(alto[...,0]/.20)**1.3))[...,None]*.85+np.array([.10,.26,.42])*(np.exp(-((x-.70)/.26)**2)*np.exp(-(alto[...,0]/.42)**1.5))[...,None]*.55
n=nub(4,7); c=np.clip((n-.42)*2.6,0,1)[...,None]; borde=np.clip(gaussian_filter(n,6)-gaussian_filter(np.roll(n,14,0),6),-1,1)[...,None]
sky=sky*(1-.55*c)+c*(borde*np.array([.9,.62,.45])*np.exp(-((x-.2)/.5)**2)[...,None]*2.2+borde*np.array([.25,.45,.7])*1.5).clip(0)
im=arr[...,:3]*1.0; out=np.clip(sky*(1-al)+im*al,0,1) if False else np.clip(sky*(1-al)+im*al,0,1)
def blur(v,s): return np.stack([gaussian_filter(v[...,i],s) for i in range(3)],-1)
br=np.clip(out-.55,0,1)**1.2; f=W/1920
out=1-(1-out)*(1-np.clip(blur(br,5*f)*.8+blur(br,22*f)*1.1+blur(br,90*f)*1.2,0,1))
v=1-.42*np.clip(((x-.5)/.62)**2+((y-.45)/.75)**2-.25,0,1)[...,None]; out=out*v
out=np.clip(out,0,1); out=out*(1+.10*(out-.5)); out=np.clip(out+r.normal(0,.005,(H,W,1)),0,1)
Image.fromarray((out*255).astype('uint8')).save(sys.argv[2],quality=86)
