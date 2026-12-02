"""Builds the fight's art into horror/js/images.js (run make_faces.py first, for the faces).

    pip install numpy opencv-python-headless pillow
    python3 horror/tools/make_images.py

From horror/assets/source/ (the photos aren't in the repo: put them there first):
  hallway.jpg               -> the background: the hallway at home, dimmed and warmed, in pixels
                               (the stage's own size, 320 x 400; the static is added live)
  hand_open.jpg, hand_fist.jpg
                            -> the hand, open and clenched, cut out with the sleeve
  hold_knife.jpg, hold_pen.jpg, hold_sheep.jpg
                            -> the hand holding each weapon (in the hallway, bottom right)
  item_knife.jpg, item_pen.jpg, item_sheep.jpg
                            -> each weapon on its own, for the FIGHT menu (the open hand is FIST's)
  portrait_*.png            -> the faces (from make_faces.py), as they are
  creature_peek.png         -> the creature leaning out from behind a wall: turned round, it leans out
                               from behind the open door, on the left
  creature_stand.png        -> the creature standing, at three sizes, for as it comes down the hall
Everything cut out of a photo goes through the faces' warm filter and palette; the creature, through
the hallway's own (it's in the hallway, lit by its light), with its edges dithered into it.
"""
import base64
import io
import json
import os

import cv2
import numpy as np
from PIL import Image

from make_faces import warm

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'assets', 'source')
OUT = os.path.join(HERE, '..', 'js', 'images.js')
W, H = 320, 400  # the stage

# The hallway: how much of the photo's own colour stays, how dark it gets, and its palette.
BG_KEEP, BG_DIM, BG_GAMMA, BG_COLOURS = 0.45, 0.70, 1.35, 40

# Everything cut out of a photo: a rough outline around it (photo pixels at 750 x 1000) for
# GrabCut to start from, outlines of parts that are surely in it (thin, or as dark as what's
# behind them), and its size on the stage. The hands are all about one size: a fist is ~50 wide.
CUTS = {
    'hand_open': dict(scale=0.16, out=[(30, 430), (250, 190), (400, 160), (500, 220), (580, 390), (520, 600),
                                       (710, 1000), (180, 1000), (120, 780), (200, 720), (30, 500)], jeans=True),
    'hand_fist': dict(scale=0.16, out=[(330, 240), (420, 250), (490, 330), (495, 480), (600, 620), (715, 1000),
                                       (270, 1000), (190, 600), (165, 420), (250, 280)], jeans=True),
    'hold_knife': dict(scale=0.16, light=0.8, out=[(295, 40), (330, 80), (380, 270), (400, 450), (410, 520), (560, 560),
                                        (700, 600), (750, 610), (750, 1000), (430, 1000), (420, 880), (380, 830),
                                        (330, 700), (255, 660), (255, 570), (330, 560), (355, 520), (300, 470),
                                        (283, 200)],
                       sure=[[(296, 45), (318, 70), (360, 180), (378, 300), (395, 430), (402, 520), (370, 525),
                              (366, 475), (297, 470), (285, 300), (284, 120)]]),
    'hold_pen': dict(scale=0.23, out=[(232, 300), (262, 303), (370, 520), (530, 535), (750, 555), (750, 1000),
                                      (560, 1000), (420, 800), (330, 760), (310, 580), (222, 330)],
                     sure=[[(236, 306), (252, 302), (275, 330), (380, 560), (372, 600), (355, 590), (250, 360),
                            (232, 330)]]),
    'hold_sheep': dict(scale=0.2, out=[(140, 255), (250, 250), (470, 345), (600, 385), (750, 395), (750, 1000),
                                       (560, 1000), (500, 880), (420, 790), (270, 790), (250, 700), (170, 560),
                                       (135, 400)],
                       sure=[[(150, 265), (220, 255), (300, 262), (420, 300), (480, 360), (510, 460), (510, 560),
                              (470, 640), (450, 700), (400, 760), (300, 770), (260, 700), (200, 560), (150, 430),
                              (140, 330)],
                             [(460, 690), (560, 700), (620, 760), (600, 830), (500, 830), (450, 770)]]),
    # the weapons on their own, turned to lie across their square in the menu
    'item_knife': dict(out=[(380, 80), (415, 130), (412, 540), (345, 560), (340, 770), (330, 805), (270, 805),
                            (250, 700), (285, 560), (290, 520), (292, 250), (330, 140)], fit=True, tip=(383, 85)),
    'item_pen': dict(out=[(530, 165), (565, 180), (555, 260), (380, 560), (270, 775), (225, 775), (230, 720),
                          (300, 560), (490, 250)], fit=True, tip=(245, 765)),
    'item_sheep': dict(out=[(150, 120), (270, 130), (430, 250), (640, 450), (690, 600), (670, 730), (580, 800),
                            (580, 870), (450, 870), (370, 760), (270, 700), (170, 700), (50, 650), (50, 520),
                            (110, 450), (150, 300)], fit=True, turn=False),
}
TILE = (52, 40)                  # a weapon's picture in the menu
LIGHT = 0.62                     # the hallway's dark: what's in it is lit about as dimly
TILE_LIGHT = 1.0                 # the menu's pictures, brighter
PAD = 40                         # sleeves run on past the photo's edge, off the screen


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
    return quantise(out, pal), pal


