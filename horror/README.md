# Horror fight (work in progress)

A turn-based fight with horror in it: mostly pixels, with some real-looking parts.

## The player's face

The HUD shows the player's face as a warm-toned pixel portrait, made from photos with a filter
(nothing is redrawn). There are three faces: **neutral**, **hit** (wincing) and **low health** (eyes closed).

The photos aren't in the repo (it's public): put them in `horror/assets/source/` as
`face_neutral.jpg`, `face_hit.jpg` and `face_low.jpg`, then:

    pip install numpy opencv-python-headless pillow onnxruntime
    curl -LO https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net_human_seg.onnx
    python3 horror/tools/make_faces.py u2net_human_seg.onnx

That writes `portrait_neutral.png`, `portrait_hit.png` and `portrait_low.png` (40 x 46 pixels;
`FACES_PX` changes that: 24 is 50 x 58, 16 is 75 x 87). What the tool does to each photo:

1. Lines it up on the eyes, so the three faces swap without the head jumping.
2. Cuts the person out of the background (U^2-Net's person model) onto near-black.
3. Paints out the headphone wire and earbuds, and the spots on the skin, from what's around them.
4. Shrinks it to pixels, tones it with a warm ramp (keeping a little of the photo's own colour)
   and gives all three the same 18-colour palette.

The eye positions for each photo are in `EYES` at the top of the tool: new photos need new ones.
