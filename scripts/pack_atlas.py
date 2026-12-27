#!/usr/bin/env python3
"""
Loot Lane — Phase 4 Reproducible Atlas Packer (PixiJS v8 Spritesheet)
Cleans raw Nano Banana JPGs (black-to-alpha for additive VFX, magenta/green
chroma-key + edge despill for normal sprites), reuses existing transparent PNGs,
synthesizes procedural VFX frames when raw files are absent, extrudes 1px edges
with 2px padding, shelf-packs into power-of-two atlases, and writes PixiJS v8 JSON.

Outputs:
  - src/assets/vfx/vfx_atlas.{png,json}       (target <= 350 KB)
  - src/assets/sprites/entities_atlas.{png,json} (target <= 550 KB)
  - src/assets/sprites/bosses_atlas.{png,json}   (target <= 550 KB)
"""

from __future__ import annotations

import json
import math
import os
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent


@dataclass
class FrameSpec:
    name: str
    w: int
    h: int
    blend: str  # "normal" | "add"
    anchor: Tuple[float, float]
    source_path: Optional[Path] = None


def detect_key_mode(rgb: np.ndarray, blend: str) -> str:
    """Detect whether background is black ('black'), magenta ('magenta'), or green ('green')."""
    if blend == "add":
        return "black"
    h, w, _ = rgb.shape
    corners = np.array(
        [
            rgb[2, 2],
            rgb[2, w - 3],
            rgb[h - 3, 2],
            rgb[h - 3, w - 3],
        ],
        dtype=np.float32,
    )
    med = np.median(corners, axis=0)
    r, g, b = float(med[0]), float(med[1]), float(med[2])
    if r < 30 and g < 30 and b < 30:
        return "black"
    if g > 170 and r < 100 and b < 100:
        return "green"
    if r > 170 and b > 170 and g < 100:
        return "magenta"
    return "magenta"