def grade(a, light=1.0):
    """The hallway's look (without its vignette), for something standing in it."""
    f = a / 255
    toned = warm(a)
    toned = toned * (1 - BG_KEEP) + (f * 0.85 + toned * 0.15) * BG_KEEP
    return ((toned ** BG_GAMMA) * BG_DIM * light).clip(0, 1) * 255


# ---- the creature ------------------------------------------------------------------------
# From two frames of tape, in black and white. Not cut with a hard edge: it shows where it's darker
# than the wall behind it (the wall found by closing up everything darker and thinner than
# `wall`), so its edges and thin limbs fade into the hallway; plus outlines (photo pixels) of what
# is surely it (the pale face, and the hunched mass that's as dark as the ceiling behind it), and
# a rough outline of where it is at all.
CREATURE = {
    'peek': dict(file='creature_peek.png', crop=(760, 55, 1165, 868), wall=301, flip=True,
                 out=[(810, 150), (870, 110), (1010, 75), (1165, 60), (1165, 900), (760, 900), (760, 880),
                      (960, 620), (990, 390), (930, 370), (820, 310), (800, 230)],
                 sure=[[(830, 170), (920, 148), (990, 205), (1012, 320), (985, 362), (900, 345), (833, 282)]]),
    'stand': dict(file='creature_stand.png', crop=(700, 30, 1100, 885), wall=121, flip=False,
                  out=[(730, 35), (850, 35), (970, 80), (1020, 220), (1060, 470), (1090, 580), (1090, 680),
                       (1085, 885), (975, 885), (975, 828), (845, 828), (845, 885), (725, 885), (740, 680), (730, 540), (760, 320), (740, 170)],
                  sure=[[(745, 50), (800, 40), (830, 80), (825, 130), (790, 145), (750, 120)]]),
}
# Each size it's drawn at (its height on the stage) and how lit it is there.
CREATURE_SIZES = {'peek': [(170, 1.0)], 'stand': [(200, 1.0), (300, 1.08), (520, 1.15)]}
TAPE_WHITE = 55                  # the tapes are dark: their brightest (the face, the eyes) is about this
BAYER = np.float32([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16 + 1 / 32


def creature_matte(name):
    c = CREATURE[name]
    a = np.asarray(Image.open(os.path.join(SRC, c['file'])).convert('RGB')).astype(np.float32)
    L = a.mean(2)
    # the tape's streaks: rows of pixels much brighter than those above and below them
    med = cv2.medianBlur(L.astype(np.uint8), 5).astype(np.float32)
    vert = cv2.blur(L, (1, 9))
    streak = (L - vert > 25) | (L - med > 35)
    streak = cv2.dilate(streak.astype(np.uint8), np.ones((3, 5), np.uint8))
    L = cv2.inpaint(L.clip(0, 255).astype(np.uint8), streak, 4, cv2.INPAINT_TELEA).astype(np.float32)
    Lm = cv2.medianBlur(L.astype(np.uint8), 7).astype(np.float32)
    k = cv2.getStructuringElement(cv2.MORPH_RECT, (c['wall'], c['wall']))
    wall = cv2.GaussianBlur(cv2.morphologyEx(Lm, cv2.MORPH_CLOSE, k), (0, 0), 15)
    alpha = ((wall - Lm - 3) / np.maximum(wall - 6, 8)).clip(0, 1)
    alpha = (alpha * 1.6).clip(0, 1)
    region = np.zeros(L.shape, np.uint8)
    cv2.fillPoly(region, [np.int32(c['out'])], 1)
    alpha *= cv2.GaussianBlur(region.astype(np.float32), (0, 0), 6)
    for poly in c['sure']:
        m = np.zeros(L.shape, np.uint8)
        cv2.fillPoly(m, [np.int32(poly)], 1)
        alpha = np.maximum(alpha, cv2.GaussianBlur(m.astype(np.float32), (0, 0), 3))
    alpha = cv2.GaussianBlur(alpha, (0, 0), 1.5)
    # firm it up: a quick falloff at its edge, no specks of wall, nothing loose around it
    alpha = ((alpha - 0.3) / 0.3).clip(0, 1)
    n, lab, stats, _ = cv2.connectedComponentsWithStats((alpha > 0.5).astype(np.uint8), 8)
    big = np.zeros(n, bool)
    big[1:] = stats[1:, cv2.CC_STAT_AREA] >= 0.05 * stats[1:, cv2.CC_STAT_AREA].max()
    near = cv2.dilate(big[lab].astype(np.uint8), np.ones((9, 9), np.uint8)).astype(np.float32)
    alpha *= cv2.GaussianBlur(near, (0, 0), 2)
    # the tape's levels, up to the hallway's (it's dark, but its face and eyes catch the light)
    L = 255 * (L / TAPE_WHITE).clip(0, 1) ** 1.2
    x0, y0, x1, y1 = c['crop']
    L, alpha = L[y0:y1, x0:x1], alpha[y0:y1, x0:x1]
    if c['flip']:
        L, alpha = L[:, ::-1].copy(), alpha[:, ::-1].copy()
    return L, alpha


def creature_sprite(L, alpha, height, light, pal):
    h0, w0 = L.shape
    size = (max(1, round(w0 * height / h0)), height)
    asmall = cv2.resize(alpha, size, interpolation=cv2.INTER_AREA)
    # its own brightness, where it is (not the wall's showing through its edges)
    lw = cv2.resize(L * alpha, size, interpolation=cv2.INTER_AREA) / np.maximum(asmall, 1e-3)
    lw = np.where(asmall > 0.02, lw, 0)
    blur = cv2.GaussianBlur(lw, (0, 0), 1.0)
    lw = (lw + (lw - blur) * 0.5).clip(0, 255)
    rgb = quantise(grade(np.repeat(lw[..., None], 3, 2), light), pal)
    # the edges dithered into the hallway: on or off, never smooth
    yy, xx = np.mgrid[0:size[1], 0:size[0]]
    on = asmall > BAYER[yy % 4, xx % 4]
    return np.dstack([rgb, on.astype(np.uint8) * 255])


def face_palette():
    cols = [np.asarray(Image.open(os.path.join(SRC, f'portrait_{n}.png')).convert('RGB')).reshape(-1, 3)
            for n in ('neutral', 'hit', 'low')]
    return np.unique(np.concatenate(cols), axis=0).astype(np.float32)


def cut(name):
    """The photo (at 750 x 1000) and a mask of what's cut out of it."""
    c = CUTS[name]
    im = np.asarray(Image.open(os.path.join(SRC, f'{name}.jpg')).convert('RGB').resize((750, 1000), Image.LANCZOS))
    inside = np.zeros(im.shape[:2], np.uint8)
    cv2.fillPoly(inside, [np.int32(c['out'])], 1)
    m = np.where(inside == 1, cv2.GC_PR_FGD, cv2.GC_BGD).astype(np.uint8)
    if c.get('jeans'):
        b = cv2.cvtColor(im, cv2.COLOR_RGB2LAB)[..., 2].astype(int) - 128
        m[(inside == 1) & (b < -3)] = cv2.GC_BGD          # the jeans and the seat
        core = cv2.erode(inside, np.ones((41, 41), np.uint8))
        m[(core == 1) & (b > 8)] = cv2.GC_FGD
    for poly in c.get('sure', []):
        sure = np.zeros(im.shape[:2], np.uint8)
        cv2.fillPoly(sure, [np.int32(poly)], 1)
        m[cv2.erode(sure, np.ones((5, 5), np.uint8)) == 1] = cv2.GC_FGD
    cv2.grabCut(im[..., ::-1].copy(), m, None, np.zeros((1, 65)), np.zeros((1, 65)), 8, cv2.GC_INIT_WITH_MASK)
    fg = ((m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD)).astype(np.uint8)
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    return im, (lab == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])).astype(np.float32)


