"""Ward camera frames.

The scanner is trained on survey-season roads. Monsoon frames keep the same
streets, but wet asphalt is painted closer to floodwater as the rain rises.
A blockage tucked under the grate lip is never a training class.
"""

from __future__ import annotations

import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H = 480, 320

TRUTHS = (
    "clear",
    "wet_road",
    "standing_water",
    "garbage",
    "blocked_drain",
    "hidden_blockage",
)

MODEL_CLASSES = (
    "clear",
    "wet_road",
    "standing_water",
    "garbage",
    "blocked_drain",
)

LABELS = {
    "clear": "Clear road",
    "wet_road": "Wet asphalt",
    "standing_water": "Standing water",
    "garbage": "Garbage on the kerb",
    "blocked_drain": "Blocked drain",
    "hidden_blockage": "Blockage under the lip",
}

DETAILS = {
    "clear": "You walked it. The grate is open and the road is only damp.",
    "wet_road": "Surface shine. The lane dashes are still under your boots. It will drain.",
    "standing_water": "Over the kerb. The dashes are gone. This lane is holding water.",
    "garbage": "Bags on the kerb. The grate is still open, but this washes in by tonight.",
    "blocked_drain": "The grate is packed. Water is already looking for the houses.",
    "hidden_blockage": "The bars look clear from the camera. Under the near lip: leaves, packed, and no outflow.",
}

THREATS = ("standing_water", "garbage", "blocked_drain", "hidden_blockage")

POINTS = {
    "clear": 0,
    "wet_road": 0,
    "standing_water": 11,
    "garbage": 8,
    "blocked_drain": 11,
    "hidden_blockage": 12,
}

WALLS = (
    (86, 90, 96),
    (104, 96, 86),
    (78, 88, 84),
    (112, 106, 108),
    (72, 78, 86),
)

DRY = (126, 124, 118)
WET = (90, 92, 96)
WATER = (36, 98, 118)
SIDEWALK = (168, 164, 154)
PLINTH = (132, 128, 122)


def blend(a, b, t: float):
    t = max(0.0, min(1.0, t))
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def wet_fill(season: str, rain: float):
    if season == "survey":
        return WET
    return blend(WET, WATER, 0.18 + 0.78 * rain)


def water_fill(season: str, rain: float):
    if season == "survey":
        return WATER
    return blend(WATER, (26, 78, 96), 0.25 * rain)


def road_color(truth: str, season: str, rain: float):
    if truth == "standing_water":
        return water_fill(season, rain)
    if truth == "wet_road":
        return wet_fill(season, rain)
    if truth == "hidden_blockage":
        return blend(DRY, (110, 114, 116), 0.35 * rain if season == "monsoon" else 0.0)
    if season == "monsoon":
        return blend(DRY, (108, 112, 114), 0.28 * rain)
    return DRY


def _font(size: int):
    try:
        return ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", size)
    except OSError:
        return ImageFont.load_default()


def _horizon_x(y: float, edge: float) -> float:
    """edge -1 left, 0 center, 1 right. Horizon y=150, bottom y=319."""
    t = (y - 150) / (319 - 150)
    t = max(0.0, min(1.0, t))
    left = 176 + (18 - 176) * t
    right = 304 + (462 - 304) * t
    if edge < 0:
        return left
    if edge > 0:
        return right
    return (left + right) / 2