def clean_black_additive(im: Image.Image) -> Image.Image:
    """Convert pitch-black background additive VFX into clean RGBA (halo-free)."""
    arr = np.array(im.convert("RGB"), dtype=np.float32) / 255.0
    lum = np.max(arr, axis=2)
    # Soft floor to eliminate JPEG compression blocks near black
    floor = 0.045
    alpha = np.clip((lum - floor) / (1.0 - floor), 0.0, 1.0)
    # Unpremultiply slightly to preserve bright core colors under additive blend
    safe_lum = np.maximum(lum, 1e-4)[..., None]
    out_rgb = np.where(alpha[..., None] > 0.0, np.clip(arr / np.maximum(safe_lum, 0.35), 0.0, 1.0), 0.0)
    rgba = np.dstack([out_rgb * 255.0, alpha * 255.0]).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def clean_chroma_key(im: Image.Image, key: str) -> Image.Image:
    """Chroma-key magenta (#FF00FF) or green (#00FF00) with smooth edge despill."""
    arr = np.array(im.convert("RGB"), dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    if key == "magenta":
        # Magenta dominance: high R and B, low G
        rb_min = np.minimum(r, b)
        chroma = rb_min - g
        dist = np.sqrt((255.0 - r) ** 2 + g**2 + (255.0 - b) ** 2)
        is_bg = (chroma > 78.0) & (dist < 155.0)
        soft = np.clip((chroma - 35.0) / 55.0, 0.0, 1.0) * np.clip((185.0 - dist) / 70.0, 0.0, 1.0)
        alpha = np.where(is_bg, 0.0, 1.0 - soft * 0.85)
        # Edge despill: clamp R and B toward G where magenta spill occurs on semi-transparent edges
        spill = (alpha < 0.98) & (alpha > 0.0) & (chroma > 18.0)
        despilled_r = np.where(spill, np.minimum(r, g + 28.0), r)
        despilled_b = np.where(spill, np.minimum(b, g + 28.0), b)
        out_r, out_g, out_b = despilled_r, g, despilled_b
    else:
        # Green dominance: high G, low R and B
        rb_max = np.maximum(r, b)
        chroma = g - rb_max
        dist = np.sqrt(r**2 + (255.0 - g) ** 2 + b**2)
        is_bg = (chroma > 72.0) & (dist < 165.0)
        soft = np.clip((chroma - 30.0) / 55.0, 0.0, 1.0) * np.clip((195.0 - dist) / 70.0, 0.0, 1.0)
        alpha = np.where(is_bg, 0.0, 1.0 - soft * 0.85)
        spill = (alpha < 0.98) & (alpha > 0.0) & (chroma > 18.0)
        out_g = np.where(spill, np.minimum(g, rb_max + 20.0), g)
        out_r, out_b = r, b

    # Clean tiny isolated dust specks
    alpha = np.where(alpha < 0.06, 0.0, alpha)
    rgba = np.dstack([out_r, out_g, out_b, alpha * 255.0]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def crop_and_fit(im: Image.Image, target_w: int, target_h: int) -> Image.Image:
    """Auto-crop non-transparent bounds and fit centered inside (target_w, target_h)."""
    arr = np.array(im)
    alpha = arr[:, :, 3]
    ys, xs = np.where(alpha > 14)
    if len(xs) == 0 or len(ys) == 0:
        return Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = im.crop((x0, y0, x1, y1))

    cw, ch = cropped.size
    margin = 2 if min(target_w, target_h) >= 48 else 1
    avail_w = max(1, target_w - margin * 2)
    avail_h = max(1, target_h - margin * 2)
    scale = min(avail_w / cw, avail_h / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    ox = (target_w - nw) // 2
    oy = (target_h - nh) // 2
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def synthesize_procedural_vfx(name: str, w: int, h: int) -> Image.Image:
    """High-precision procedural fallbacks for vfx_glow_soft and missing status/combo frames."""
    if name == "vfx_glow_soft":
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        cx, cy = (w - 1) * 0.5, (h - 1) * 0.5
        r = np.sqrt(((xx - cx) / (w * 0.48)) ** 2 + ((yy - cy) / (h * 0.48)) ** 2)
        falloff = np.clip(1.0 - r, 0.0, 1.0) ** 2.2
        rgba = np.zeros((h, w, 4), dtype=np.uint8)
        rgba[:, :, 0:3] = 255
        rgba[:, :, 3] = (falloff * 255.0).astype(np.uint8)
        return Image.fromarray(rgba, mode="RGBA")

    # Supersample 2x for crisp anti-aliased vector shapes
    sw, sh = w * 2, h * 2
    im = Image.new("RGBA", (sw, sh), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)
    cx, cy = sw / 2, sh / 2

    if name == "status_cryo_shell":
        # Jagged translucent ice-crystal ring collar framing enemy center
        rad_out = sw * 0.44
        rad_in = sw * 0.30
        for i in range(8):
            ang = i * math.pi / 4.0
            ang_l = ang - 0.16
            ang_r = ang + 0.16
            pts = [
                (cx + math.cos(ang_l) * rad_in, cy + math.sin(ang_l) * rad_in),
                (cx + math.cos(ang) * rad_out, cy + math.sin(ang) * rad_out),
                (cx + math.cos(ang_r) * rad_in, cy + math.sin(ang_r) * rad_in),
                (cx + math.cos(ang) * (rad_in * 0.82), cy + math.sin(ang) * (rad_in * 0.82)),
            ]
            draw.polygon(pts, fill=(195, 244, 255, 190), outline=(240, 252, 255, 240))
        draw.ellipse(
            [cx - rad_in, cy - rad_in, cx + rad_in, cy + rad_in],
            outline=(147, 229, 255, 210),
            width=4,
        )

    elif name == "status_shock_halo":
        # Circular crackling electric arc halo with inward snapping bolts
        rad = sw * 0.38
        pts = []
        steps = 24
        for i in range(steps + 1):
            ang = (i / steps) * math.pi * 2.0
            jitter = ((i * 7) % 3 - 1) * (sw * 0.045)
            r = rad + jitter
            pts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r))
        draw.line(pts, fill=(210, 160, 255, 235), width=8, joint="curve")
        draw.line(pts, fill=(255, 250, 210, 255), width=3, joint="curve")
        for k in range(4):
            ang = k * math.pi * 0.5 + 0.35
            p1 = (cx + math.cos(ang) * rad, cy + math.sin(ang) * rad)
            p2 = (cx + math.cos(ang + 0.12) * (rad * 0.72), cy + math.sin(ang + 0.12) * (rad * 0.72))
            p3 = (cx + math.cos(ang - 0.05) * (rad * 0.48), cy + math.sin(ang - 0.05) * (rad * 0.48))
            draw.line([p1, p2, p3], fill=(255, 252, 220, 245), width=4)

    elif name == "status_plasma_wreath":
        # Twin rising stylized flame plumes framing upper enemy shoulders
        for side in (-1, 1):
            bx = cx + side * sw * 0.27
            by = cy + sh * 0.14
            outer = [
                (bx - side * sw * 0.08, by + sh * 0.16),
                (bx + side * sw * 0.14, by - sh * 0.04),
                (bx + side * sw * 0.02, by - sh * 0.44),
                (bx - side * sw * 0.11, by - sh * 0.18),
            ]
            inner = [
                (bx - side * sw * 0.04, by + sh * 0.08),
                (bx + side * sw * 0.07, by - sh * 0.04),
                (bx + side * sw * 0.01, by - sh * 0.30),
                (bx - side * sw * 0.06, by - sh * 0.12),
            ]
            draw.polygon(outer, fill=(255, 90, 40, 225))
            draw.polygon(inner, fill=(255, 230, 110, 245))
        im = im.filter(ImageFilter.GaussianBlur(radius=1.2))

    elif name == "status_corrosive_drip":
        # Dripping viscous acid splatter mask with 3 glossy bubbling blisters
        blobs = [
            (cx - sw * 0.22, cy - sh * 0.10, sw * 0.14),
            (cx + sw * 0.20, cy - sh * 0.04, sw * 0.12),
            (cx, cy + sh * 0.18, sw * 0.16),
            (cx - sw * 0.14, cy + sh * 0.28, sw * 0.08),
            (cx + sw * 0.18, cy + sh * 0.24, sw * 0.09),
        ]
        for bx, by, br in blobs:
            draw.ellipse([bx - br, by - br, bx + br, by + br], fill=(132, 255, 46, 215), outline=(45, 95, 18, 230), width=3)
            # Specular highlight
            hr = br * 0.32
            draw.ellipse([bx - br * 0.42, by - br * 0.45, bx - br * 0.42 + hr, by - br * 0.45 + hr], fill=(236, 255, 185, 245))

    elif name == "combo_superconduct":
        # 6-point jagged ice-and-lightning shatter mandala
        for i in range(6):
            ang = i * math.pi / 3.0
            r_tip = sw * 0.46
            r_mid = sw * 0.16
            pts = [
                (cx + math.cos(ang - 0.18) * r_mid, cy + math.sin(ang - 0.18) * r_mid),
                (cx + math.cos(ang) * r_tip, cy + math.sin(ang) * r_tip),
                (cx + math.cos(ang + 0.18) * r_mid, cy + math.sin(ang + 0.18) * r_mid),
            ]
            col = (210, 175, 255, 235) if i % 2 == 0 else (165, 238, 255, 235)
            draw.polygon(pts, fill=col)
        draw.ellipse([cx - sw * 0.16, cy - sw * 0.16, cx + sw * 0.16, cy + sw * 0.16], fill=(255, 255, 255, 250))
        im = im.filter(ImageFilter.GaussianBlur(radius=1.5))

    elif name == "combo_meltdown":
        # Violent boiling thermal-acid magma starburst plume
        for i in range(10):
            ang = i * math.pi / 5.0
            r_tip = sw * (0.44 if i % 2 == 0 else 0.32)
            r_base = sw * 0.14
            pts = [
                (cx + math.cos(ang - 0.24) * r_base, cy + math.sin(ang - 0.24) * r_base),
                (cx + math.cos(ang) * r_tip, cy + math.sin(ang) * r_tip),
                (cx + math.cos(ang + 0.24) * r_base, cy + math.sin(ang + 0.24) * r_base),
            ]
            col = (217, 255, 0, 235) if i % 2 == 0 else (255, 88, 42, 230)
            draw.polygon(pts, fill=col)
        draw.ellipse([cx - sw * 0.20, cy - sw * 0.20, cx + sw * 0.20, cy + sw * 0.20], fill=(255, 252, 170, 250))
        im = im.filter(ImageFilter.GaussianBlur(radius=1.8))

    elif name == "combo_thermal_shatter":
        # Radial superheated steam ring & flying fractured crystal shards
        rad = sw * 0.34
        draw.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], outline=(255, 240, 220, 225), width=12)
        for i in range(12):
            ang = i * math.pi / 6.0
            r0 = sw * 0.18
            r1 = sw * 0.47
            pts = [
                (cx + math.cos(ang - 0.08) * r0, cy + math.sin(ang - 0.08) * r0),
                (cx + math.cos(ang) * r1, cy + math.sin(ang) * r1),
                (cx + math.cos(ang + 0.08) * r0, cy + math.sin(ang + 0.08) * r0),
            ]
            col = (147, 229, 255, 240) if i % 2 == 0 else (255, 168, 86, 240)
            draw.polygon(pts, fill=col)
        im = im.filter(ImageFilter.GaussianBlur(radius=1.0))

    elif name == "combo_acid_arc":
        # Venomous branched bio-electric tesla splat starburst
        for i in range(8):
            ang = i * math.pi / 4.0
            p0 = (cx, cy)
            p1 = (cx + math.cos(ang + 0.14) * sw * 0.22, cy + math.sin(ang + 0.14) * sw * 0.22)
            p2 = (cx + math.cos(ang - 0.10) * sw * 0.36, cy + math.sin(ang - 0.10) * sw * 0.36)
            p3 = (cx + math.cos(ang) * sw * 0.47, cy + math.sin(ang) * sw * 0.47)
            draw.line([p0, p1, p2, p3], fill=(74, 222, 128, 240), width=10)
            draw.line([p0, p1, p2, p3], fill=(254, 240, 138, 255), width=4)
        draw.ellipse([cx - sw * 0.15, cy - sw * 0.15, cx + sw * 0.15, cy + sw * 0.15], fill=(240, 255, 175, 250))

    elif name == "vfx_acid_pool":
        # Top-down ragged bubbling glowing crater puddle
        pts = []
        steps = 20
        for i in range(steps):
            ang = (i / steps) * math.pi * 2.0
            wobble = 0.88 + 0.12 * math.sin(i * 3.0) * math.cos(i * 2.0)
            r = sw * 0.44 * wobble
            pts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r))
        draw.polygon(pts, fill=(85, 200, 32, 165), outline=(165, 255, 70, 235))
        draw.ellipse([cx - sw * 0.26, cy - sw * 0.26, cx + sw * 0.26, cy + sw * 0.26], fill=(217, 255, 0, 145))
        for bx, by, br in [
            (cx - sw * 0.16, cy - sh * 0.10, sw * 0.06),
            (cx + sw * 0.14, cy + sh * 0.08, sw * 0.07),
            (cx - sw * 0.04, cy + sh * 0.18, sw * 0.05),
            (cx + sw * 0.08, cy - sh * 0.16, sw * 0.045),
        ]:
            draw.ellipse([bx - br, by - br, bx + br, by + br], fill=(240, 255, 160, 235), outline=(95, 185, 28, 230), width=2)

    return im.resize((w, h), Image.Resampling.LANCZOS)


