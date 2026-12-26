float surfaceShade = surfaceMottle(vSurfaceWorldPos);
diffuseColor.rgb *= 1.0 + surfaceShade * uSurfaceBrightness;
#ifdef USE_MAP
if (uPlanksPerTile > 0.0) {
    float plank = floor(vMapUv.x * uPlanksPerTile);
    diffuseColor.rgb *= 1.0 + surfaceHash(vec3(plank)) * uPlankTone;
}
#endif