def turn(im, fg, tip):
    """Turns a long thing (the knife, the pen) to lie along its square's diagonal, its tip (a point
    in the photo) at the top right."""
    ys, xs = np.nonzero(fg > 0.5)
    pts = np.float32(np.stack([xs, ys], 1))
    mean = pts.mean(0)
    _, _, vt = np.linalg.svd(pts - mean, full_matrices=False)
    angle = np.degrees(np.arctan2(vt[0][1], vt[0][0]))   # its long axis
    want = -np.degrees(np.arctan2(TILE[1], TILE[0]))     # up and to the right
    rot = angle - want
    M = cv2.getRotationMatrix2D((float(mean[0]), float(mean[1])), rot, 1.0)
    big = (1400, 1400)
    M[:, 2] += (big[0] / 2 - mean[0], big[1] / 2 - mean[1])
    im = cv2.warpAffine(im, M, big, flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0))
    fg = cv2.warpAffine(fg, M, big, flags=cv2.INTER_LINEAR, borderValue=0)
    tx = M[0, 0] * tip[0] + M[0, 1] * tip[1] + M[0, 2]
    if tx < big[0] / 2:                                  # the tip ended up bottom left: turn it round
        im, fg = im[::-1, ::-1].copy(), fg[::-1, ::-1].copy()
    return im, fg


