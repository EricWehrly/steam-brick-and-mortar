#ifdef USE_MAP
{
    // The map is a grey bake; a mip level past its smallest reads its mean
    const float SMALLEST_MIP = 16.0;
    // Keeps the division defined where nothing is printed
    const float MIN_ALPHA = 0.001;
    float motifGreyMean = textureLod(map, vec2(0.5), SMALLEST_MIP).r;
    // The print is premultiplied sRGB
    vec4 motifPrint = texture2D(uMotifPrint, vMapUv * uMotifPrintScale);
    vec4 motifPrintColor = sRGBTransferEOTF(vec4(motifPrint.rgb / max(motifPrint.a, MIN_ALPHA), 1.0));
    diffuseColor.rgb *= mix(uMotifFieldColor, motifPrintColor.rgb, motifPrint.a) / motifGreyMean;
}
#endif
