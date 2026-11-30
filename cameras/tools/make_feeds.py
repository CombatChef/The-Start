"""Builds the camera feeds into cameras/js/feeds.js.

    pip install numpy opencv-python-headless pillow   (and ffmpeg)
    python3 cameras/tools/make_feeds.py

From cameras/assets/video/ (the videos of the house aren't in the repo: put them there first),
one phone video per room, panning across it. Each becomes one wide still of the room (the
middle of each frame, laid side by side where the phone was pointing), graded the same night
grey, brought to about the same brightness (the bathroom down, the dark rooms up), and cut to a
band 1080 high and wider than the screen, for the camera to sweep across.
"""
import base64
import glob
import io
import json
import os
import shutil
import subprocess

import cv2
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
VIDEO = os.path.join(ROOT, 'assets', 'video')
BUILD = os.path.join(ROOT, 'build')

# The cameras, in order. `light`: how bright the middle of the room comes out (0..1); `band`:
# where the strip the camera sees sits, top to bottom (0..1, its middle); `view`: how much of the
# room's height it takes in (the more, the further out); `sweep`: how much wider than the screen
# it is (how far the camera turns); `gain`, all of it down (the bathroom's white tile, under its
# light, is much too bright). Where a room isn't wide enough for that, its edges carry on out,
# blurred, into the dark at the sides, as a wide lens's do; but never more than COVER of the
# picture is that.
CAMS = [
    dict(id='bedroom', name='BEDROOM', light=0.14, band=0.5, view=0.9, sweep=1.15),
    dict(id='bathroom', name='BATHROOM', light=0.1, gain=0.6, band=0.52, view=0.85, sweep=1.12),
    dict(id='back_room', name='BACK ROOM', light=0.13, band=0.4, view=0.8, sweep=1.1),
    dict(id='stairs', name='STAIRS', light=0.13, band=0.42, view=0.8, sweep=1.1),
    dict(id='living_room', name='LIVING ROOM', light=0.11, gain=0.85, band=0.5, view=0.85, sweep=1.12),
    dict(id='kitchen', name='KITCHEN', light=0.13, gain=0.85, band=0.5, view=0.85, sweep=1.12),
    dict(id='back_door', name='BACK DOOR', light=0.12, band=0.45, view=0.85, sweep=1.15),
]
COVER = 0.3  # (the most of its width the blurred edges may take)
OUT_H = 1080


def frames(cam):
    """The video's frames, 12 a second, at full size (upright)."""
    d = os.path.join(BUILD, 'frames', cam['id'])
    shutil.rmtree(d, ignore_errors=True)
    os.makedirs(d)
    subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(VIDEO, cam['id'] + '.mp4'), '-vf', 'fps=12', '-q:v', '2',
                    os.path.join(d, '%03d.jpg')], check=True)
    return [cv2.imread(f) for f in sorted(glob.glob(d + '/*.jpg'))]


