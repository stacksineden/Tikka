#!/usr/bin/env python3
"""A premium edit with designed transitions, ffmpeg only.

Usage:  python3 premium.py [premium.json] [--only ID,ID] [--out name.mp4]

Transitions ("next" on each shot):
  cut          hard cut
  lightwipe    the next shot shows through the brightest parts first (dress, bulbs, skin highlights), with a glow on the edge
  goldflash    a warm gold flash that hides the cut at its peak
  zoomin, smoothleft, fade, ...   any ffmpeg xfade transition by name
Shots can have speed, a speed ramp, a slow zoom, letterbox bars, or be a split screen.
The end card is the last frame, blurred and darkened, with the logo writing on.
"""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[1:]
edit_path = next((a for a in args if a.endswith(".json")), os.path.join(HERE, "premium.json"))
only = set(args[args.index("--only") + 1].split(",")) if "--only" in args else None
out_name = args[args.index("--out") + 1] if "--out" in args else None

E = json.load(open(edit_path))
W, H = E["size"]
FPS = E["fps"]
SRC = E["source"]
WORK = os.path.join(HERE, "build-premium")
os.makedirs(WORK, exist_ok=True)
SS = 2

ENC = ["-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p",
       "-r", str(FPS), "-video_track_timescale", "15360", "-an"]

# Custom transitions work in yuv420p: plane 0 is brightness, planes 1-2 colour.
# No st()/ld(): xfade runs in slices on several threads and shared registers garble the picture.
LW_M = "clip(((B-16)/219-(1.12-1.4*(1-P)))*255/38,0,1)"
GF_F = "(0.92*exp(-pow(((1-P)-0.5)*4.5,2)))"
CUSTOM = {
    # brightness: the bright parts of B (dress, bulbs, highlights) cross first, with a glow on the edge;
    # colour follows with a smooth crossfade
    "lightwipe": f"if(eq(PLANE,0),A*(1-{LW_M})+B*{LW_M}+70*{LW_M}*(1-{LW_M}),"
                 f"A*(1-clip(((1-P)-0.15)/0.7,0,1))+B*clip(((1-P)-0.15)/0.7,0,1))",
    # a warm gold flash (Y 205, Cb 95, Cr 150) that hides the cut at its peak
    "goldflash": f"if(lt(1-P,0.5),A,B)*(1-{GF_F})+if(eq(PLANE,0),205,if(eq(PLANE,1),95,150))*{GF_F}",
}


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(" ".join(cmd)[:4000])
        print(r.stderr[-3000:])
        sys.exit(1)


def ease(x):
    return f"((1-cos(PI*{x}))/2)"


def zoom_filter(z0, z1, cx, cy, n, w=W, h=H, iw=W, ih=H):
    p = f"(on/{max(n - 1, 1)})"
    z = f"({z0}+({z1}-{z0})*{ease(p)})"
    x = f"max(0,min(iw-iw/zoom,{cx}*iw-iw/zoom/2))"
    y = f"max(0,min(ih-ih/zoom,{cy}*ih-ih/zoom/2))"
    return (f"scale={iw * SS}:{ih * SS}:flags=lanczos,"
            f"zoompan=z='{z}':x='{x}':y='{y}':d=1:s={w}x{h}:fps={FPS}")


def timing(s, dur):
    """Return (source seconds needed, list of time filters)."""
    if "ramp" in s:
        a, sp, mode = s["ramp"]
        if mode == "slow-first":
            need = a * sp + (dur - a)
            pts = f"if(lt(T,{a * sp}),T/{sp},{a}+(T-{a * sp}))"
        else:
            need = a + (dur - a) * sp
            pts = f"if(lt(T,{a}),T,{a}+(T-{a})/{sp})"
        return need, ["setpts=PTS-STARTPTS", f"setpts='({pts})/TB'", f"framerate=fps={FPS}"]
    sp = s.get("speed", 1.0)
    if sp != 1.0:
        return dur * sp, ["setpts=PTS-STARTPTS", f"setpts=PTS/{sp}", f"framerate=fps={FPS}"]
    return dur, ["setpts=PTS-STARTPTS", f"fps={FPS}"]


