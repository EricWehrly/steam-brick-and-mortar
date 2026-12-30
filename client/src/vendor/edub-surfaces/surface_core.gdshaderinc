// The parts every surface layer shares: what a surface is, colour conversion, noise.
// Godot includes this file and Three.js reads it as text, so it holds only what both languages know:
// no uniforms, textures, engine built-ins or derivatives. tools/surfaces/test/test_surface_sources.py checks that.
// SF_TILE_M, the size of one tile in metres, is defined by the baker before this file.

// Heights are metres and colours are linear. `form` is shape (a groove, a tuft, a coat's thickness);
// `grain` is fine texture, which a coat fills in. `weak` (0 to 1) is where a coat holds worst.
// The last five are for a renderer that has them; a plain albedo, normal and ORM set leaves them out:
//   coat, coat_roughness   a clear film on top, with its own smooth highlight
//   brushed                -1 to 1: how far fibres pull the highlight sideways; above 0 they run along the tile's y,
//                          below 0 along its x
//   sheen                  0 to 1: fibre ends that glow at a low angle
//   to_centre              from here to the middle of this tuft, in uv, so that a print can give a tuft one colour
struct Surface {
	vec3 albedo; float form; float grain; float roughness; float metallic; float ao; float weak;
	float coat; float coat_roughness; float brushed; float sheen; vec2 to_centre;
};

// The mean of every untinted wood base, linear. sf_stain colours by the distance from it.
const float SF_WOOD_GREY = 0.6;

// A flat surface of one colour: what a base starts from, and a base by itself under a full coat.
Surface sf_plain(vec3 albedo, float roughness, float metallic) {
	Surface s;
	s.albedo = albedo; s.form = 0.0; s.grain = 0.0; s.roughness = roughness; s.metallic = metallic; s.ao = 1.0; s.weak = 0.0;
	s.coat = 0.0; s.coat_roughness = 0.0; s.brushed = 0.0; s.sheen = 0.0; s.to_centre = vec2(0.0);
	return s;
}

// sRGB, as people pick colours, to linear.
vec3 sf_linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
// Linear to sRGB, as an albedo map is stored.
vec3 sf_srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }

// Whole-number random (pcg3d). Whole numbers come out the same on every GPU; fract(sin()) does not.
uvec3 sf_pcg3d(uvec3 v) {
	v = v * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	return v;
}
// `a` wrapped to 0..n-1. The % operator is undefined below zero in WebGL.
int sf_wrap(int a, int n) { return a - n * int(floor(float(a) / float(n))); }
// Three random numbers from 0 to 1 for one cell.
vec3 sf_rand3(ivec2 cell, int seed) {
	uvec3 h = sf_pcg3d(uvec3(uint(cell.x), uint(cell.y), uint(seed)));
	return vec3(h >> 8u) * (1.0 / 16777216.0);
}
// The random direction at one corner of the noise grid.
vec2 sf_gradient(ivec2 c, ivec2 n, int seed) {
	float a = 6.2831853 * sf_rand3(ivec2(sf_wrap(c.x, n.x), sf_wrap(c.y, n.y)), seed).x;
	return vec2(cos(a), sin(a));
}
// Smooth noise with `n` cells across the tile, about -1 to 1, centred on 0, seamless.
// A baker defines SF_BAKE_SIZE, its texels across the tile: cells finer than a texel only speckle, so they fade to 0.
float sf_noise(vec2 uv, ivec2 n, int seed) {
	vec2 p = uv * vec2(n);
	ivec2 i = ivec2(floor(p));
	vec2 f = fract(p);
	vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	float a = dot(sf_gradient(i, n, seed), f);
	float b = dot(sf_gradient(i + ivec2(1, 0), n, seed), f - vec2(1.0, 0.0));
	float c = dot(sf_gradient(i + ivec2(0, 1), n, seed), f - vec2(0.0, 1.0));
	float d = dot(sf_gradient(i + ivec2(1, 1), n, seed), f - vec2(1.0, 1.0));
	float value = 4.0 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
#ifdef SF_BAKE_SIZE
	value *= smoothstep(0.35, 1.0, SF_BAKE_SIZE / float(max(n.x, n.y)));
#endif
	return value;
}
// Layers of that noise, each twice as fine and `gain` times as strong as the last.
float sf_fbm(vec2 uv, ivec2 n, int octaves, float gain, int seed) {
	float sum = 0.0;
	float amp = 1.0;
	float power = 0.0;
	for (int k = 0; k < octaves; ++k) {
		sum += amp * sf_noise(uv, n, seed + k * 101);
		power += amp * amp;
		amp *= gain;
		n *= 2;
	}
	return sum / sqrt(power);
}
// How many cells of about `size_m` metres fit the tile, in whole numbers so that it stays seamless.
ivec2 sf_cells(float tile_m, vec2 size_m) {
	return max(ivec2(1), ivec2(floor(vec2(tile_m) / size_m + 0.5)));
}

