# Horror fight (work in progress)

A turn-based fight with horror in it: mostly pixels, with some real-looking parts. The kitchen at
home at night, dimmed and warmed, with static on it. Something is in it (the creature: not in yet).

Open `index.html` (after making its art: see below), or build it into one file with
`node horror/tools/build.js` (writes `horror/dist/index.html`, with the art and font inside it).

## The screen

Everything is drawn on one 320 x 400 canvas and scaled up without smoothing, text included
(Silkscreen, every pixel either on or off). All of it in warm shades.

- **The kitchen** fills the screen. Static runs over it, a band rolls down it, a row of it slips
  now and then, and the lights dip every few seconds.
- **The creature**: none yet. The turn is ready for it: after yours, the lights go out, and when
  they come back it's a step closer (`STEPS` in `js/main.js`). RUN won't stop it; REASON holds it
  where it is for a turn. Its pictures are cut and lit by `make_images.py` (`CREATURE`).
- **The hand** is only there in a fight: picking FIGHT brings the fist up from the bottom right,
  and it goes back down after the turn (or on BACK).
- **The HUD**, along the bottom on a riveted rail:
  - **VITALS**: a heart monitor sweeping a steady heartbeat, the BPM (72) and HP in segments.
    (`window.FIGHT_STATE.bpm` and `.hp` drive them, for when hits speed it up and low health
    slows it down.)
  - **FIGHT / RUN / REASON**. FIGHT opens the hand and lays the weapons out on that side, as
    their photos: KITCHEN KNIFE, PEN, FIST (the open hand) and SHEEPY. Pick FIST and the hand
    clenches. Pick a weapon and the hand reaches for it; the moment it lands on the weapon's
    square it becomes the photo of the hand holding it, taken from the menu, and comes back
    with it. Then it lunges, and goes, putting the weapon down. SHEEPY is waved, not swung: the
    hand just reaches out into the dark with him, with no shake or flash.
  - **The face**, bottom centre, in a small border. For testing, every turn ends with you being
    hit for 15 HP: the face winces the moment it lands, the screen goes red, and then it goes
    back to neutral, or to the low-health face at 30 HP or less. At 0 HP the lights go out and
    you wake up with your health back.
  - **What's happening**, typed out on the right.

| Action | Keys | Mouse / touch |
| --- | --- | --- |
| Move | Arrows, WASD (left / right in the weapons) | Hover |
| Choose | Z, Enter, Space | Click / tap |
| Back | X, Esc, Backspace | BACK, or tap outside the menu |
| Skip text | Z while it types | Tap |
| Try the faces | 1 neutral, 2 hit, 3 low health | |
| Move the creature (once it's in) | 4 closer, 5 further | |

## The kitchen, the hand and the weapons

The photos aren't in the repo: put `kitchen.jpg`, `hand_open.jpg`, `hand_fist.jpg`,
`hold_knife.jpg`, `hold_pen.jpg`, `hold_sheep.jpg`, `item_knife.jpg`, `item_pen.jpg` and
`item_sheep.jpg` in `horror/assets/source/`, make the faces (below), then
`python3 horror/tools/make_images.py`, which writes `horror/js/images.js`. The kitchen is shrunk to
the stage, toned with the faces' warm ramp (keeping more of its own colour), darkened, vignetted
and given 40 colours. Everything else is cut out (GrabCut, from rough outlines in the tool, and
outlines of the parts as dark as what's behind them: the knife's blade, the plush, the pen),
shrunk, dimmed to the room's light (the menu's pictures less so), and put through the faces'
filter and palette. The knife and the pen are turned to lie across their squares, tip up.
Nothing is added past what a photo shows: where the photo cut the arm off, it fades to nothing
in dithered pixels, like a ghost's arm, even mid-swing.

The creature, when it's in, isn't cut out with a hard edge: it shows where it's darker than the
wall behind it, so its edges and thin limbs fade out, and that fade is dithered (each pixel on or
off). Then it's graded and given colours exactly as the room is, so it's lit by the same light.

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
