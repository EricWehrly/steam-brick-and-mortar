// Vertical wall boards: growth rings, fibre, pores, the odd knot and a V-groove between boards.
// Body of the "surface" node in wall-planks.ptex, in Material Maker's template syntax: the dollar
// names are the node's UV, noise inputs and sliders. Numbers are named in constants.glsl.
// Must declare the node's vec4: (light and dark around zero, height, roughness offset -1..1, ao).
// The albedo is grey: the game colours it. Boards run along V, so the game's per-board tone can
// count them in U.

float $(name_uv)_u = fract($uv.x)*WALL_PLANKS;
float $(name_uv)_i = floor($(name_uv)_u);
float $(name_uv)_x = fract($(name_uv)_u);
// Each board reads its own part of the noise, so no two share grain
vec2 $(name_uv)_r = vec2(rand(vec2($(name_uv)_i, WALL_SEED)), rand(vec2(WALL_SEED, $(name_uv)_i)));
float $(name_uv)_v = fract($uv.y + $(name_uv)_r.x);
vec2 $(name_uv)_q = $uv + $(name_uv)_r;

// Knot: a dark oval, stretched along the board, that the grain bends around
float $(name_uv)_has = step(rand(vec2($(name_uv)_i, WALL_KNOT_SEED)), WALL_KNOT_CHANCE);
vec2 $(name_uv)_at = vec2(
    mix(WALL_KNOT_MARGIN, 1.0 - WALL_KNOT_MARGIN, rand(vec2(WALL_KNOT_SEED, $(name_uv)_i))),
    rand(vec2($(name_uv)_i + 0.5, WALL_KNOT_SEED)));
float $(name_uv)_side = ($(name_uv)_x - $(name_uv)_at.x)*WALL_PLANK_METRES;
float $(name_uv)_along = (fract($uv.y - $(name_uv)_at.y + 0.5) - 0.5)*WALL_TILE_METRES/WALL_KNOT_STRETCH;
float $(name_uv)_kd = length(vec2($(name_uv)_side, $(name_uv)_along))/WALL_KNOT_RADIUS;
float $(name_uv)_knot = $(name_uv)_has*(1.0 - smoothstep(WALL_KNOT_SOFTEN, 1.0, $(name_uv)_kd));
float $(name_uv)_pull = $(name_uv)_has*exp(-$(name_uv)_kd*$(name_uv)_kd/(WALL_KNOT_REACH*WALL_KNOT_REACH));

// Flat-sawn rings: the board is a plane cut at a changing depth from the trunk's centre, which
// draws the long arches
float $(name_uv)_across = $(name_uv)_x - 0.5 - WALL_PITH_DRIFT*($(name_uv)_r.y - 0.5)
    + $grain_wobble*($warp($(name_uv)_q) - 0.5)
    + WALL_KNOT_BEND*$(name_uv)_pull*clamp($(name_uv)_side/WALL_KNOT_RADIUS, -1.0, 1.0);
float $(name_uv)_depth = WALL_PITH_DEPTH
    + WALL_PITH_SWING*($warp(vec2($(name_uv)_r.y, $(name_uv)_v)) - 0.5);
// The climb along the board points every arch the same way; a whole number keeps the tile periodic
float $(name_uv)_climb = sign($(name_uv)_r.y - 0.5)*WALL_RING_CLIMB*$(name_uv)_v;
float $(name_uv)_ring = fract(length(vec2($(name_uv)_across, $(name_uv)_depth))*$rings + $(name_uv)_climb);
float $(name_uv)_late = smoothstep(WALL_LATE_START, WALL_LATE_PEAK, $(name_uv)_ring)
    *(1.0 - smoothstep(WALL_LATE_PEAK, 1.0, $(name_uv)_ring));

float $(name_uv)_f = $fibre($(name_uv)_q) - 0.5;
float $(name_uv)_pore = smoothstep(WALL_PORE_THRESHOLD, WALL_PORE_THRESHOLD + WALL_PORE_EDGE, $pore($(name_uv)_q));
float $(name_uv)_tone = $warp($(name_uv)_q.yx) - 0.5;

float $(name_uv)_e = min($(name_uv)_x, 1.0 - $(name_uv)_x)*WALL_PLANK_METRES;
float $(name_uv)_groove = clamp((WALL_GAP_HALF + WALL_BEVEL - $(name_uv)_e)/WALL_BEVEL, 0.0, 1.0);
float $(name_uv)_gap = 1.0 - smoothstep(WALL_GAP_HALF, WALL_GAP_HALF + WALL_GAP_EDGE, $(name_uv)_e);

vec4 $(name_uv) = vec4(
    WALL_SHADE_LIFT
        + WALL_SHADE_TONE*$(name_uv)_tone + WALL_SHADE_FIBRE*$(name_uv)_f
        - $grain_contrast*$(name_uv)_late - WALL_SHADE_PORE*$(name_uv)_pore
        - WALL_SHADE_KNOT*$(name_uv)_knot - WALL_SHADE_KNOT_HALO*$(name_uv)_pull
        - WALL_SHADE_GAP*$(name_uv)_gap,
    mix(WALL_HEIGHT_FACE + WALL_HEIGHT_LATE*$(name_uv)_late + WALL_HEIGHT_FIBRE*$(name_uv)_f
        - WALL_HEIGHT_PORE*$(name_uv)_pore, 0.0, $(name_uv)_groove),
    WALL_ROUGH_PORE*$(name_uv)_pore + WALL_ROUGH_FIBRE*$(name_uv)_f - WALL_ROUGH_LATE*$(name_uv)_late
        + $(name_uv)_gap,
    1.0 - WALL_AO_GROOVE*$(name_uv)_groove);
