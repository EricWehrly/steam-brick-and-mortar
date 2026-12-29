// Turns a finished stack into the maps a material reads. Joined after the stack, whose sf_stack() it calls.
// Which map: 0 albedo, 1 normal, 2 orm, 3 height, 4 finish, 5 tuft.
// SF_FINISH_MAP is defined when the stack's finish map is baked too. SF_HEIGHT_LOW and SF_HEIGHT_HIGH, in metres, are what 0 and 1 mean in the height map.

const float SF_TUFT_REACH = 0.02; // to_centre, in uv, that the ends of the tuft map stand for

// The stack's height in metres at one place.
float height_at(vec2 uv) { Surface s = sf_stack(uv); return s.form + s.grain; }

// The colour of one map at one place. `size` is the bake size in pixels; `relief` scales the normal map, 1 is true.
vec3 sf_map(vec2 uv, int which, float size, float relief) {
	if (which == 1) {
		float e = 1.0 / size;
		vec2 rise = vec2(height_at(uv + vec2(e, 0.0)) - height_at(uv - vec2(e, 0.0)),
			height_at(uv + vec2(0.0, e)) - height_at(uv - vec2(0.0, e)));
		vec2 slope = rise / (2.0 * e * SF_TILE_M);
		vec3 n = normalize(vec3(-slope.x, slope.y, 1.0 / relief)) * 0.5 + 0.5;
		// Gloss paint has slopes finer than one step of an 8-bit map, which would show as terraces in a
		// highlight. Half a step of noise keeps their average right. A flat surface stays exactly flat.
		vec2 dither = (sf_rand3(ivec2(floor(uv * size)), 9001).xy - 0.5) / 255.0;
		return n + vec3(dot(slope, slope) > 0.0 ? dither : vec2(0.0), 0.0);
	}
	Surface s = sf_stack(uv);
	if (which == 0) { return sf_srgb(clamp(s.albedo, 0.0, 1.0)); }
	if (which == 2) {
#ifndef SF_FINISH_MAP
		// nothing will draw the clear film, so its gloss goes here
		s.roughness = mix(s.roughness, s.coat_roughness, s.coat);
#endif
		return vec3(s.ao, s.roughness, s.metallic);
	}
	if (which == 3) { return vec3(clamp((s.form + s.grain - SF_HEIGHT_LOW) / (SF_HEIGHT_HIGH - SF_HEIGHT_LOW), 0.0, 1.0)); }
	if (which == 4) { return vec3(s.coat, s.coat_roughness, s.brushed * 0.5 + 0.5); }
	return vec3(s.to_centre / SF_TUFT_REACH * 0.5 + 0.5, s.sheen);
}
