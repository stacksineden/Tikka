#!/usr/bin/env python3
"""Render a beat-cut edit from a shot list (edit.json) with ffmpeg only.

Usage:  python3 render.py [edit.json] [--only ID,ID] [--out name.mp4]

Each shot: a source and in-point, a length in beats, an optional speed,
a slow zoom from zoom[0] to zoom[1] around center (x, y as 0..1 of the frame),
a grade, and small extras (lift for dark shots, blur, fade_out).
Cards: "logo" (the brand beat, music drops out) and "logo-wipe" (the ending).
"""
import json, math, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[1:]
edit_path = next((a for a in args if a.endswith(".json")), os.path.join(HERE, "edit.json"))
only = None
out_name = None
if "--only" in args:
    only = set(args[args.index("--only") + 1].split(","))
if "--out" in args:
    out_name = args[args.index("--out") + 1]

E = json.load(open(edit_path))
W, H = E["size"]
FPS = E["fps"]
BEAT = 60.0 / E["bpm"]
WORK = os.path.join(HERE, "build")
os.makedirs(WORK, exist_ok=True)
SS = 2  # supersample before zoompan so slow zooms don't jitter


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(" ".join(cmd))
        print(r.stderr[-3000:])
        sys.exit(1)


def frames(shot):
    return int(round(shot["beats"] * BEAT * FPS))


def zoom_filter(z0, z1, cx, cy, n):
    # ease in-out over the shot; x/y keep the view inside the frame
    p = f"(on/{max(n - 1, 1)})"
    e = f"((1-cos(PI*{p}))/2)"
    z = f"({z0}+({z1}-{z0})*{e})"
    x = f"max(0,min(iw-iw/zoom,{cx}*iw-iw/zoom/2))"
    y = f"max(0,min(ih-ih/zoom,{cy}*ih-ih/zoom/2))"
    return (f"scale={W*SS}:{H*SS}:flags=lanczos,"
            f"zoompan=z='{z}':x='{x}':y='{y}':d=1:s={W}x{H}:fps={FPS}")


ENC = ["-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p",
       "-r", str(FPS), "-video_track_timescale", "15360", "-an"]


def render_clip(i, s):
    n = frames(s)
    dur = n / FPS
    speed = s.get("speed", 1.0)
    src = E["sources"][s["src"]]
    vf = ["setpts=PTS-STARTPTS"]
    if speed != 1.0:
        vf += [f"setpts=PTS/{speed}", f"framerate=fps={FPS}"]
    else:
        vf += [f"fps={FPS}"]
    vf.append(E["grades"][s.get("grade", "main")])
    if s.get("lift"):
        L = s["lift"]
        vf.append(f"eq=gamma={1 + L * 2.5:.3f}:brightness={L * 0.15:.3f}")
    z0, z1 = s.get("zoom", [1.0, 1.0])
    cx, cy = s.get("center", [0.5, 0.5])
    vf.append(zoom_filter(z0, z1, cx, cy, n))
    if s.get("blur"):
        vf.append(f"gblur=sigma={s['blur']}")
    vf.append(E["finish"])
    if s.get("fade_out"):
        f = s["fade_out"]
        vf.append(f"fade=t=out:st={dur - f:.3f}:d={f}")
    out = os.path.join(WORK, f"{i:02d}_{s['id']}.mp4")
    run(["ffmpeg", "-v", "error", "-y", "-ss", f"{s['in']:.3f}", "-t", f"{dur * speed + 0.5:.3f}",
         "-i", src, "-vf", ",".join(vf), "-frames:v", str(n)] + ENC + [out])
    return out


def render_card(i, s):
    n = frames(s)
    dur = n / FPS
    logo = os.path.join(HERE, E["logo"])
    out = os.path.join(WORK, f"{i:02d}_{s['id']}.mp4")
    if s["card"] == "logo":
        vf = zoom_filter(1.05, 1.0, 0.5, 0.5, n) + ",fade=t=in:st=0:d=0.12"
        run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-framerate", str(FPS), "-i", logo,
             "-vf", vf, "-frames:v", str(n)] + ENC + [out])
    else:  # logo-wipe: a soft-edged black panel slides off to the right, revealing the logo
        reveal = 1.3
        edge = 160
        fc = (f"[0]{zoom_filter(1.0, 1.03, 0.5, 0.5, n)}[l];"
              f"color=black:s={W + edge}x{H}:r={FPS},format=rgba,"
              f"geq=r=0:g=0:b=0:a='if(lt(X,{edge}),255*X/{edge},255)'[m];"
              f"[l][m]overlay=x='-{edge}+({W + edge})*min(1,(1-cos(PI*min(1,t/{reveal})))/2)':y=0:shortest=1,"
              f"fade=t=out:st={dur - 0.4:.3f}:d=0.4,format=yuv420p")
        run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-framerate", str(FPS), "-i", logo,
             "-filter_complex", fc, "-frames:v", str(n)] + ENC + [out])
    return out


def temp_beat(total, mutes, hits):
    """A placeholder 120 BPM beat in pure code: kick, clap, hat, a soft pad.
    Silent during mutes; a low boom at each hit."""
    b = BEAT
    T = f"mod(t,{b})"
    kick = f"sin(2*PI*(45+110*exp(-{T}*28))*{T})*exp(-{T}*7)*0.75"
    clap = f"(random(1)*2-1)*exp(-mod(t+{b},{2 * b})*22)*0.18"
    hat = f"(random(0)*2-1)*exp(-mod(t+{b / 2},{b})*50)*0.08"
    pad = "0.035*(sin(2*PI*110*t)+sin(2*PI*130.8*t)+sin(2*PI*164.8*t))*(0.8+0.2*sin(2*PI*0.25*t))"
    gate = "*".join([f"(1-between(t,{a:.3f},{c - 0.01:.3f}))" for a, c in mutes]) or "1"
    boom = "+".join([f"gte(t,{h:.3f})*sin(2*PI*38*(t-{h:.3f}))*exp(-(t-{h:.3f})*2.5)*0.7" for h in hits]) or "0"
    expr = f"(({kick})+({clap})+({hat})+({pad}))*{gate}+({boom})"
    out = os.path.join(WORK, "temp-beat.wav")
    run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",
         f"aevalsrc=exprs='{expr}|{expr}':s=44100:d={total:.3f}",
         "-af", f"alimiter=limit=0.9,afade=t=out:st={total - 2.5:.3f}:d=2.5", out])
    return out


parts, t, mutes, hits = [], 0.0, [], []
for i, s in enumerate(E["shots"]):
    d = frames(s) / FPS
    if s.get("mute"):
        mutes.append((t, t + d))
        hits.append(t + d)
    path = os.path.join(WORK, f"{i:02d}_{s['id']}.mp4")
    if only is None or s["id"] in only or not os.path.exists(path):
        print(f"{t:6.2f}s  {s['id']}")
        path = render_card(i, s) if "card" in s else render_clip(i, s)
    parts.append(path)
    t += d

total = t
audio = E.get("music")
if not audio:
    audio = temp_beat(total, mutes, hits)
lst = os.path.join(WORK, "list.txt")
with open(lst, "w") as f:
    for p in parts:
        f.write(f"file '{p}'\n")
out = os.path.join(HERE, out_name or f"{E['name']}.mp4")
run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-i", audio,
     "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "slow", "-crf", "20",
     "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "192k",
     "-shortest", out])
print(f"done: {out}  ({total:.1f}s)")
