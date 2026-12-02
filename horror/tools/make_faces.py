"""Turns the three face photos into the HUD's pixel portraits, as a filter would.

    pip install numpy opencv-python-headless pillow onnxruntime
    curl -LO https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net_human_seg.onnx
    python3 horror/tools/make_faces.py u2net_human_seg.onnx

From horror/assets/source/ (the photos aren't in the repo: put them there first):
  face_neutral.jpg -> portrait_neutral.png   (eyes open)
  face_hit.jpg     -> portrait_hit.png       (wincing)
  face_low.jpg     -> portrait_low.png       (eyes closed: low health)

Nothing is redrawn. Each photo is lined up on the eyes (so the three swap without the head
jumping), cut out of the bus, cleaned (the headphone wire and earbuds, and the spots on the skin,
are painted over from the skin and jacket around them), shrunk to pixels, and toned warm with one
palette shared by all three.
"""
import os
import sys

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'assets', 'source')

# Where the eyes are in each photo (upright, full size), and where they go on the canvas.
EYES = {
    'neutral': ((837, 1146), (1459, 1157)),
    'hit': ((856, 1222), (1467, 1222)),
    'low': ((833, 1164), (1429, 1173)),
}
CW, CH = 1200, 1400              # the canvas everything is lined up on
EYE_L, EYE_R = (430, 640), (770, 640)
PX = int(os.environ.get('FACES_PX', 16))  # canvas pixels to each portrait pixel (16 -> 75 x 87)
BG = (24, 17, 14)                # behind him: near black, a little warm

# The warm filter: shadow -> light. The skin keeps a little of its own colour on top.
RAMP = [(0.00, (14, 9, 8)), (0.18, (52, 26, 20)), (0.38, (112, 58, 36)), (0.58, (176, 104, 62)),
        (0.78, (226, 160, 106)), (1.00, (255, 226, 178))]
KEEP = 0.30                      # how much of the photo's own colour survives the filter
COLOURS = 18                     # the shared palette


def load(name):
    return np.asarray(Image.open(os.path.join(SRC, f'face_{name}.jpg')).convert('RGB'))


def person_mask(sess, im):
    a = im.astype(np.float32) / 255
    x = cv2.resize(a, (320, 320), interpolation=cv2.INTER_AREA)
    x = ((x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]).transpose(2, 0, 1)[None].astype(np.float32)
    out = sess.run(None, {sess.get_inputs()[0].name: x})[0][0, 0]
    out = (out - out.min()) / (out.max() - out.min())
    return cv2.resize(out, (im.shape[1], im.shape[0]), interpolation=cv2.INTER_CUBIC).clip(0, 1)


def align(name):
    """The similarity transform that puts this photo's eyes on EYE_L / EYE_R."""
    (x1, y1), (x2, y2) = EYES[name]
    src = complex(x2 - x1, y2 - y1)
    dst = complex(EYE_R[0] - EYE_L[0], EYE_R[1] - EYE_L[1])
    z = dst / src
    a, b = z.real, z.imag
    tx = EYE_L[0] - (a * x1 - b * y1)
    ty = EYE_L[1] - (b * x1 + a * y1)
    return np.float32([[a, -b, tx], [b, a, ty]])


def ellipse(cx, cy, rx, ry):
    yy, xx = np.mgrid[0:CH, 0:CW]
    return ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1


def remove_wire(im, person):
    """The wire is thin and near black, and so are the earbuds: find what a closing fills in
    (outside the glasses, eyes, brows and beard) and paint it over from around it."""
    g = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY).astype(np.int16)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))
    tophat = cv2.morphologyEx(g.astype(np.uint8), cv2.MORPH_CLOSE, k).astype(np.int16) - g
    wire = (tophat > 30) & (g < 75)
    # keep off the face itself: the glasses (frames and arms), eyes, brows, nostrils, beard
    (lx, ly), (rx, ry) = EYE_L, EYE_R
    rows = np.mgrid[0:CH, 0:CW][0]
    keep = (ellipse(600, 800, 255, 440) |                                   # face and beard
            ellipse(lx, ly + 15, 195, 185) | ellipse(rx, ry + 15, 195, 185) |  # the lenses' rims
            ((rows > ly - 25) & (rows < ly + 30)))                           # the arms, to the ears
    # ...but the earbuds sit right in the ears, inside that band
    ears = ellipse(EYE_L[0] - 215, EYE_L[1] + 150, 70, 120) | ellipse(EYE_R[0] + 215, EYE_R[1] + 150, 70, 120)
    hair = ellipse(600, 360, 420, 330)
    wire &= (~keep | ears) & ~hair
    n, lab, stats, _ = cv2.connectedComponentsWithStats(wire.astype(np.uint8), 8)
    big = np.zeros(n, bool)
    big[1:] = stats[1:, cv2.CC_STAT_AREA] > 220
    m = cv2.dilate(big[lab].astype(np.uint8) * 255, np.ones((9, 9), np.uint8))
    return cv2.inpaint(im, m, 9, cv2.INPAINT_TELEA), m


