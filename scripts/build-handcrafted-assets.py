"""
Kỳ Đạo — Handcrafted Art & Multi-Layer Adobe Photoshop (.psd) Master Pipeline.

Reads painted master art layers from art-source/raw/ and verified Noto Serif SC
calligraphy masks from art-source/masks/, writes spec-compliant editable v1 RGBA
multi-layer .psd documents into art-source/psd/, derives real Sobel normal and
roughness PBR maps, and exports optimized WebP/PNG runtime assets into
public/assets/game/.
"""

from pathlib import Path
import struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageFont

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "art-source" / "raw"
MASKS = ROOT / "art-source" / "masks"
PSD_OUT = ROOT / "art-source" / "psd"
PUB = ROOT / "public" / "assets" / "game"
PIECES_OUT = PUB / "pieces"
BOARD_OUT = PUB / "board"
SCENERY_OUT = PUB / "scenery"

for d in (PSD_OUT, PIECES_OUT, BOARD_OUT, SCENERY_OUT):
    d.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------------------
# Spec-compliant Adobe Photoshop PSD v1 multi-layer writer (RLE PackBits)
# ---------------------------------------------------------------------------

def _packbits_encode_row(row_bytes: bytes) -> bytes:
    """RLE PackBits encoder for a single PSD channel scanline."""
    n = len(row_bytes)
    out = bytearray()
    i = 0
    while i < n:
        run_len = 1
        while i + run_len < n and row_bytes[i + run_len] == row_bytes[i] and run_len < 128:
            run_len += 1
        if run_len >= 3:
            out.append((257 - run_len) & 0xFF)
            out.append(row_bytes[i])
            i += run_len
        else:
            lit_start = i
            lit_len = 0
            while i < n and lit_len < 128:
                r = 1
                while i + r < n and row_bytes[i + r] == row_bytes[i] and r < 3:
                    r += 1
                if r >= 3 and lit_len > 0:
                    break
                i += 1
                lit_len += 1
            out.append((lit_len - 1) & 0xFF)
            out.extend(row_bytes[lit_start:lit_start + lit_len])
    return bytes(out)


def _rle_encode_channel(arr: np.ndarray) -> bytes:
    """Encodes a 2D uint8 channel as PSD compression=1 (RLE)."""
    h, _ = arr.shape
    rows = [_packbits_encode_row(arr[y].tobytes()) for y in range(h)]
    counts = b"".join(struct.pack(">H", len(r)) for r in rows)
    return struct.pack(">H", 1) + counts + b"".join(rows)


def _pascal_string(name: str, pad_multiple: int = 4) -> bytes:
    encoded = name.encode("ascii", errors="replace")[:255]
    raw = bytes([len(encoded)]) + encoded
    rem = len(raw) % pad_multiple
    if rem:
        raw += b"\x00" * (pad_multiple - rem)
    return raw