// One piece of a surface broken into cells: paint plates, carpet tufts.
struct Plate { vec2 centre; float border; vec3 random; };
// The piece at `uv`: its middle, the metres to its border and its own random numbers. `size_m` is one cell's size.
// The nearest piece is found in cells, not metres: a long narrow one can lie outside the cells searched.
Plate sf_plates(vec2 uv, ivec2 n, vec2 size_m, float jitter, int seed) {
	vec2 p = uv * vec2(n);
	ivec2 i = ivec2(floor(p));
	vec2 f = fract(p);
	float best = 1.0e9;
	ivec2 best_g = ivec2(0);
	vec2 best_r = vec2(0.0);
	for (int y = -1; y <= 1; ++y) { for (int x = -1; x <= 1; ++x) {
		ivec2 g = ivec2(x, y);
		ivec2 c = i + g;
		vec3 h = sf_rand3(ivec2(sf_wrap(c.x, n.x), sf_wrap(c.y, n.y)), seed);
		vec2 r = vec2(g) + 0.5 + jitter * (h.xy - 0.5) - f;
		float d = dot(r, r);
		if (d < best) { best = d; best_g = g; best_r = r; }
	} }
	float border = 1.0e9;
	for (int y = -2; y <= 2; ++y) { for (int x = -2; x <= 2; ++x) {
		ivec2 g = best_g + ivec2(x, y);
		ivec2 c = i + g;
		vec3 h = sf_rand3(ivec2(sf_wrap(c.x, n.x), sf_wrap(c.y, n.y)), seed);
		vec2 r = vec2(g) + 0.5 + jitter * (h.xy - 0.5) - f;
		vec2 to = r - best_r;
		// distance to the line between two plates, turned from cells into metres
		if (dot(to, to) > 1.0e-6) { border = min(border, dot(0.5 * (best_r + r), to) / length(to / size_m)); }
	} }
	Plate plate;
	ivec2 c = i + best_g;
	plate.centre = uv + best_r / vec2(n);
	plate.border = border;
	plate.random = sf_rand3(ivec2(sf_wrap(c.x, n.x), sf_wrap(c.y, n.y)), seed + 1);
	return plate;
}

// Where one board of a wall reads the tile: at a random board of it, slid along by a random length. `boards` is how many
// the tile has. `run` is the share of the tile's length after which another board takes over, along a ragged line; 0 is never.
vec2 sf_shuffle(vec2 uv, float boards, float run) {
	int column = int(floor(uv.x * boards)) + 4096;
	vec3 pick = sf_rand3(ivec2(column, 0), 77);
	if (run > 0.0) {
		float ragged = 0.02 * sf_noise(uv, ivec2(90, 40), 91);
		pick = sf_rand3(ivec2(column, int(floor((uv.y + ragged) / run + pick.y)) + 4096), 78);
	}
	return vec2((floor(pick.x * boards) + fract(uv.x * boards)) / boards, uv.y + pick.y);
}
