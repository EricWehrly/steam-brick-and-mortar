#ifdef USE_MAP
{
    // The map is a grey bake; a mip level past its smallest reads its mean
    const float SMALLEST_MIP = 16.0;
    float motifGreyMean = textureLod(map, vec2(0.5), SMALLEST_MIP).r;
    float motifCoverage = texture2D(uMotifMask, vMapUv).r;
    diffuseColor.rgb *= mix(uMotifFieldColor, uMotifColor, motifCoverage) / motifGreyMean;
}
#endif
