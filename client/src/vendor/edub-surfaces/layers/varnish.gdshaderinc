// Layer: a clear film over anything: lacquer on wood, a clear coat over gloss paint.
//
// It is what makes finished wood read as finished: a smooth highlight on top, while the grain below keeps its own.
// That needs a renderer with a clear coat (the finish map). A stack that leaves that map out gets the film's gloss
// in its roughness instead.

// color: sRGB, what the film adds, amber when old; depth: how wet the surface below looks, 0 to 1;
// fill: how far it levels the grain below, 0 to 1; smudge: how uneven the gloss is, from hands and dust
struct Varnish { float tile_m; vec3 color; float depth; float roughness; float fill; float smudge; int seed; };
// Settings of one satin coat, slightly warm.
Varnish sf_varnish_defaults() {
	Varnish v;
	v.tile_m = SF_TILE_M; v.color = vec3(1.0, 0.985, 0.94); v.depth = 0.5; v.roughness = 0.3; v.fill = 0.35; v.smudge = 0.05; v.seed = 9;
	return v;
}
// One clear coat. It thins out in deep grooves, where a brush does not reach.
Surface sf_varnish(Surface s, vec2 uv, Varnish v) {
	float film = smoothstep(0.45, 0.9, s.ao);
	vec3 wet = pow(max(s.albedo, vec3(0.0)), vec3(1.0 + 0.3 * v.depth)) * mix(vec3(1.0), sf_linear(v.color), v.depth);
	float handled = sf_fbm(uv, sf_cells(v.tile_m, vec2(0.11, 0.16)), 4, 0.6, v.seed);
	Surface o = s;
	o.albedo = mix(s.albedo, wet, film);
	o.grain = s.grain * (1.0 - v.fill * film);
	o.form = s.form + 0.00005 * film;
	o.coat = film;
	o.coat_roughness = clamp(v.roughness + v.smudge * handled, 0.03, 1.0);
	return o;
}
