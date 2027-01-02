// Base: boards cut from a log. Each board is a flat cut through the trunk's rings, so a line in the grain is a
// distance to a centre line behind the board. Settings: docs/features/surface-layers/painted-wood.md.

// boards across the tile; metres between growth lines; how dark lines, fibres and pores are; share of boards with a
// knot; light and dark between boards; how far hard lines stand up; the groove between boards and its rounded edge
struct Wood { float tile_m; int boards; float ring_m; float ring_contrast; float fibre_contrast; float pores; float knots; float board_tone; float relief_mm; float gap_mm; float bevel_mm; int seed; };
// Settings of an ordinary softwood board.
Wood sf_wood_defaults() {
	Wood w;
	w.tile_m = SF_TILE_M; w.boards = 8; w.ring_m = 0.007; w.ring_contrast = 0.42; w.fibre_contrast = 0.16; w.pores = 0.25;
	w.knots = 0.45; w.board_tone = 0.1; w.relief_mm = 0.12; w.gap_mm = 2.0; w.bevel_mm = 3.0; w.seed = 1;
	return w;
}
// Boards side by side, grain along y, untinted: sf_stain gives them a colour.
Surface sf_wood(vec2 uv, Wood w) {
	uv = fract(uv);
	float board_m = w.tile_m / float(w.boards);
	float column = uv.x * float(w.boards);
	int board = int(floor(column));
	float across = fract(column);
	vec3 r1 = sf_rand3(ivec2(board, 0), w.seed + 11);
	vec3 r2 = sf_rand3(ivec2(board, 1), w.seed + 11);
	// every board reads its own part of the noise
	vec2 q = vec2(uv.x, uv.y + r1.x);
	int s = w.seed * 1000 + board * 37;

	// log cut
	bool arched = r1.y < 0.55;
	float centre = arched ? (r1.z - 0.5) * 0.5 : (r1.z < 0.5 ? -1.0 : 1.0) * (1.1 + r2.x);
	int climb = arched ? 7 + int(floor(6.0 * r2.y)) : 0;
	float direction = r2.z < 0.5 ? -1.0 : 1.0;
	float x_m = (across - 0.5 - centre) * board_m;
	float depth_m = board_m * (0.16 + 0.05 * sf_noise(vec2(0.0, uv.y), ivec2(1, 3), s + 1));
	x_m += 0.0045 * sf_noise(q, sf_cells(w.tile_m, vec2(0.06, 0.3)), s + 2);
	float rings = length(vec2(x_m, depth_m)) / w.ring_m + direction * float(climb) * uv.y
		+ 0.45 * sf_noise(q, sf_cells(w.tile_m, vec2(0.03, 0.2)), s + 3);

	// knot
	vec3 k = sf_rand3(ivec2(board, 2), w.seed + 11);
	vec3 k2 = sf_rand3(ivec2(board, 3), w.seed + 11);
	float has_knot = k.x < w.knots ? 1.0 : 0.0;
	vec2 to_knot = vec2((across - mix(0.28, 0.72, k.y)) * board_m, (fract(uv.y - k.z + 0.5) - 0.5) * w.tile_m / 1.5);
	float knot_r = mix(0.007, 0.013, k2.x);
	float kd = length(to_knot) / knot_r * (1.0 + 0.12 * sf_noise(q, sf_cells(w.tile_m, vec2(0.012, 0.02)), s + 4));
	rings += has_knot * 6.0 * exp(-0.16 * kd * kd);
	float knot = has_knot * (1.0 - smoothstep(0.75, 1.1, kd));

	// one year
	int year = int(floor(rings));
	int period = climb == 0 ? 1024 : climb;
	float strength = mix(0.45, 1.0, sf_rand3(ivec2(sf_wrap(year, period), 7), s).x);
	float f = fract(rings);
	float late = strength * smoothstep(0.25, 0.88, f) * (1.0 - smoothstep(0.9, 1.0, f));

	float fibre = 0.6 * sf_noise(q, sf_cells(w.tile_m, vec2(0.0022, 0.09)), s + 5) + 0.6 * sf_noise(q, sf_cells(w.tile_m, vec2(0.0009, 0.03)), s + 6);
	float pore = w.pores * smoothstep(0.62, 0.95, sf_noise(q, sf_cells(w.tile_m, vec2(0.0016, 0.012)), s + 7) + 0.35 * late);
	float cloud = sf_noise(q, sf_cells(w.tile_m, vec2(0.05, 0.25)), s + 8);

	float edge_m = min(across, 1.0 - across) * board_m;
	float gap = 1.0 - smoothstep(0.0, 0.0006, edge_m - 0.0005 * w.gap_mm);
	float bevel = 1.0 - smoothstep(0.0, 0.001 * w.bevel_mm, edge_m - 0.0005 * w.gap_mm);

	float shade = 0.36 * w.ring_contrast - w.ring_contrast * late + w.fibre_contrast * fibre + 0.05 * cloud
		+ w.board_tone * (2.0 * r2.x - 1.0) - 0.45 * pore - 0.55 * knot * (0.75 + 0.35 * sin(kd * 9.0));
	Surface o = sf_plain(vec3(0.0), 0.0, 0.0);
	o.albedo = vec3(SF_WOOD_GREY * max(0.04, 1.0 + shade) * (1.0 - 0.75 * gap));
	o.form = -0.001 * w.bevel_mm * 0.45 * bevel * bevel - 0.003 * gap;
	o.grain = 0.001 * w.relief_mm * (late + 0.22 * fibre - 1.1 * pore + 0.7 * knot);
	o.roughness = clamp(0.62 - 0.1 * late + 0.06 * fibre + 0.15 * pore + 0.2 * gap, 0.0, 1.0);
	o.metallic = 0.0;
	o.ao = 1.0 - 0.3 * bevel - 0.45 * gap;
	o.weak = clamp(0.55 * late + 0.8 * knot + 0.9 * exp(-edge_m / 0.008), 0.0, 1.0);
	o.brushed = 0.4 * (1.0 - knot) * (1.0 - gap);
	return o;
}
