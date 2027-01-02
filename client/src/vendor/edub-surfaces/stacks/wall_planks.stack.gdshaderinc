// tile_m: 2.1
// layers: wood stain varnish
// maps: albedo normal orm height finish
// height_mm: -9 1
// Wide varnished wall boards, six to a tile. Give sf_stain another colour for another wall.
Surface sf_stack(vec2 uv) {
	Wood w = sf_wood_defaults();
	w.boards = 6; w.ring_m = 0.012; w.gap_mm = 3.0; w.bevel_mm = 8.0; w.knots = 0.5;
	Surface s = sf_stain(sf_wood(uv, w), vec3(0.80, 0.63, 0.41), 1.1);
	Varnish v = sf_varnish_defaults();
	v.roughness = 0.38; v.fill = 0.2;
	return sf_varnish(s, uv, v);
}
