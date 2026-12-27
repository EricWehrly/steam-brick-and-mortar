// Powder-coated steel: orange peel, uneven gloss, faint scuffs and the odd speck of dust in the coat.
// Body of the "surface" node in shelf-paint.ptex, in Material Maker's template syntax: the dollar
// names are the node's UV, noise inputs and sliders. Numbers are named in constants.glsl.
// Must declare the node's vec4: (light and dark around zero, height, roughness offset -1..1, ao).
// The albedo is grey: the game colours it, so one bake serves every paint colour.

float $(name_uv)_peel = $peel($uv) - 0.5;
float $(name_uv)_mottle = $mottle($uv) - 0.5;
float $(name_uv)_speck = smoothstep(PAINT_SPECK_THRESHOLD, PAINT_SPECK_THRESHOLD + PAINT_SPECK_EDGE, $speck($uv));
float $(name_uv)_scuff = smoothstep(PAINT_SCUFF_THRESHOLD, PAINT_SCUFF_THRESHOLD + PAINT_SCUFF_EDGE, $scuff($uv))
    *smoothstep(0.0, PAINT_SCUFF_PATCH, $mottle($uv.yx) - 0.5);

vec4 $(name_uv) = vec4(
    PAINT_SHADE_MOTTLE*$(name_uv)_mottle + PAINT_SHADE_PEEL*$(name_uv)_peel
        - PAINT_SHADE_SPECK*$(name_uv)_speck + PAINT_SHADE_SCUFF*$(name_uv)_scuff,
    PAINT_HEIGHT_FACE + $orange_peel*$(name_uv)_peel + PAINT_HEIGHT_SPECK*$(name_uv)_speck,
    PAINT_ROUGH_MOTTLE*$(name_uv)_mottle + PAINT_ROUGH_PEEL*$(name_uv)_peel + $(name_uv)_scuff,
    1.0);
