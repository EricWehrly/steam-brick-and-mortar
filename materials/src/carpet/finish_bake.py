"""Turns a Material Maker bake of carpet.ptex into the store's textures: colours the grey albedo,
stamps the diamond motif and writes lossless WebP.

    python finish_bake.py <bake dir> <client/public/textures/materials/carpet>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

# Linear-light values. The store's lighting is tuned to the floor at these, not at their sRGB decode.
FIELD_COLOR = np.array([139, 0, 0]) / 255
DIAMOND_COLOR = np.array([138, 5, 6]) / 255
# Rows alternate by half a step, so the count has to be even for the tile to stay seamless
DIAMONDS_PER_TILE = 4
DIAMOND_HALF_DIAGONAL = 0.3  # of the diamond spacing


def srgb_to_linear(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(v):
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def diamond_mask(size):
    spacing = size / DIAMONDS_PER_TILE
    y, x = np.mgrid[0:size, 0:size] + 0.5
    row = (y // spacing) % 2
    dx = (x - row * spacing / 2) % spacing - spacing / 2
    dy = y % spacing - spacing / 2
    return np.clip(DIAMOND_HALF_DIAGONAL * spacing - (np.abs(dx) + np.abs(dy)) + 0.5, 0, 1)


def save(pixels, path):
    pixels.save(path, lossless=True, method=6)


def main(bake_dir, out_dir):
    grey = srgb_to_linear(np.asarray(Image.open(bake_dir / 'carpet_albedo.png').convert('L')) / 255)
    mask = diamond_mask(grey.shape[0])[..., None]
    colour = FIELD_COLOR * (1 - mask) + DIAMOND_COLOR * mask
    albedo = linear_to_srgb(np.clip(colour * (grey / grey.mean())[..., None], 0, 1))
    save(Image.fromarray(np.round(albedo * 255).astype(np.uint8)), out_dir / 'albedo.webp')
    for name in ('normal', 'orm'):
        save(Image.open(bake_dir / f'carpet_{name}.png').convert('RGB'), out_dir / f'{name}.webp')


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
