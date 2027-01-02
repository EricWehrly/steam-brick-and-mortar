// tile_m: 0.75
// layers: carpet
// maps: albedo normal orm height tuft
// height_mm: -4 2
// Cut pile in a light grey for a game to colour or print on.
Surface sf_stack(vec2 uv) {
	return sf_carpet(uv, sf_carpet_defaults());
}
