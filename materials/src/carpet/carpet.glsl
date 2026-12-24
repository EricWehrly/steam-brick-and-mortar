// Cut pile carpet: short fibres lying every way, in small tufts.
// Body of the "surface" node in carpet.ptex, in Material Maker's template syntax: the dollar names
// are the node's UV, noise inputs and sliders.
// Must declare the node's vec4: (light and dark around zero, height, roughness offset -1..1, ao).
// The tile is 0.75 m across, so 192 tufts are about 4 mm each; CARPET_MAPS.tileMetres in the client
// has to match.

vec2 $(name_uv)_q = $uv + vec2($bend_x($uv) - 0.5, $bend_y($uv) - 0.5)*(2.0/$tufts);
vec2 $(name_uv)_c = cell_noise($(name_uv)_q, $tufts, 0.447);
float $(name_uv)_h = clamp(1.0 - 1.3*$(name_uv)_c.x*$(name_uv)_c.x, 0.0, 1.0);

// Four directions of one streak noise, the brightest on top. The sheared UVs are integer
// combinations of u and v, which keeps the tile periodic.
vec2 $(name_uv)_s = $(name_uv)_q;
float $(name_uv)_k = max(
    max($strand($(name_uv)_s), $strand($(name_uv)_s.yx + vec2(0.31, 0.57))),
    max($strand(vec2($(name_uv)_s.x + $(name_uv)_s.y, $(name_uv)_s.x - $(name_uv)_s.y) + vec2(0.13, 0.71)),
        $strand(vec2($(name_uv)_s.x - $(name_uv)_s.y, $(name_uv)_s.x + $(name_uv)_s.y) + vec2(0.79, 0.23)))) - 0.68;

// Lint, minus the mean of its neighbours one noise cell (1/256) away: value noise has as much
// energy at tile scale as at its cell size, and that shows as a grid when tiled.
float $(name_uv)_f = $lint($uv) - 0.25*(
    $lint($uv + vec2(1.0/256.0, 0.0)) + $lint($uv - vec2(1.0/256.0, 0.0))
    + $lint($uv + vec2(0.0, 1.0/256.0)) + $lint($uv - vec2(0.0, 1.0/256.0)));

vec4 $(name_uv) = vec4(
    $pile_depth*0.14*($(name_uv)_h - 0.7) + $tone_variation*($(name_uv)_c.y*2.0 - 1.0)
        + 0.22*$(name_uv)_k + 0.1*$(name_uv)_f,
    $pile_depth*(0.3*$(name_uv)_h + 0.7*($(name_uv)_k + 0.3)) + 0.1 + 0.1*$(name_uv)_f,
    -$(name_uv)_f,
    1.0 - $pile_depth*0.35*(1.0 - $(name_uv)_h));