def remove_spots(im):
    """Acne and marks: small spots on the skin that are redder or darker than the skin around them."""
    face = ellipse(600, 720, 300, 420)
    lab = cv2.cvtColor(im, cv2.COLOR_RGB2LAB).astype(np.float32)
    L, A = lab[..., 0], lab[..., 1]
    ycc = cv2.cvtColor(im, cv2.COLOR_RGB2YCrCb)
    skin = (ycc[..., 1] > 135) & (ycc[..., 1] < 180) & (ycc[..., 2] > 85) & (ycc[..., 2] < 130) & (L > 70)
    skin = cv2.erode(skin.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & face
    Lm = cv2.medianBlur(L.clip(0, 255).astype(np.uint8), 31).astype(np.float32)
    Am = cv2.medianBlur(A.clip(0, 255).astype(np.uint8), 31).astype(np.float32)
    spot = ((A - Am > 6) | (Lm - L > 14)) & skin
    # never the features: eyes and brows, the nostrils, the moustache, lips and beard
    (lx, ly), (rx, ry) = EYE_L, EYE_R
    features = (ellipse(lx, ly - 15, 120, 75) | ellipse(rx, ry - 15, 120, 75) |      # eyes, lashes
                ellipse(lx, ly - 105, 150, 45) | ellipse(rx, ry - 105, 150, 45) |    # brows
                ellipse(600, ly + 250, 95, 50) |                                       # nostrils
                ellipse(600, ly + 420, 260, 150) | ellipse(600, ly + 560, 160, 110))   # mouth, beard
    spot &= ~features
    n, lab_, stats, _ = cv2.connectedComponentsWithStats(spot.astype(np.uint8), 8)
    small = np.zeros(n, bool)
    small[1:] = stats[1:, cv2.CC_STAT_AREA] < 150
    spot = small[lab_]
    m = cv2.dilate(spot.astype(np.uint8) * 255, np.ones((5, 5), np.uint8))
    m[~face] = 0
    return cv2.inpaint(im, m, 7, cv2.INPAINT_TELEA), m


def warm(rgb):
    """The filter: a warm ramp on the photo's brightness, with some of its own colour kept."""
    f = rgb.astype(np.float32) / 255
    lum = f @ np.float32([0.299, 0.587, 0.114])
    stops = np.float32([s for s, _ in RAMP])
    cols = np.float32([c for _, c in RAMP]) / 255
    toned = np.stack([np.interp(lum, stops, cols[:, i]) for i in range(3)], -1)
    own = f - lum[..., None]                     # the photo's colour, without its brightness
    return (toned + own * KEEP).clip(0, 1)


def canvas(sess, name):
    im = load(name)
    mask = person_mask(sess, im)
    M = align(name)
    a = cv2.warpAffine(im, M, (CW, CH), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)
    m = cv2.warpAffine(mask, M, (CW, CH), flags=cv2.INTER_LINEAR, borderValue=0)
    a, wire = remove_wire(a, m)
    a, spots = remove_spots(a)
    return a, m, wire, spots


def pixels(a, m):
    w, h = CW // PX, CH // PX
    small = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    ms = cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA)
    # a little crispness back, so the eyes and glasses survive the shrink
    blur = cv2.GaussianBlur(small, (0, 0), 1.0)
    small = (small + (small - blur) * 0.6).clip(0, 255)
    toned = warm(small) * 255
    alpha = (ms > 0.5)[..., None]
    return np.where(alpha, toned, np.float32(BG)), alpha[..., 0]


def palette(images, n):
    data = np.concatenate([im.reshape(-1, 3) for im in images]).astype(np.float32)
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 50, 0.2)
    cv2.setRNGSeed(7)
    _, _, centres = cv2.kmeans(data, n, None, crit, 8, cv2.KMEANS_PP_CENTERS)
    return centres


def quantise(im, pal):
    d = ((im[..., None, :] - pal[None, None]) ** 2).sum(-1)
    return pal[d.argmin(-1)].round().clip(0, 255).astype(np.uint8)


if __name__ == '__main__':
    sess = ort.InferenceSession(sys.argv[1], providers=['CPUExecutionProvider'])
    debug = os.environ.get('FACES_DEBUG')
    made = {}
    for name in EYES:
        a, m, wire, spots = canvas(sess, name)
        if debug:
            Image.fromarray(a).save(os.path.join(debug, f'clean_{name}.jpg'), quality=90)
            show = a.copy()
            show[wire > 0] = (0, 255, 0)
            show[spots > 0] = (255, 0, 255)
            Image.fromarray(show).save(os.path.join(debug, f'marks_{name}.jpg'), quality=90)
        made[name] = pixels(a, m)
    pal = palette([im for im, _ in made.values()], COLOURS)
    for name, (im, alpha) in made.items():
        out = quantise(im, pal)
        Image.fromarray(out).save(os.path.join(SRC, f'portrait_{name}.png'))
        print(f'wrote horror/assets/source/portrait_{name}.png', out.shape[1], 'x', out.shape[0])
