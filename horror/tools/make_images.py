"""Builds the fight's art into horror/js/images.js (run make_faces.py first, for the faces).

    pip install numpy opencv-python-headless pillow
    python3 horror/tools/make_images.py

From horror/assets/source/ (the photos aren't in the repo: put them there first):
  hallway.jpg               -> the background: the hallway at home, dimmed and warmed, in pixels
                               (the stage's own size, 320 x 400; the static is added live)
  hand_open.jpg, hand_fist.jpg
                            -> the hand, open (reaching) and clenched, cut out with the sleeve,
                               through the same filter and palette as the faces
  portrait_*.png            -> the faces (from make_faces.py), as they are
"""
import base64
import io
import json
import os

import cv2
import numpy as np
from PIL import Image

from make_faces import RAMP, KEEP, warm

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'assets', 'source')
OUT = os.path.join(HERE, '..', 'js', 'images.js')
W, H = 320, 400  # the stage

# The hallway: how much of the photo's own colour stays, how dark it gets, and its palette.
BG_KEEP, BG_DIM, BG_GAMMA, BG_COLOURS = 0.45, 0.70, 1.35, 40

# The hands: a rough outline around each (photo pixels at 750 x 1000) for GrabCut to start from,
# and how big they are on the stage (one scale for both, so the fist and the open hand match).
HANDS = {
    'open': [(30, 430), (250, 190), (400, 160), (500, 220), (580, 390), (520, 600), (710, 1000),
             (180, 1000), (120, 780), (200, 720), (30, 500)],
    'fist': [(330, 240), (420, 250), (490, 330), (495, 480), (600, 620), (715, 1000), (270, 1000),
             (190, 600), (165, 420), (250, 280)],
}
HAND_SCALE = 0.16                # stage pixels to each of the 750 x 1000 photo's
HAND_LIGHT = 0.62                # the hallway's dark: the hand's lit about as dimly


def data_url(a):
    buf = io.BytesIO()
    Image.fromarray(a).save(buf, 'PNG', optimize=True)
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()


def kmeans_palette(pixels, n, seed=7):
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 50, 0.2)
    cv2.setRNGSeed(seed)
    _, _, centres = cv2.kmeans(pixels.astype(np.float32), n, None, crit, 6, cv2.KMEANS_PP_CENTERS)
    return centres


def quantise(im, pal):
    d = ((im[..., None, :].astype(np.float32) - pal[None, None]) ** 2).sum(-1)
    return pal[d.argmin(-1)].round().clip(0, 255).astype(np.uint8)


def hallway():
    im = Image.open(os.path.join(SRC, 'hallway.jpg')).convert('RGB')
    h = round(im.height * W / im.width)
    a = np.asarray(im.resize((W, h), Image.LANCZOS)).astype(np.float32)
    top = (h - H) // 3                     # a little more off the floor than the ceiling
    a = a[top:top + H]
    f = a / 255
    lum = f @ np.float32([0.299, 0.587, 0.114])
    toned = warm(a)                        # the faces' warm ramp, with some of the photo's colour
    toned = toned * (1 - BG_KEEP) + (f * 0.85 + toned * 0.15) * BG_KEEP
    toned = toned ** BG_GAMMA * BG_DIM
    # a vignette, heavier at the bottom (the HUD's there) and the sides
    yy, xx = np.mgrid[0:H, 0:W]
    r = ((xx - W * 0.45) / (W * 0.62)) ** 2 + ((yy - H * 0.38) / (H * 0.62)) ** 2
    toned *= (1 - 0.55 * np.clip(r, 0, 1.4) / 1.4)[..., None]
    out = (toned.clip(0, 1) * 255)
    pal = kmeans_palette(out.reshape(-1, 3), BG_COLOURS)
    return quantise(out, pal)


def face_palette():
    cols = [np.asarray(Image.open(os.path.join(SRC, f'portrait_{n}.png')).convert('RGB')).reshape(-1, 3)
            for n in ('neutral', 'hit', 'low')]
    return np.unique(np.concatenate(cols), axis=0).astype(np.float32)


def hand(name, pal):
    im = np.asarray(Image.open(os.path.join(SRC, f'hand_{name}.jpg')).convert('RGB').resize((750, 1000), Image.LANCZOS))
    inside = np.zeros(im.shape[:2], np.uint8)
    cv2.fillPoly(inside, [np.int32(HANDS[name])], 1)
    b = cv2.cvtColor(im, cv2.COLOR_RGB2LAB)[..., 2].astype(int) - 128
    blue = b < -3                          # the jeans and the seat
    m = np.full(im.shape[:2], cv2.GC_BGD, np.uint8)
    m[inside == 1] = cv2.GC_PR_FGD
    m[(inside == 1) & blue] = cv2.GC_BGD
    core = cv2.erode(inside, np.ones((41, 41), np.uint8))
    m[(core == 1) & ~blue & (b > 8)] = cv2.GC_FGD
    cv2.grabCut(im[..., ::-1].copy(), m, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    fg = ((m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD)).astype(np.uint8)
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    fg = (lab == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])).astype(np.float32)
    ys, xs = np.nonzero(fg)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    w, h = round((x1 - x0) * HAND_SCALE), round((y1 - y0) * HAND_SCALE)
    small = cv2.resize(im[y0:y1, x0:x1], (w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    alpha = cv2.resize(fg[y0:y1, x0:x1], (w, h), interpolation=cv2.INTER_AREA) > 0.5
    blur = cv2.GaussianBlur(small, (0, 0), 1.0)
    small = (small + (small - blur) * 0.6).clip(0, 255)
    rgb = quantise(warm(small) * 255 * HAND_LIGHT, pal)
    # a dark edge, one pixel, so the hand reads against the hallway
    edge = alpha & ~cv2.erode(alpha.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    dark = pal[np.argmin(pal.sum(1))].astype(np.uint8)
    rgb[edge] = (rgb[edge] * 0.45 + dark * 0.55).astype(np.uint8)
    return np.dstack([rgb, alpha.astype(np.uint8) * 255])


if __name__ == '__main__':
    pal = face_palette()
    images = {'bg': data_url(hallway())}
    for n in ('neutral', 'hit', 'low'):
        images[f'face_{n}'] = data_url(np.asarray(Image.open(os.path.join(SRC, f'portrait_{n}.png')).convert('RGB')))
    for n in HANDS:
        rgba = hand(n, pal)
        images[f'hand_{n}'] = data_url(rgba)
        Image.fromarray(rgba).save(os.path.join(SRC, f'sprite_hand_{n}.png'))
        print(f'hand_{n}: {rgba.shape[1]} x {rgba.shape[0]}')
    with open(OUT, 'w') as f:
        f.write('// Made by horror/tools/make_images.py from the photos (not in the repo).\n')
        f.write('window.IMAGES = ' + json.dumps(images, indent=1) + ';\n')
    print(f'wrote horror/js/images.js ({os.path.getsize(OUT) / 1e3:.0f} KB)')
