// Base: cut pile carpet, seen from above as the ends of twisted yarns.
//
// Why carpet looks painted on, and what is done about it here:
//   a print's edge cuts straight through the tufts   each tuft knows its own middle (to_centre), so a print read
//                                                    there gives the whole tuft one colour (the tuft map)
//   the pile has no depth                            heights are real millimetres, dark between tufts, and the
//                                                    height map lets a shader look down between them
//   it reflects like paper                           sheen: fibre ends glow at a low angle
//   every tuft stands the same                       tufts lean, a patch at a time, as feet and a vacuum leave them

// color: sRGB; tuft_m: metres between tufts; pile_mm: from the tips down to where light gives out; strands: how much
// single strands show, 0 to 1; lean: how far tufts lie over, 0 to 1; tone: light and dark between tufts;
// fuzz: how ragged and mixed the tufts are, 0 to 1
struct Carpet { float tile_m; vec3 color; float tuft_m; float pile_mm; float strands; float lean; float tone; float fuzz; float sheen; int seed; };
// Settings of a dense shop or hotel carpet, in light grey for a game to colour.
Carpet sf_carpet_defaults() {
	Carpet c;
	c.tile_m = SF_TILE_M; c.color = vec3(0.94); c.tuft_m = 0.0042; c.pile_mm = 3.0; c.strands = 0.7; c.lean = 0.5; c.tone = 0.09; c.fuzz = 0.6; c.sheen = 1.0; c.seed = 1;
	return c;
}
// Strands in one tuft, all lying one way: about -1 to 1. `from_m` is metres from the tuft's middle.
float sf_strands(vec2 from_m, vec3 random, float width_m, float length_m, int seed) {
	float turn = 6.2831853 * random.z;
	vec2 along = vec2(cos(turn), sin(turn));
	vec2 at = vec2(dot(from_m, vec2(-along.y, along.x)) / width_m, dot(from_m, along) / length_m);
	// a strand curves as it goes
	at.x += 0.5 * at.y * at.y * (random.x - 0.5);
	return sf_noise(at / 256.0 + random.xy, ivec2(256), seed);
}
// Tufts side by side. Roughness and sheen are for a cloth shader; without one it still reads as matt pile.
Surface sf_carpet(vec2 uv, Carpet c) {
	uv = fract(uv);
	ivec2 n = sf_cells(c.tile_m, vec2(c.tuft_m));
	vec2 cell_m = vec2(c.tile_m) / vec2(n);
	// loose strands carry a tuft's edge into its neighbours, so no border is a clean line
	ivec2 bend_n = sf_cells(c.tile_m, vec2(0.0019));
	vec2 bend = 0.0011 * c.fuzz / c.tile_m * vec2(sf_fbm(uv, bend_n, 2, 0.7, c.seed + 1), sf_fbm(uv, bend_n, 2, 0.7, c.seed + 2));
	Plate tuft = sf_plates(uv + bend, n, cell_m, 0.85, c.seed + 3);
	vec2 from_m = (uv + bend - tuft.centre) * c.tile_m;
	float reach = length(from_m) / (0.5 * c.tuft_m);

	// a soft heap, with only a shallow crease where two meet
	float heap = 1.0 - smoothstep(0.15, 1.45, reach);
	float crease = smoothstep(0.0, 0.3 * c.tuft_m, tuft.border);
	float dome = heap * mix(0.6, 1.0, crease);

	float strand = sf_strands(from_m, tuft.random, 0.0007, 0.0045, c.seed + 4);
	float ends = sf_fbm(uv, sf_cells(c.tile_m, vec2(0.0012)), 2, 0.8, c.seed + 5);

	// which way it lies over: the same for a hand's width, then its own
	ivec2 lay_n = sf_cells(c.tile_m, vec2(0.16));
	vec2 lay = vec2(sf_fbm(uv, lay_n, 2, 0.5, c.seed + 6), sf_fbm(uv, lay_n, 2, 0.5, c.seed + 7)) + 0.9 * (tuft.random.xy - 0.5);
	float tilt = c.lean * dot(from_m, lay) * 0.4;

	float relief_mm = c.pile_mm * (0.5 * dome + 0.1 * (tuft.random.z - 0.5)) + 0.34 * c.strands * strand + 0.2 * ends + 1000.0 * tilt;
	float open = clamp(0.35 + 0.65 * dome + 0.2 * c.strands * strand + 0.1 * ends, 0.0, 1.0);

	// light that reaches the gaps has bounced off dyed fibre, so they are richer as well as darker
	vec3 dye = sf_linear(c.color);
	vec3 color = pow(dye, vec3(1.0 + 0.35 * (1.0 - open))) * mix(0.55, 1.0, open);
	color *= 1.12 + c.tone * (2.0 * tuft.random.x - 1.0) + 0.14 * c.strands * strand + 0.07 * ends;

	Surface o = sf_plain(max(color, vec3(0.0)), clamp(0.93 + 0.04 * ends, 0.0, 1.0), 0.0);
	o.form = 0.001 * (relief_mm - 0.5 * c.pile_mm);
	o.ao = mix(0.35, 1.0, open);
	o.sheen = c.sheen * open;
	o.to_centre = tuft.centre - uv;
	return o;
}