def write_psd(out_path: Path, width: int, height: int, layers: list[dict], merged_rgba: Image.Image) -> None:
    """
    Writes an editable multi-layer RGBA .psd (version 1, 8-bit, RGB color mode).
    layers: bottom-to-top list of {"name": str, "image": PIL.Image RGBA (w,h), "opacity": int, "blend": bytes}
    """
    header = struct.pack(">4sH6xHIIHH", b"8BPS", 1, 4, height, width, 8, 3)
    color_mode = struct.pack(">I", 0)
    image_resources = struct.pack(">I", 0)

    layer_records = bytearray()
    channel_data_blobs = []

    layer_records.extend(struct.pack(">h", len(layers)))
    for layer in layers:
        img = layer["image"].convert("RGBA")
        if img.size != (width, height):
            img = img.resize((width, height), Image.Resampling.LANCZOS)
        arr = np.asarray(img, dtype=np.uint8)
        opacity = int(max(0, min(255, layer.get("opacity", 255))))
        blend = layer.get("blend", b"norm")

        # Pack channels: A (-1), R (0), G (1), B (2)
        ch_specs = [(-1, arr[:, :, 3]), (0, arr[:, :, 0]), (1, arr[:, :, 1]), (2, arr[:, :, 2])]
        encoded_chs = [_rle_encode_channel(c) for _, c in ch_specs]
        channel_data_blobs.extend(encoded_chs)

        # Layer bounds (top, left, bottom, right)
        layer_records.extend(struct.pack(">iiii", 0, 0, height, width))
        layer_records.extend(struct.pack(">H", len(ch_specs)))
        for (ch_id, _), blob in zip(ch_specs, encoded_chs):
            layer_records.extend(struct.pack(">hI", ch_id, len(blob)))

        layer_records.extend(b"8BIM")
        layer_records.extend(blend)
        layer_records.extend(struct.pack(">BBBB", opacity, 0, 0, 0))  # opacity, clipping, flags, filler

        # Extra data: mask(0) + blending ranges(0) + Pascal layer name
        extra = bytearray()
        extra.extend(struct.pack(">I", 0))  # layer mask data len
        extra.extend(struct.pack(">I", 0))  # layer blending ranges len
        extra.extend(_pascal_string(layer["name"], 4))
        layer_records.extend(struct.pack(">I", len(extra)))
        layer_records.extend(extra)

    layer_info_body = bytes(layer_records) + b"".join(channel_data_blobs)
    if len(layer_info_body) % 2:
        layer_info_body += b"\x00"
    layer_info = struct.pack(">I", len(layer_info_body)) + layer_info_body
    global_mask_info = struct.pack(">I", 0)
    layer_mask_section_body = layer_info + global_mask_info
    layer_mask_section = struct.pack(">I", len(layer_mask_section_body)) + layer_mask_section_body

    # Merged composite (compression=1 RLE across R, G, B, A planes)
    m_arr = np.asarray(merged_rgba.convert("RGBA").resize((width, height), Image.Resampling.LANCZOS), dtype=np.uint8)
    row_counts = bytearray()
    merged_rows = bytearray()
    for ch_idx in (0, 1, 2, 3):
        plane = m_arr[:, :, ch_idx]
        for y in range(height):
            enc = _packbits_encode_row(plane[y].tobytes())
            row_counts.extend(struct.pack(">H", len(enc)))
            merged_rows.extend(enc)
    merged_block = struct.pack(">H", 1) + bytes(row_counts) + bytes(merged_rows)

    out_path.write_bytes(header + color_mode + image_resources + layer_mask_section + merged_block)


# ---------------------------------------------------------------------------
# Height-to-Normal & Image Helpers
# ---------------------------------------------------------------------------

def height_to_normal(height: np.ndarray, strength: float = 2.0) -> Image.Image:
    """Converts float heightfield [0,1] into an OpenGL tangent-space normal map."""
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -gx
    ny = gy  # OpenGL +Y up
    nz = np.ones_like(height)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    rgb = np.stack([
        (nx / norm * 0.5 + 0.5) * 255.0,
        (ny / norm * 0.5 + 0.5) * 255.0,
        (nz / norm * 0.5 + 0.5) * 255.0,
    ], axis=-1).clip(0, 255).astype(np.uint8)
    return Image.fromarray(rgb, mode="RGB")


def alpha_composite_all(base_size: tuple[int, int], layers: list[dict]) -> Image.Image:
    canvas = Image.new("RGBA", base_size, (0, 0, 0, 0))
    for layer in layers:
        img = layer["image"].convert("RGBA")
        if img.size != base_size:
            img = img.resize(base_size, Image.Resampling.LANCZOS)
        op = layer.get("opacity", 255) / 255.0
        if op < 1.0:
            arr = np.asarray(img, dtype=np.float32).copy()
            arr[:, :, 3] *= op
            img = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
        canvas = Image.alpha_composite(canvas, img)
    return canvas


def load_raw_rgb(name: str, fallback_color: tuple[int, int, int] = (200, 180, 140)) -> Image.Image:
    for ext in (".jpg", ".jpeg", ".png", ".webp"):
        p = RAW / f"{name}{ext}"
        if p.exists():
            return Image.open(p).convert("RGB")
    return Image.new("RGB", (1024, 1024), fallback_color)


def tint_wood_texture(img: Image.Image, target_rgb: tuple[float, float, float], sat: float = 1.0) -> Image.Image:
    """Re-tints a painted wood grain texture while keeping organic pore/fiber luminance intact."""
    arr = np.asarray(img, dtype=np.float32) / 255.0
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    med = float(np.median(lum)) + 1e-4
    # Normalize around median luminance so contrast holds cleanly across tints
    rel = np.clip((lum / med - 1.0) * 0.88 + 1.0, 0.45, 1.38)
    out = np.zeros_like(arr)
    for c in range(3):
        out[:, :, c] = np.clip(rel * (target_rgb[c] / 255.0), 0.0, 1.0)
    res = Image.fromarray((out * 255.0).astype(np.uint8), mode="RGB")
    if sat != 1.0:
        res = ImageEnhance.Color(res).enhance(sat)
    return res


