// Layers for bare wood: stain and weather. They go straight on sf_wood or sf_veneer, under any paint or varnish.

// Colours wood. The tint sinks in, so dark lines come out richer, not only darker, as `depth` grows.
Surface sf_stain(Surface s, vec3 color_srgb, float depth) {
	vec3 tint = sf_linear(color_srgb);
	float ratio = s.albedo.g / SF_WOOD_GREY;
	float top = max(tint.r, max(tint.g, tint.b));
	vec3 bend = 1.0 + depth * (top - tint) / max(top, 0.001);
	s.albedo = tint * pow(vec3(max(ratio, 0.001)), bend);
	return s;
}

// Turns wood silver and raises its grain. 0 is indoors, 1 is decades of rain and sun.
Surface sf_weather(Surface s, float amount) {
	float light = dot(s.albedo, vec3(0.2126, 0.7152, 0.0722));
	vec3 silver = vec3(0.96, 1.0, 1.02) * (0.30 * pow(max(light, 0.01) / 0.30, 1.1));
	s.albedo = mix(s.albedo, silver, 0.85 * amount);
	s.grain *= 1.0 + 1.6 * amount;
	s.roughness = mix(s.roughness, 0.92, 0.8 * amount);
	s.brushed *= 1.0 - 0.7 * amount;
	return s;
}