def extrude_paste(atlas: Image.Image, tile: Image.Image, x: int, y: int) -> None:
    """Paste tile at (x, y) and extrude 1px border outward to prevent WebGL bleed."""
    w, h = tile.size
    atlas.paste(tile, (x, y))
    # Top & bottom 1px strips
    top = tile.crop((0, 0, w, 1))
    bot = tile.crop((0, h - 1, w, h))
    left = tile.crop((0, 0, 1, h))
    right = tile.crop((w - 1, 0, w, h))
    atlas.paste(top, (x, y - 1))
    atlas.paste(bot, (x, y + h))
    atlas.paste(left, (x - 1, y))
    atlas.paste(right, (x + w, y))
    # Corners
    atlas.putpixel((x - 1, y - 1), tile.getpixel((0, 0)))
    atlas.putpixel((x + w, y - 1), tile.getpixel((w - 1, 0)))
    atlas.putpixel((x - 1, y + h), tile.getpixel((0, h - 1)))
    atlas.putpixel((x + w, y + h), tile.getpixel((w - 1, h - 1)))


def next_pow2(v: int) -> int:
    p = 1
    while p < v:
        p <<= 1
    return p


def pack_atlas(
    atlas_name: str,
    specs: List[FrameSpec],
    out_dir: Path,
    max_kb: int,
    qa_path: Optional[Path] = None,
) -> Tuple[Path, Path, int]:
    """Process frames, shelf-pack into power-of-two atlas, optimize PNG size, write PixiJS v8 JSON."""
    rendered: List[Tuple[FrameSpec, Image.Image]] = []
    for spec in specs:
        if spec.source_path and spec.source_path.exists():
            raw = Image.open(spec.source_path)
            if spec.source_path.suffix.lower() == ".png" and raw.mode == "RGBA":
                cleaned = raw
            else:
                rgb = np.array(raw.convert("RGB"))
                mode = detect_key_mode(rgb, spec.blend)
                if mode == "black":
                    cleaned = clean_black_additive(raw)
                else:
                    cleaned = clean_chroma_key(raw, mode)
            fitted = crop_and_fit(cleaned, spec.w, spec.h)
        else:
            fitted = synthesize_procedural_vfx(spec.name, spec.w, spec.h)
        rendered.append((spec, fitted))

    # Shelf-pack sorted by height descending
    pad = 2  # 2px transparent gutter + 1px extrude fits safely inside 3px margin
    margin = 3
    sorted_items = sorted(rendered, key=lambda it: (it[0].h, it[0].w), reverse=True)

    # Try atlas widths (512, 1024) to pick smallest power-of-two area
    best_layout = None
    for atlas_w in (512, 1024):
        cx, cy, shelf_h = margin, margin, 0
        placements: List[Tuple[FrameSpec, Image.Image, int, int]] = []
        ok = True
        for spec, img in sorted_items:
            if spec.w + margin * 2 > atlas_w:
                ok = False
                break
            if cx + spec.w + margin > atlas_w:
                cx = margin
                cy += shelf_h + pad + 2
                shelf_h = 0
            placements.append((spec, img, cx, cy))
            cx += spec.w + pad + 2
            shelf_h = max(shelf_h, spec.h)
        if not ok:
            continue
        atlas_h = next_pow2(cy + shelf_h + margin)
        if atlas_h <= 1024:
            area = atlas_w * atlas_h
            if best_layout is None or area < best_layout[0]:
                best_layout = (area, atlas_w, atlas_h, placements)

    if best_layout is None:
        raise RuntimeError(f"Atlas {atlas_name} did not fit in 1024x1024!")

    _, atlas_w, atlas_h, placements = best_layout
    atlas_img = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    frames_json: Dict[str, object] = {}

    for spec, img, px, py in placements:
        extrude_paste(atlas_img, img, px, py)
        frames_json[spec.name] = {
            "frame": {"x": px, "y": py, "w": spec.w, "h": spec.h},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": spec.w, "h": spec.h},
            "sourceSize": {"w": spec.w, "h": spec.h},
            "anchor": {"x": spec.anchor[0], "y": spec.anchor[1]},
        }

    out_dir.mkdir(parents=True, exist_ok=True)
    png_path = out_dir / f"{atlas_name}.png"
    json_path = out_dir / f"{atlas_name}.json"

    # Quantize entities/bosses cleanly with FASTOCTREE (preserves smooth RGBA alpha, ~60% smaller)
    # Keep vfx_atlas lossless if under 220 KB for smooth additive alpha gradients
    atlas_img.save(png_path, format="PNG", optimize=True, compress_level=9)
    size_bytes = png_path.stat().st_size
    if atlas_name != "vfx_atlas" or size_bytes > max_kb * 1024:
        quant = atlas_img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        quant.save(png_path, format="PNG", optimize=True, compress_level=9)
        size_bytes = png_path.stat().st_size

    meta = {
        "frames": frames_json,
        "meta": {
            "app": "loot-lane-pack-atlas",
            "version": "1.0",
            "image": f"{atlas_name}.png",
            "format": "RGBA8888",
            "size": {"w": atlas_w, "h": atlas_h},
            "scale": "1",
        },
    }
    json_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

    # Optional QA contact sheet (dark indigo left, checkerboard right)
    if qa_path:
        qa_w = atlas_w * 2
        qa = Image.new("RGB", (qa_w, atlas_h), (12, 9, 30))
        # Checkerboard on right half
        ck = np.zeros((atlas_h, atlas_w, 3), dtype=np.uint8)
        yy, xx = np.mgrid[0:atlas_h, 0:atlas_w]
        mask = ((xx // 16) + (yy // 16)) % 2 == 0
        ck[mask] = (60, 28, 74)
        ck[~mask] = (32, 16, 44)
        qa.paste(Image.fromarray(ck, mode="RGB"), (atlas_w, 0))
        qa.paste(atlas_img, (0, 0), atlas_img)
        qa.paste(atlas_img, (atlas_w, 0), atlas_img)
        qa_path.parent.mkdir(parents=True, exist_ok=True)
        qa.save(qa_path, format="PNG", optimize=True)

    print(
        f"[pack_atlas] {atlas_name}: {len(specs)} frames -> {atlas_w}x{atlas_h} "
        f"({size_bytes / 1024:.1f} KB / budget {max_kb} KB)"
    )
    return png_path, json_path, size_bytes


def main() -> int:
    raw_vfx = ROOT / "src/assets/raw/vfx_atlas_raw"
    raw_ent = ROOT / "src/assets/raw/entities_atlas_raw"
    raw_boss = ROOT / "src/assets/raw/bosses_atlas_raw"
    sprites_dir = ROOT / "src/assets/sprites"
    vfx_dir = ROOT / "src/assets/vfx"
    qa_dir = Path("/tmp/loot_lane_qa")

    def opt(folder: Path, stem: str) -> Optional[Path]:
        for ext in (".jpg", ".jpeg", ".png"):
            p = folder / f"{stem}{ext}"
            if p.exists():
                return p
        return None

    # 1) VFX Atlas (29 frames)
    vfx_specs = [
        # Projectiles (6)
        FrameSpec("proj_pulse_dart", 32, 64, "normal", (0.5, 0.5), opt(raw_vfx, "proj_pulse_dart")),
        FrameSpec("proj_prism_shard", 48, 64, "normal", (0.5, 0.5), opt(raw_vfx, "proj_prism_shard")),
        FrameSpec("proj_rail_lance", 40, 128, "normal", (0.5, 0.5), opt(raw_vfx, "proj_rail_lance")),
        FrameSpec("proj_gyro_rocket", 48, 80, "normal", (0.5, 0.5), opt(raw_vfx, "proj_gyro_rocket")),
        FrameSpec("proj_ricochet_disc", 64, 64, "normal", (0.5, 0.5), opt(raw_vfx, "proj_ricochet_disc")),
        FrameSpec("proj_arc_orb", 64, 64, "add", (0.5, 0.5), opt(raw_vfx, "proj_arc_orb")),
        # Muzzle Flashes (6)
        FrameSpec("muzzle_pulse", 64, 64, "add", (0.5, 0.85), opt(raw_vfx, "muzzle_pulse")),
        FrameSpec("muzzle_prism_cone", 96, 80, "add", (0.5, 0.85), opt(raw_vfx, "muzzle_prism_cone")),
        FrameSpec("muzzle_rail_spike", 64, 112, "add", (0.5, 0.88), opt(raw_vfx, "muzzle_rail_spike")),
        FrameSpec("muzzle_rocket_blast", 96, 96, "add", (0.5, 0.82), opt(raw_vfx, "muzzle_rocket_blast")),
        FrameSpec("muzzle_disc_flare", 96, 64, "add", (0.5, 0.80), opt(raw_vfx, "muzzle_disc_flare")),
        FrameSpec("muzzle_arc_snap", 80, 80, "add", (0.5, 0.85), opt(raw_vfx, "muzzle_arc_snap")),
        # Primitives (8)
        FrameSpec("vfx_glow_soft", 64, 64, "add", (0.5, 0.5), None),
        FrameSpec("vfx_ring_crisp", 128, 128, "add", (0.5, 0.5), opt(raw_vfx, "vfx_ring_crisp")),
        FrameSpec("vfx_zap_seg", 32, 128, "add", (0.5, 0.5), opt(raw_vfx, "vfx_zap_seg")),
        FrameSpec("vfx_ice_shard", 32, 48, "normal", (0.5, 0.5), opt(raw_vfx, "vfx_ice_shard")),
        FrameSpec("vfx_flame_tongue", 48, 64, "add", (0.5, 0.75), opt(raw_vfx, "vfx_flame_tongue")),
        FrameSpec("vfx_acid_drop", 32, 32, "normal", (0.5, 0.5), opt(raw_vfx, "vfx_acid_drop")),
        FrameSpec("vfx_smoke_puff", 64, 64, "normal", (0.5, 0.5), opt(raw_vfx, "vfx_smoke_puff")),
        FrameSpec("vfx_star_flare", 48, 48, "add", (0.5, 0.5), opt(raw_vfx, "vfx_star_flare")),
        # Status Overlays (4)
        FrameSpec("status_cryo_shell", 96, 96, "normal", (0.5, 0.5), opt(raw_vfx, "status_cryo_shell")),
        FrameSpec("status_shock_halo", 96, 96, "add", (0.5, 0.5), opt(raw_vfx, "status_shock_halo")),
        FrameSpec("status_plasma_wreath", 96, 96, "add", (0.5, 0.55), opt(raw_vfx, "status_plasma_wreath")),
        FrameSpec("status_corrosive_drip", 96, 96, "normal", (0.5, 0.5), opt(raw_vfx, "status_corrosive_drip")),
        # Combos & Pool (5)
        FrameSpec("combo_superconduct", 128, 128, "add", (0.5, 0.5), opt(raw_vfx, "combo_superconduct")),
        FrameSpec("combo_meltdown", 128, 128, "add", (0.5, 0.55), opt(raw_vfx, "combo_meltdown")),
        FrameSpec("combo_thermal_shatter", 128, 128, "add", (0.5, 0.5), opt(raw_vfx, "combo_thermal_shatter")),
        FrameSpec("combo_acid_arc", 128, 128, "add", (0.5, 0.5), opt(raw_vfx, "combo_acid_arc")),
        FrameSpec("vfx_acid_pool", 128, 128, "normal", (0.5, 0.5), opt(raw_vfx, "vfx_acid_pool")),
    ]

    # 2) Entities Atlas (5 reused + 20 new = 25 frames)
    ent_specs = [
        # Reused existing 5 PNGs
        FrameSpec("trooper_base", 94, 160, "normal", (0.5, 0.5), sprites_dir / "player_trooper.png"),
        FrameSpec("swarm_runner", 144, 110, "normal", (0.5, 0.5), sprites_dir / "enemy_drone.png"),
        FrameSpec("barrier_bruiser", 160, 157, "normal", (0.5, 0.5), sprites_dir / "enemy_raider.png"),
        FrameSpec("mini_boss", 240, 219, "normal", (0.5, 0.5), sprites_dir / "enemy_boss.png"),
        FrameSpec("armored_crate", 160, 103, "normal", (0.5, 0.5), sprites_dir / "loot_crate.png"),
        # Squad (8)
        FrameSpec("hero_commander", 128, 160, "normal", (0.5, 0.5), opt(raw_ent, "hero_commander")),
        FrameSpec("wingman_vanguard", 96, 112, "normal", (0.5, 0.5), opt(raw_ent, "wingman_vanguard")),
        FrameSpec("wingman_breacher", 96, 112, "normal", (0.5, 0.5), opt(raw_ent, "wingman_breacher")),
        FrameSpec("wingman_gunner", 96, 112, "normal", (0.5, 0.5), opt(raw_ent, "wingman_gunner")),
        FrameSpec("drone_hacker", 64, 64, "normal", (0.5, 0.5), opt(raw_ent, "drone_hacker")),
        FrameSpec("drone_sniper", 64, 64, "normal", (0.5, 0.5), opt(raw_ent, "drone_sniper")),
        FrameSpec("drone_tesla", 64, 64, "normal", (0.5, 0.5), opt(raw_ent, "drone_tesla")),
        FrameSpec("drone_magnet", 64, 64, "normal", (0.5, 0.5), opt(raw_ent, "drone_magnet")),
        # Remaining 6 Enemies
        FrameSpec("enemy_bomb_bot", 96, 96, "normal", (0.5, 0.5), opt(raw_ent, "enemy_bomb_bot")),
        FrameSpec("enemy_lane_sniper", 112, 128, "normal", (0.5, 0.5), opt(raw_ent, "enemy_lane_sniper")),
        FrameSpec("enemy_loot_speeder", 160, 112, "normal", (0.5, 0.5), opt(raw_ent, "enemy_loot_speeder")),
        FrameSpec("enemy_shield_pylon_drone", 112, 112, "normal", (0.5, 0.5), opt(raw_ent, "enemy_shield_pylon_drone")),
        FrameSpec("enemy_solar_prism_turret", 128, 128, "normal", (0.5, 0.5), opt(raw_ent, "enemy_solar_prism_turret")),
        FrameSpec("enemy_vault_guardian_mech", 160, 160, "normal", (0.5, 0.5), opt(raw_ent, "enemy_vault_guardian_mech")),
        # Lane Props & Pickups (6)
        FrameSpec("vault_crate", 192, 128, "normal", (0.5, 0.5), opt(raw_ent, "vault_crate")),
        FrameSpec("barrel_base", 64, 80, "normal", (0.5, 0.5), opt(raw_ent, "barrel_base")),
        FrameSpec("shield_barrier_pylon", 48, 48, "normal", (0.5, 0.5), opt(raw_ent, "shield_barrier_pylon")),
        FrameSpec("flip_gate_pylon", 40, 96, "normal", (0.5, 0.5), opt(raw_ent, "flip_gate_pylon")),
        FrameSpec("pickup_scrap_cell", 64, 64, "normal", (0.5, 0.5), opt(raw_ent, "pickup_scrap_cell")),
        FrameSpec("pickup_weapon_pedestal", 80, 80, "normal", (0.5, 0.5), opt(raw_ent, "pickup_weapon_pedestal")),
    ]

    # 3) Bosses Atlas (14 frames)
    boss_specs = [
        FrameSpec("boss_warrig_chassis", 320, 160, "normal", (0.5, 0.5), opt(raw_boss, "boss_warrig_chassis")),
        FrameSpec("part_warrig_turret", 96, 96, "normal", (0.5, 0.5), opt(raw_boss, "part_warrig_turret")),
        FrameSpec("part_warrig_prow", 128, 72, "normal", (0.5, 0.5), opt(raw_boss, "part_warrig_prow")),
        FrameSpec("part_warrig_core", 96, 96, "normal", (0.5, 0.5), opt(raw_boss, "part_warrig_core")),
        FrameSpec("boss_aegis_chassis", 320, 160, "normal", (0.5, 0.5), opt(raw_boss, "boss_aegis_chassis")),
        FrameSpec("part_aegis_pylon", 80, 96, "normal", (0.5, 0.5), opt(raw_boss, "part_aegis_pylon")),
        FrameSpec("part_aegis_missile_pod", 80, 80, "normal", (0.5, 0.5), opt(raw_boss, "part_aegis_missile_pod")),
        FrameSpec("part_aegis_core", 96, 96, "normal", (0.5, 0.5), opt(raw_boss, "part_aegis_core")),
        FrameSpec("boss_helios_chassis", 340, 176, "normal", (0.5, 0.5), opt(raw_boss, "boss_helios_chassis")),
        FrameSpec("part_helios_mirror", 80, 80, "normal", (0.5, 0.5), opt(raw_boss, "part_helios_mirror")),
        FrameSpec("part_helios_core", 104, 104, "normal", (0.5, 0.5), opt(raw_boss, "part_helios_core")),
        FrameSpec("part_helios_corona_wing", 160, 128, "add", (0.5, 0.5), opt(raw_boss, "part_helios_corona_wing")),
        FrameSpec("part_core_locked", 96, 96, "normal", (0.5, 0.5), opt(raw_boss, "part_core_locked")),
        FrameSpec("part_crater_wreck", 80, 80, "normal", (0.5, 0.5), opt(raw_boss, "part_crater_wreck")),
    ]

    pack_atlas("vfx_atlas", vfx_specs, vfx_dir, max_kb=350, qa_path=qa_dir / "vfx_atlas_qa.png")
    pack_atlas("entities_atlas", ent_specs, sprites_dir, max_kb=550, qa_path=qa_dir / "entities_atlas_qa.png")
    pack_atlas("bosses_atlas", boss_specs, sprites_dir, max_kb=550, qa_path=qa_dir / "bosses_atlas_qa.png")
    return 0


if __name__ == "__main__":
    sys.exit(main())
