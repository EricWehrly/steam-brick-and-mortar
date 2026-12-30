// Looks down into a height map, so that a groove or the gap between tufts hides what is behind its edge.

// Steps worth taking where the depth has faded to `near` (0 to 1) of itself: a shallower look needs fewer.
int sf_steps_at(float near, int steps) { return max(4, int(ceil(float(steps) * near))); }

// Where the line of sight meets the surface, in uv. `view` points at the eye: x along uv.x, y along uv.y, z out of the
// surface. `depth` is the height map's range as a share of the tile. The mesh is the map's highest point.
vec2 sf_look_down(sampler2D heights, vec2 uv, vec2 dx, vec2 dy, vec3 view, float depth, int steps) {
	// near edge-on the shift would run away, so it is held at about 75 degrees
	vec2 shift = -view.xy / max(view.z, 0.26) * depth;
	float stride = 1.0 / float(steps);
	float ray = 0.0;
	float was = 0.0;
	float gap = 1.0 - textureGrad(heights, uv, dx, dy).r;
	float gap_was = gap;
	for (int k = 0; k < steps && ray < gap; ++k) {
		was = ray;
		gap_was = gap;
		ray += stride;
		gap = 1.0 - textureGrad(heights, uv + shift * ray, dx, dy).r;
	}
	// between the last step above the surface and the first below it
	float over = gap_was - was;
	float under = ray - gap;
	return uv + shift * mix(was, ray, over / max(over + under, 1.0e-5));
}
