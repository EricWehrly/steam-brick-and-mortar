// Book-matched maple veneer for the shelves: leaves mirrored in pairs, soft flat-cut arches,
// fibre, pores and a faint curl across the grain.
// Body of the "surface" node in shelf-veneer.ptex, in Material Maker's template syntax: the dollar
// names are the node's UV, noise inputs and sliders. Numbers are named in constants.glsl.
// Must declare the node's vec4: (light and dark around zero, height, roughness offset -1..1, ao).
// The albedo is grey: the game colours it. Grain runs along U, so it lies along a shelf.

float $(name_uv)_a = fract($uv.y)*VENEER_LEAVES;
float $(name_uv)_i = floor($(name_uv)_a);
float $(name_uv)_x = fract($(name_uv)_a);
float $(name_uv)_pair = floor($(name_uv)_i*0.5);
// Every second leaf is flipped over, so a pair reads the same noise mirrored about their seam
float $(name_uv)_m = mix($(name_uv)_x, 1.0 - $(name_uv)_x, mod($(name_uv)_i, 2.0));
vec2 $(name_uv)_r = vec2(rand(vec2($(name_uv)_pair, VENEER_SEED)), rand(vec2(VENEER_SEED, $(name_uv)_pair)));
float $(name_uv)_along = fract($uv.x + $(name_uv)_r.x);
vec2 $(name_uv)_q = vec2($(name_uv)_along, $(name_uv)_m/VENEER_LEAVES + $(name_uv)_r.y);

float $(name_uv)_across = $(name_uv)_m - 0.5 - VENEER_PITH_DRIFT*($(name_uv)_r.y - 0.5)
    + $grain_wobble*($warp($(name_uv)_q) - 0.5);
float $(name_uv)_depth = VENEER_PITH_DEPTH
    + VENEER_PITH_SWING*($warp(vec2($(name_uv)_r.y, $(name_uv)_along)) - 0.5);
// The climb along the leaf points every arch the same way; a whole number keeps the tile periodic
float $(name_uv)_climb = sign($(name_uv)_r.y - 0.5)*VENEER_RING_CLIMB*$(name_uv)_along;
float $(name_uv)_ring = fract(length(vec2($(name_uv)_across, $(name_uv)_depth))*$rings + $(name_uv)_climb);
float $(name_uv)_late = smoothstep(VENEER_LATE_START, VENEER_LATE_PEAK, $(name_uv)_ring)
    *(1.0 - smoothstep(VENEER_LATE_PEAK, 1.0, $(name_uv)_ring));

float $(name_uv)_f = $fibre($(name_uv)_q) - 0.5;
float $(name_uv)_pore = smoothstep(VENEER_PORE_THRESHOLD, VENEER_PORE_THRESHOLD + VENEER_PORE_EDGE, $pore($(name_uv)_q));
float $(name_uv)_tone = $warp($(name_uv)_q.yx) - 0.5;
float $(name_uv)_leaf = rand(vec2($(name_uv)_i, VENEER_LEAF_SEED)) - 0.5;
// Curl: bands across the grain that mostly catch the light rather than change colour
float $(name_uv)_curl = sin(VENEER_TAU*(VENEER_CURL_BANDS*$(name_uv)_along + VENEER_CURL_WARP*$warp($(name_uv)_q)))
    *smoothstep(0.0, VENEER_CURL_PATCH, $warp($(name_uv)_q.yx + $(name_uv)_r) - 0.5);

float $(name_uv)_e = min($(name_uv)_x, 1.0 - $(name_uv)_x)*VENEER_LEAF_METRES;
float $(name_uv)_seam = 1.0 - smoothstep(VENEER_SEAM_HALF, VENEER_SEAM_HALF + VENEER_SEAM_EDGE, $(name_uv)_e);

vec4 $(name_uv) = vec4(
    VENEER_SHADE_LIFT
        + VENEER_SHADE_TONE*$(name_uv)_tone + VENEER_SHADE_LEAF*$(name_uv)_leaf
        + VENEER_SHADE_FIBRE*$(name_uv)_f + VENEER_SHADE_CURL*$(name_uv)_curl
        - $grain_contrast*$(name_uv)_late - VENEER_SHADE_PORE*$(name_uv)_pore
        - VENEER_SHADE_SEAM*$(name_uv)_seam,
    VENEER_HEIGHT_FACE + VENEER_HEIGHT_LATE*$(name_uv)_late + VENEER_HEIGHT_FIBRE*$(name_uv)_f
        - VENEER_HEIGHT_PORE*$(name_uv)_pore - VENEER_HEIGHT_SEAM*$(name_uv)_seam,
    VENEER_ROUGH_PORE*$(name_uv)_pore + VENEER_ROUGH_FIBRE*$(name_uv)_f
        - VENEER_ROUGH_LATE*$(name_uv)_late - VENEER_ROUGH_CURL*$(name_uv)_curl + $(name_uv)_seam,
    1.0 - VENEER_AO_SEAM*$(name_uv)_seam);
