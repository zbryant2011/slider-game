#!/usr/bin/env python3
"""
Utility to convert Nano Banana (or any AI-generated) sprites on a solid
chroma-magenta (#FF00FF) background into crisp, despilled, transparent PNGs.

Usage:
  python3 scripts/process_sprites.py <input_image> <output_png> [max_size]
"""

import sys
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image


def remove_magenta_bg(img: Image.Image, max_size: int = 192, rotate_deg: float = 0.0) -> Image.Image:
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.float32)
    h, w, _ = arr.shape

    r = arr[:, :, 0]
    g = arr[:, :, 1]
    b = arr[:, :, 2]

    # Magenta dominance: high R and B relative to G
    min_rb = np.minimum(r, b)
    magenta_excess = min_rb - g
    rb_diff = np.abs(r - b)

    # Strong background mask for flood-fill from image edges
    is_bg_candidate = (magenta_excess > 45.0) & (min_rb > 110.0) & (rb_diff < 85.0)

    visited = np.zeros((h, w), dtype=bool)
    queue = deque()

    # Seed all border pixels that match background
    for x in range(w):
        if is_bg_candidate[0, x]:
            visited[0, x] = True
            queue.append((0, x))
        if is_bg_candidate[h - 1, x]:
            visited[h - 1, x] = True
            queue.append((h - 1, x))
    for y in range(h):
        if is_bg_candidate[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            queue.append((y, 0))
        if is_bg_candidate[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            queue.append((y, w - 1))

    # Flood-fill connected exterior background
    while queue:
        cy, cx = queue.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg_candidate[ny, nx]:
                visited[ny, nx] = True
                queue.append((ny, nx))

    # Also catch enclosed magenta pockets (e.g., between spider legs or gun/arms)
    # where pixel is very pure magenta
    pure_magenta = (magenta_excess > 120.0) & (min_rb > 170.0) & (g < 80.0) & (rb_diff < 50.0)
    bg_mask = visited | pure_magenta

    # Expand 2px into sprite edge for clean anti-aliased fringe despill & feathering
    alpha = np.where(bg_mask, 0.0, 255.0)

    # Distance-1 and distance-2 border pixels around background
    def dilate(mask: np.ndarray) -> np.ndarray:
        out = mask.copy()
        out[1:, :] |= mask[:-1, :]
        out[:-1, :] |= mask[1:, :]
        out[:, 1:] |= mask[:, :-1]
        out[:, :-1] |= mask[:, 1:]
        return out

    ring1 = dilate(bg_mask) & (~bg_mask)
    ring2 = dilate(bg_mask | ring1) & (~bg_mask) & (~ring1)
    edge_zone = ring1 | ring2

    # Feather alpha on edge pixels that still have magenta tint
    edge_mag = np.clip((magenta_excess - 10.0) / 80.0, 0.0, 1.0)
    alpha = np.where(ring1, (1.0 - edge_mag * 0.92) * 255.0, alpha)
    alpha = np.where(ring2, (1.0 - edge_mag * 0.45) * 255.0, alpha)

    # Despill magenta tint from edge pixels so dark outlines stay neutral dark
    despill_mask = edge_zone & (magenta_excess > 6.0)
    neutral = np.minimum(g + 8.0, min_rb)
    arr[:, :, 0] = np.where(despill_mask, np.minimum(r, neutral), r)
    arr[:, :, 2] = np.where(despill_mask, np.minimum(b, neutral), b)
    arr[:, :, 3] = np.clip(alpha, 0, 255)

    out = Image.fromarray(arr.astype(np.uint8), mode="RGBA")

    if abs(rotate_deg) > 0.01:
        out = out.rotate(rotate_deg, resample=Image.BICUBIC, expand=True)

    # Tight crop to visible content
    bbox = out.getbbox()
    if bbox:
        pad = 6
        x0 = max(0, bbox[0] - pad)
        y0 = max(0, bbox[1] - pad)
        x1 = min(out.width, bbox[2] + pad)
        y1 = min(out.height, bbox[3] + pad)
        out = out.crop((x0, y0, x1, y1))

    # Resize cleanly keeping aspect ratio within max_size
    out.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
    return out


def main() -> None:
    if len(sys.argv) < 3:
        print("Usage: process_sprites.py <input> <output> [max_size] [rotate_deg]")
        sys.exit(1)
    inp = Path(sys.argv[1])
    outp = Path(sys.argv[2])
    max_size = int(sys.argv[3]) if len(sys.argv) > 3 else 192
    rotate_deg = float(sys.argv[4]) if len(sys.argv) > 4 else 0.0
    outp.parent.mkdir(parents=True, exist_ok=True)
    img = Image.open(inp)
    res = remove_magenta_bg(img, max_size=max_size, rotate_deg=rotate_deg)
    res.save(outp, "PNG", optimize=True)
    print(f"Saved {outp} ({res.width}x{res.height}, {outp.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