def mosaic(fr):
    """The pan as one still: how far the phone turned between frames (phase correlation, on
    small, lifted copies), then a few frames, their middles spread along the room, each
    covering the stretch nearest it, blended into the next."""
    h, w = fr[0].shape[:2]
    S = 0.25

    def small(im):
        g = cv2.cvtColor(cv2.resize(im, None, fx=S, fy=S, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32)
        return cv2.GaussianBlur((g / 255) ** 0.5, (3, 3), 0)

    sm = [small(f) for f in fr]
    win = cv2.createHanningWindow(sm[0].shape[::-1], cv2.CV_32F)
    pos = [(0.0, 0.0)]
    for a, b in zip(sm, sm[1:]):
        (dx, dy), _ = cv2.phaseCorrelate(a, b, win)
        pos.append((pos[-1][0] - dx / S, pos[-1][1] - dy / S))
    pos = np.array(pos)
    xs, ys = pos[:, 0], pos[:, 1]
    x0, y0 = xs.min(), ys.min()
    W = int(round(xs.max() - x0 + w))
    top = int(np.ceil(ys.max() - y0))
    H = h - top
    cx = xs - x0 + w / 2
    SPACING, FEATHER = 70, 40
    order = np.argsort(cx)
    keep = []
    for i in order:
        if not keep or cx[i] - cx[keep[-1]] >= SPACING:
            keep.append(i)
    keep = sorted(set(keep) | {order[0], order[-1]}, key=lambda i: cx[i])
    acc = np.zeros((H, W, 3), np.float32)
    wt = np.zeros((1, W, 1), np.float32)
    cols = np.arange(W, dtype=np.float32)
    centres = [cx[i] for i in keep]
    for j, i in enumerate(keep):
        lo = -1e9 if j == 0 else (centres[j - 1] + centres[j]) / 2
        hi = 1e9 if j == len(keep) - 1 else (centres[j] + centres[j + 1]) / 2
        left = int(round(xs[i] - x0))
        fy = int(round(top - (ys[i] - y0)))
        m = np.clip(np.minimum(cols - lo, hi - cols) / FEATHER + 0.5, 0, 1) * ((cols >= left) & (cols < left + w))
        a0, a1 = max(0, left), min(W, left + w)
        acc[:, a0:a1] += fr[i][fy:fy + H, a0 - left:a1 - left].astype(np.float32) * m[None, a0:a1, None]
        wt[0, :, 0] += m
    return cv2.cvtColor((acc / np.maximum(wt, 1e-3)).clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2RGB)


def grade(rgb, cam):
    """The night grey of the cameras: most of the colour gone, a little cold; every room brought
    to about the same middle brightness (a curve, so the lights don't blow out), soft contrast."""
    a = rgb.astype(np.float32) / 255
    lum = a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    mid = max(1e-3, float(np.median(lum)))
    g = np.clip(np.log(cam['light']) / np.log(mid), 0.45, 3.0)
    a = np.clip(a, 1e-4, 1) ** g
    lum = (a @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    a = a * 0.3 + lum * 0.7
    a = a * np.array([0.93, 1.0, 0.97], np.float32) * cam.get('gain', 1)
    a = 0.012 + a * 0.9  # (blacks a touch up, whites a touch down: a camera's)
    return (np.clip(a, 0, 1) * 255).astype(np.uint8)


def band(img, cam):
    """The strip the camera sees, `view` of the room's height, brought to 1080 high and `sweep`
    times as wide as the screen's 16:9: the room in the middle, and where it's too narrow for
    that, its own edges carried on out either side, blurred more and more and going dark."""
    H, W = img.shape[:2]
    need = 16 / 9 * cam['sweep']  # (width to height)
    bh = int(min(cam['view'] * H, W / (need * (1 - COVER))))
    y = int(np.clip(cam['band'] * H - bh / 2, 0, H - bh))
    cut = img[y:y + bh].astype(np.float32)
    want = int(round(bh * need))
    pad = max(0, (want - W) // 2)
    if pad:
        out = np.zeros((bh, W + pad * 2, 3), np.float32)
        out[:, pad:pad + W] = cut
        for side in (0, 1):
            edge = cut[:, :160] if side == 0 else cut[:, -160:]
            ext = cv2.resize(edge[:, ::-1], (pad, bh), interpolation=cv2.INTER_LINEAR)  # (the edge, mirrored, stretched)
            ext = cv2.GaussianBlur(ext, (0, 0), 28)
            t = np.linspace(0, 1, pad, dtype=np.float32)  # (0 at the room's edge, 1 at the screen's)
            ext = ext * (1 - 0.85 * t ** 0.8)[None, :, None]
            if side == 0:
                out[:, :pad] = ext[:, ::-1]
            else:
                out[:, pad + W:] = ext
        # the seams, softened
        blur = cv2.GaussianBlur(out, (0, 0), 10)
        for x in (pad, pad + W):
            m = np.clip(1 - np.abs(np.arange(out.shape[1]) - x) / 40, 0, 1)[None, :, None]
            out = out * (1 - m) + blur * m
        cut = out
    im = Image.fromarray(np.clip(cut, 0, 255).astype(np.uint8))
    return im.resize((round(im.width * OUT_H / bh), OUT_H), Image.LANCZOS)


def data_url(im):
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=84)
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()


if __name__ == '__main__':
    os.makedirs(BUILD, exist_ok=True)
    feeds = []
    for cam in CAMS:
        # (the still of each room, kept in build/ till its video changes: it takes a while)
        kept = os.path.join(BUILD, cam['id'] + '_room.png')
        video = os.path.join(VIDEO, cam['id'] + '.mp4')
        if os.path.exists(kept) and os.path.getmtime(kept) > os.path.getmtime(video):
            room = np.asarray(Image.open(kept))
        else:
            room = mosaic(frames(cam))
            Image.fromarray(room).save(kept)
        still = band(grade(room, cam), cam)
        still.save(os.path.join(BUILD, cam['id'] + '.jpg'), quality=90)
        feeds.append({'id': cam['id'], 'name': cam['name'], 'w': still.width, 'h': still.height, 'src': data_url(still)})
        print(f"{cam['name']:12} {still.width}x{still.height}")
    shutil.rmtree(os.path.join(BUILD, 'frames'), ignore_errors=True)
    with open(os.path.join(ROOT, 'js', 'feeds.js'), 'w') as f:
        f.write('// Generated by cameras/tools/make_feeds.py: each room, as the camera sees it.\n')
        f.write('window.CAM_FEEDS = ' + json.dumps(feeds) + ';\n')
    print('wrote cameras/js/feeds.js', f'({os.path.getsize(os.path.join(ROOT, "js", "feeds.js")) // 1024} KB)')