def bars_graph(label_in, bars, label_out):
    """Letterbox bars as two black panels; animated ones slide out of frame."""
    if isinstance(bars, (int, float)):
        hb = str(bars)
        hexpr = hb
    else:
        f, to, st, ln = bars
        hb = str(max(f, to))
        hexpr = f"({f}+({to}-{f})*{ease(f'clip((t-{st})/{ln},0,1)')})"
    return (f"color=black:s={W}x{hb}:r={FPS}[bt];color=black:s={W}x{hb}:r={FPS}[bb];"
            f"[{label_in}][bt]overlay=x=0:y='-({hb}-{hexpr})':shortest=1[bx];"
            f"[bx][bb]overlay=x=0:y='H-{hexpr}':shortest=1[{label_out}]")


def render_shot(i, s):
    n = int(round(s["dur"] * FPS))
    out = os.path.join(WORK, f"{i:02d}_{s['id']}.mp4")
    need, tf = timing(s, s["dur"])
    z0, z1 = s.get("zoom", [1, 1])
    cx, cy = s.get("center", [0.5, 0.5])
    chain = ",".join(tf + [E["grade"], zoom_filter(z0, z1, cx, cy, n), E["finish"]])
    if "bars" in s:
        fc = f"[0]{chain}[v];" + bars_graph("v", s["bars"], "o")
        run(["ffmpeg", "-v", "error", "-y", "-ss", f"{s['in']:.3f}", "-t", f"{need + 0.5:.3f}", "-i", SRC,
             "-filter_complex", fc, "-map", "[o]", "-frames:v", str(n)] + ENC + [out])
    else:
        run(["ffmpeg", "-v", "error", "-y", "-ss", f"{s['in']:.3f}", "-t", f"{need + 0.5:.3f}", "-i", SRC,
             "-vf", chain, "-frames:v", str(n)] + ENC + [out])
    return out


def render_split(i, s):
    """Two tall strips side by side; the left drops in from the top, the right rises from the bottom."""
    n = int(round(s["dur"] * FPS))
    out = os.path.join(WORK, f"{i:02d}_{s['id']}.mp4")
    gap = 8
    sw = (W - gap) // 2
    ins, parts = [], []
    for k, h in enumerate(s["split"]):
        need, tf = timing(h, s["dur"])
        x0 = f"max(0,min({W}-{sw},{h['center'][0]}*{W}-{sw}/2))"
        z0, z1 = h["zoom"]
        parts.append(f"[{k}]" + ",".join(tf + [E["grade"], f"crop={sw}:{H}:'{x0}':0",
                     zoom_filter(z0, z1, 0.5, h["center"][1], n, sw, H, sw, H), E["finish"]]) + f"[h{k}]")
        ins += ["-ss", f"{h['in']:.3f}", "-t", f"{need + 0.5:.3f}", "-i", SRC]
    slide = f"(0.45+0.55*{ease('clip(t/0.4,0,1)')})"  # start partly in, so there is no black frame
    fc = ";".join(parts) + (f";color=black:s={W}x{H}:r={FPS}[bg];"
                            f"[bg][h0]overlay=x=0:y='-H*(1-{slide})':shortest=1[l];"
                            f"[l][h1]overlay=x={sw + gap}:y='H*(1-{slide})':shortest=1[o]")
    run(["ffmpeg", "-v", "error", "-y"] + ins + ["-filter_complex", fc, "-map", "[o]",
                                                "-frames:v", str(n)] + ENC + [out])
    return out


def render_end(i, s, prev_path):
    """Last frame of the previous shot, blurred and darkened, with the logo writing on (screen blend)."""
    n = int(round(s["dur"] * FPS))
    dur = n / FPS
    still = os.path.join(WORK, "last-frame.png")
    run(["ffmpeg", "-v", "error", "-y", "-sseof", "-0.05", "-i", prev_path, "-frames:v", "1", "-update", "1", still])
    out = os.path.join(WORK, f"{i:02d}_{s['id']}.mp4")
    logo = os.path.join(HERE, E["logo"])
    edge, start, reveal = 160, 0.55, 1.3
    wipe = ease(f"clip((t-{start})/{reveal},0,1)")
    fc = (f"[0]gblur=sigma=28,eq=brightness=-0.16:saturation=0.85,{zoom_filter(1.04, 1.10, 0.5, 0.4, n)},"
          f"format=gbrp[bg];"
          f"[1]scale={W}:{H},fps={FPS}[lg];"
          f"color=black:s={W + edge}x{H}:r={FPS},format=rgba,geq=r=0:g=0:b=0:a='if(lt(X,{edge}),255*X/{edge},255)'[m];"
          f"[lg][m]overlay=x='-{edge}+({W + edge})*{wipe}':y=0:shortest=1,format=gbrp[lw];"
          f"[bg][lw]blend=all_mode=screen:shortest=1,format=yuv420p,"
          f"fade=t=out:st={dur - 0.5:.3f}:d=0.5[o]")
    run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-framerate", str(FPS), "-i", still,
         "-loop", "1", "-framerate", str(FPS), "-i", logo,
         "-filter_complex", fc, "-map", "[o]", "-frames:v", str(n)] + ENC + [out])
    return out


