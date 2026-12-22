#!/usr/bin/env python3
"""Import manually authored Photoshop exports for the two Kỳ Đạo master Generals.

This script never draws or edits artwork. It validates Photoshop exports and copies
the color/PBR maps into the runtime asset folder using lossless WebP for albedo.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PSD_DIR = ROOT / "art-source" / "psd"
EXPORT_DIR = ROOT / "art-source" / "master-general" / "photoshop" / "exports"
OUT_DIR = ROOT / "public" / "assets" / "game" / "pieces" / "master-general"

REQUIREMENTS = {
    "red-face-albedo.png": ((2048, 2048), "RGB"),
    "black-face-albedo.png": ((2048, 2048), "RGB"),
    "red-sidewall-albedo.png": ((2048, 1024), "RGB"),
    "black-sidewall-albedo.png": ((2048, 1024), "RGB"),
    "sidewall-normal.png": ((2048, 1024), "RGB"),
    "sidewall-roughness.png": ((2048, 1024), "L"),
    "face-normal.png": ((2048, 2048), "RGB"),
    "face-roughness.png": ((2048, 2048), "L"),
}

RUNTIME_MAP = {
    "red-face-albedo.png": ("face-red.webp", "webp"),
    "black-face-albedo.png": ("face-black.webp", "webp"),
    "red-sidewall-albedo.png": ("body-red-albedo.webp", "webp"),
    "black-sidewall-albedo.png": ("body-black-albedo.webp", "webp"),
    "sidewall-normal.png": ("body-normal.png", "png"),
    "sidewall-roughness.png": ("body-roughness.png", "png"),
    "face-normal.png": ("face-normal.png", "png"),
    "face-roughness.png": ("face-roughness.png", "png"),
}


def validate_psd(path: Path) -> None:
    if not path.is_file():
        raise FileNotFoundError(f"Missing editable Photoshop master: {path}")
    if path.stat().st_size < 100_000:
        raise ValueError(f"Photoshop master looks unexpectedly small: {path}")


def validate_export(name: str, expected_size: tuple[int, int], expected_mode: str) -> Image.Image:
    path = EXPORT_DIR / name
    if not path.is_file():
        raise FileNotFoundError(f"Missing Photoshop export: {path}")
    with Image.open(path) as source:
        source.verify()
    with Image.open(path) as source:
        if source.size != expected_size:
            raise ValueError(f"{name}: expected {expected_size}, got {source.size}")
        if expected_mode == "L":
            image = source.convert("L")
        else:
            image = source.convert("RGB")
        if image.width < 1024 or image.height < 512:
            raise ValueError(f"{name}: export is below the minimum detail resolution")
        return image.copy()


def run(validate_only: bool) -> int:
    validate_psd(PSD_DIR / "master-general-red.psd")
    validate_psd(PSD_DIR / "master-general-black.psd")

    images: dict[str, Image.Image] = {}
    for name, (size, mode) in REQUIREMENTS.items():
        images[name] = validate_export(name, size, mode)

    if validate_only:
        print("Master General Photoshop source and all eight exports are valid.")
        return 0

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for source_name, image in images.items():
        output_name, output_format = RUNTIME_MAP[source_name]
        destination = OUT_DIR / output_name
        if output_format == "webp":
            image.save(destination, "WEBP", lossless=True, quality=100, method=6)
        else:
            image.save(destination, "PNG", optimize=True)
        print(f"Imported {source_name} -> {destination.relative_to(ROOT)}")

    print("Master General artwork imported. Run the piece-sprite renderer next.")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--validate-only", action="store_true")
    args = parser.parse_args()
    try:
        raise SystemExit(run(args.validate_only))
    except Exception as exc:
        print(f"Master General art import failed: {exc}", file=sys.stderr)
        raise SystemExit(1)