def render_case(truth: str, season: str, rain: float, rng: random.Random, place: str) -> Image.Image:
    img = Image.new("RGB", (W, H), (168, 176, 184))
    draw = ImageDraw.Draw(img)

    sky = (186, 196, 206) if season == "survey" else blend((150, 162, 172), (92, 108, 120), rain)
    draw.rectangle((0, 0, W, 150), fill=sky)

    x = 0
    while x < W:
        bw = rng.randint(40, 78)
        bh = rng.randint(58, 118)
        wall = WALLS[rng.randrange(len(WALLS))]
        jitter = rng.randint(-4, 4)
        wall = tuple(max(0, min(255, c + jitter)) for c in wall)
        top = 150 - bh
        draw.rectangle((x, top, x + bw, 156), fill=wall)
        for wy in range(top + 8, 142, 16):
            for wx in range(x + 6, x + bw - 10, 14):
                lit = rng.random() < (0.55 if season == "monsoon" else 0.25)
                win = (232, 186, 96) if lit else (46, 56, 66)
                draw.rectangle((wx, wy, wx + 8, wy + 10), fill=win)
        x += bw + rng.randint(2, 6)

    _landmark(draw, place, rng)

    draw.rectangle((0, 150, W, H), fill=PLINTH)
    draw.rectangle((0, 168, W, H), fill=SIDEWALK)

    road = road_color(truth, season, rain)
    polygon = [(176, 168), (304, 168), (462, 319), (18, 319)]
    draw.polygon(polygon, fill=road)

    # Curbs, drawn for every class. Standing water repaints over them below.
    for y in range(172, 316, 2):
        draw.point((_horizon_x(y, -1), y), fill=(214, 210, 198))
        draw.point((_horizon_x(y, 1), y), fill=(214, 210, 198))

    if truth not in ("standing_water", "blocked_drain"):
        _dashes(draw, road)

    if truth != "blocked_drain":
        _grate(draw)

    if truth == "standing_water":
        _standing_water(draw, season, rain, rng)
    elif truth == "wet_road":
        _sheen(draw, rng)
    elif truth == "garbage":
        _garbage(draw, rng)
    elif truth == "blocked_drain":
        _mound(draw, rng)
    elif truth == "hidden_blockage":
        _lip(draw, rng)

    if season == "monsoon":
        _rain(draw, rng, rain)

    _stamp(draw, season, rain)
    return img


def _landmark(draw: ImageDraw.ImageDraw, place: str, rng: random.Random):
    if place == "market":
        draw.rectangle((40, 108, 150, 128), fill=(168, 64, 52))
        for i, col in enumerate(((230, 190, 70), (240, 236, 228), (230, 190, 70), (240, 236, 228))):
            draw.rectangle((44 + i * 26, 112, 68 + i * 26, 126), fill=col)
    elif place == "school":
        draw.rectangle((300, 78, 360, 128), fill=(214, 206, 190))
        draw.rectangle((318, 86, 342, 108), fill=(64, 96, 140))
    elif place == "clinic":
        draw.rectangle((360, 70, 430, 132), fill=(236, 236, 232))
        draw.rectangle((388, 82, 402, 120), fill=(176, 48, 42))
        draw.rectangle((372, 94, 418, 108), fill=(176, 48, 42))
    elif place == "drain":
        draw.rectangle((200, 96, 280, 132), fill=(196, 176, 64))
        draw.rectangle((208, 104, 272, 124), fill=(70, 74, 78))


def _dashes(draw: ImageDraw.ImageDraw, base):
    # A little lighter than the road. The eye follows the line; the pool barely moves.
    ink = tuple(min(255, c + 48) for c in base)
    for i, y0 in enumerate(range(188, 300, 28)):
        y1 = y0 + 10 + i
        half = 2 + i * 0.6
        cx = _horizon_x((y0 + y1) / 2, 0)
        draw.rectangle((cx - half, y0, cx + half, y1), fill=ink)


def _grate(draw: ImageDraw.ImageDraw):
    for y in range(248, 304, 7):
        left = _horizon_x(y, -1) + 28
        right = _horizon_x(y, 1) - 28
        draw.line((left, y, right, y), fill=(42, 44, 48), width=2)
    y = 306
    draw.line((_horizon_x(y, -1) + 18, y, _horizon_x(y, 1) - 18, y), fill=(58, 60, 64), width=3)


def _sheen(draw: ImageDraw.ImageDraw, rng: random.Random):
    for i in range(7):
        y = 200 + i * 16
        left = _horizon_x(y, -1) + 24
        right = _horizon_x(y, 1) - 24
        shift = rng.randint(-8, 8)
        draw.line((left + shift, y, right, y + 1), fill=(176, 186, 184), width=1)


def _standing_water(draw: ImageDraw.ImageDraw, season: str, rain: float, rng: random.Random):
    color = water_fill(season, rain)
    # Repaint from a hard shoreline down, covering dashes and the grate.
    shore = 214
    polygon = [
        (_horizon_x(shore, -1) + 8, shore),
        (_horizon_x(shore, 1) - 8, shore),
        (462, 319),
        (18, 319),
    ]
    draw.polygon(polygon, fill=color)
    draw.line((polygon[0], polygon[1]), fill=(18, 60, 74), width=3)
    # Dark floaters, small, so the color mass stays water rather than garbage.
    for _ in range(3):
        y = rng.randint(236, 300)
        x = _horizon_x(y, 0) + rng.randint(-30, 30)
        draw.ellipse((x, y, x + 14, y + 6), fill=(28, 48, 52))


