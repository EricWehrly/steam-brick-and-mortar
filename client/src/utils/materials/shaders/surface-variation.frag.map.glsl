float surfaceShade = surfaceMottle(vSurfaceWorldPos);
diffuseColor.rgb *= 1.0 + surfaceShade * uSurfaceBrightness;
#ifdef USE_MAP
if (uPlanksPerTile > 0.0) {
    float plank = floor(vMapUv.y * uPlanksPerTile);
    float tone = surfaceHash(vec3(plank, plank * 1.7, 3.1)) * 2.0 - 1.0;
    diffuseColor.rgb *= 1.0 + tone * uPlankTone;
}
#endif
