"""
Genera los recursos graficos de marca para los instaladores de UnityLink /
UnityLink Studio (Peace Audio Labs). Solo depende de Pillow (pip install pillow).
Se ejecuta en CI justo antes de empaquetar, asi nunca se transmiten binarios
por los tools de MCP/GitHub -- solo este script de texto.
"""
import math
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BLUE = (63, 169, 255)
MINT = (46, 242, 201)
BG_TOP = (14, 18, 28)
BG_BOT = (5, 7, 12)
FG = (230, 236, 244)
MUTED = (150, 160, 175)

HERE = os.path.dirname(os.path.abspath(__file__))


def find_font(name):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/" + name,
        "C:\\Windows\\Fonts\\arialbd.ttf" if "Bold" in name else "C:\\Windows\\Fonts\\arial.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if "Bold" in name else "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/Library/Fonts/Arial Bold.ttf" if "Bold" in name else "/Library/Fonts/Arial.ttf",
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    return None


def font(name, size):
    path = find_font(name)
    if path:
        return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def vgrad(w, h, top, bot):
    img = Image.new("RGB", (w, h))
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        c = lerp(top, bot, t)
        for x in range(w):
            px[x, y] = c
    return img


def add_glow(img, cx, cy, r, color, strength=120):
    glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color + (strength,))
    glow = glow.filter(ImageFilter.GaussianBlur(max(1, r // 2)))
    img.paste(Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB"), (0, 0))
    return img


def grad_text(draw, img, xy, text, fnt, c1, c2, anchor="mm"):
    bbox = draw.textbbox((0, 0), text, font=fnt)
    w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
    mask = Image.new("L", (w + 4, h + 4), 0)
    md = ImageDraw.Draw(mask)
    md.text((2 - bbox[0], 2 - bbox[1]), text, font=fnt, fill=255)
    grad = Image.new("RGB", (w + 4, h + 4))
    gp = grad.load()
    for x in range(w + 4):
        t = x / max(1, w + 3)
        c = lerp(c1, c2, t)
        for y in range(h + 4):
            gp[x, y] = c
    x, y = xy
    if anchor == "mm":
        x -= (w + 4) / 2
        y -= (h + 4) / 2
    elif anchor == "ma":
        x -= (w + 4) / 2
    img.paste(grad, (int(x), int(y)), mask)


def letterspace(draw, img, xy, text, fnt, fill, spacing, anchor_center_x=None):
    widths = [draw.textlength(ch, font=fnt) for ch in text]
    total = sum(widths) + spacing * (len(text) - 1)
    x, y = xy
    if anchor_center_x is not None:
        x = anchor_center_x - total / 2
    for ch, w in zip(text, widths):
        draw.text((x, y), ch, font=fnt, fill=fill, anchor="lm")
        x += w + spacing


def panel(draw, box, radius=14, fill=(12, 15, 22, 235), outline=(60, 70, 85, 180)):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=1)


# ---- Logotipo UnityLink (dibujado a mano, identico al icon.svg de la marca) ----
_WAVE_SEGS = [
    ((76, 236), (92, 290), (100, 360), (116, 360)),
    ((116, 360), (146, 360), (168, 150), (210, 150)),
    ((210, 150), (246, 150), (266, 280), (300, 280)),
    ((300, 280), (332, 280), (350, 222), (390, 222)),
    ((390, 222), (420, 222), (430, 236), (446, 236)),
]


def _cubic(p0, p1, p2, p3, t):
    mt = 1 - t
    x = mt ** 3 * p0[0] + 3 * mt ** 2 * t * p1[0] + 3 * mt * t ** 2 * p2[0] + t ** 3 * p3[0]
    y = mt ** 3 * p0[1] + 3 * mt ** 2 * t * p1[1] + 3 * mt * t ** 2 * p2[1] + t ** 3 * p3[1]
    return (x, y)


def make_logo(size):
    """Devuelve una imagen RGBA size x size con el logotipo de UnityLink."""
    scale = size / 512.0
    ss = 4  # supersample para que el trazo quede suave
    big = size * ss
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    radius = int(112 * scale * ss)
    d.rounded_rectangle([0, 0, big - 1, big - 1], radius=radius, fill=(7, 9, 15, 255))

    pts = []
    for p0, p1, p2, p3 in _WAVE_SEGS:
        for i in range(60):
            t = i / 60
            pts.append(_cubic(p0, p1, p2, p3, t))
    pts.append(_WAVE_SEGS[-1][3])
    pts = [(x * scale * ss, y * scale * ss) for x, y in pts]
    width = max(2, int(34 * scale * ss))
    n = len(pts) - 1
    for i in range(n):
        t = i / n
        col = lerp(BLUE, MINT, t)
        d.line([pts[i], pts[i + 1]], fill=col + (255,), width=width, joint="curve")
    # tapas redondeadas en los extremos
    r = width / 2
    for (x, y), col in ((pts[0], BLUE), (pts[-1], MINT)):
        d.ellipse([x - r, y - r, x + r, y + r], fill=col + (255,))

    img = img.resize((size, size), Image.LANCZOS)
    return img


def make_studio_logo(size):
    """Logo oficial de UnityLink Studio (onda + STUDIO). Se carga de
    studio_logo.png, que es el mismo dibujo que server/public/icon.svg.
    Solo lo usan las piezas del instalador de Studio; el plugin sigue con make_logo."""
    lg = Image.open(os.path.join(HERE, "studio_logo.png")).convert("RGBA")
    return lg.resize((size, size), Image.LANCZOS)


def paste_logo(img, cx, cy, size, maker=make_logo):
    lg = maker(size)
    img.paste(lg, (int(cx - size / 2), int(cy - size / 2)), lg)


def plugin_mock(img, box):
    x0, y0, x1, y1 = box
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    panel(d, box, radius=16)
    w = x1 - x0
    h = y1 - y0
    d.rounded_rectangle([x0 + 10, y0 + 10, x1 - 10, y0 + h * 0.14], radius=6, fill=(255, 255, 255, 18))
    pts = []
    n = 40
    wave_top = y0 + h * 0.22
    wave_bot = y0 + h * 0.46
    for i in range(n + 1):
        t = i / n
        yy = wave_top + (wave_bot - wave_top) * 0.5 * (1 + math.sin(t * 7.2 + 0.6) * math.exp(-((t - 0.5) ** 2) * 2))
        xx = x0 + 14 + (w - 28) * t
        pts.append((xx, yy))
    for i in range(len(pts) - 1):
        t = i / len(pts)
        d.line([pts[i], pts[i + 1]], fill=lerp(BLUE, MINT, t) + (255,), width=3)
    bars = 10
    bar_area_x0 = x0 + 14
    bar_area_x1 = x1 - 14
    bar_w = (bar_area_x1 - bar_area_x0) / bars - 4
    base_y = y0 + h * 0.66
    heights = [0.22, 0.4, 0.65, 0.5, 0.78, 0.6, 0.42, 0.68, 0.35, 0.5]
    for i in range(bars):
        bx = bar_area_x0 + i * (bar_w + 4)
        bh = (h * 0.22) * heights[i]
        t = i / (bars - 1)
        d.rounded_rectangle([bx, base_y - bh, bx + bar_w, base_y], radius=2, fill=lerp(BLUE, MINT, t) + (210,))
    for i, kx in enumerate([x0 + w * 0.28, x0 + w * 0.72]):
        ky = y0 + h * 0.86
        r = h * 0.07
        d.ellipse([kx - r, ky - r, kx + r, ky + r], outline=(200, 210, 220, 200), width=2)
        ang = -2.2 + i * 1.1
        d.line([(kx, ky), (kx + r * 0.8 * math.cos(ang), ky + r * 0.8 * math.sin(ang))],
               fill=MINT + (255,), width=2)
    img.paste(Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB"), (0, 0))


def studio_mock(img, box):
    x0, y0, x1, y1 = box
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    panel(d, box, radius=16)
    w = x1 - x0
    h = y1 - y0
    d.rounded_rectangle([x0 + 10, y0 + 10, x1 - 10, y0 + h * 0.14], radius=6, fill=(255, 255, 255, 18))
    rows = 4
    row_h = (h * 0.76) / rows
    for i in range(rows):
        ry0 = y0 + h * 0.18 + i * row_h
        ry1 = ry0 + row_h - 8
        t = i / (rows - 1)
        d.rounded_rectangle([x0 + 12, ry0, x0 + 12 + (h * 0.09), ry1], radius=6, fill=lerp(BLUE, MINT, t) + (210,))
        d.rounded_rectangle([x0 + 20 + (h * 0.09), ry0 + (ry1 - ry0) * 0.3, x1 - 14, ry0 + (ry1 - ry0) * 0.55],
                             radius=3, fill=(220, 226, 234, 140))
        d.rounded_rectangle([x0 + 20 + (h * 0.09), ry0 + (ry1 - ry0) * 0.65, x0 + (x1 - x0) * 0.55, ry0 + (ry1 - ry0) * 0.8],
                             radius=3, fill=(140, 150, 165, 110))
    img.paste(Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB"), (0, 0))


def build_portrait(w, h, title, subtitle, mock_fn, out, logo_maker=make_logo):
    img = vgrad(w, h, BG_TOP, BG_BOT)
    img = add_glow(img, int(w * 0.5), int(h * 0.12), int(w * 1.1), BLUE, 70)
    img = add_glow(img, int(w * 0.9), int(h * 0.55), int(w * 0.9), MINT, 55)
    draw = ImageDraw.Draw(img)

    logo_size = int(w * 0.34)
    paste_logo(img, w / 2, h * 0.145, logo_size, logo_maker)
    draw = ImageDraw.Draw(img)

    size = int(w * 0.135)
    title_font = font("DejaVuSans-Bold.ttf", size)
    max_w = w * 0.92
    while draw.textlength(title, font=title_font) > max_w and size > 8:
        size -= 1
        title_font = font("DejaVuSans-Bold.ttf", size)
    grad_text(draw, img, (w / 2, h * 0.275), title, title_font, BLUE, MINT)
    draw = ImageDraw.Draw(img)

    sub_font = font("DejaVuSans.ttf", max(8, int(w * 0.042)))
    bbox = draw.textbbox((0, 0), subtitle, font=sub_font)
    draw.text((w / 2 - (bbox[2] - bbox[0]) / 2, h * 0.315), subtitle, font=sub_font, fill=MUTED)

    mock_box = (w * 0.10, h * 0.40, w * 0.90, h * 0.86)
    mock_fn(img, mock_box)
    draw = ImageDraw.Draw(img)

    foot_font = font("DejaVuSans-Bold.ttf", max(7, int(w * 0.052)))
    letterspace(draw, img, (0, h * 0.935), "PEACE AUDIO LABS", foot_font, FG, max(1, w * 0.012),
                anchor_center_x=w / 2)
    tag_font = font("DejaVuSans.ttf", max(6, int(w * 0.03)))
    bbox = draw.textbbox((0, 0), "Disenado por Nacho Peace", font=tag_font)
    draw.text((w / 2 - (bbox[2] - bbox[0]) / 2, h * 0.965), "Disenado por Nacho Peace",
              font=tag_font, fill=(110, 120, 135))

    img.convert("RGB").save(out)
    print("wrote", out, img.size)


def build_small(w, h, out):
    img = vgrad(w, h, BG_TOP, BG_BOT)
    size = int(min(w, h) * 0.86)
    paste_logo(img, w / 2, h / 2, size)
    img.convert("RGB").save(out)
    print("wrote", out, img.size)


def build_dmg_bg(w, h, out):
    img = vgrad(w, h, BG_TOP, BG_BOT)
    img = add_glow(img, int(w * 0.5), int(h * 0.18), int(w * 0.6), BLUE, 65)
    img = add_glow(img, int(w * 0.5), int(h * 0.85), int(w * 0.5), MINT, 40)
    draw = ImageDraw.Draw(img)
    logo_size = int(h * 0.20)
    paste_logo(img, w / 2, h * 0.145, logo_size, make_studio_logo)
    draw = ImageDraw.Draw(img)
    title_font = font("DejaVuSans-Bold.ttf", int(h * 0.085))
    grad_text(draw, img, (w / 2, h * 0.30), "UnityLink Studio", title_font, BLUE, MINT)
    draw = ImageDraw.Draw(img)
    sub_font = font("DejaVuSans.ttf", int(h * 0.032))
    bbox = draw.textbbox((0, 0), "Arrastra el icono a Applications", font=sub_font)
    draw.text((w / 2 - (bbox[2] - bbox[0]) / 2, h * 0.37),
              "Arrastra el icono a Applications", font=sub_font, fill=MUTED)
    foot_font = font("DejaVuSans-Bold.ttf", int(h * 0.04))
    letterspace(draw, img, (0, h * 0.945), "PEACE AUDIO LABS", foot_font, FG, h * 0.01, anchor_center_x=w / 2)
    img.convert("RGB").save(out)
    print("wrote", out, img.size)


def build_mac_bg_logo(size, out):
    lg = make_logo(size)
    lg.save(out)
    print("wrote", out, lg.size)


def build_ico(size_base, out, maker=make_logo):
    lg = maker(256)
    lg.save(out, sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
    print("wrote", out)


def to_bmp24(png_path, bmp_path):
    im = Image.open(png_path).convert("RGB")
    im.save(bmp_path, "BMP")
    print("wrote", bmp_path, im.size)


if __name__ == "__main__":
    import sys
    out = HERE
    if "--out" in sys.argv:
        out = sys.argv[sys.argv.index("--out") + 1]
        os.makedirs(out, exist_ok=True)
    build_portrait(200, 383, "UnityLink", "VST3 - AU - Standalone", plugin_mock,
                    os.path.join(out, "plugin_wizard.png"))
    build_portrait(164, 314, "UnityLink", "Studio - Panel de estudio", studio_mock,
                    os.path.join(out, "studio_wizard.png"), logo_maker=make_studio_logo)
    build_small(55, 58, os.path.join(out, "wizard_small.png"))
    build_dmg_bg(660, 420, os.path.join(out, "studio_dmg_bg.png"))
    build_mac_bg_logo(110, os.path.join(out, "mac_bg_logo.png"))
    build_ico(256, os.path.join(out, "unitylink.ico"))
    # Icono del instalador de Studio: el mismo .ico nitido de la app (dibujado
    # tamano por tamano), en vez de achicar la imagen grande.
    import shutil
    shutil.copyfile(os.path.join(HERE, "studio_icon.ico"), os.path.join(out, "studio_header.ico"))
    print("wrote", os.path.join(out, "studio_header.ico"))

    to_bmp24(os.path.join(out, "plugin_wizard.png"), os.path.join(out, "plugin_wizard.bmp"))
    to_bmp24(os.path.join(out, "wizard_small.png"), os.path.join(out, "wizard_small.bmp"))
    to_bmp24(os.path.join(out, "studio_wizard.png"), os.path.join(out, "studio_wizard.bmp"))
