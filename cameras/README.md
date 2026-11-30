# House Cameras

The camera system for the main game: seven cameras in the house, each sweeping its room side to
side on its own, the feed filling the screen (laid out for a 1920x1080 monitor, and scaling to
any other), the HUD kept faint, its buttons out of sight till the mouse moves. Switch cameras with the faded arrows at either side (hover one to see where it goes),
the arrow keys or A / D, or 1–7 for a camera. F for full screen, M for sound.

    CAM 01  BEDROOM       CAM 05  LIVING ROOM
    CAM 02  BATHROOM      CAM 06  KITCHEN
    CAM 03  BACK ROOM     CAM 07  BACK DOOR
    CAM 04  STAIRS

Each room is a still made from a phone video panning across it: the middle of each frame, laid
side by side where the phone was pointing, so the room holds still like a fixed camera's picture
while the camera turns across it. They're graded the same night grey and brought to about the
same brightness: the bathroom well down, the two dark rooms up. Each shows most of its room's
height; where a room wasn't panned wide enough for that, its edges carry on out, blurred, into
the dark at the sides, like a wide lens. Over that: grain, scan lines, a
slow rolling band, a tear now and then, static between cameras, and a hum, a click and the motor.

For the game: `CAMS.go(i)`, `CAMS.next()`, `CAMS.prev()`, `CAMS.current()` (the camera's id),
and `CAMS.onSwitch = (id) => {}`.

## Making it

The videos of the house aren't in the repo, nor is anything made from them. Put them in
`cameras/assets/video/` as `bedroom.mp4`, `bathroom.mp4`, `back_room.mp4`, `stairs.mp4`,
`living_room.mp4`, `kitchen.mp4` and `back_door.mp4`. Then:

    python3 cameras/tools/make_feeds.py   # the rooms -> cameras/js/feeds.js (needs ffmpeg)
    node cameras/tools/build.js           # cameras/dist/index.html: one file, everything in it

`make_feeds.py` has each camera's name and order, how bright its room is, where the strip it
sees sits, and how far it turns.