def extract_centered_ivory_face(size: int) -> Image.Image:
    """Crops the painted macro blank ivory piece face cleanly so the carved groove maps tightly to the cap."""
    raw = load_raw_rgb("ivory-face-base", (245, 234, 206))
    w, h = raw.size
    m = int(min(w, h) * 0.062)
    crop = raw.crop((m, m, w - m, h - m)).resize((size, size), Image.Resampling.LANCZOS)
    return crop.convert("RGBA")


def build_face_layers(side: str, glyph_key: str, ivory_base: Image.Image, size: int = 512) -> tuple[list[dict], Image.Image]:
    """Builds the non-destructive layered piece face stack matching a Photoshop master document."""
    y_idx, x_idx = np.mgrid[0:size, 0:size].astype(np.float32)
    cx = cy = size * 0.5
    r_norm = np.sqrt((x_idx - cx) ** 2 + (y_idx - cy) ** 2) / (size * 0.5)

    # Layer 1: Painted ivory material base — keep natural wood-ivory warmth & carved groove intact
    base_rgb = ImageEnhance.Brightness(ivory_base.convert("RGB")).enhance(1.07)
    base_rgb = ImageEnhance.Contrast(base_rgb).enhance(0.98)
    l_base = base_rgb.convert("RGBA")

    # Layer 2: Soft translucent cream lift inside the carved center (preserves painted ivory grain)
    ivory_wash = np.zeros((size, size, 4), dtype=np.uint8)
    ivory_wash[:, :, 0] = 252
    ivory_wash[:, :, 1] = 245
    ivory_wash[:, :, 2] = 227
    ivory_wash[:, :, 3] = np.clip((1.0 - r_norm * 0.25) * 48, 0, 52).astype(np.uint8)
    l_grain = Image.fromarray(ivory_wash, mode="RGBA")

    # Layer 3: Subtle concave dish shadow strictly hugging the outer rim
    recess_alpha = np.clip((r_norm - 0.80) / 0.20, 0.0, 1.0) ** 1.8 * 24.0
    l_recess_arr = np.zeros((size, size, 4), dtype=np.uint8)
    l_recess_arr[:, :, :3] = (92, 58, 28)
    l_recess_arr[:, :, 3] = recess_alpha.astype(np.uint8)
    l_recess = Image.fromarray(l_recess_arr, mode="RGBA")

    # Layer 4: Outer carved bevel lip shade (complements the real painted bevel)
    bevel_img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bevel_img)
    bd.ellipse([2, 2, size - 2, size - 2], outline=(98, 60, 28, 72), width=max(2, int(size * 0.01)))

    # Layer 5: Delicate colored ink hairline tucked cleanly inside the carved groove
    ring_img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring_img)
    ring_pad = int(size * 0.092)
    ring_color = (164, 22, 14, 150) if side == "red" else (22, 32, 28, 138)
    rd.ellipse([ring_pad, ring_pad, size - ring_pad, size - ring_pad], outline=ring_color, width=max(2, int(size * 0.0085)))

    # Layer 6: Exact Noto Serif SC calligraphy mask -> carved-ink finish
    mask = Image.open(MASKS / f"{glyph_key}.png").convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    mask_alpha = np.asarray(mask, dtype=np.uint8)[:, :, 3]

    # Carved catchlight strictly tucked 1.5px lower-right under the stroke edge (zero blur)
    hi_alpha = np.roll(np.roll(mask_alpha, 2, axis=0), 2, axis=1)
    hi_alpha[:2, :] = 0
    hi_alpha[:, :2] = 0
    hi_arr = np.zeros((size, size, 4), dtype=np.uint8)
    hi_arr[:, :, :3] = (255, 252, 244)
    hi_arr[:, :, 3] = (hi_alpha.astype(np.float32) * 0.58).astype(np.uint8)
    l_ink_hi = Image.fromarray(hi_arr, mode="RGBA")

    # Main inked stroke (rich cinnabar-vermilion for Red, deep pine-soot ink for Black)
    ink_rgb = (168, 22, 14) if side == "red" else (19, 26, 23)
    ink_arr = np.zeros((size, size, 4), dtype=np.uint8)
    ink_arr[:, :, 0] = ink_rgb[0]
    ink_arr[:, :, 1] = ink_rgb[1]
    ink_arr[:, :, 2] = ink_rgb[2]
    ink_arr[:, :, 3] = mask_alpha
    l_glyph = Image.fromarray(ink_arr, mode="RGBA")

    # Layer 7: Subtle carved upper-left groove shadow inside stroke perimeter
    shifted = np.roll(np.roll(mask_alpha, -1, axis=0), -1, axis=1)
    edge_band = np.clip(mask_alpha.astype(np.int16) - shifted.astype(np.int16), 0, 255).astype(np.uint8)
    edge_arr = np.zeros((size, size, 4), dtype=np.uint8)
    edge_arr[:, :, :3] = (88, 10, 6) if side == "red" else (6, 8, 7)
    edge_arr[:, :, 3] = (edge_band.astype(np.float32) * 0.55).astype(np.uint8)
    l_edge = Image.fromarray(edge_arr, mode="RGBA")

    # Layer 8: Soft narrow upper-left specular sheen (never washes out Hanzi!)
    ux = (x_idx - size * 0.34) / (size * 0.42)
    uy = (y_idx - size * 0.30) / (size * 0.42)
    sheen = np.exp(-(ux * ux + uy * uy) * 1.4) * 32.0
    sheen_arr = np.zeros((size, size, 4), dtype=np.uint8)
    sheen_arr[:, :, :3] = (255, 252, 244)
    sheen_arr[:, :, 3] = np.clip(sheen, 0, 34).astype(np.uint8)
    l_highlight = Image.fromarray(sheen_arr, mode="RGBA")

    # Layer 9: Subtle satin surface warmth finish
    finish_arr = np.zeros((size, size, 4), dtype=np.uint8)
    finish_arr[:, :, :3] = (255, 246, 224)
    finish_arr[:, :, 3] = 10
    l_finish = Image.fromarray(finish_arr, mode="RGBA")

    layers = [
        {"name": "Base Ivory Material", "image": l_base, "opacity": 255},
        {"name": "Fine Porcelain Grain", "image": l_grain, "opacity": 255},
        {"name": "Recessed Face Surface", "image": l_recess, "opacity": 255},
        {"name": "Outer Carved Bevel", "image": bevel_img, "opacity": 255},
        {"name": "Thin Engraved Ring", "image": ring_img, "opacity": 255},
        {"name": "Ink Edge Highlight", "image": l_ink_hi, "opacity": 255},
        {"name": "Character Artwork", "image": l_glyph, "opacity": 255},
        {"name": "Ink Edge Refinement", "image": l_edge, "opacity": 255},
        {"name": "Subtle Top Highlight", "image": l_highlight, "opacity": 255},
        {"name": "Surface Finish", "image": l_finish, "opacity": 255},
    ]
    merged = alpha_composite_all((size, size), layers)
    return layers, merged


