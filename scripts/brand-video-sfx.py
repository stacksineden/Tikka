# Synthesised sound effects for the brand video (app/dev/brand-video), mixed to its timeline. No licences.
# Usage: python3 scripts/brand-video-sfx.py sfx.wav   (needs numpy). Cue times match the page; change both together.
import numpy as np, wave, sys
SR=48000; L=59.0
rng=np.random.default_rng(7)
t_=lambda d: np.arange(int(SR*d))/SR
def env(n,a=0.005,r=None,curve=4):
    t=np.arange(n)/SR; d=n/SR
    e=np.minimum(1,t/max(a,1e-4)); 
    e*=np.exp(-curve*t/d) if r is None else np.clip(1-(t-(d-r))/r,0,1)**2
    return e
def lp(x,k):  # simple moving-average low-pass
    if k<=1: return x
    return np.convolve(x,np.ones(k)/k,'same')
def pop(f=900):
    t=t_(0.09); fr=f*(1+1.6*np.exp(-t*60)); ph=2*np.pi*np.cumsum(fr)/SR
    return np.sin(ph)*env(len(t),0.002,curve=9)*0.55
def tap():
    t=t_(0.05); return (np.sin(2*np.pi*1800*t)*0.3+rng.normal(0,1,len(t))*0.15)*env(len(t),0.001,curve=14)
def tick():
    t=t_(0.03); return np.sin(2*np.pi*3200*t)*env(len(t),0.0005,curve=18)*0.35
def whoosh(d=0.6,up=False):
    n=int(SR*d); x=rng.normal(0,1,n)
    out=np.zeros(n); seg=n//24
    for i in range(24):
        k=int(40-34*(i/23)) if up else int(6+30*abs(i/23-0.5)*2)
        a=i*seg; b=n if i==23 else (i+1)*seg
        out[a:b]=lp(x,max(2,k))[a:b]
    t=np.arange(n)/n; e=np.sin(np.pi*t)**2
    return out*e*0.6
def rip():
    d=0.32; n=int(SR*d); x=rng.normal(0,1,n)
    crackle=(rng.random(n)<0.04)*rng.normal(0,1,n)*2
    y=lp(x,3)+crackle; t=np.arange(n)/n
    return y*np.clip(t*12,0,1)*np.exp(-t*2.5)*0.35
def bell(freqs,d=1.2,amp=0.35,curve=3.5):
    t=t_(d); y=sum(np.sin(2*np.pi*f*t)*w for f,w in freqs)
    return y*env(len(t),0.003,curve=curve)*amp
def ding(): return bell([(1318,1),(2637,0.35),(3951,0.12)],1.3,0.3)
def chime(): # success: two rising notes
    a=bell([(784,1),(1568,0.3)],0.7,0.28); b=bell([(1175,1),(2350,0.3)],1.1,0.28)
    out=np.zeros(int(SR*1.4)); out[:len(a)]+=a; o=int(SR*0.13); out[o:o+len(b)]+=b; return out
def door():
    a=bell([(988,1),(1976,0.25)],0.9,0.22); b=bell([(784,1),(1568,0.25)],1.2,0.22)
    out=np.zeros(int(SR*1.5)); out[:len(a)]+=a; o=int(SR*0.22); out[o:o+len(b)]+=b; return out
def sparkle():
    out=np.zeros(int(SR*1.0))
    for i in range(9):
        f=2400+rng.random()*2600; s=bell([(f,1)],0.35,0.09,6); o=int(SR*i*0.07); out[o:o+len(s)]+=s
    return out
def thud():
    t=t_(0.35); fr=110*(1+np.exp(-t*30)); return np.sin(2*np.pi*np.cumsum(fr)/SR)*env(len(t),0.002,curve=8)*0.5
def kaching():
    c=np.zeros(int(SR*1.3))
    cl=(rng.normal(0,1,int(SR*0.05))*env(int(SR*0.05),0.001,curve=12))*0.3; c[:len(cl)]+=cl
    b=bell([(2093,1),(3136,0.6),(4186,0.3)],1.1,0.26,3); o=int(SR*0.06); c[o:o+len(b)]+=b; return c
def swell(d=1.6):
    t=t_(d); y=sum(np.sin(2*np.pi*f*t) for f in (262,330,392,523))/4
    e=np.sin(np.pi*np.clip(t/d,0,1))**1.5; return y*e*0.16
def rattle():
    out=np.zeros(int(SR*0.45))
    for i in range(6):
        s=tap()*0.6; o=int(SR*i*0.07); out[o:o+len(s)]+=s
    return out

def stamp():  # a rubber stamp: a low thump with a slap on top
    t=t_(0.25); body=np.sin(2*np.pi*np.cumsum(70*(1+np.exp(-t*40)))/SR)*env(len(t),0.001,curve=10)*0.7
    slap=rng.normal(0,1,len(t))*env(len(t),0.0005,curve=40)*0.35; return body+slap