def temp_beat(total, hits):
    b = 0.5
    T = f"mod(t,{b})"
    kick = f"sin(2*PI*(45+110*exp(-{T}*28))*{T})*exp(-{T}*7)*0.75"
    clap = f"(random(1)*2-1)*exp(-mod(t+{b},{2 * b})*22)*0.18"
    hat = f"(random(0)*2-1)*exp(-mod(t+{b / 2},{b})*50)*0.08"
    pad = "0.035*(sin(2*PI*110*t)+sin(2*PI*130.8*t)+sin(2*PI*164.8*t))*(0.8+0.2*sin(2*PI*0.25*t))"
    intro = "min(1,t/2)"  # the drums come in over the letterboxed opening
    boom = "+".join([f"gte(t,{h:.3f})*sin(2*PI*38*(t-{h:.3f}))*exp(-(t-{h:.3f})*2.5)*0.7" for h in hits]) or "0"
    expr = f"(({kick})+({clap})+({hat}))*{intro}+({pad})+({boom})"
    out = os.path.join(WORK, "temp-beat.wav")
    run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"aevalsrc=exprs='{expr}|{expr}':s=44100:d={total:.3f}",
         "-af", f"alimiter=limit=0.9,afade=t=out:st={total - 2:.3f}:d=2", out])
    return out


# 1. shots
paths = []
for i, s in enumerate(E["shots"]):
    path = os.path.join(WORK, f"{i:02d}_{s['id']}.mp4")
    if only is None or s["id"] in only or not os.path.exists(path):
        print(f"render {s['id']}")
        if s.get("end"):
            path = render_end(i, s, paths[-1])
        elif "split" in s:
            path = render_split(i, s)
        else:
            path = render_shot(i, s)
    paths.append(path)

# 2. join with transitions
ins, fc = [], []
for i, p in enumerate(paths):
    ins += ["-i", p]
    fc.append(f"[{i}]fps={FPS},settb=1/{FPS},format=yuv420p[s{i}]")
length = E["shots"][0]["dur"]
prev = "s0"
hits = []
for i in range(1, len(paths)):
    tr = E["shots"][i - 1].get("next", ["cut"])
    cur = f"s{i}"
    lab = f"v{i}"
    d_i = int(round(E["shots"][i]["dur"] * FPS)) / FPS
    if tr[0] == "cut":
        fc.append(f"[{prev}][{cur}]concat=n=2:v=1:a=0,fps={FPS},settb=1/{FPS}[{lab}]")
        start = length
        length += d_i
    else:
        d = tr[1]
        off = length - d
        if tr[0] in CUSTOM:
            x = f"xfade=transition=custom:expr='{CUSTOM[tr[0]]}':duration={d}:offset={off:.3f}"
        else:
            x = f"xfade=transition={tr[0]}:duration={d}:offset={off:.3f}"
        fc.append(f"[{prev}][{cur}]{x}[{lab}]")
        start = off + d / 2
        length = off + d_i
    print(f"{start:6.2f}s  -> {E['shots'][i]['id']}  ({tr[0]})")
    if E["shots"][i].get("hit"):
        hits.append(start)
    prev = lab
fc.append(f"[{prev}]format=yuv420p[out]")

audio = E.get("music") or temp_beat(length, hits)
out = os.path.join(HERE, out_name or f"{E['name']}.mp4")
run(["ffmpeg", "-v", "error", "-y"] + ins + ["-i", audio, "-filter_complex", ";".join(fc),
     "-map", "[out]", "-map", f"{len(paths)}:a", "-c:v", "libx264", "-preset", "slow", "-crf", "20",
     "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "192k", "-shortest", out])
print(f"done: {out}  ({length:.1f}s)")