def build_banqi_back(side: str, size: int = 512) -> tuple[list[dict], Image.Image]:
    y_idx, x_idx = np.mgrid[0:size, 0:size].astype(np.float32)
    cx = cy = size * 0.5
    r_norm = np.sqrt((x_idx - cx) ** 2 + (y_idx - cy) ** 2) / (size * 0.5)

    # Lacquer base
    base = np.zeros((size, size, 4), dtype=np.uint8)
    if side == "red":
        c0 = np.array([154, 48, 36], dtype=np.float32)
        c1 = np.array([98, 26, 18], dtype=np.float32)
    else:
        c0 = np.array([38, 92, 74], dtype=np.float32)
        c1 = np.array([20, 56, 44], dtype=np.float32)
    t = np.clip(r_norm, 0.0, 1.0)[..., None]
    base[:, :, :3] = (c0 * (1.0 - t) + c1 * t).astype(np.uint8)
    base[:, :, 3] = 255
    l_base = Image.fromarray(base, mode="RGBA")

    # Subtle radial satin sheen
    sheen_img = np.zeros((size, size, 4), dtype=np.uint8)
    ux = (x_idx - size * 0.35) / (size * 0.44)
    uy = (y_idx - size * 0.30) / (size * 0.44)
    s_val = np.exp(-(ux * ux + uy * uy) * 1.6) * 44.0
    sheen_img[:, :, :3] = (255, 240, 206)
    sheen_img[:, :, 3] = s_val.astype(np.uint8)
    l_sheen = Image.fromarray(sheen_img, mode="RGBA")

    # Traditional double engraved motif ring
    ring_img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring_img)
    gold = (238, 214, 166, 210) if side == "red" else (222, 214, 184, 198)
    gold_soft = (238, 214, 166, 95) if side == "red" else (222, 214, 184, 88)
    p1 = int(size * 0.065)
    p2 = int(size * 0.095)
    rd.ellipse([p1, p1, size - p1, size - p1], outline=gold, width=4)
    rd.ellipse([p2, p2, size - p2, size - p2], outline=gold_soft, width=2)

    # Carved central emblem "隱"
    mask = Image.open(MASKS / "back-yin.png").convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    ma = np.asarray(mask, dtype=np.uint8)[:, :, 3]
    sh_arr = np.zeros((size, size, 4), dtype=np.uint8)
    sh_arr[:, :, :3] = (24, 10, 6)
    sh_arr[:, :, 3] = (np.roll(np.roll(ma, 2, axis=0), 2, axis=1).astype(np.float32) * 0.45).astype(np.uint8)
    l_emblem_sh = Image.fromarray(sh_arr, mode="RGBA")

    em_arr = np.zeros((size, size, 4), dtype=np.uint8)
    em_arr[:, :, :3] = gold[:3]
    em_arr[:, :, 3] = ma
    l_emblem = Image.fromarray(em_arr, mode="RGBA")

    # Rim bevel
    bevel = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bevel)
    bd.ellipse([4, 4, size - 4, size - 4], outline=(24, 12, 6, 110), width=5)

    layers = [
        {"name": "Lacquer Base", "image": l_base, "opacity": 255},
        {"name": "Radial Satin Sheen", "image": l_sheen, "opacity": 255},
        {"name": "Traditional Motif Ring", "image": ring_img, "opacity": 255},
        {"name": "Emblem Shadow", "image": l_emblem_sh, "opacity": 255},
        {"name": "Carved Emblem", "image": l_emblem, "opacity": 255},
        {"name": "Rim Bevel", "image": bevel, "opacity": 255},
    ]
    merged = alpha_composite_all((size, size), layers)
    return layers, merged