def clock():  # a heavy clock tick
    t=t_(0.06); return (np.sin(2*np.pi*1100*t)+0.5*np.sin(2*np.pi*2300*t))*env(len(t),0.0005,curve=22)*0.32
def drone(d):  # a low uneasy hum under the hook
    t=t_(d); y=np.sin(2*np.pi*55*t)+0.6*np.sin(2*np.pi*82.4*t)+0.3*np.sin(2*np.pi*58*t)
    e=np.clip(t/0.8,0,1)*np.clip((d-t)/0.6,0,1); return y*e*0.10
def buzz():  # a phone buzz for each money leak
    t=t_(0.28); return np.sin(2*np.pi*180*t)*(0.6+0.4*np.sign(np.sin(2*np.pi*28*t)))*env(len(t),0.01,r=0.06)*0.22
def sad():  # two falling notes
    a=bell([(523,1),(1046,0.2)],0.5,0.2); b=bell([(392,1),(784,0.2)],0.9,0.2)
    out=np.zeros(int(SR*1.2)); out[:len(a)]+=a; o=int(SR*0.2); out[o:o+len(b)]+=b; return out

cues=[]
add=lambda at,snd,g=1.0: cues.append((at,snd,g))
# 0–6.6 rent doesn't care: hum, bills stamped DUE, the clock runs
add(0,drone(6.6),1.0)
for i in range(3): add(1.8+i*0.6,whoosh(0.25),0.4); add(1.98+i*0.6,stamp())
add(3.8,pop(700),0.6)
for i in range(6): add(3.9+i*0.32,clock())
add(4.6,thud(),0.7)
# 6.6–10.6 views, nobody comes
add(6.55,whoosh(0.5),0.5)
for i,a in enumerate((6.9,7.25,7.6,7.95)): add(a,pop(850+i*120),0.8)
add(9.1,thud(),0.8)
# 10.6–16 the money that leaks
for a in (11.0,12.4,13.8): add(a,buzz()); add(a+0.05,pop(1000),0.5)
add(14.6,sad(),0.9)
# 16–18.6 the turn
add(15.85,whoosh(0.6,up=True),0.9); add(16.05,ding()); add(16.4,sparkle(),0.6)
# chapter 1
add(18.4,whoosh(0.5),0.7); add(18.65,tap(),0.8)
# share the drop
add(19.85,whoosh(0.5),0.6); add(20.5,pop(1100),0.8); add(20.8,whoosh(0.6,up=True),0.7)
for i in range(4): add(21.3+i*0.13,pop(900+i*150),0.8)
# claim on WhatsApp: rattle, rip, sparkle, message
add(24.15,whoosh(0.5),0.6); add(24.8,rattle(),0.9); add(25.3,rip()); add(25.65,sparkle()); add(26.0,chime(),0.7); add(27.6,ding(),0.9)
# they walk in; names and numbers
add(29.05,door())
for i in range(3): add(30.45+i*0.15,pop(1000+i*80),0.6)
# proof
add(33.3,pop(1100),0.8); add(33.7,pop(1250),0.8); add(34.2,kaching())
# chapter 2
add(36.4,whoosh(0.5),0.7); add(36.65,tap(),0.8)
# booking: taps and slides
add(37.85,whoosh(0.5),0.5)
for a in (39.2,40.2,40.7,42.5): add(a-0.05,tap())
for a in (39.5,41.0,42.8): add(a,whoosh(0.35),0.4)
add(42.85,chime())
# Today: the deposit lands
add(44.55,whoosh(0.5),0.5); add(45.05,kaching())
# chapter 3
add(48.0,whoosh(0.5),0.7); add(48.25,tap(),0.8)
# loyalty card
add(49.35,whoosh(0.5),0.5)
for i in range(4): add(49.9+i*0.22,pop(1000+i*140),0.6)
add(50.8,sparkle(),0.6)
# more people in
add(52.75,whoosh(0.5),0.6)
for i in range(5): add(53.0+i*0.12,pop(1100+i*90),0.7)
add(53.3,swell(2.0),0.8)
# end card
add(55.3,whoosh(0.5,up=True),0.6); add(55.45,ding()); add(56.4,swell(2.4),0.8); add(56.9,pop(1300),0.6)

mix=np.zeros(int(SR*L))
for at,s,g in cues:
    o=int(at*SR); s=s[:len(mix)-o]; mix[o:o+len(s)]+=s*g
peak=np.abs(mix).max(); mix=mix/peak*0.7
st=np.stack([mix,mix],1)
with wave.open(sys.argv[1],'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st*32767).astype(np.int16).tobytes())
print("cues",len(cues),"peak",peak)
