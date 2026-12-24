// Reuses the albedo noise: a second sample doubles the per-fragment cost, which VR can't spare
roughnessFactor = clamp(roughnessFactor * (1.0 - surfaceShade * uSurfaceGloss), 0.0, 1.0);