def build_body_layers(side: str, walnut_raw: Image.Image, size: int = 512) -> tuple[list[dict], Image.Image]:
    ebony_raw = raw_if_exists("piece-wood-black") or walnut_raw
    if side == "red":
        wood_src = raw_if_exists("piece-wood-red") or tint_wood_texture(ebony_raw, (148, 56, 34), 1.24)
    else:
        wood_src = ebony_raw
    wood_resized = wood_src.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")

    # Sidewall vertical shading + lower waist groove darkening + subtle upper bevel glow
    y_grad = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]
    shade = np.zeros((size, size, 4), dtype=np.uint8)
    # Top of lathe UV = foot/lower edge, bottom = upper shoulder (keep subtle balanced groove)
    foot_dark = np.exp(-((y_grad - 0.14) / 0.045) ** 2) * 85.0
    bot_dark = np.clip((0.10 - y_grad) / 0.10, 0.0, 1.0) * 65.0
    shade[:, :, :3] = (20, 10, 6)
    shade[:, :, 3] = np.clip(foot_dark + bot_dark, 0, 120).astype(np.uint8)
    l_shade = Image.fromarray(shade, mode="RGBA")

    hi = np.zeros((size, size, 4), dtype=np.uint8)
    top_hi = np.exp(-((y_grad - 0.84) / 0.07) ** 2) * 34.0
    hi[:, :, :3] = (255, 240, 212)
    hi[:, :, 3] = np.clip(top_hi, 0, 42).astype(np.uint8)
    l_hi = Image.fromarray(hi, mode="RGBA")

    layers = [
        {"name": "Wooden Base Color", "image": wood_resized, "opacity": 255},
        {"name": "Sidewall Shading", "image": l_shade, "opacity": 255},
        {"name": "Upper Bevel Highlight", "image": l_hi, "opacity": 255},
    ]
    merged = alpha_composite_all((size, size), layers)
    return layers, merged


def raw_if_exists(name: str) -> Image.Image | None:
    for ext in (".jpg", ".jpeg", ".png", ".webp"):
        p = RAW / f"{name}{ext}"
        if p.exists():
            return Image.open(p).convert("RGB")
    return None


