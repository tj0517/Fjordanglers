import sys, numpy as np
from PIL import Image, ImageFilter
src,out,W,H,blur=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]),float(sys.argv[5])
im=Image.open(src).convert('RGB')
r=max(W/im.width,H/im.height); im=im.resize((int(im.width*r)+1,int(im.height*r)+1),Image.LANCZOS)
l=(im.width-W)//2; t=(im.height-H)//2; im=im.crop((l,t,l+W,t+H)).filter(ImageFilter.GaussianBlur(blur))
a=np.asarray(im).astype(np.float32)/255
lum=(a@np.array([.299,.587,.114]))[...,None]
# map luminance to navy ramp: dark #071624 -> mid #0A2E4D -> light #4F6E8C
dark=np.array([7,22,36])/255; mid=np.array([10,46,77])/255; light=np.array([95,125,155])/255
lum=np.clip((lum-lum.min())/(np.percentile(lum,99)-lum.min()+1e-6),0,1)
tone=np.where(lum<.5, dark+(mid-dark)*(lum/.5), mid+(light-mid)*((lum-.5)/.5))
a=tone*.88+a*.12
x=np.linspace(0,1,W)[None,:,None]; alpha=.35-.2*x
a=a*(1-alpha)+dark*alpha
rng=np.random.default_rng(7); n=rng.normal(0,1,(H,W)).astype(np.float32)
n=np.asarray(Image.fromarray((n*40+128).clip(0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.6))).astype(np.float32)[...,None]/255
ov=np.where(a<.5,2*a*n,1-2*(1-a)*(1-n)); a=a*.6+ov*.4
Image.fromarray((a.clip(0,1)*255).astype(np.uint8)).save(out,quality=82,optimize=True,progressive=True)
