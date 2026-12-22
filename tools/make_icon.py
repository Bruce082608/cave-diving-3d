"""Generate CaveDive desktop & Steam icons (PNG, multi-size ICO, 184x184 Steam JPG)."""
import math
import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESKTOP = os.path.join(ROOT, "desktop")
STEAM_DIR = os.path.join(DESKTOP, "steam")
os.makedirs(STEAM_DIR, exist_ok=True)


def render_icon(size=512):
    img = Image.new("RGBA", (size, size), (5, 16, 20, 255))
    px = img.load()
    cx, cy = size * 0.5, size * 0.30

    # Deep cenote gradient with sunlit cyan-teal well overhead fading into abyssal dark
    for y in range(size):
        ny = y / size
        for x in range(size):
            nx = x / size
            dx = (x - cx) / (size * 0.52)
            dy = (y - cy) / (size * 0.62)
            r = math.hypot(dx, dy)
            well = max(0.0, 1.0 - r * 0.92) ** 2.1
            shaft = max(0.0, 1.0 - abs(nx - 0.5) * 2.4 - max(0.0, ny - 0.25) * 0.85) ** 1.8

            # Base abyss (#061216) + cenote teal (#144852) + sunlit cyan (#4ad7d8)
            red = 6 + well * 42 + shaft * 36
            grn = 18 + well * 140 + shaft * 92
            blu = 23 + well * 155 + shaft * 96
            px[x, y] = (
                min(255, int(red)),
                min(255, int(grn)),
                min(255, int(blu)),
                255,
            )

    # Volumetric golden dive flashlight beam cutting diagonally from bottom-left into cave depth
    beam = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(beam)
    bdraw.polygon(
        [
            (size * 0.16, size * 0.88),
            (size * 0.44, size * 0.20),
            (size * 0.84, size * 0.46),
            (size * 0.28, size * 0.94),
        ],
        fill=(244, 207, 122, 62),
    )
    beam = beam.filter(ImageFilter.GaussianBlur(size * 0.045))
    img = Image.alpha_composite(img, beam)

    # Karst limestone cave arch framing left, right, and bottom silhouettes
    rock = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(rock)
    # Left stalactite / cave wall
    rdraw.polygon(
        [
            (0, 0),
            (size * 0.34, 0),
            (size * 0.28, size * 0.14),
            (size * 0.20, size * 0.22),
            (size * 0.24, size * 0.36),
            (size * 0.16, size * 0.50),
            (size * 0.22, size * 0.68),
            (size * 0.14, size * 0.84),
            (size * 0.32, size * 1.00),
            (0, size * 1.00),
        ],
        fill=(8, 17, 20, 245),
    )
    # Right cave wall & stalactites
    rdraw.polygon(
        [
            (size, 0),
            (size * 0.66, 0),
            (size * 0.72, size * 0.13),
            (size * 0.80, size * 0.23),
            (size * 0.76, size * 0.38),
            (size * 0.84, size * 0.53),
            (size * 0.77, size * 0.70),
            (size * 0.86, size * 0.86),
            (size * 0.68, size * 1.00),
            (size, size * 1.00),
        ],
        fill=(7, 15, 18, 248),
    )
    # Subtle teal rim lighting on cave inner edges
    rdraw.line(
        [
            (size * 0.34, 0),
            (size * 0.28, size * 0.14),
            (size * 0.20, size * 0.22),
            (size * 0.24, size * 0.36),
            (size * 0.16, size * 0.50),
        ],
        fill=(94, 218, 224, 95),
        width=max(2, size // 120),
    )
    rdraw.line(
        [
            (size * 0.66, 0),
            (size * 0.72, size * 0.13),
            (size * 0.80, size * 0.23),
            (size * 0.76, size * 0.38),
            (size * 0.84, size * 0.53),
        ],
        fill=(94, 218, 224, 85),
        width=max(2, size // 120),
    )
    img = Image.alpha_composite(img, rock)

    # White braided guideline curving cleanly through the cenote opening
    line_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ldraw = ImageDraw.Draw(line_layer)
    pts = []
    for i in range(41):
        t = i / 40.0
        x = size * (0.14 + 0.74 * t)
        y = size * (0.76 - 0.36 * math.sin(t * math.pi * 0.85) - 0.14 * t)
        pts.append((x, y))
    # Soft glow behind guideline
    ldraw.line(pts, fill=(236, 230, 210, 95), width=max(4, size // 26), joint="curve")
    line_glow = line_layer.filter(ImageFilter.GaussianBlur(size * 0.015))
    img = Image.alpha_composite(img, line_glow)

    crisp = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    cdraw = ImageDraw.Draw(crisp)
    cdraw.line(pts, fill=(236, 230, 210, 255), width=max(3, size // 44), joint="curve")

    # Iconic cave-diving directional line arrow (amber gold, pointing toward surface exit)
    ax, ay = size * 0.52, size * 0.48
    ang = -0.52  # pointing up-right toward the sunlit cenote opening
    ca, sa = math.cos(ang), math.sin(ang)

    def rot(lx, ly):
        return (ax + lx * ca - ly * sa, ay + lx * sa + ly * ca)

    s = size * 0.21
    arrow_poly = [
        rot(s * 1.05, 0.0),          # sharp tip pointing to exit
        rot(-s * 0.78, -s * 0.62),   # upper wing
        rot(-s * 0.48, -s * 0.18),   # notch inner top
        rot(-s * 0.92, -s * 0.18),   # tail top
        rot(-s * 0.92, s * 0.18),    # tail bottom
        rot(-s * 0.48, s * 0.18),    # notch inner bottom
        rot(-s * 0.78, s * 0.62),    # lower wing
    ]

    # Glow around line arrow
    aglow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(aglow).polygon(arrow_poly, fill=(244, 207, 122, 165))
    aglow = aglow.filter(ImageFilter.GaussianBlur(size * 0.028))
    img = Image.alpha_composite(img, aglow)

    # Crisp arrow fill + rim highlight + center hole
    cdraw.polygon(arrow_poly, fill=(244, 207, 122, 255), outline=(255, 245, 210, 255))
    hole_r = size * 0.028
    hx, hy = rot(-s * 0.10, 0.0)
    cdraw.ellipse((hx - hole_r, hy - hole_r, hx + hole_r, hy + hole_r), fill=(12, 36, 44, 255))

    # Rising dive bubbles for underwater life & instant readability at 32px
    bubbles = [
        (0.42, 0.25, 0.022),
        (0.47, 0.17, 0.015),
        (0.56, 0.22, 0.018),
        (0.37, 0.33, 0.012),
    ]
    for bx, by, br in bubbles:
        x0, y0, r = bx * size, by * size, br * size
        cdraw.ellipse((x0 - r, y0 - r, x0 + r, y0 + r), fill=(175, 245, 248, 120), outline=(228, 252, 255, 220), width=max(1, size // 160))

    img = Image.alpha_composite(img, crisp)

    # Subtle rounded vignette border for polished desktop icon appearance
    border = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bdr = ImageDraw.Draw(border)
    pad = max(2, size // 64)
    bdr.rounded_rectangle(
        (pad, pad, size - pad, size - pad),
        radius=size // 8,
        outline=(118, 200, 205, 90),
        width=max(2, size // 96),
    )
    img = Image.alpha_composite(img, border)
    return img


def main():
    master = render_icon(512)
    png_256 = master.resize((256, 256), Image.Resampling.LANCZOS)
    png_path = os.path.join(DESKTOP, "icon.png")
    ico_path = os.path.join(DESKTOP, "icon.ico")
    steam_jpg = os.path.join(STEAM_DIR, "icon_184.jpg")

    png_256.save(png_path, format="PNG")
    master.save(
        ico_path,
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    master.resize((184, 184), Image.Resampling.LANCZOS).convert("RGB").save(steam_jpg, format="JPEG", quality=95)
    print("Generated:", png_path, ico_path, steam_jpg)


if __name__ == "__main__":
    main()
