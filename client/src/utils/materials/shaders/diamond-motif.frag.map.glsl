#ifdef USE_MAP
{
    // Rows alternate by half a step, so uMotifsPerTile has to be even for the tile to stay seamless
    vec2 motifCell = vMapUv * uMotifsPerTile;
    motifCell.x -= 0.5 * mod(floor(motifCell.y), 2.0);
    vec2 motifOffset = abs(fract(motifCell) - 0.5);
    float motifInside = uMotifHalfDiagonal - motifOffset.x - motifOffset.y;
    float motifFootprint = fwidth(vMapUv.y * uMotifsPerTile);
    float motifCoverage = clamp(motifInside / motifFootprint + 0.5, 0.0, 1.0);
    // Far away the edge test reads one point per pixel: settle on the diamond's share of its cell
    motifCoverage = mix(motifCoverage, 2.0 * uMotifHalfDiagonal * uMotifHalfDiagonal,
        clamp(2.0 * motifFootprint - 1.0, 0.0, 1.0));
    // The map is a grey bake; its smallest mip is its mean
    float motifGreyMean = textureLod(map, vec2(0.5), 16.0).r;
    diffuseColor.rgb *= mix(uMotifFieldColor, uMotifColor, motifCoverage) / motifGreyMean;
}
#endif