def sprite(im, fg, size, light, pal, edge=True):
    """Shrinks a cut-out to `size` (w, h) and puts it through the faces' filter and palette."""
    ys, xs = np.nonzero(fg > 0.5)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    small = cv2.resize(im[y0:y1, x0:x1], size, interpolation=cv2.INTER_AREA).astype(np.float32)
    alpha = cv2.resize(fg[y0:y1, x0:x1], size, interpolation=cv2.INTER_AREA) > 0.5
    blur = cv2.GaussianBlur(small, (0, 0), 1.0)
    small = (small + (small - blur) * 0.6).clip(0, 255)
    rgb = quantise(warm(small) * 255 * light, pal)
    if edge:
        # a dark edge, one pixel, so it reads against the hallway
        rim = alpha & ~cv2.erode(alpha.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
        dark = pal[np.argmin(pal.sum(1))].astype(np.uint8)
        rgb[rim] = (rgb[rim] * 0.45 + dark * 0.55).astype(np.uint8)
    rgb[~alpha] = 0
    return np.dstack([rgb, alpha.astype(np.uint8) * 255])


def make(name, pal):
    c = CUTS[name]
    im, fg = cut(name)
    if c.get('fit'):
        if c.get('turn', True):
            im, fg = turn(im, fg, c['tip'])
        ys, xs = np.nonzero(fg > 0.5)
        k = min(TILE[0] / np.ptp(xs), TILE[1] / np.ptp(ys))
        size = (max(1, round(np.ptp(xs) * k)), max(1, round(np.ptp(ys) * k)))
        return sprite(im, fg, size, TILE_LIGHT, pal)
    ys, xs = np.nonzero(fg > 0.5)
    size = (round(np.ptp(xs) * c['scale']), round(np.ptp(ys) * c['scale']))
    a = sprite(im, fg, size, c.get('light', LIGHT), pal)
    # where the sleeve was cut by the photo's edge (right, bottom), carry it on, so a lunge never
    # shows the cut
    return np.pad(a, ((0, PAD), (0, PAD), (0, 0)), mode='edge')


if __name__ == '__main__':
    pal = face_palette()
    bg, bg_pal = hallway()
    images = {'bg': data_url(bg)}
    for name, sizes in CREATURE_SIZES.items():
        L, alpha = creature_matte(name)
        for i, (height, light) in enumerate(sizes):
            rgba = creature_sprite(L, alpha, height, light, bg_pal)
            key = f'creature_{name}' + (str(i) if len(sizes) > 1 else '')
            images[key] = data_url(rgba)
            Image.fromarray(rgba).save(os.path.join(SRC, f'sprite_{key}.png'))
            print(f'{key}: {rgba.shape[1]} x {rgba.shape[0]}')
    for n in ('neutral', 'hit', 'low'):
        images[f'face_{n}'] = data_url(np.asarray(Image.open(os.path.join(SRC, f'portrait_{n}.png')).convert('RGB')))
    for n in CUTS:
        rgba = make(n, pal)
        images[n] = data_url(rgba)
        Image.fromarray(rgba).save(os.path.join(SRC, f'sprite_{n}.png'))
        print(f'{n}: {rgba.shape[1]} x {rgba.shape[0]}')
    # FIST's picture in the menu: the open hand, brighter, made to fit
    im, fg = cut('hand_open')
    ys, xs = np.nonzero(fg > 0.5)
    k = min(TILE[0] / np.ptp(xs), TILE[1] / np.ptp(ys))
    tile = sprite(im, fg, (round(np.ptp(xs) * k), round(np.ptp(ys) * k)), TILE_LIGHT, pal)
    images['item_fist'] = data_url(tile)
    Image.fromarray(tile).save(os.path.join(SRC, 'sprite_item_fist.png'))
    with open(OUT, 'w') as f:
        f.write('// Made by horror/tools/make_images.py from the photos (not in the repo).\n')
        f.write('window.IMAGES = ' + json.dumps(images, indent=1) + ';\n')
    print(f'wrote horror/js/images.js ({os.path.getsize(OUT) / 1e3:.0f} KB)')