def _garbage(draw: ImageDraw.ImageDraw, rng: random.Random):
    colors = ((186, 64, 52), (46, 110, 168), (214, 176, 48), (64, 140, 78), (150, 86, 160))
    for i in range(5):
        y = 214 + (i % 3) * 28
        x = 16 + (i // 3) * 48 + rng.randint(0, 10)
        c = colors[i % len(colors)]
        draw.rounded_rectangle((x, y, x + 40, y + 26), radius=6, fill=c)
        draw.rectangle((x + 8, y + 6, x + 22, y + 14), fill=tuple(min(255, v + 40) for v in c))


def _mound(draw: ImageDraw.ImageDraw, rng: random.Random):
    draw.ellipse((150, 210, 340, 318), fill=(92, 64, 42))
    draw.ellipse((188, 236, 300, 308), fill=(62, 44, 32))
    draw.polygon([(200, 250), (248, 228), (286, 258), (236, 276)], fill=(36, 78, 150))
    draw.polygon([(230, 268), (270, 250), (292, 286)], fill=(180, 60, 48))
    # A glint of water against the mound, not a full flood.
    draw.ellipse((168, 286, 210, 300), fill=(40, 90, 108))


def _lip(draw: ImageDraw.ImageDraw, rng: random.Random):
    """Leaves on the near lip only. Visible to a person, small to the pool."""
    y = 302
    left = int(_horizon_x(y, 0)) - 64
    for i in range(8):
        x = left + i * 16
        draw.ellipse((x, 296, x + 18, 319), fill=(28, 78, 32))
    draw.rounded_rectangle((left + 36, 306, left + 78, 319), radius=3, fill=(120, 96, 40))


def _rain(draw: ImageDraw.ImageDraw, rng: random.Random, rain: float):
    ink = (210, 216, 220)
    streaks = int(40 + 90 * rain)
    for _ in range(streaks):
        x = rng.randint(0, W)
        y = rng.randint(0, H - 16)
        draw.line((x, y, x - 7, y + 16), fill=ink, width=1)


def _stamp(draw: ImageDraw.ImageDraw, season: str, rain: float):
    font = _font(15)
    tag = "WARD 14   CAM 02   SURVEY" if season == "survey" else "WARD 14   CAM 02   LIVE"
    draw.text((12, 10), tag, fill=(244, 246, 248), font=font)
    small = _font(12)
    if season == "monsoon":
        draw.text((12, 30), f"RAIN {rain:.0%}", fill=(226, 232, 236), font=small)


def save_sheet(path: str | Path, seed: int = 7) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    cols = list(TRUTHS)
    rows = (("survey", 0.0), ("monsoon", 0.2), ("monsoon", 1.0))
    thumb_w, thumb_h = 320, 214
    label_h = 28
    sheet = Image.new("RGB", (len(cols) * thumb_w, len(rows) * (thumb_h + label_h)), (18, 20, 24))
    draw = ImageDraw.Draw(sheet)
    font = _font(16)
    for r, (season, rain) in enumerate(rows):
        for c, truth in enumerate(cols):
            rng = random.Random(seed + r * 20 + c)
            frame = render_case(truth, season, rain, rng, ("market", "school", "clinic", "drain")[c % 4])
            frame = frame.resize((thumb_w, thumb_h), Image.Resampling.BILINEAR)
            y = r * (thumb_h + label_h)
            sheet.paste(frame, (c * thumb_w, y))
            draw.text((c * thumb_w + 8, y + thumb_h + 4), f"{truth}  {season} {rain:.1f}", fill=(230, 230, 230), font=font)
    sheet.save(path)
    return path


def tensor_from_image(image: Image.Image) -> np.ndarray:
    """NCHW float32 in 0..1, 64x64. The network slices the roadway itself."""
    small = image.resize((64, 64), Image.Resampling.BILINEAR)
    arr = np.asarray(small, dtype=np.float32) / 255.0
    return np.ascontiguousarray(arr.transpose(2, 0, 1)[None, ...])