def build_board_wood() -> tuple[list[dict], Image.Image, np.ndarray]:
    W, H = 1536, 1728
    # Prefer painted honey-cedar board texture; gracefully tint walnut grain if missing
    board_src = raw_if_exists("board-wood")
    if board_src is not None:
        planks = board_src.resize((W, H), Image.Resampling.LANCZOS)
        # Warm natural honey-cedar tone refinement (harmonizes with Ziga reference clarity)
        planks = ImageEnhance.Color(planks).enhance(1.02)
        planks = ImageEnhance.Brightness(planks).enhance(1.02)
    else:
        w_raw = load_raw_rgb("walnut-grain", (195, 140, 76)).rotate(90, expand=True)
        planks = tint_wood_texture(w_raw.resize((W, H), Image.Resampling.LANCZOS), (212, 162, 96), 1.05)

    # Layer 1: Painted wood planks
    l_planks = planks.convert("RGBA")

    # Layer 2: Soft warm center light balance (keeps espresso vector grid crystal-clear)
    y_idx, x_idx = np.mgrid[0:H, 0:W].astype(np.float32)
    r_ell = np.sqrt(((x_idx - W * 0.5) / (W * 0.55)) ** 2 + ((y_idx - H * 0.5) / (H * 0.55)) ** 2)
    tone = np.zeros((H, W, 4), dtype=np.uint8)
    tone[:, :, :3] = (252, 224, 170)
    tone[:, :, 3] = np.clip((1.0 - r_ell * 0.72) * 34.0, 0, 38).astype(np.uint8)
    l_tone = Image.fromarray(tone, mode="RGBA")

    # Compute exact world-aligned grid bounds (matching BOARD_SURFACE_W=9.24, BOARD_SURFACE_D=10.24)
    BOARD_SURFACE_W = 9.24
    BOARD_SURFACE_D = 10.24
    pad_x = (W * (BOARD_SURFACE_W - 8.0) * 0.5) / BOARD_SURFACE_W
    pad_y = (H * (BOARD_SURFACE_D - 9.0) * 0.5) / BOARD_SURFACE_D
    cell_x = (W - 2 * pad_x) / 8.0
    cell_y = (H - 2 * pad_y) / 9.0
    gx = lambda f: pad_x + f * cell_x
    gy = lambda r: pad_y + r * cell_y

    # Layer 3: Subtle lighter honey river wash
    river = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(river)
    rd.rectangle([gx(0), gy(4), gx(8), gy(5)], fill=(255, 240, 206, 40))
    rd.line([gx(0), gy(4) + 3, gx(8), gy(4) + 3], fill=(48, 24, 10, 38), width=2)
    rd.line([gx(0), gy(5) - 3, gx(8), gy(5) - 3], fill=(48, 24, 10, 38), width=2)

    # Layer 4: Verified river calligraphy (Chu He / Han Jie)
    cal = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    river_y = int((gy(4) + gy(5)) * 0.5)
    for fname, file_pos in (("river-chu-he.png", 2.0), ("river-han-jie.png", 6.0)):
        m = Image.open(MASKS / fname).convert("RGBA").resize((360, 126), Image.Resampling.LANCZOS)
        ma = np.asarray(m, dtype=np.uint8)[:, :, 3]
        ink = np.zeros((126, 360, 4), dtype=np.uint8)
        ink[:, :, :3] = (46, 23, 10)
        ink[:, :, 3] = (ma.astype(np.float32) * 0.88).astype(np.uint8)
        cal.alpha_composite(Image.fromarray(ink, mode="RGBA"), (int(gx(file_pos) - 180), river_y - 63))

    # Layer 5: Subtle burned file numerals (1..9 top, 9..1 bottom — classic Xiangqi orientation)
    nums = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    nd = ImageDraw.Draw(nums)
    try:
        num_font = ImageFont.truetype("C:/Windows/Fonts/georgia.ttf", 30)
    except OSError:
        num_font = ImageFont.load_default()
    top_y = int(pad_y * 0.40)
    bot_y = int(H - pad_y * 0.40)
    for f in range(9):
        nd.text((gx(f), top_y), str(f + 1), fill=(48, 24, 9, 185), font=num_font, anchor="mm")
        nd.text((gx(f), bot_y), str(9 - f), fill=(48, 24, 9, 185), font=num_font, anchor="mm")

    # Layer 6: Inner recessed frame contact shade along all 4 edges
    edge = np.zeros((H, W, 4), dtype=np.uint8)
    band = 24
    for i in range(band):
        a = int((1.0 - i / band) ** 1.6 * 56)
        edge[i, :, :3] = (32, 16, 6)
        edge[i, :, 3] = np.maximum(edge[i, :, 3], a)
        edge[H - 1 - i, :, :3] = (32, 16, 6)
        edge[H - 1 - i, :, 3] = np.maximum(edge[H - 1 - i, :, 3], a)
        edge[:, i, :3] = (32, 16, 6)
        edge[:, i, 3] = np.maximum(edge[:, i, 3], a)
        edge[:, W - 1 - i, :3] = (32, 16, 6)
        edge[:, W - 1 - i, 3] = np.maximum(edge[:, W - 1 - i, 3], a)
    l_edge = Image.fromarray(edge, mode="RGBA")

    layers = [
        {"name": "Painted Wood Planks", "image": l_planks, "opacity": 255},
        {"name": "Warm Tone Balance", "image": l_tone, "opacity": 255},
        {"name": "River Wood Wash", "image": river, "opacity": 255},
        {"name": "River Calligraphy", "image": cal, "opacity": 255},
        {"name": "File Numerals", "image": nums, "opacity": 255},
        {"name": "Inner Recessed Edge", "image": l_edge, "opacity": 255},
    ]
    merged = alpha_composite_all((W, H), layers)

    # Heightfield derived directly from wood plank grain luminance
    gray = np.asarray(planks.convert("L"), dtype=np.float32) / 255.0
    return layers, merged, gray


