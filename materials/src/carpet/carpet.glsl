// Cut pile carpet: short fibres lying every way, in small tufts.
// Body of the "surface" node in carpet.ptex, in Material Maker's template syntax: the dollar names
// are the node's UV, noise inputs and sliders. Numbers are named in constants.glsl.
// Must declare the node's vec4: (light and dark around zero, height, roughness offset -1..1, ao).
// The albedo is grey: the game colours it and draws the motif (client surfaceMotif.ts).
// The tile's size in the world is tile.json's tileMetres; at 0.75 m the 192 tufts are about 4 mm each.

vec2 $(name_uv)_q = $uv + vec2($bend_x($uv) - 0.5, $bend_y($uv) - 0.5)*(CARPET_BEND_TUFTS/$tufts);
vec2 $(name_uv)_c = cell_noise($(name_uv)_q, $tufts, CARPET_TUFT_SEED);
float $(name_uv)_h = clamp(1.0 - CARPET_DOME_FALLOFF*$(name_uv)_c.x*$(name_uv)_c.x, 0.0, 1.0);

// Four directions of one streak noise, the brightest on top. The sheared UVs are integer
// combinations of u and v, which keeps the tile periodic. The offsets are arbitrary: they only stop
// the four samples lining up.
vec2 $(name_uv)_s = $(name_uv)_q;
float $(name_uv)_k = max(
    max($strand($(name_uv)_s), $strand($(name_uv)_s.yx + vec2(0.31, 0.57))),
    max($strand(vec2($(name_uv)_s.x + $(name_uv)_s.y, $(name_uv)_s.x - $(name_uv)_s.y) + vec2(0.13, 0.71)),
        $strand(vec2($(name_uv)_s.x - $(name_uv)_s.y, $(name_uv)_s.x + $(name_uv)_s.y) + vec2(0.79, 0.23))))
    - CARPET_STRAND_MEAN;

// Lint, minus the mean of its neighbours one noise cell away: value noise has as much energy at
// tile scale as at its cell size, and that shows as a grid when tiled.
float $(name_uv)_f = $lint($uv) - 0.25*(
    $lint($uv + vec2(CARPET_LINT_CELL, 0.0)) + $lint($uv - vec2(CARPET_LINT_CELL, 0.0))
    + $lint($uv + vec2(0.0, CARPET_LINT_CELL)) + $lint($uv - vec2(0.0, CARPET_LINT_CELL)));

vec4 $(name_uv) = vec4(
    $pile_depth*CARPET_SHADE_TUFT*($(name_uv)_h - CARPET_DOME_MEAN)
        + $tone_variation*($(name_uv)_c.y*2.0 - 1.0)
        + CARPET_SHADE_STRAND*$(name_uv)_k + CARPET_SHADE_LINT*$(name_uv)_f,
    $pile_depth*(CARPET_HEIGHT_TUFT*$(name_uv)_h + CARPET_HEIGHT_STRAND*($(name_uv)_k + CARPET_STRAND_LIFT))
        + CARPET_HEIGHT_BASE + CARPET_HEIGHT_LINT*$(name_uv)_f,
    -$(name_uv)_f,
    1.0 - $pile_depth*CARPET_AO_DEPTH*(1.0 - $(name_uv)_h));