def crop_circular_emblem(name: str, size: int = 256, margin_ratio: float = 0.065) -> Image.Image | None:
    raw = raw_if_exists(name)
    if raw is None:
        return None
    w, h = raw.size
    side = min(w, h)
    m = int(side * margin_ratio)
    cropped = raw.crop(((w - side) // 2 + m, (h - side) // 2 + m, (w + side) // 2 - m, (h + side) // 2 - m))
    cropped = cropped.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")

    # Anti-aliased circular mask
    mask = Image.new("L", (size * 2, size * 2), 0)
    md = ImageDraw.Draw(mask)
    md.ellipse([2, 2, size * 2 - 2, size * 2 - 2], fill=255)
    mask = mask.resize((size, size), Image.Resampling.LANCZOS)
    cropped.putalpha(mask)
    return cropped


def main() -> None:
    walnut_raw = load_raw_rgb("walnut-grain", (86, 54, 34))
    ivory_base = extract_centered_ivory_face(512)

    # 1. All 14 individual carved piece faces + PSD masters (red-k & black-k as masters)
    print("Building 14 handcrafted piece faces...")
    for side in ("red", "black"):
        for ptype in ("k", "a", "b", "n", "r", "c", "p"):
            layers, merged = build_face_layers(side, f"{side}-{ptype}", ivory_base, 512)
            merged.convert("RGB").save(PIECES_OUT / f"{side}-{ptype}.webp", "WEBP", quality=92, method=6)
            if ptype == "k":
                write_psd(PSD_OUT / f"xiangqi-face-{side}.psd", 512, 512, layers, merged)

    # Face PBR normal (concave bevel dish + delicate engraved ring groove) & roughness
    fsize = 512
    yy, xx = np.mgrid[0:fsize, 0:fsize].astype(np.float32)
    rn = np.sqrt((xx - fsize * 0.5) ** 2 + (yy - fsize * 0.5) ** 2) / (fsize * 0.5)
    face_h = 0.52 + np.clip((rn - 0.84) / 0.16, 0.0, 1.0) ** 1.4 * 0.28
    # Engraved ring groove around r_norm ~ 0.89
    face_h -= np.exp(-((rn - 0.89) / 0.016) ** 2) * 0.22
    ivory_lum = np.asarray(ivory_base.convert("L"), dtype=np.float32) / 255.0
    face_h += (ivory_lum - float(np.median(ivory_lum))) * 0.14
    height_to_normal(face_h, strength=3.4).save(PIECES_OUT / "face-normal.png", "PNG")
    # Satin porcelain face roughness (0.38..0.52 range -> smooth matte-satin, zero plastic glare)
    face_rough = np.clip((0.46 + (0.5 - ivory_lum) * 0.18) * 255.0, 92, 165).astype(np.uint8)
    Image.fromarray(face_rough, mode="L").save(PIECES_OUT / "face-roughness.png", "PNG")

    # 2. Banqi backs + PSD masters
    print("Building Banqi lacquer backs...")
    for side in ("red", "black"):
        layers, merged = build_banqi_back(side, 512)
        merged.convert("RGB").save(PIECES_OUT / f"back-{side}.webp", "WEBP", quality=92, method=6)
        write_psd(PSD_OUT / f"xiangqi-banqi-back-{side}.psd", 512, 512, layers, merged)

    # 3. Piece wooden bodies + PSD masters + shared PBR maps
    print("Building piece wood bodies & PBR maps...")
    body_h_ref = None
    for side in ("red", "black"):
        layers, merged = build_body_layers(side, walnut_raw, 512)
        merged.convert("RGB").save(PIECES_OUT / f"body-{side}-albedo.webp", "WEBP", quality=90, method=6)
        write_psd(PSD_OUT / f"xiangqi-piece-body-{side}.psd", 512, 512, layers, merged)
        if side == "black":
            body_h_ref = np.asarray(merged.convert("L"), dtype=np.float32) / 255.0

    # Add lower foot groove into body normal heightfield
    by, _ = np.mgrid[0:512, 0:512].astype(np.float32)
    by_n = by / 512.0
    body_h = (body_h_ref if body_h_ref is not None else np.full((512, 512), 0.5)) * 0.35
    body_h -= np.exp(-((by_n - 0.14) / 0.025) ** 2) * 0.42
    height_to_normal(body_h, strength=3.0).save(PIECES_OUT / "body-normal.png", "PNG")
    body_rough = np.clip((0.56 + (0.5 - body_h) * 0.34) * 255.0, 120, 210).astype(np.uint8)
    Image.fromarray(body_rough, mode="L").save(PIECES_OUT / "body-roughness.png", "PNG")

    # 4. Board honey-cedar surface + walnut frame + PSD masters
    print("Building board surface & walnut frame...")
    b_layers, b_merged, b_gray = build_board_wood()
    b_merged.convert("RGB").save(BOARD_OUT / "board-wood-albedo.webp", "WEBP", quality=90, method=6)
    write_psd(PSD_OUT / "xiangqi-board-wood.psd", 1536, 1728, b_layers, b_merged)
    height_to_normal(b_gray, strength=1.4).save(BOARD_OUT / "board-wood-normal.png", "PNG")
    b_rough = np.clip((0.68 + (0.5 - b_gray) * 0.25) * 255.0, 145, 225).astype(np.uint8)
    Image.fromarray(b_rough, mode="L").save(BOARD_OUT / "board-wood-roughness.png", "PNG")

    wf = walnut_raw.resize((512, 512), Image.Resampling.LANCZOS).convert("RGBA")
    wf_edge = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    wd = ImageDraw.Draw(wf_edge)
    wd.rectangle([0, 0, 511, 511], outline=(255, 232, 198, 22), width=3)
    wf_layers = [
        {"name": "Walnut Base", "image": wf, "opacity": 255},
        {"name": "Bevel Highlight", "image": wf_edge, "opacity": 255},
    ]
    wf_merged = alpha_composite_all((512, 512), wf_layers)
    wf_merged.convert("RGB").save(BOARD_OUT / "walnut-frame-albedo.webp", "WEBP", quality=90, method=6)
    write_psd(PSD_OUT / "xiangqi-board-walnut-frame.psd", 512, 512, wf_layers, wf_merged)
    height_to_normal(np.asarray(wf.convert("L"), dtype=np.float32) / 255.0, strength=2.2).save(
        BOARD_OUT / "walnut-frame-normal.png", "PNG"
    )

    # 5. Courtyard background + PSD master + Player emblems
    print("Building courtyard backdrop & emblems...")
    bg_raw = load_raw_rgb("courtyard-bg", (26, 56, 48)).resize((1920, 1080), Image.Resampling.LANCZOS)
    bg_rgba = bg_raw.convert("RGBA")
    # Gentle edge-darkening layer so side HUD plaques stay legible without darkening the center board
    bx_idx = np.linspace(-1.0, 1.0, 1920, dtype=np.float32)[None, :]
    edge_mask = np.clip((np.abs(bx_idx) - 0.38) / 0.62, 0.0, 1.0) ** 1.35 * 92.0
    bg_shade = np.zeros((1080, 1920, 4), dtype=np.uint8)
    bg_shade[:, :, :3] = (14, 24, 18)
    bg_shade[:, :, 3] = np.broadcast_to(edge_mask, (1080, 1920)).astype(np.uint8)
    l_bg_shade = Image.fromarray(bg_shade, mode="RGBA")
    bg_layers = [
        {"name": "Painted Mountain Valley", "image": bg_rgba, "opacity": 255},
        {"name": "Play-Area Contrast Balance", "image": l_bg_shade, "opacity": 255},
    ]
    bg_merged = alpha_composite_all((1920, 1080), bg_layers)
    bg_merged.convert("RGB").save(SCENERY_OUT / "courtyard-bg.webp", "WEBP", quality=86, method=6)
    write_psd(PSD_OUT / "xiangqi-courtyard-background.psd", 1920, 1080, bg_layers, bg_merged)

    for side, margin in (("red", 0.095), ("black", 0.132)):
        em = crop_circular_emblem(f"emblem-{side}", 256, margin)
        if em is not None:
            em.save(SCENERY_OUT / f"emblem-{side}.webp", "WEBP", quality=92, method=6)

    print("All handcrafted runtime assets & 9 layered PSD masters generated!")


if __name__ == "__main__":
    main()
